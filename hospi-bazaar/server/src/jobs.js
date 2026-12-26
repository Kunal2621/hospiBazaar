'use strict';

// Background work. Every job is safe to run twice, so a restart or a second server does no harm.
const nodemailer = require('nodemailer');
const config = require('./config');
const { pool, withTransaction, createLockConnection } = require('./db');
const orders = require('./services/orders');
const cancellation = require('./services/cancellation');
const inventory = require('./services/inventory');
const payments = require('./services/payments');
const notify = require('./services/notify');
const realtime = require('./services/realtime');
const { sweepExpired } = require('./routes/negotiations');
const { invoiceForOrder } = require('./services/invoiceData');

async function expireQuotations() {
  const [rows] = await pool.query(
    `SELECT q.id, q.supplier_id, r.hospital_id FROM quotations q JOIN rfqs r ON r.id = q.rfq_id WHERE q.status = 'submitted' AND q.valid_until < CURDATE()`
  );
  for (const q of rows) {
    const [upd] = await pool.query(
      `UPDATE quotations SET status = 'expired' WHERE id = ? AND status = 'submitted' AND valid_until < CURDATE()`, [q.id]);
    if (upd.affectedRows > 0) realtime.rfqChanged({ hospitalId: q.hospital_id, supplierIds: [q.supplier_id] });
  }
  return rows.length;
}

/** Buyer never confirmed in time: confirm for them, unless a dispute is open. */
async function autoConfirmDeliveries() {
  const [rows] = await pool.query(
    `SELECT d.order_id, o.status FROM deliveries d JOIN orders o ON o.id = d.order_id
      WHERE d.auto_confirm_at IS NOT NULL AND d.auto_confirm_at <= NOW() AND o.status IN ('delivered','installed')
        AND NOT EXISTS (SELECT 1 FROM order_disputes x WHERE x.order_id = o.id AND x.status = 'open')`);
  let n = 0;
  for (const r of rows) {
    const parties = await withTransaction(async (conn) => {
      const [[o]] = await conn.query('SELECT status, hospital_id, supplier_id FROM orders WHERE id = ? FOR UPDATE', [r.order_id]);
      if (!o || o.status !== r.status) return null;
      const [[due]] = await conn.query(
        `SELECT order_id FROM deliveries WHERE order_id = ? AND auto_confirm_at <= NOW()
         AND IF(? = 'delivered', buyer_confirmed_at IS NULL, installation_confirmed_at IS NULL) FOR UPDATE`,
        [r.order_id, o.status]);
      if (!due) return null;
      const [[dispute]] = await conn.query(
        "SELECT id FROM order_disputes WHERE order_id = ? AND status = 'open' LIMIT 1 FOR UPDATE", [r.order_id]);
      if (dispute) return null;
      if (o.status === 'delivered') await orders.confirmDelivery(conn, r.order_id, { system: true });
      else if (o.status === 'installed') await orders.confirmInstallation(conn, r.order_id, { system: true });
      else return null;
      n += 1;
      return { hospitalId: o.hospital_id, supplierId: o.supplier_id };
    });
    if (parties) realtime.orderChanged({ ...parties, includeReports: true, includeWarranties: true });
  }
  return n;
}

async function flagOverduePayouts() {
  const [rows] = await pool.query(
    `SELECT o.id, o.order_number, o.supplier_id FROM orders o JOIN deliveries d ON d.order_id = o.id
     JOIN supplier_payouts sp ON sp.order_id = o.id
     WHERE o.dispatch_payout_policy = 1 AND o.status <> 'cancelled' AND sp.status IN ('held','eligible')
       AND d.bank_credit_target_on < DATE(UTC_TIMESTAMP() + INTERVAL 330 MINUTE)
       AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.entity_type = 'order' AND n.entity_id = o.id AND n.event_type = 'payout_overdue')
     ORDER BY d.bank_credit_target_on, o.id LIMIT 50`);
  for (const order of rows) {
    await withTransaction(async (conn) => {
      const [[current]] = await conn.query('SELECT status FROM orders WHERE id = ? FOR UPDATE', [order.id]);
      if (!current || current.status === 'cancelled') return;
      const [[payout]] = await conn.query('SELECT status FROM supplier_payouts WHERE order_id = ?', [order.id]);
      if (!['eligible', 'held'].includes(payout?.status)) return;
      const [[sent]] = await conn.query(
        "SELECT id FROM notifications WHERE entity_type = 'order' AND entity_id = ? AND event_type = 'payout_overdue' LIMIT 1", [order.id]);
      if (sent) return;
      await notify.toAdmins(conn, {
        event: 'payout_overdue', title: `Bank credit overdue for ${order.order_number}`,
        body: 'Review dispatch verification, claim holds, and bank references in Payouts.',
        entityType: 'order', entityId: order.id,
      }, ['super_admin', 'support']);
    });
  }
  return rows.length;
}

let transport;
let sending = false;
async function sendPendingEmails() {
  if (!config.smtp.host || sending) return 0;
  sending = true;
  try { return await sendBatch(); } finally { sending = false; }
}

async function sendBatch() {
  transport ||= nodemailer.createTransport({
    host: config.smtp.host, port: config.smtp.port, secure: config.smtp.port === 465,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
  });
    const [rows] = await pool.query(
    `SELECT n.id, n.title, n.body, n.event_type, n.entity_type, n.entity_id, u.email FROM notifications n JOIN users u ON u.id = n.user_id
      WHERE n.channel = 'email' AND n.status = 'pending' ORDER BY n.id LIMIT 50`);
  for (const r of rows) {
    try {
      let text = r.body || r.title;
      let attachments;
      // The payment email carries the invoice. If it cannot be built, the email still goes without it.
      if (r.event_type === 'order_paid' && r.entity_type === 'order') {
        try {
          const [[order]] = await pool.query('SELECT * FROM orders WHERE id = ?', [r.entity_id]);
          const { number, pdf } = await invoiceForOrder(pool, order);
          attachments = [{ filename: `${number}.pdf`, content: pdf, contentType: 'application/pdf' }];
          text += `\n\nYour invoice ${number} is attached to this email.`;
        } catch (e) { console.error('Invoice for email failed', r.entity_id, e.message); }
      }
      await transport.sendMail({ from: config.smtp.from, to: r.email, subject: r.title, text, attachments });
      await pool.query(`UPDATE notifications SET status = 'sent', sent_at = NOW() WHERE id = ?`, [r.id]);
    } catch (e) {
      console.error('Email failed', r.id, e.message);
      await pool.query(`UPDATE notifications SET status = 'failed' WHERE id = ?`, [r.id]);
    }
  }
  return rows.length;
}

async function withJobLock(lockName, fn) {
  let conn;
  try {
    conn = await createLockConnection();
    const [[row]] = await conn.query('SELECT GET_LOCK(?, 0) AS got', [lockName]);
    if (!row || Number(row.got) !== 1) return 0;
    return await fn();
  } finally {
    if (conn) {
      try { await conn.query('SELECT RELEASE_LOCK(?)', [lockName]); } catch (_) { /* ignore */ }
      try { await conn.end(); } catch (_) { /* ignore */ }
    }
  }
}

async function releaseAbandonedCheckouts() {
  const [rows] = await pool.query(
    `SELECT o.id, latest.id AS payment_id, latest.razorpay_order_id AS gateway_order
       FROM orders o LEFT JOIN payments latest ON latest.id = (SELECT MAX(p.id) FROM payments p WHERE p.order_id = o.id)
      WHERE o.order_policy_version = 2 AND o.status = 'payment_pending' AND o.stock_hold_until IS NOT NULL
        AND (o.stock_hold_until <= NOW(3) OR latest.status = 'failed')
        AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.status IN ('captured','partially_refunded','refunded'))
      ORDER BY o.id LIMIT 40`);
  for (const candidate of rows) {
    if (candidate.gateway_order && !payments.isMock()) {
      let attempts;
      try { attempts = await payments.fetchOrderPayments(candidate.gateway_order); }
      catch { continue; }
      if (attempts.some((attempt) => attempt.status !== 'failed')) continue;
    }
    await withTransaction(async (conn) => {
      const [[order]] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [candidate.id]);
      if (order.status !== 'payment_pending' || !order.stock_hold_until) return;
      const [[latest]] = await conn.query('SELECT id, status FROM payments WHERE order_id = ? ORDER BY id DESC LIMIT 1', [order.id]);
      if ((latest?.id ?? null) !== candidate.payment_id) return;
      const expired = +order.stock_hold_until <= Date.now();
      if (!expired && latest?.status !== 'failed') return;
      const [[paid]] = await conn.query(
        "SELECT id FROM payments WHERE order_id = ? AND status IN ('captured','partially_refunded','refunded') LIMIT 1", [order.id]);
      if (paid) return;
      await cancellation.cancel(conn, order, { actor: null, side: 'admin', reason: expired ? 'Checkout expired before payment' : 'Payment failed' });
    });
  }
  return rows.length;
}

async function notifySupplierWorkCanStart() {
  const [rows] = await pool.query(
    `SELECT id FROM orders WHERE order_policy_version = 2 AND status = 'paid'
      AND work_notice_sent_at IS NULL AND cancellation_closes_at <= NOW(3) ORDER BY id LIMIT 50`);
  for (const { id } of rows) await withTransaction(async (conn) => {
    const [[order]] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [id]);
    if (order.status !== 'paid' || order.work_notice_sent_at || !order.cancellation_closes_at || +order.cancellation_closes_at > Date.now()) return;
    await notify.toSupplier(conn, order.supplier_id, { event: 'order_work_open', title: `You can start work on ${order.order_number}`,
      body: 'The 24-hour cancellation window has closed.', entityType: 'order', entityId: id });
    await conn.query('UPDATE orders SET work_notice_sent_at = NOW() WHERE id = ?', [id]);
  });
  return rows.length;
}

async function flagOverdueOrders() {
  const [rows] = await pool.query(
    `SELECT o.id FROM orders o LEFT JOIN overdue_order_reviews r ON r.order_id = o.id
      WHERE o.order_policy_version = 2 AND o.status = 'paid' AND o.dispatch_due_at < NOW(3) AND r.order_id IS NULL
      ORDER BY o.id LIMIT 50`);
  for (const { id } of rows) await withTransaction(async (conn) => {
    const [[order]] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [id]);
    if (order.status !== 'paid' || !order.dispatch_due_at || +order.dispatch_due_at >= Date.now()) return;
    const [saved] = await conn.query('INSERT IGNORE INTO overdue_order_reviews (order_id) VALUES (?)', [id]);
    if (!saved.affectedRows) return;
    await notify.toAdmins(conn, { event: 'order_dispatch_overdue', title: `Dispatch overdue for ${order.order_number}`,
      body: 'Contact the supplier and review the order before deciding whether to cancel.',
      entityType: 'order', entityId: id }, ['super_admin', 'support']);
    await notify.toHospital(conn, order.hospital_id, { event: 'order_dispatch_under_review', title: `HospiBazaar is reviewing ${order.order_number}`,
      body: 'The promised dispatch date has passed.', entityType: 'order', entityId: id });
  });
  return rows.length;
}

async function remindOutOfStock() {
  const [rows] = await pool.query(
    `SELECT id FROM products WHERE status = 'approved' AND
      ((stock_status = 'made_to_order' AND production_capacity = 0) OR
        (stock_status <> 'made_to_order' AND stock_quantity = 0) OR
        (stock_status = 'out_of_stock' AND stock_quantity IS NOT NULL))
      AND (stock_last_reminded_on IS NULL OR stock_last_reminded_on < DATE(UTC_TIMESTAMP() + INTERVAL 330 MINUTE))
      ORDER BY id LIMIT 100`);
  for (const { id } of rows) await withTransaction(async (conn) => {
    const [[p]] = await conn.query(
      `SELECT *, (stock_last_reminded_on = DATE(UTC_TIMESTAMP() + INTERVAL 330 MINUTE)) AS already_reminded FROM products WHERE id = ? FOR UPDATE`, [id]);
    if (p?.status === 'approved' && inventory.availableUnits(p) === 0 && !p.already_reminded) await inventory.sendRestockNotice(conn, p);
  });
  return rows.length;
}

async function collectLateCancellationRefunds() {
  const [rows] = await pool.query(
    `SELECT DISTINCT c.order_id FROM order_cancellations c JOIN payments p ON p.order_id = c.order_id
       WHERE p.status IN ('captured','partially_refunded') AND NOT EXISTS
         (SELECT 1 FROM refunds r WHERE r.payment_id = p.id AND r.cancellation_order_id = c.order_id)
      ORDER BY c.order_id LIMIT 40`);
  for (const row of rows) await withTransaction(async (conn) => {
    await conn.query('SELECT id FROM orders WHERE id = ? FOR UPDATE', [row.order_id]);
    const [[record]] = await conn.query('SELECT * FROM order_cancellations WHERE order_id = ?', [row.order_id]);
    await cancellation.queueRefunds(conn, row.order_id, record.actor_user_id, record.reason);
  });
  return rows.length;
}

async function runSweep() {
  const out = {};
  for (const [name, fn] of Object.entries({ negotiations: sweepExpired, quotations: expireQuotations, deliveries: autoConfirmDeliveries, overduePayouts: flagOverduePayouts,
    checkoutExpiry: releaseAbandonedCheckouts, workStart: notifySupplierWorkCanStart, overdueOrders: flagOverdueOrders,
    restock: remindOutOfStock, lateCancellationPayments: collectLateCancellationRefunds, cancellationRefunds: cancellation.submitQueuedRefunds })) {
    try { out[name] = await fn(); } catch (e) { console.error(`Job ${name} failed:`, e.message); }
  }
  return out;
}

async function runAll() {
  const out = await runSweep();
  try { out.emails = await withJobLock('hb_jobs_email', sendPendingEmails); } catch (e) { console.error('Job emails failed:', e.message); }
  return out;
}

let handles = [];
const activeRuns = new Set();
const track = (promise) => {
  activeRuns.add(promise);
  promise.finally(() => activeRuns.delete(promise));
  return promise;
};

function stop() {
  for (const h of handles) {
    clearInterval(h);
    clearTimeout(h);
  }
  handles = [];
}

async function drain() {
  stop();
  if (activeRuns.size) await Promise.allSettled([...activeRuns]);
}

function start(everyMs = 5 * 60 * 1000) {
  stop();
  const safeSweep = () => track(withJobLock('hb_jobs_sweep', runSweep).catch((e) => console.error('Jobs sweep failed:', e.message)));
  const safeEmails = () => track(withJobLock('hb_jobs_email', sendPendingEmails).catch((e) => console.error('Email job failed:', e.message)));
  const t = setInterval(safeSweep, everyMs);
  t.unref();
  const boot = setTimeout(safeSweep, 5000);
  boot.unref();
  // Emails go out within about 15 seconds instead of waiting for the 5-minute round.
  const m = setInterval(safeEmails, 15 * 1000);
  m.unref();
  handles = [t, boot, m];
  return { stop, drain };
}

module.exports = { runAll, start, stop, drain, withJobLock, expireQuotations, autoConfirmDeliveries, sendPendingEmails };

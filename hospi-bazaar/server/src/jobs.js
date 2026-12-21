'use strict';

// Background work. Every job is safe to run twice, so a restart or a second server does no harm.
const nodemailer = require('nodemailer');
const config = require('./config');
const { pool, withTransaction, createLockConnection } = require('./db');
const orders = require('./services/orders');
const notify = require('./services/notify');
const realtime = require('./services/realtime');
const { sweepExpired } = require('./routes/negotiations');
const { invoiceForOrder } = require('./services/invoiceData');

async function expireQuotations() {
  const [rows] = await pool.query(
    `SELECT q.id, q.supplier_id, r.hospital_id FROM quotations q JOIN rfqs r ON r.id = q.rfq_id WHERE q.status = 'submitted' AND q.valid_until < CURDATE()`
  );
  for (const q of rows) {
    const [upd] = await pool.query(`UPDATE quotations SET status = 'expired' WHERE id = ? AND status = 'submitted'`, [q.id]);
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

async function runSweep() {
  const out = {};
  for (const [name, fn] of Object.entries({ negotiations: sweepExpired, quotations: expireQuotations, deliveries: autoConfirmDeliveries, overduePayouts: flagOverduePayouts })) {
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

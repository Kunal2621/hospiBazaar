'use strict';

// Order lifecycle (spec section 8):
// placed -> supplier confirms -> hospital pays -> supplier dispatches -> delivered -> (installed) -> completed
// The supplier is paid only after the hospital confirms delivery (and installation), see decision 3.
const express = require('express');
const { supplierVerified, supplierVerificationJoin } = require('../utils/supplierVerification');
const { pool, withTransaction } = require('../db');
const { z, str, optionalStr } = require('../utils/validation');
const { ApiError, asyncHandler } = require('../utils/errors');
const { parsePagination, pageMeta } = require('../utils/pagination');
const { audit } = require('../utils/audit');
const settings = require('../services/settings');
const { toPaise } = require('../services/money');
const notify = require('../services/notify');
const realtime = require('../services/realtime');
const { attachPrivate, privateName } = require('../services/fileAccess');
const { fiveWorkingDaysAfter, getInstalments, assertNoRefundHold } = require('../services/payouts');
const { invoiceForOrder, INVOICE_STATUSES } = require('../services/invoiceData');
const orders = require('../services/orders');
const policy = require('../services/orderPolicy');
const inventory = require('../services/inventory');
const wallet = require('../services/wallet');
const cancellation = require('../services/cancellation');
const payments = require('../services/payments');
const { authenticate } = require('../middleware/auth');
const { BUYER_ROLES, idParam, guardSupplierBusiness } = require('../middleware/guards');

const router = express.Router();
router.use(authenticate, guardSupplierBusiness);

const CONFIRM_ROLES = [...BUYER_ROLES, 'biomedical_engineer'];

function scopeOf(user) {
  if (user.type === 'hospital_user' && user.hospitalId) return { side: 'hospital', col: 'o.hospital_id', val: user.hospitalId };
  if (user.type === 'supplier_user' && user.supplierId) return { side: 'supplier', col: 'o.supplier_id', val: user.supplierId };
  if (user.type === 'admin') return { side: 'admin' };
  throw new ApiError(403, 'Not allowed');
}

async function loadOrder(conn, req, { lock = false } = {}) {
  const sc = scopeOf(req.user);
  const [[o]] = await conn.query(
    `SELECT o.* FROM orders o WHERE o.id = ? ${sc.col ? `AND ${sc.col} = ?` : ''} ${lock ? 'FOR UPDATE' : ''}`,
    sc.col ? [idParam(req), sc.val] : [idParam(req)]
  );
  if (!o) throw new ApiError(404, 'Order not found');
  return { o, sc };
}

const mustBe = (o, ...statuses) => {
  if (!statuses.includes(o.status)) throw new ApiError(409, `This cannot be done while the order is ${o.status.replace(/_/g, ' ')}`);
};
const requireSide = (sc, side) => { if (sc.side !== side) throw new ApiError(403, 'Not allowed'); };
const requireRole = (req, roles) => { if (!roles.includes(req.user.hospitalRole)) throw new ApiError(403, 'Your role cannot do this'); };

async function openDispute(conn, orderId) {
  const [[d]] = await conn.query(`SELECT id FROM order_disputes WHERE order_id = ? AND status = 'open' LIMIT 1`, [orderId]);
  return d || null;
}

/** What this user can do next, so the screens never guess. */
function canRaiseDispute(order, delivery, claimDays) {
  if (['dispatched', 'delivered', 'installed'].includes(order.status)) return true;
  if (!order.dispatch_payout_policy || order.status !== 'completed' || claimDays <= 0) return false;
  const completed = delivery?.installation_confirmed_at || delivery?.buyer_confirmed_at;
  return Boolean(completed && Date.now() < new Date(completed).getTime() + claimDays * 86400000);
}

function actionsFor(o, sc, req, delivery, dispute, claimDays) {
  const a = [];
  if (sc.side === 'supplier') {
    if (o.status === 'pending_supplier_confirmation') a.push('confirm', 'reject');
    if (o.status === 'paid' && !policy.workLocked(o)) a.push('dispatch');
    if (policy.isNewPolicy(o) && policy.canCancel(o, 'supplier')) a.push('cancel');
    if (o.status === 'dispatched') a.push('mark_delivered');
    if (o.status === 'delivered' && o.installation_required && delivery?.buyer_confirmed_at) a.push('mark_installed');
  }
  if (sc.side === 'hospital') {
    const buyer = BUYER_ROLES.includes(req.user.hospitalRole);
    const confirmer = CONFIRM_ROLES.includes(req.user.hospitalRole);
    const manualOffline = o.created_via === 'manual_admin';
    if (buyer && policy.canCancel(o, 'hospital')) a.push('cancel');
    if (buyer && o.status === 'payment_pending' && !manualOffline) a.push('pay');
    if (confirmer && !dispute && o.status === 'delivered' && delivery && !delivery.buyer_confirmed_at) a.push('confirm_delivery');
    if (confirmer && !dispute && o.status === 'installed') a.push('confirm_installation');
    if (confirmer && !dispute && canRaiseDispute(o, delivery, claimDays)) a.push('dispute');
  }
  return a;
}

const ORDER_STATUSES = ['pending_supplier_confirmation', 'confirmed', 'payment_pending', 'paid', 'dispatched', 'delivered', 'installed', 'completed', 'cancelled'];
const dateRe = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (s) => dateRe.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

router.get('/', asyncHandler(async (req, res) => {
  const sc = scopeOf(req.user);
  const { page, limit, offset } = parsePagination(req.query);
  const status = req.query.status ? String(req.query.status) : null;
  if (status && !ORDER_STATUSES.includes(status)) throw new ApiError(400, 'Invalid status');
  const q = String(req.query.q || '').trim().slice(0, 100);
  const from = req.query.from ? String(req.query.from).trim() : '';
  const to = req.query.to ? String(req.query.to).trim() : '';
  const where = []; const params = [];
  if (sc.col) { where.push(`${sc.col} = ?`); params.push(sc.val); }
  if (status) { where.push('o.status = ?'); params.push(status); }
  if (sc.side === 'admin' && req.query.supplier_id !== undefined && req.query.supplier_id !== '') {
    const sid = Number(req.query.supplier_id);
    if (!Number.isInteger(sid) || sid <= 0) throw new ApiError(400, 'Invalid supplier id');
    where.push('o.supplier_id = ?'); params.push(sid);
  }
  if (sc.side === 'admin' && req.query.hospital_id !== undefined && req.query.hospital_id !== '') {
    const hid = Number(req.query.hospital_id);
    if (!Number.isInteger(hid) || hid <= 0) throw new ApiError(400, 'Invalid hospital id');
    where.push('o.hospital_id = ?'); params.push(hid);
  }
  if (from) {
    if (!validDate(from)) throw new ApiError(400, 'Invalid start date');
    where.push('o.created_at >= ?'); params.push(from);
  }
  if (to) {
    if (!validDate(to)) throw new ApiError(400, 'Invalid end date');
    where.push('o.created_at < DATE_ADD(?, INTERVAL 1 DAY)'); params.push(to);
  }
  if (from && to && from > to) throw new ApiError(400, 'The start date must be on or before the end date');
  if (q) {
    where.push('(o.order_number LIKE ? OR h.hospital_name LIKE ? OR s.company_name LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const fromSql = 'FROM orders o JOIN hospitals h ON h.id = o.hospital_id JOIN suppliers s ON s.id = o.supplier_id';
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${fromSql} ${clause}`, params);
  const [rows] = await pool.query(
    `SELECT o.id, o.order_number, o.status, o.total_amount, o.source, o.created_via, o.created_at, o.delivery_city,
            h.hospital_name, s.company_name, ${supplierVerified} AS supplier_verified, (SELECT COUNT(*) FROM order_items WHERE order_id = o.id) AS item_count,
            (SELECT item_name FROM order_items WHERE order_id = o.id ORDER BY id LIMIT 1) AS first_item
       ${fromSql} ${supplierVerificationJoin}
      ${clause} ORDER BY o.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );
  res.json({ orders: rows, ...pageMeta(total, page, limit) });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const { o, sc } = await loadOrder(pool, req);
  const [[h]] = await pool.query('SELECT hospital_name, gstin, city, state FROM hospitals WHERE id = ?', [o.hospital_id]);
  const [[s]] = await pool.query(`SELECT s.company_name, s.gstin, s.city, s.state, s.phone, ${supplierVerified} AS supplier_verified
       FROM suppliers s ${supplierVerificationJoin} WHERE s.id = ?`, [o.supplier_id]);
  const [items] = await pool.query('SELECT * FROM order_items WHERE order_id = ? ORDER BY id', [o.id]);
  const [history] = await pool.query(
    `SELECT from_status, to_status, note, changed_at FROM order_status_history WHERE order_id = ? ORDER BY id`, [o.id]);
  const [[delivery]] = await pool.query('SELECT * FROM deliveries WHERE order_id = ?', [o.id]);
  const [pays] = await pool.query(
    `SELECT p.id, p.amount, p.method, p.is_emi, p.status, p.captured_at, p.razorpay_payment_id, p.created_at,
        (SELECT COALESCE(SUM(r.amount),0) FROM refunds r WHERE r.payment_id=p.id AND r.status='processed') AS refunded_amount
       FROM payments p WHERE p.order_id = ? ORDER BY p.id`, [o.id]);
  const dispute = await pool.query('SELECT * FROM order_disputes WHERE order_id = ? ORDER BY id DESC LIMIT 1', [o.id]).then(([r]) => r[0] || null);
  let payout = null;
  let refunds = [];
  if (sc.side !== 'hospital') {
    [[payout]] = await pool.query('SELECT id, status, gross_amount, platform_fee_rate, platform_fee, net_amount, eligible_at, released_at, bank_reference FROM supplier_payouts WHERE order_id = ?', [o.id]);
    if (payout && o.dispatch_payout_policy) payout.instalments = await getInstalments(pool, [payout.id]);
  }
  if (sc.side === 'admin' || (sc.side === 'hospital' && policy.isNewPolicy(o) && o.status === 'cancelled')) {
    [refunds] = await pool.query(
      `SELECT r.id, r.payment_id, r.dispute_id, r.refund_channel, r.razorpay_refund_id, r.amount, r.status, r.gateway_status, r.failure_reason, r.created_at, r.processed_at
         FROM refunds r JOIN payments p ON p.id = r.payment_id WHERE p.order_id = ? ORDER BY r.id`,
      [o.id]
    );
  }
  const cap = await settings.num('online_order_cap', 500000);
  const duePaise = toPaise(o.total_amount) - pays.filter((p) => ['captured', 'partially_refunded', 'refunded'].includes(p.status)).reduce((s, p) => s + toPaise(p.amount), 0);
  const openD = dispute && dispute.status === 'open' ? dispute : null;
  res.json({
    order: o, hospital: h, supplier: s, items, history, delivery: delivery || null, payments: pays, payout: payout || null, dispute,
    ...(sc.side === 'admin' ? { refunds } : sc.side === 'hospital' ? {
      refunds: refunds.map(({ id, payment_id, amount, status }) => ({ id, payment_id, amount, status })),
    } : {}),
    server_time: new Date(),
    supplier_cancel_fee_paise: sc.side === 'supplier' ? toPaise(policy.supplierCancellationFee(o)) : 0,
    actions: actionsFor(o, sc, req, delivery, openD, await settings.num('quality_claim_days_after_completion', 0)),
    side: sc.side,
    dispute_note: await settings.get('dispute_window_note'),
    manual_payment_note: o.created_via === 'manual_admin'
      ? (o.status === 'pending_supplier_confirmation'
        ? 'Waiting for the supplier to confirm this order. Once confirmed, pay by bank transfer and our team will record the payment.'
        : 'Pay this order by bank transfer. Our team will record the payment.')
      : null,
    emi_min_amount: 3000,
    emi_eligible: o.created_via !== 'manual_admin' && o.status === 'payment_pending' && o.total_amount <= cap && duePaise >= 300000,
  });
}));

// The invoice PDF, for the hospital, the supplier and admins, once the order is paid.
router.get('/:id/invoice', asyncHandler(async (req, res) => {
  const { o } = await loadOrder(pool, req);
  if (!INVOICE_STATUSES.includes(o.status)) throw new ApiError(409, 'The invoice is available once the order is paid.');
  const { number, pdf } = await invoiceForOrder(pool, o);
  const safeName = String(number || 'invoice').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[._-]+|[._-]+$/g, '').slice(0, 60) || 'invoice';
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename="${safeName}.pdf"`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  });
  res.send(pdf);
}));

// ------------------------------------------------------------------ Supplier actions

router.post('/:id/confirm', asyncHandler(async (req, res) => {
  const body = z.object({ payment_terms: optionalStr(500) }).parse(req.body);
  const parties = await withTransaction(async (conn) => {
    const { o, sc } = await loadOrder(conn, req, { lock: true });
    requireSide(sc, 'supplier'); mustBe(o, 'pending_supplier_confirmation');
    if (body.payment_terms) await conn.query('UPDATE orders SET payment_terms = ? WHERE id = ?', [body.payment_terms, o.id]);
    await orders.setStatus(conn, o.id, 'payment_pending', { by: req.user.id, note: 'Supplier confirmed the order' });
    await notify.toHospital(conn, o.hospital_id, { event: 'order_confirmed', title: `${o.order_number} confirmed`, body: o.created_via === 'manual_admin' ? 'Pay by bank transfer. Our team will record it.' : 'You can pay now.', entityType: 'order', entityId: o.id });
    await notify.toSupplier(conn, o.supplier_id, { event: 'order_confirmed', title: `You confirmed ${o.order_number}`, body: 'We have asked the hospital to pay. You will get a message as soon as the payment is in, and then you can dispatch.', entityType: 'order', entityId: o.id });
    await audit(conn, { actorId: req.user.id, action: 'order.confirmed', entityType: 'order', entityId: o.id, ip: req.ip });
    return { hospitalId: o.hospital_id, supplierId: o.supplier_id };
  });
  realtime.orderChanged(parties);
  res.json({ status: 'payment_pending' });
}));

router.post('/:id/reject', asyncHandler(async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(5, 'Give a reason').max(500) }).parse(req.body);
  const parties = await withTransaction(async (conn) => {
    const { o, sc } = await loadOrder(conn, req, { lock: true });
    requireSide(sc, 'supplier'); mustBe(o, 'pending_supplier_confirmation');
    await orders.cancelOrder(conn, o.id, { by: req.user.id, reason: `Declined by the supplier: ${reason}` });
    if (o.created_via === 'manual_admin') {
      await notify.toAdmins(conn, { event: 'manual_order_rejected', title: `${o.order_number} declined by supplier`, body: reason, entityType: 'order', entityId: o.id }, ['super_admin', 'support']);
    }
    await audit(conn, { actorId: req.user.id, action: 'order.rejected_by_supplier', entityType: 'order', entityId: o.id, ip: req.ip });
    return { hospitalId: o.hospital_id, supplierId: o.supplier_id };
  });
  realtime.orderChanged({ ...parties, includeReports: true });
  res.json({ status: 'cancelled' });
}));

const dispatchSchema = z.object({
  carrier_name: str(150), tracking_reference: optionalStr(150),
  supplier_invoice_number: str(60),
  supplier_invoice_url: z.preprocess((v) => (v === '' ? undefined : v), z.string().max(500).regex(/^(\/(files|uploads)\/[a-f0-9]{32}\.[a-z]+|https?:\/\/\S+)$/).optional()),
  notes: optionalStr(1000),
  dispatch_evidence_url: optionalStr(255),
});

router.post('/:id/dispatch', asyncHandler(async (req, res) => {
  const d = dispatchSchema.parse(req.body);
  const parties = await withTransaction(async (conn) => {
    const { o, sc } = await loadOrder(conn, req, { lock: true });
    requireSide(sc, 'supplier'); mustBe(o, 'paid');
    if (policy.workLocked(o)) throw new ApiError(409, 'Dispatch opens after the 24-hour cancellation window');
    if (policy.isNewPolicy(o)) await assertNoRefundHold(conn, o.id);
    const dispatchedAt = new Date();
    let creditTarget = null;
    if (o.dispatch_payout_policy || policy.isNewPolicy(o)) {
      const proof = privateName(d.dispatch_evidence_url);
      const [[file]] = proof ? await conn.query(
        "SELECT id FROM uploaded_files WHERE stored_name = ? AND uploaded_by = ? AND visibility = 'private'", [proof, req.user.id]) : [[]];
      if (!file || !d.tracking_reference) throw new ApiError(400, 'Upload dispatch evidence and enter the tracking or consignment reference');
      if (o.dispatch_payout_policy) {
        const holidays = JSON.parse(await settings.get('payout_bank_holidays', '[]'));
        if (!Array.isArray(holidays) || holidays.some((date) => typeof date !== 'string' || !validDate(date))) {
          throw new ApiError(409, 'The payout calendar needs to be checked by Hospi Bazaar support');
        }
        creditTarget = fiveWorkingDaysAfter(dispatchedAt, holidays);
      }
    }
    await attachPrivate(conn, [d.supplier_invoice_url], req.user.id);
    const [[big]] = await conn.query(`SELECT COUNT(*) AS n FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ? AND p.logistics_type = 'large_equipment'`, [o.id]);
    const type = big.n > 0 ? 'large_equipment' : 'small_parcel';
    await conn.query('UPDATE orders SET supplier_invoice_number = ?, supplier_invoice_url = ? WHERE id = ?', [d.supplier_invoice_number, d.supplier_invoice_url ?? null, o.id]);
    await conn.query(
      `INSERT INTO deliveries (order_id, delivery_type, carrier_name, tracking_reference, dispatched_at, notes, dispatch_evidence_url, bank_credit_target_on)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE carrier_name = VALUES(carrier_name), tracking_reference = VALUES(tracking_reference),
       dispatched_at = COALESCE(dispatched_at, VALUES(dispatched_at)), notes = VALUES(notes),
       dispatch_evidence_url = VALUES(dispatch_evidence_url), bank_credit_target_on = COALESCE(bank_credit_target_on, VALUES(bank_credit_target_on))`,
      [o.id, type, d.carrier_name, d.tracking_reference ?? null, dispatchedAt, d.notes ?? null, d.dispatch_evidence_url ?? null, creditTarget]
    );
    await orders.setStatus(conn, o.id, 'dispatched', { by: req.user.id, note: `Dispatched with ${d.carrier_name}` });
    if (policy.isNewPolicy(o)) {
      await inventory.markDispatched(conn, o.id);
      await wallet.creditDispatch(conn, o, req.user.id);
      await conn.query("UPDATE overdue_order_reviews SET status = 'resolved', note = 'Order dispatched' WHERE order_id = ?", [o.id]);
    }
    if (o.dispatch_payout_policy) {
      await conn.query("UPDATE supplier_payouts SET status = 'eligible', eligible_at = NOW() WHERE order_id = ? AND status = 'held'", [o.id]);
      await notify.toAdmins(conn, { event: 'dispatch_payout_due', title: `Verify dispatch for ${o.order_number}`, entityType: 'order', entityId: o.id }, ['super_admin', 'support']);
    }
    await notify.toHospital(conn, o.hospital_id, { event: 'order_dispatched', title: `${o.order_number} was dispatched`, body: `${d.carrier_name}${d.tracking_reference ? `, tracking ${d.tracking_reference}` : ''}`, entityType: 'order', entityId: o.id });
    return { hospitalId: o.hospital_id, supplierId: o.supplier_id };
  });
  realtime.orderChanged(parties);
  res.json({ status: 'dispatched' });
}));

router.post('/:id/mark-delivered', asyncHandler(async (req, res) => {
  const days = await settings.num('delivery_auto_confirm_days', 7);
  const parties = await withTransaction(async (conn) => {
    const { o, sc } = await loadOrder(conn, req, { lock: true });
    requireSide(sc, 'supplier'); mustBe(o, 'dispatched');
    await conn.query(`UPDATE deliveries SET delivered_at = NOW(), auto_confirm_at = DATE_ADD(NOW(), INTERVAL ? DAY) WHERE order_id = ?`, [days, o.id]);
    await orders.setStatus(conn, o.id, 'delivered', { by: req.user.id, note: 'Supplier marked the order delivered' });
    await notify.toHospital(conn, o.hospital_id, { event: 'order_delivered', title: `${o.order_number} was delivered`, body: `Confirm delivery, or raise a dispute. It is confirmed automatically after ${days} days.`, entityType: 'order', entityId: o.id });
    return { hospitalId: o.hospital_id, supplierId: o.supplier_id };
  });
  realtime.orderChanged(parties);
  res.json({ status: 'delivered' });
}));

router.post('/:id/mark-installed', asyncHandler(async (req, res) => {
  const days = await settings.num('delivery_auto_confirm_days', 7);
  const parties = await withTransaction(async (conn) => {
    const { o, sc } = await loadOrder(conn, req, { lock: true });
    requireSide(sc, 'supplier'); mustBe(o, 'delivered');
    const [[dl]] = await conn.query('SELECT buyer_confirmed_at FROM deliveries WHERE order_id = ?', [o.id]);
    if (!o.installation_required || !dl?.buyer_confirmed_at) throw new ApiError(409, 'Installation can be marked once the hospital confirms delivery');
    await conn.query(`UPDATE deliveries SET installed_at = NOW(), auto_confirm_at = DATE_ADD(NOW(), INTERVAL ? DAY) WHERE order_id = ?`, [days, o.id]);
    await orders.setStatus(conn, o.id, 'installed', { by: req.user.id, note: 'Supplier marked the order installed' });
    await notify.toHospital(conn, o.hospital_id, { event: 'order_installed', title: `${o.order_number} was installed`, body: 'Confirm the installation to complete the order.', entityType: 'order', entityId: o.id });
    return { hospitalId: o.hospital_id, supplierId: o.supplier_id };
  });
  realtime.orderChanged(parties);
  res.json({ status: 'installed' });
}));

// ------------------------------------------------------------------ Hospital actions

router.post('/:id/cancel', asyncHandler(async (req, res) => {
  const { reason, accepted_fee_paise: acceptedFee } = z.object({
    reason: optionalStr(500), accepted_fee_paise: z.number().int().nonnegative().optional(),
  }).parse(req.body);
  const parties = await withTransaction(async (conn) => {
    const { o, sc } = await loadOrder(conn, req, { lock: true });
    if (sc.side === 'hospital') requireRole(req, BUYER_ROLES);
    if (policy.isNewPolicy(o)) {
      if (!['supplier', 'hospital'].includes(sc.side)) throw new ApiError(403, 'Not allowed');
      if (o.status === 'cancelled') return { hospitalId: o.hospital_id, supplierId: o.supplier_id };
      const now = Date.now();
      if (!policy.canCancel(o, sc.side, now)) throw new ApiError(409, 'The order can no longer be cancelled');
      const fee = sc.side === 'supplier' ? policy.supplierCancellationFee(o, now) : 0;
      if (fee > 0 && acceptedFee !== toPaise(fee)) {
        throw new ApiError(409, 'Review and confirm the late cancellation charge', { code: 'CANCEL_FEE_CHANGED', fee_paise: toPaise(fee) });
      }
      await cancellation.cancel(conn, o, { actor: req.user.id, side: sc.side, reason: reason || `Cancelled by the ${sc.side}`, fee });
    } else {
      requireSide(sc, 'hospital');
      mustBe(o, 'pending_supplier_confirmation', 'payment_pending');
      const [[paid]] = await conn.query(`SELECT COUNT(*) AS n FROM payments WHERE order_id = ? AND status IN ('captured','partially_refunded','refunded')`, [o.id]);
      if (paid.n > 0) throw new ApiError(409, 'A payment has been received for this order. Contact support to cancel it.');
      await orders.cancelOrder(conn, o.id, { by: req.user.id, reason: reason || 'Cancelled by the hospital' });
      await audit(conn, { actorId: req.user.id, action: 'order.cancelled', entityType: 'order', entityId: o.id, ip: req.ip });
    }
    return { hospitalId: o.hospital_id, supplierId: o.supplier_id };
  });
  realtime.orderChanged({ ...parties, includeReports: true });
  res.json({ status: 'cancelled' });
}));

// Only read the gateway. A missing browser callback must never create a second charge.
// Fetch outside the transaction so webhook delivery can proceed during a slow lookup.
async function checkPayment(req) {
  const { o, sc } = await loadOrder(pool, req);
  requireSide(sc, 'hospital'); requireRole(req, BUYER_ROLES);
  if (o.status !== 'payment_pending') return { status: 'closed' };
  const [[pay]] = await pool.query(
    "SELECT * FROM payments WHERE order_id=? AND status IN ('created','failed') AND razorpay_order_id IS NOT NULL ORDER BY id DESC LIMIT 1", [o.id]);
  if (!pay || payments.isMock()) return { status: 'empty' };
  let attempts;
  try { attempts = await payments.fetchOrderPayments(pay.razorpay_order_id); }
  catch { throw new ApiError(503, 'Unable to confirm payment status. Check again later.'); }
  if (attempts.some(p => !p?.id || p.order_id !== pay.razorpay_order_id ||
      p.currency !== pay.currency || p.amount !== toPaise(pay.amount))) {
    throw new ApiError(409, 'Payment details do not match the order');
  }
  const captured = attempts.filter(p => p.status === 'captured');
  if (captured.length === 1) {
    const payload = captured[0];
    const result = await withTransaction(async conn => {
      const r = await orders.captureGatewayPayment(conn, {
        razorpayOrderId: pay.razorpay_order_id, razorpayPaymentId: payload.id, method: payload.method, payload,
      });
      if (!r.already) await audit(conn, { actorId: req.user.id, action: 'payment.captured', entityType: 'order', entityId: o.id, ip: req.ip });
      return r;
    });
    if (!result.already) realtime.orderChanged({ hospitalId: o.hospital_id, supplierId: o.supplier_id, includeReports: true });
    return { status: 'captured' };
  }
  if (attempts.some(p => p.status !== 'failed')) return { status: 'pending' };
  return { status: attempts.length ? 'failed' : 'empty' };
}

router.post('/:id/payment-status', asyncHandler(async (req, res) => {
  res.json(await checkPayment(req));
}));

// Start an online payment. Returns what the checkout needs (real Razorpay key, or mock mode).
router.post('/:id/pay', asyncHandler(async (req, res) => {
  const checked = await checkPayment(req);
  if (['pending', 'captured'].includes(checked.status)) {
    return res.status(checked.status === 'pending' ? 202 : 200).json(checked);
  }
  const out = await withTransaction(async (conn) => {
    const { o, sc } = await loadOrder(conn, req, { lock: true });
    requireSide(sc, 'hospital'); requireRole(req, BUYER_ROLES);
    mustBe(o, 'payment_pending');
    if (o.created_via === 'manual_admin') throw new ApiError(409, 'Pay this order by bank transfer. Our team will record the payment.');
    const [[paid]] = await conn.query(`SELECT COALESCE(SUM(amount), 0) AS s FROM payments WHERE order_id = ? AND status IN ('captured','partially_refunded','refunded')`, [o.id]);
    const due = (toPaise(o.total_amount) - toPaise(paid.s)) / 100;
    if (due <= 0) throw new ApiError(409, 'There is no outstanding payment');
    if (policy.isNewPolicy(o)) {
      if (o.stock_hold_until && +new Date(o.stock_hold_until) <= Date.now() && !paid.s) {
        throw new ApiError(409, 'The payment window has expired. Review your order status before continuing.');
      }
      await inventory.reserve(conn, o);
    }
    let [[pay]] = await conn.query(`SELECT * FROM payments WHERE order_id = ? AND status = 'created' ORDER BY id DESC LIMIT 1`, [o.id]);
    if (!pay || toPaise(pay.amount) !== toPaise(due)) {
      const gw = await payments.createGatewayOrder({ amount: due, receipt: o.order_number });
      const [r] = await conn.query(`INSERT INTO payments (order_id, razorpay_order_id, amount, currency) VALUES (?, ?, ?, 'INR')`, [o.id, gw.id, due]);
      [[pay]] = await conn.query('SELECT * FROM payments WHERE id = ?', [r.insertId]);
    }
    const [[h]] = await conn.query('SELECT hospital_name, contact_person_email, contact_person_mobile FROM hospitals WHERE id = ?', [o.hospital_id]);
    const cap = await settings.num('online_order_cap', 500000);
    return {
      ...payments.publicConfig(), razorpay_order_id: pay.razorpay_order_id, amount: pay.amount, amount_paise: toPaise(pay.amount),
      currency: 'INR', order_id: o.id, order_number: o.order_number,
      emi_eligible: pay.amount >= 3000 && o.total_amount <= cap,
      emi_min_amount: 3000,
      prefill: { name: h.hospital_name, email: h.contact_person_email, contact: h.contact_person_mobile },
    };
  });
  res.json(out);
}));

router.post('/:id/confirm-delivery', asyncHandler(async (req, res) => {
  const out = await withTransaction(async (conn) => {
    const { o, sc } = await loadOrder(conn, req, { lock: true });
    requireSide(sc, 'hospital'); requireRole(req, CONFIRM_ROLES); mustBe(o, 'delivered');
    if (await openDispute(conn, o.id)) throw new ApiError(409, 'There is an open dispute on this order');
    const [[dl]] = await conn.query('SELECT buyer_confirmed_at FROM deliveries WHERE order_id = ?', [o.id]);
    if (dl?.buyer_confirmed_at) throw new ApiError(409, 'Delivery is already confirmed');
    await audit(conn, { actorId: req.user.id, action: 'order.delivery_confirmed', entityType: 'order', entityId: o.id, ip: req.ip });
    return { result: await orders.confirmDelivery(conn, o.id, { by: req.user.id }), hospitalId: o.hospital_id, supplierId: o.supplier_id };
  });
  realtime.orderChanged({ hospitalId: out.hospitalId, supplierId: out.supplierId, includeReports: out.result === 'completed', includeWarranties: out.result === 'completed' });
  res.json({ result: out.result });
}));

router.post('/:id/confirm-installation', asyncHandler(async (req, res) => {
  const parties = await withTransaction(async (conn) => {
    const { o, sc } = await loadOrder(conn, req, { lock: true });
    requireSide(sc, 'hospital'); requireRole(req, CONFIRM_ROLES); mustBe(o, 'installed');
    if (await openDispute(conn, o.id)) throw new ApiError(409, 'There is an open dispute on this order');
    await audit(conn, { actorId: req.user.id, action: 'order.installation_confirmed', entityType: 'order', entityId: o.id, ip: req.ip });
    await orders.confirmInstallation(conn, o.id, { by: req.user.id });
    return { hospitalId: o.hospital_id, supplierId: o.supplier_id };
  });
  realtime.orderChanged({ ...parties, includeReports: true, includeWarranties: true });
  res.json({ status: 'completed' });
}));

router.post('/:id/dispute', asyncHandler(async (req, res) => {
  const { reason, order_item_id, specification, evidence_url } = z.object({
    reason: z.string().trim().min(10, 'Describe the problem in a few words').max(2000),
    order_item_id: z.coerce.number().int().positive().optional(),
    specification: optionalStr(500),
    evidence_url: optionalStr(255),
  }).parse(req.body);
  const out = await withTransaction(async (conn) => {
    const { o, sc } = await loadOrder(conn, req, { lock: true });
    requireSide(sc, 'hospital'); requireRole(req, CONFIRM_ROLES);
    const [[delivery]] = await conn.query('SELECT * FROM deliveries WHERE order_id = ?', [o.id]);
    if (!canRaiseDispute(o, delivery, await settings.num('quality_claim_days_after_completion', 0))) {
      throw new ApiError(409, 'This order is outside the quality claim window');
    }
    if (await openDispute(conn, o.id)) throw new ApiError(409, 'A dispute is already open for this order');
    if (o.dispatch_payout_policy || order_item_id || specification || evidence_url) {
      const [[item]] = await conn.query('SELECT id FROM order_items WHERE id = ? AND order_id = ?', [order_item_id || 0, o.id]);
      const proof = privateName(evidence_url);
      const [[file]] = proof ? await conn.query(
        "SELECT id FROM uploaded_files WHERE stored_name = ? AND uploaded_by = ? AND visibility = 'private' AND hospital_evidence_for IS NULL",
        [proof, req.user.id]) : [[]];
      if (!item || !specification || !file) throw new ApiError(400, 'Choose the purchased item, state the promised specification, and upload your evidence');
    }
    const [r] = await conn.query(
      'INSERT INTO order_disputes (order_id, raised_by, reason, quality_order_item_id, promised_specification, quality_evidence_url) VALUES (?, ?, ?, ?, ?, ?)',
      [o.id, req.user.id, reason, order_item_id || null, specification || null, evidence_url || null]);
    if (o.dispatch_payout_policy) {
      await conn.query("UPDATE supplier_payouts SET status = 'held' WHERE order_id = ? AND status = 'eligible'", [o.id]);
    }
    await conn.query('UPDATE deliveries SET auto_confirm_at = NULL WHERE order_id = ?', [o.id]);
    await notify.toAdmins(conn, { event: 'dispute_opened', title: `Dispute on ${o.order_number}`, body: reason.slice(0, 200), entityType: 'dispute', entityId: r.insertId }, ['super_admin', 'support']);
    await notify.toSupplier(conn, o.supplier_id, { event: 'dispute_opened', title: `The hospital raised a dispute on ${o.order_number}`, entityType: 'order', entityId: o.id });
    await audit(conn, { actorId: req.user.id, action: 'dispute.opened', entityType: 'dispute', entityId: r.insertId, ip: req.ip });
    return { id: r.insertId, hospitalId: o.hospital_id, supplierId: o.supplier_id };
  });
  realtime.orderChanged({ hospitalId: out.hospitalId, supplierId: out.supplierId });
  res.status(201).json({ id: out.id });
}));

module.exports = router;

'use strict';

// Admin operations beyond verification: product approval, manual orders, offline payments,
// payouts, disputes, platform settings and headline numbers. Mounted before routes/admin.js.
const crypto = require('crypto');
const express = require('express');
const { pool, withTransaction, createLockConnection } = require('../db');
const { z, str, optionalStr, pincode } = require('../utils/validation');
const { ApiError, asyncHandler } = require('../utils/errors');
const { parsePagination, pageMeta } = require('../utils/pagination');
const { audit } = require('../utils/audit');
const { normalizeSpecs } = require('../utils/specs');
const settings = require('../services/settings');
const notify = require('../services/notify');
const realtime = require('../services/realtime');
const orders = require('../services/orders');
const policy = require('../services/orderPolicy');
const inventory = require('../services/inventory');
const payments = require('../services/payments');
const { round2, toPaise } = require('../services/money');
const { assertNoRefundHold, getInstalments } = require('../services/payouts');
const { CREDITED_INSTALMENTS } = require('../services/reporting');
const { awardQuotation } = require('./rfqs');
const { authenticate, requireType, requireAdminRole } = require('../middleware/auth');
const { idParam } = require('../middleware/guards');

const router = express.Router();
router.use(authenticate, requireType('admin'));

const ops = requireAdminRole('support');
const catalog = requireAdminRole('catalog_manager');

// ------------------------------------------------------------------ Products

const PRODUCT_STATUSES = ['draft', 'pending_approval', 'approved', 'rejected', 'inactive'];
const BULK_MAX = 50;

router.get('/products', catalog, asyncHandler(async (req, res) => {
  const status = String(req.query.status || 'pending_approval');
  if (!PRODUCT_STATUSES.includes(status)) throw new ApiError(400, 'Invalid status');
  const q = String(req.query.q || '').trim().slice(0, 100);
  const { page, limit, offset } = parsePagination(req.query);
  const from = 'FROM products p JOIN suppliers s ON s.id = p.supplier_id JOIN categories c ON c.id = p.category_id LEFT JOIN brands b ON b.id = p.brand_id';
  const conds = ['p.status = ?'];
  const params = [status];
  if (q) {
    conds.push('(p.name LIKE ? OR p.model_number LIKE ? OR s.company_name LIKE ? OR c.name LIKE ? OR b.name LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  const where = `WHERE ${conds.join(' AND ')}`;
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${from} ${where}`, params);
  const [rows] = await pool.query(
    `SELECT p.id, p.name, b.name AS brand, p.model_number, p.unit_price, p.status, p.created_at, p.updated_at, p.rejection_reason,
            s.company_name, c.name AS category,
            GREATEST(0, DATEDIFF(UTC_TIMESTAMP(), p.updated_at)) AS age_days
       ${from}
      ${where} ORDER BY p.updated_at DESC, p.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);
  res.json({ products: rows, ...pageMeta(total, page, limit) });
}));

router.post('/products/bulk', catalog, asyncHandler(async (req, res) => {
  const d = z.object({
    action: z.enum(['approve', 'reject']),
    ids: z.array(z.coerce.number().int().positive()).min(1, 'Select at least one product').max(BULK_MAX, `Select up to ${BULK_MAX} products at a time`),
    reason: z.string().trim().max(500).optional(),
  }).parse(req.body);
  if (d.action === 'reject' && (!d.reason || d.reason.length < 5)) {
    throw new ApiError(400, 'Tell the suppliers what to fix (at least 5 characters)');
  }
  const ids = [...new Set(d.ids)];
  const batchId = crypto.randomUUID();
  const outcomes = [];
  const affectedSuppliers = new Set();
  let updated = 0;
  let failed = 0;

  for (const id of ids) {
    try {
      const outcome = await withTransaction(async (conn) => {
        const [[p]] = await conn.query('SELECT id, name, supplier_id, status FROM products WHERE id = ? FOR UPDATE', [id]);
        if (!p) return { id, status: 'failed', message: 'Product not found' };
        if (p.status !== 'pending_approval') {
          return { id, status: 'failed', current_status: p.status, message: `Skipped because status is ${p.status.replace(/_/g, ' ')}` };
        }
        if (d.action === 'approve') {
          await conn.query(
            `UPDATE products SET status = 'approved', approved_by = ?, approved_at = NOW(), rejection_reason = NULL WHERE id = ?`,
            [req.user.id, p.id]
          );
          await notify.toSupplier(conn, p.supplier_id, { event: 'product_approved', title: `${p.name} is now live`, entityType: 'product', entityId: p.id });
          await audit(conn, {
            actorId: req.user.id,
            action: 'product.approved',
            entityType: 'product',
            entityId: p.id,
            oldValues: { status: p.status },
            newValues: { status: 'approved', bulk: true, batch_id: batchId },
            ip: req.ip,
          });
          return { id, status: 'updated', current_status: 'approved', supplierId: p.supplier_id, message: 'Product approved' };
        }
        await conn.query(`UPDATE products SET status = 'rejected', rejection_reason = ? WHERE id = ?`, [d.reason, p.id]);
        await notify.toSupplier(conn, p.supplier_id, { event: 'product_rejected', title: `${p.name} needs changes`, body: d.reason, entityType: 'product', entityId: p.id });
        await audit(conn, {
          actorId: req.user.id,
          action: 'product.rejected',
          entityType: 'product',
          entityId: p.id,
          oldValues: { status: p.status },
          newValues: { status: 'rejected', reason: d.reason, bulk: true, batch_id: batchId },
          ip: req.ip,
        });
        return { id, status: 'updated', current_status: 'rejected', supplierId: p.supplier_id, message: 'Product sent back' };
      });
      if (outcome.status === 'updated') {
        updated += 1;
        affectedSuppliers.add(outcome.supplierId);
        const { supplierId: _sid, ...clean } = outcome;
        outcomes.push(clean);
      } else {
        failed += 1;
        outcomes.push(outcome);
      }
    } catch (err) {
      failed += 1;
      outcomes.push({ id, status: 'failed', message: err.message || 'Could not update product' });
    }
  }

  for (const supplierId of affectedSuppliers) {
    realtime.productChanged(supplierId, { includePublic: d.action === 'approve', notifySupplier: true });
  }

  res.json({
    batch_id: batchId,
    action: d.action,
    summary: { requested: ids.length, updated, failed },
    outcomes,
  });
}));

router.get('/products/:id', catalog, asyncHandler(async (req, res) => {
  const [[p]] = await pool.query(
    `SELECT p.*, s.company_name, c.name AS category FROM products p JOIN suppliers s ON s.id = p.supplier_id
       JOIN categories c ON c.id = p.category_id WHERE p.id = ?`, [idParam(req)]);
  if (!p) throw new ApiError(404, 'Product not found');
  const [images] = await pool.query('SELECT image_url FROM product_images WHERE product_id = ? ORDER BY sort_order, id', [p.id]);
  const [documents] = await pool.query('SELECT * FROM product_documents WHERE product_id = ?', [p.id]);
  res.json({ product: { ...p, specifications: normalizeSpecs(p.specifications) }, images, documents });
}));

router.post('/products/:id/approve', catalog, asyncHandler(async (req, res) => {
  const supplierId = await withTransaction(async (conn) => {
    const [[p]] = await conn.query('SELECT * FROM products WHERE id = ? FOR UPDATE', [idParam(req)]);
    if (!p) throw new ApiError(404, 'Product not found');
    if (p.status !== 'pending_approval') throw new ApiError(409, 'This product is not waiting for approval');
    await conn.query(`UPDATE products SET status = 'approved', approved_by = ?, approved_at = NOW(), rejection_reason = NULL WHERE id = ?`, [req.user.id, p.id]);
    await notify.toSupplier(conn, p.supplier_id, { event: 'product_approved', title: `${p.name} is now live`, entityType: 'product', entityId: p.id });
    await audit(conn, { actorId: req.user.id, action: 'product.approved', entityType: 'product', entityId: p.id, ip: req.ip });
    return p.supplier_id;
  });
  realtime.productChanged(supplierId, { includePublic: true, notifySupplier: true });
  res.json({ status: 'approved' });
}));

router.post('/products/:id/reject', catalog, asyncHandler(async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(5, 'Tell the supplier what to fix').max(500) }).parse(req.body);
  const supplierId = await withTransaction(async (conn) => {
    const [[p]] = await conn.query('SELECT * FROM products WHERE id = ? FOR UPDATE', [idParam(req)]);
    if (!p) throw new ApiError(404, 'Product not found');
    if (p.status !== 'pending_approval') throw new ApiError(409, 'This product is not waiting for approval');
    await conn.query(`UPDATE products SET status = 'rejected', rejection_reason = ? WHERE id = ?`, [reason, p.id]);
    await notify.toSupplier(conn, p.supplier_id, { event: 'product_rejected', title: `${p.name} needs changes`, body: reason, entityType: 'product', entityId: p.id });
    await audit(conn, { actorId: req.user.id, action: 'product.rejected', entityType: 'product', entityId: p.id, newValues: { reason }, ip: req.ip });
    return p.supplier_id;
  });
  realtime.productChanged(supplierId, { notifySupplier: true });
  res.json({ status: 'rejected' });
}));

// ------------------------------------------------------------------ Manual order requests and manual orders

router.get('/manual-requests', ops, asyncHandler(async (req, res) => {
  const status = req.query.status ? String(req.query.status) : null;
  const { page, limit, offset } = parsePagination(req.query);
  const from = 'FROM manual_order_requests m JOIN hospitals h ON h.id = m.hospital_id JOIN users u ON u.id = m.requested_by LEFT JOIN rfqs r ON r.id = m.rfq_id';
  const where = status ? 'WHERE m.status = ?' : '';
  const params = status ? [status] : [];
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${from} ${where}`, params);
  const [rows] = await pool.query(
    `SELECT m.*, h.hospital_name, u.full_name AS requested_by_name, r.rfq_number
       ${from} ${where} ORDER BY m.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]);
  res.json({ requests: rows, ...pageMeta(total, page, limit) });
}));

router.patch('/manual-requests/:id', ops, asyncHandler(async (req, res) => {
  const d = z.object({ status: z.enum(['new', 'contacted', 'closed']).optional(), admin_notes: optionalStr(4000) }).parse(req.body);
  const [[m]] = await pool.query('SELECT status FROM manual_order_requests WHERE id = ?', [idParam(req)]);
  if (!m) throw new ApiError(404, 'Request not found');
  if (m.status === 'converted') throw new ApiError(409, 'This request already became an order');
  await pool.query('UPDATE manual_order_requests SET status = COALESCE(?, status), admin_notes = COALESCE(?, admin_notes), assigned_admin_id = ? WHERE id = ?',
    [d.status ?? null, d.admin_notes ?? null, req.user.id, idParam(req)]);
  realtime.manualRequestChanged({});
  res.json({ ok: true });
}));

const manualItem = z.object({
  product_id: z.coerce.number().int().positive().optional(),
  item_name: str(250), model_number: optionalStr(100),
  quantity: z.coerce.number().int().min(1).max(100000),
  unit_price: z.coerce.number().positive().max(1e9),
  gst_rate: z.coerce.number().min(0).max(40),
  warranty_months: z.coerce.number().int().min(0).max(240).optional(),
  dispatch_days: z.coerce.number().int().min(3).max(15).optional(),
});
const manualOrderSchema = z.object({
  manual_request_id: z.coerce.number().int().positive().optional(),
  // Only needed for an order that does not come from a request.
  hospital_id: z.coerce.number().int().positive().optional(),
  supplier_id: z.coerce.number().int().positive().optional(),
  items: z.array(manualItem).min(1).optional(),
  delivery_address: optionalStr(500), delivery_city: optionalStr(100), delivery_state: optionalStr(100), delivery_pincode: z.preprocess((v) => (v === '' ? undefined : v), pincode.optional()),
  freight: z.coerce.number().min(0).default(0), installation: z.coerce.number().min(0).default(0), service: z.coerce.number().min(0).default(0),
  supplier_freight: z.record(z.string().regex(/^\d+$/), z.number().min(0).max(1e9)).optional(),
  installation_required: z.boolean().optional(),
  payment_terms: optionalStr(500),
});

/** Create an order on behalf of a hospital. Per §17, it enters pending_supplier_confirmation before payment. */
router.post('/orders', ops, asyncHandler(async (req, res) => {
  const d = manualOrderSchema.parse(req.body);
  const created = await withTransaction(async (conn) => {
    const base = { placedBy: req.user.id, createdVia: 'manual_admin', status: 'pending_supplier_confirmation' };
    let list = [];
    let request = null;
    if (d.manual_request_id) {
      [[request]] = await conn.query('SELECT * FROM manual_order_requests WHERE id = ? FOR UPDATE', [d.manual_request_id]);
      if (!request) throw new ApiError(404, 'Request not found');
      if (['converted', 'closed'].includes(request.status)) throw new ApiError(409, `This request is already ${request.status}`);
      if (request.source === 'rfq') {
        const [[rfq]] = await conn.query('SELECT * FROM rfqs WHERE id = ? FOR UPDATE', [request.rfq_id]);
        const [[q]] = await conn.query('SELECT * FROM quotations WHERE id = ? FOR UPDATE', [request.quotation_id]);
        if (!rfq || !q) throw new ApiError(409, 'The RFQ or quotation is no longer available');
        if (rfq.status === 'awarded' || rfq.status === 'cancelled') throw new ApiError(409, `This RFQ is already ${rfq.status}`);
        if (q.status !== 'submitted') throw new ApiError(409, `This quotation is already ${q.status}`);
        list.push(await awardQuotation(conn, rfq, q, { ...base, manualRequestId: request.id }));
      } else {
        const snap = typeof request.cart_snapshot === 'string' ? JSON.parse(request.cart_snapshot) : request.cart_snapshot;
        const bySupplier = new Map();
        for (const it of snap.items) {
          if (!bySupplier.has(it.supplier_id)) bySupplier.set(it.supplier_id, []);
          bySupplier.get(it.supplier_id).push(it);
        }
        if (snap.supplier_id && (bySupplier.size !== 1 || String(bySupplier.keys().next().value) !== String(snap.supplier_id))) {
          throw new ApiError(409, 'The request does not match its selected supplier');
        }
        if (bySupplier.size > 1 && [...bySupplier.keys()].some((id) => d.supplier_freight?.[id] === undefined)) {
          throw new ApiError(400, 'Enter a freight amount for every supplier in this saved request');
        }
        for (const [supplierId, items] of bySupplier) {
          list.push(await orders.createOrder(conn, {
            ...base, hospitalId: request.hospital_id, supplierId, source: 'cart', manualRequestId: request.id,
            installationRequired: snap.installation_required, delivery: snap.delivery, paymentTerms: d.payment_terms,
            freight: snap.transport_quote_id || snap.default_transport_percent != null ? snap.freight : d.supplier_freight?.[supplierId] ?? d.freight,
            defaultTransportPercent: snap.default_transport_percent,
            transportQuoteId: snap.transport_quote_id,
            installation: d.installation, service: d.service,
            items: items.map((i) => ({ product_id: i.product_id, negotiation_id: i.negotiation_id, item_name: i.name, model_number: i.model_number,
              quantity: i.quantity, unit_price: i.unit_price, gst_rate: i.gst_rate, warranty_months: i.warranty_months, dispatch_days: i.dispatch_days })),
          }));
        }
      }
      await conn.query(`UPDATE manual_order_requests SET status = 'converted', converted_order_id = ?, assigned_admin_id = ? WHERE id = ?`, [list[0].id, req.user.id, request.id]);
    } else {
      if (!d.hospital_id || !d.supplier_id || !d.items || !d.delivery_address || !d.delivery_city || !d.delivery_state || !d.delivery_pincode) {
        throw new ApiError(400, 'Choose a hospital, a supplier, the items and the delivery address');
      }
      const [[h]] = await conn.query(`SELECT id FROM hospitals WHERE id = ? AND verification_status = 'verified'`, [d.hospital_id]);
      const [[s]] = await conn.query(`SELECT s.id FROM suppliers s JOIN supplier_verification v ON v.supplier_id = s.id WHERE s.id = ? AND v.verification_status = 'verified'`, [d.supplier_id]);
      if (!h || !s) throw new ApiError(400, 'The hospital and supplier must both be verified');
      list.push(await orders.createOrder(conn, {
        ...base, hospitalId: d.hospital_id, supplierId: d.supplier_id, source: 'cart', items: d.items,
        installationRequired: Boolean(d.installation_required), paymentTerms: d.payment_terms,
        freight: d.freight, installation: d.installation, service: d.service,
        delivery: { address: d.delivery_address, city: d.delivery_city, state: d.delivery_state, pincode: d.delivery_pincode },
      }));
    }
    await audit(conn, { actorId: req.user.id, action: 'order.created_manually', entityType: 'order', entityId: list[0].id, ip: req.ip });
    return list;
  });
  try {
    const orderIds = created.map((o) => o.id);
    if (orderIds.length) {
      const [parties] = await pool.query('SELECT DISTINCT hospital_id, supplier_id, rfq_id FROM orders WHERE id IN (?)', [orderIds]);
      for (const p of parties) {
        realtime.orderChanged({ hospitalId: p.hospital_id, supplierId: p.supplier_id });
        if (p.rfq_id) realtime.rfqChanged({ hospitalId: p.hospital_id, includeAdmin: true });
      }
    }
    realtime.manualRequestChanged({});
  } catch (_) { /* best-effort live hint after commit */ }
  res.status(201).json({ orders: created });
}));

// Offline payment (bank transfer). Can be recorded in parts; the order is paid once the total is covered.
router.post('/orders/:id/payments', ops, asyncHandler(async (req, res) => {
  const d = z.object({ amount: z.coerce.number().positive().max(1e10), reference: str(100), method: z.enum(['bank_transfer', 'cheque', 'cash']).default('bank_transfer') }).parse(req.body);
  const out = await withTransaction(async (conn) => {
    const [[o]] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [idParam(req)]);
    if (!o) throw new ApiError(404, 'Order not found');
    if (policy.isNewPolicy(o)) {
      const [[earlier]] = await conn.query(
        `SELECT amount, method FROM payments WHERE order_id = ? AND razorpay_order_id LIKE 'OFFLINE-%'
           AND JSON_UNQUOTE(JSON_EXTRACT(gateway_payload,'$.reference')) = ? LIMIT 1`, [o.id, d.reference]);
      if (earlier) {
        if (toPaise(earlier.amount) !== toPaise(d.amount) || earlier.method !== d.method) {
          throw new ApiError(409, 'This reference is already recorded with a different amount or method');
        }
        const [[paidTotal]] = await conn.query(
          `SELECT COALESCE(SUM(amount), 0) AS amount FROM payments WHERE order_id = ?
             AND status IN ('captured','partially_refunded','refunded')`, [o.id]);
        return { paid: Boolean(o.fully_paid_at), balance: Math.max(0, toPaise(o.total_amount) - toPaise(paidTotal.amount)) / 100,
          hospitalId: o.hospital_id, supplierId: o.supplier_id };
      }
    }
    if (o.status === 'pending_supplier_confirmation') throw new ApiError(409, 'Payments can be recorded once the supplier confirms the order');
    if (o.status !== 'payment_pending') throw new ApiError(409, 'Payments can be recorded while the order is waiting for payment');
    const [[sum]] = await conn.query(`SELECT COALESCE(SUM(amount), 0) AS s FROM payments WHERE order_id = ? AND status = 'captured'`, [o.id]);
    const duePaise = toPaise(o.total_amount) - toPaise(sum.s);
    const due = duePaise / 100;
    if (policy.isNewPolicy(o)) await inventory.reserve(conn, o);
    if (toPaise(d.amount) > duePaise) throw new ApiError(400, `The amount is more than the balance of ₹${due.toLocaleString('en-IN')}`);
    await conn.query(
      `INSERT INTO payments (order_id, razorpay_order_id, amount, method, status, captured_at, gateway_payload)
       VALUES (?, ?, ?, ?, 'captured', NOW(), ?)`,
      [o.id, `OFFLINE-${o.id}-${crypto.randomUUID().slice(0, 12)}`, d.amount, d.method, JSON.stringify({ reference: d.reference, recorded_by: req.user.id })]
    );
    const paid = await orders.settleIfPaid(conn, o.id, req.user.id);
    await audit(conn, { actorId: req.user.id, action: 'payment.recorded_offline', entityType: 'order', entityId: o.id, newValues: { amount: d.amount, reference: d.reference }, ip: req.ip });
    return { paid, balance: (duePaise - toPaise(d.amount)) / 100, hospitalId: o.hospital_id, supplierId: o.supplier_id };
  });
  realtime.orderChanged({ hospitalId: out.hospitalId, supplierId: out.supplierId, includeReports: out.paid });
  res.status(201).json({ paid: out.paid, balance: out.balance });
}));

// ------------------------------------------------------------------ Payouts

router.get('/payouts', ops, asyncHandler(async (req, res) => {
  const status = req.query.status ? String(req.query.status) : null;
  const { page, limit, offset } = parsePagination(req.query);
  const where = status ? 'WHERE o.order_policy_version = 1 AND sp.status = ?' : 'WHERE o.order_policy_version = 1';
  const params = status ? [status] : [];
  const [[{ total }]] = await pool.query(
    `SELECT COUNT(*) AS total FROM supplier_payouts sp JOIN orders o ON o.id = sp.order_id JOIN suppliers s ON s.id = sp.supplier_id ${where}`,
    params
  );
  const [rows] = await pool.query(
    `SELECT sp.*, o.order_number, o.dispatch_payout_policy, s.company_name, ba.account_holder_name, ba.account_number, ba.ifsc,
            d.dispatched_at, d.dispatch_verified_at, d.dispatch_evidence_url, DATE_FORMAT(d.bank_credit_target_on, '%Y-%m-%d') AS bank_credit_target_on,
            EXISTS(SELECT 1 FROM order_disputes od WHERE od.order_id = o.id AND od.status = 'open') AS claim_open
       FROM supplier_payouts sp JOIN orders o ON o.id = sp.order_id JOIN suppliers s ON s.id = sp.supplier_id
       LEFT JOIN deliveries d ON d.order_id = o.id
       LEFT JOIN supplier_bank_accounts ba ON ba.supplier_id = s.id AND ba.is_primary = 1
      ${where} ORDER BY sp.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);
  const instalments = await getInstalments(pool, rows.filter((row) => row.dispatch_payout_policy).map((row) => row.id));
  res.json({
    payouts: rows.map((row) => ({ ...row, instalments: instalments.filter((line) => line.payout_id === row.id) })),
    ...pageMeta(total, page, limit),
  });
}));

router.post('/payouts/:id/release', ops, asyncHandler(async (req, res) => {
  const { bank_reference } = z.object({ bank_reference: str(100) }).parse(req.body);
  const parties = await withTransaction(async (conn) => {
    const [[p]] = await conn.query('SELECT * FROM supplier_payouts WHERE id = ? FOR UPDATE', [idParam(req)]);
    if (!p) throw new ApiError(404, 'Payout not found');
    if (p.status !== 'eligible') throw new ApiError(409, p.status === 'released' ? 'Already released' : 'This payout is not ready to release');
    const [[ord]] = await conn.query('SELECT status, dispatch_payout_policy, order_policy_version FROM orders WHERE id = ? FOR UPDATE', [p.order_id]);
    if (ord?.dispatch_payout_policy) throw new ApiError(409, 'Record each bank instalment separately');
    if (ord && policy.isNewPolicy(ord)) throw new ApiError(409, 'This order settles through the supplier wallet');
    if (!ord || ord.status !== 'completed') throw new ApiError(409, 'Only payouts for completed orders can be released');
    const [[open]] = await conn.query(`SELECT COUNT(*) AS n FROM order_disputes WHERE order_id = ? AND status = 'open'`, [p.order_id]);
    if (open.n) throw new ApiError(409, 'There is an open dispute on this order');
    const [[pendingRef]] = await conn.query(
      `SELECT COUNT(*) AS n FROM refunds r JOIN payments pay ON pay.id = r.payment_id WHERE pay.order_id = ? AND r.status IN ('requested','processed')`,
      [p.order_id]
    );
    if (pendingRef.n) throw new ApiError(409, 'This order has a pending or processed refund');
    await conn.query(`UPDATE supplier_payouts SET status = 'released', released_at = NOW(), bank_reference = ? WHERE id = ?`, [bank_reference, p.id]);
    await notify.toSupplier(conn, p.supplier_id, { event: 'payout_released', title: `Payout of ₹${p.net_amount.toLocaleString('en-IN')} released`, body: `Bank reference ${bank_reference}`, entityType: 'order', entityId: p.order_id });
    await audit(conn, { actorId: req.user.id, action: 'payout.released', entityType: 'payout', entityId: p.id, newValues: { bank_reference }, ip: req.ip });
    return { supplierId: p.supplier_id };
  });
  realtime.orderChanged({ supplierId: parties.supplierId, includeReports: true });
  res.json({ status: 'released' });
}));

router.post('/payouts/:id/verify-dispatch', ops, asyncHandler(async (req, res) => {
  const { note } = z.object({ note: str(1000) }).parse(req.body);
  const party = await withTransaction(async (conn) => {
    const [[payout]] = await conn.query('SELECT order_id, supplier_id FROM supplier_payouts WHERE id = ?', [idParam(req)]);
    if (!payout) throw new ApiError(404, 'Payout not found');
    const [[order]] = await conn.query('SELECT dispatch_payout_policy, status, hospital_id FROM orders WHERE id = ? FOR UPDATE', [payout.order_id]);
    const [[delivery]] = await conn.query('SELECT * FROM deliveries WHERE order_id = ? FOR UPDATE', [payout.order_id]);
    if (!order.dispatch_payout_policy || order.status === 'cancelled' || !delivery?.dispatched_at || !delivery.dispatch_evidence_url) {
      throw new ApiError(409, 'Dispatch proof is unavailable');
    }
    if (!delivery.dispatch_verified_at) {
      await conn.query('UPDATE deliveries SET dispatch_verified_at = NOW(), dispatch_verified_by = ? WHERE order_id = ?', [req.user.id, payout.order_id]);
      await audit(conn, { actorId: req.user.id, action: 'dispatch.verified', entityType: 'order', entityId: payout.order_id, newValues: { note }, ip: req.ip });
    }
    return { supplierId: payout.supplier_id, hospitalId: order.hospital_id };
  });
  realtime.orderChanged(party);
  res.json({ verified: true });
}));

router.post('/payouts/:id/instalments/:number/record', ops, asyncHandler(async (req, res) => {
  const number = idParam(req, 'number');
  if (![1, 2].includes(number)) throw new ApiError(400, 'Choose the first or second instalment');
  const { bank_reference, credited } = z.object({ bank_reference: str(100), credited: z.boolean().default(false) }).parse(req.body);
  const party = await withTransaction(async (conn) => {
    const [[payout]] = await conn.query('SELECT order_id, supplier_id FROM supplier_payouts WHERE id = ?', [idParam(req)]);
    if (!payout) throw new ApiError(404, 'Payout not found');
    const [[order]] = await conn.query('SELECT status, hospital_id, dispatch_payout_policy FROM orders WHERE id = ? FOR UPDATE', [payout.order_id]);
    const [[delivery]] = await conn.query('SELECT dispatched_at, dispatch_verified_at FROM deliveries WHERE order_id = ?', [payout.order_id]);
    const [[line]] = await conn.query('SELECT * FROM payout_instalments WHERE payout_id = ? AND instalment_no = ? FOR UPDATE', [idParam(req), number]);
    if (!order.dispatch_payout_policy || !line || !delivery?.dispatched_at || (number === 2 && !delivery.dispatch_verified_at)) {
      throw new ApiError(409, 'This instalment has not reached its dispatch milestone');
    }
    const party = { supplierId: payout.supplier_id, hospitalId: order.hospital_id, includeReports: true };
    if (line.bank_reference && line.bank_reference !== bank_reference) throw new ApiError(409, 'This instalment already has a different bank reference');
    if (line.credited_at || (line.submitted_at && !credited)) return party;
    if (!line.submitted_at) {
      if (order.status === 'cancelled') throw new ApiError(409, 'The order is cancelled');
      await assertNoRefundHold(conn, payout.order_id);
      const [[other]] = await conn.query('SELECT id FROM payout_instalments WHERE bank_reference = ?', [bank_reference]);
      if (other) throw new ApiError(409, 'That bank reference was already recorded');
    }
    try {
      await conn.query(
        'UPDATE payout_instalments SET bank_reference = ?, submitted_at = COALESCE(submitted_at, NOW()), credited_at = IF(?, NOW(), credited_at) WHERE id = ?',
        [bank_reference, credited, line.id]);
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') throw new ApiError(409, 'That bank reference was already recorded');
      throw error;
    }
    await audit(conn, { actorId: req.user.id, action: credited ? 'payout.instalment_credited' : 'payout.instalment_submitted',
      entityType: 'payout', entityId: idParam(req), newValues: { bank_reference, number, amount_paise: line.amount_paise }, ip: req.ip });
    if (credited) {
      const [[balance]] = await conn.query('SELECT COUNT(*) AS pending FROM payout_instalments WHERE payout_id = ? AND credited_at IS NULL', [idParam(req)]);
      if (!balance.pending) await conn.query(
        "UPDATE supplier_payouts SET status = 'released', released_at = NOW() WHERE id = ? AND status <> 'reversed'", [idParam(req)]);
      await notify.toSupplier(conn, payout.supplier_id, { event: 'payout_credited', title: `Payout instalment ${number} recorded as credited`, entityType: 'order', entityId: payout.order_id });
    }
    return party;
  });
  realtime.orderChanged(party);
  res.json({ recorded: true });
}));

// ------------------------------------------------------------------ Disputes

async function withDisputeLock(disputeId, fn) {
  const lockName = `hb_dispute_${disputeId}`;
  const conn = await createLockConnection();
  try {
    const [[row]] = await conn.query('SELECT GET_LOCK(?, 0) AS got', [lockName]);
    if (!row || Number(row.got) !== 1) {
      throw new ApiError(409, 'Another refund or resolution action is in progress for this dispute. Wait a moment and try again.');
    }
    return await fn();
  } finally {
    try { await conn.query('SELECT RELEASE_LOCK(?)', [lockName]); } catch (_) { /* ignore */ }
    try { await conn.end(); } catch (_) { /* ignore */ }
  }
}

function matchGatewayRefund(items, t) {
  if (!Array.isArray(items)) return null;
  const receipt = `rfnd_${t.refundId}`;
  return items.find((item) => (
    (t.idempotencyKey && item?.notes?.idempotency_key === t.idempotencyKey)
    || (item?.notes?.local_refund_id && String(item.notes.local_refund_id) === String(t.refundId))
    || (item?.receipt && item.receipt === receipt)
  )) || null;
}

// Import refunds made outside the app or missed during webhook downtime.
// Do not hold database transactions open while waiting for Razorpay.
async function syncGatewayRefunds(disputeId) {
  const [pays] = await pool.query(
    `SELECT p.* FROM payments p JOIN order_disputes d ON d.order_id=p.order_id
      WHERE d.id=? AND d.status='open' AND p.status IN ('captured','partially_refunded')`, [disputeId]);
  for (const pay of pays) {
    if (orders.isOfflinePayment(pay)) continue;
    let list;
    try {
      list = await payments.fetchPaymentRefunds(pay.razorpay_payment_id);
    } catch {
      throw new ApiError(502, 'Could not verify prior refunds with Razorpay. Check refund status before retrying.');
    }
    if (!Array.isArray(list?.items)) throw new ApiError(502, 'Razorpay refund history was unavailable');
    for (const entity of list.items) {
      if (entity.payment_id !== pay.razorpay_payment_id || !entity.id) {
        throw new ApiError(502, 'Razorpay returned an unmatched refund');
      }
      await withTransaction(conn => orders.recordRefundWebhook(conn, {
        event: 'refund.' + entity.status, refundEntity: entity,
      }));
    }
  }
  if (!pays.length) return false;
  const [[current]] = await pool.query('SELECT status FROM order_disputes WHERE id=?', [disputeId]);
  return current.status === 'resolved_refund';
}

async function runDisputeRefundWorkflow({ disputeId, adminUserId, note = null, ip = null, reconcileOnly = false, qualityReviewed = false, recoveryNote = null }) {
  return withDisputeLock(disputeId, async () => {
    if (!payments.isMock() && await syncGatewayRefunds(disputeId)) {
      return { httpStatus: 200, body: { ok: true, status: 'resolved_refund', pending: false } };
    }
    const prep = await withTransaction(async (conn) => {
      const [[dis]] = await conn.query('SELECT * FROM order_disputes WHERE id = ? FOR UPDATE', [disputeId]);
      if (!dis) throw new ApiError(404, 'Dispute not found');
      if (dis.status !== 'open') throw new ApiError(409, 'This dispute is already resolved');
      const [[o]] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [dis.order_id]);
      if (o.dispatch_payout_policy && !reconcileOnly) {
        if (!dis.quality_order_item_id || !qualityReviewed) throw new ApiError(400, 'Confirm the documented specification mismatch after reviewing the evidence and order communications');
        const [[sent]] = await conn.query(
          'SELECT COUNT(*) AS n FROM payout_instalments i JOIN supplier_payouts sp ON sp.id = i.payout_id WHERE sp.order_id = ? AND i.submitted_at IS NOT NULL', [o.id]);
        if (sent.n && !recoveryNote) throw new ApiError(409, 'Record how the supplier transfer will be recovered or covered before approving the refund');
        if (sent.n) await audit(conn, {
          actorId: adminUserId, action: 'quality_refund.recovery_decision', entityType: 'dispute', entityId: dis.id,
          newValues: { note: recoveryNote }, ip,
        });
      }
      if (!reconcileOnly && note) {
        await conn.query('UPDATE order_disputes SET resolution_note = ? WHERE id = ?', [note, dis.id]);
      }
      await conn.query(`UPDATE supplier_payouts SET status = 'held' WHERE order_id = ? AND status = 'eligible'`, [o.id]);

      const [pays] = await conn.query(`SELECT * FROM payments WHERE order_id = ? AND status IN ('captured','partially_refunded','refunded') ORDER BY id FOR UPDATE`, [o.id]);
      if (pays.length === 0) {
        throw new ApiError(409, 'No refundable captured payment was found for this order. Close the dispute or record a manual adjustment instead.');
      }

      const tasks = [];
      for (const p of pays) {
        const { rows, remaining } = await orders.refundBalance(conn, p);
        if (!remaining) continue;
        const pending = rows.find(r => r.status === 'requested');
        const existing = pending || (rows[0]?.status === 'failed' && !rows[0].razorpay_refund_id
          && toPaise(rows[0].amount) === toPaise(remaining) ? rows[0] : null);

        if (orders.isOfflinePayment(p)) {
          if (reconcileOnly) continue;
          let refundId = existing?.id;
          if (!refundId) {
            const [ins] = await conn.query(
              `INSERT INTO refunds (payment_id, dispute_id, refund_channel, razorpay_refund_id, amount, reason, status, requested_by)
               VALUES (?, ?, 'offline', NULL, ?, ?, 'requested', ?)`,
              [p.id, dis.id, remaining, (note || dis.resolution_note || 'Offline refund recorded').slice(0, 500), adminUserId]
            );
            refundId = ins.insertId;
          }
          await orders.applyRefundOutcome(conn, refundId, {
            status: 'processed',
            gatewayStatus: 'offline_recorded',
            refundChannel: 'offline',
          });
          continue;
        }

        if (existing?.status === 'requested') {
          let key = existing.idempotency_key;
          if (!key) {
            key = crypto.randomUUID();
            await conn.query('UPDATE refunds SET idempotency_key = ? WHERE id = ?', [key, existing.id]);
          }
          tasks.push({
            mode: 'reconcile',
            refundId: existing.id,
            paymentId: p.id,
            razorpayPaymentId: p.razorpay_payment_id,
            razorpayRefundId: existing.razorpay_refund_id,
            idempotencyKey: key,
            gatewayStatus: existing.gateway_status,
            amount: existing.amount,
          });
          continue;
        }

        if (reconcileOnly) continue;
        const freshKey = crypto.randomUUID();
        let refundId;
        if (existing && existing.status === 'failed') {
          refundId = existing.id;
          await conn.query(
            `UPDATE refunds
                SET dispute_id = ?, refund_channel = 'razorpay', razorpay_refund_id = NULL, idempotency_key = ?,
                    reason = ?, status = 'requested', gateway_status = NULL, failure_reason = NULL, requested_by = ?
              WHERE id = ?`,
            [dis.id, freshKey, (note || dis.resolution_note || 'Refund requested').slice(0, 500), adminUserId, refundId]
          );
        } else {
          const [ins] = await conn.query(
            `INSERT INTO refunds (payment_id, dispute_id, refund_channel, idempotency_key, amount, reason, status, requested_by)
             VALUES (?, ?, 'razorpay', ?, ?, ?, 'requested', ?)`,
            [p.id, dis.id, freshKey, remaining, (note || dis.resolution_note || 'Refund requested').slice(0, 500), adminUserId]
          );
          refundId = ins.insertId;
        }
        tasks.push({
          mode: 'create',
          refundId,
          paymentId: p.id,
          razorpayPaymentId: p.razorpay_payment_id,
          razorpayRefundId: null,
          idempotencyKey: freshKey,
          gatewayStatus: null,
          amount: remaining,
        });
      }
      return { disId: dis.id, orderId: o.id, effectiveNote: note || dis.resolution_note || 'Refund requested', tasks };
    });

    const failures = [];
    const ambiguous = [];

    for (const t of prep.tasks) {
      let shouldCreate = t.mode === 'create';
      let currentKey = t.idempotencyKey;

      if (t.mode === 'reconcile') {
        try {
          let gw = null;
          if (t.razorpayRefundId) {
            gw = await payments.fetchRefund(t.razorpayRefundId);
          } else {
            const list = await payments.fetchPaymentRefunds(t.razorpayPaymentId);
            gw = matchGatewayRefund(list?.items, t);
          }
          if (gw?.id) {
            const st = orders.normalizeGatewayRefundStatus(gw.status);
            await withTransaction((conn) => orders.applyRefundOutcome(conn, t.refundId, {
              razorpayRefundId: gw.id,
              status: st,
              gatewayStatus: gw.status || st,
              failureReason: st === 'failed' ? (gw.error_description || 'Refund failed at gateway') : null,
              payload: gw,
              refundChannel: 'razorpay',
            }));
            if (st !== 'failed' || reconcileOnly) {
              if (st === 'failed') failures.push({ payment_id: t.paymentId, refund_id: t.refundId, error: gw.error_description || 'Refund failed at gateway' });
              continue;
            }
            // Confirmed failed on gateway: preserve the failed row for audit and insert a new row with a fresh idempotency key.
            currentKey = crypto.randomUUID();
            const [insRetry] = await pool.query(
              `INSERT INTO refunds (payment_id, dispute_id, refund_channel, idempotency_key, amount, reason, status, requested_by)
               VALUES (?, ?, 'razorpay', ?, ?, ?, 'requested', ?)`,
              [t.paymentId, prep.disId, currentKey, t.amount, String(prep.effectiveNote || 'Retry after failed refund').slice(0, 500), adminUserId]
            );
            t.refundId = insRetry.insertId;
            shouldCreate = true;
          } else if (reconcileOnly) {
            continue;
          } else if (t.razorpayRefundId) {
            // Known refund ID still pending without webhook update: do not issue a second refund.
            continue;
          } else {
            // Prior request left no refund record at Razorpay; retry safely using the preserved idempotency key.
            shouldCreate = true;
          }
        } catch (recErr) {
          const msg = `Reconciliation check incomplete: ${recErr?.message || 'Gateway error'}`.slice(0, 500);
          await withTransaction((conn) => orders.applyRefundOutcome(conn, t.refundId, {
            status: 'requested',
            gatewayStatus: 'ambiguous',
            failureReason: msg,
          }));
          ambiguous.push({ payment_id: t.paymentId, refund_id: t.refundId, error: msg });
          continue;
        }
      }

      if (!shouldCreate) continue;
      try {
        const r = await payments.refundPayment({
          razorpayPaymentId: t.razorpayPaymentId,
          amount: t.amount,
          idempotencyKey: currentKey,
          receipt: `rfnd_${t.refundId}`,
          notes: { local_refund_id: String(t.refundId), idempotency_key: currentKey },
        });
        const st = orders.normalizeGatewayRefundStatus(r.status);
        await withTransaction((conn) => orders.applyRefundOutcome(conn, t.refundId, {
          razorpayRefundId: r.id || null,
          status: st,
          gatewayStatus: r.status || (st === 'processed' ? 'processed' : 'pending'),
          failureReason: st === 'failed' ? (r.error_description || 'Refund failed') : null,
          payload: r,
          refundChannel: 'razorpay',
        }));
        if (st === 'failed') {
          failures.push({ payment_id: t.paymentId, refund_id: t.refundId, error: r.error_description || 'Refund failed' });
        }
      } catch (err) {
        const msg = err?.httpStatus === 400 && err.message === 'invalid request sent'
          ? 'Razorpay rejected the refund. Check the available refund balance and payment status in the Razorpay Dashboard before retrying.'
          : String(err?.message || 'Refund gateway error').slice(0, 500);
        if (err?.ambiguous) {
          await withTransaction((conn) => orders.applyRefundOutcome(conn, t.refundId, {
            status: 'requested',
            gatewayStatus: 'ambiguous',
            failureReason: `Unconfirmed gateway response (reconcile before retry): ${msg}`,
          }));
          ambiguous.push({ payment_id: t.paymentId, refund_id: t.refundId, error: msg });
        } else {
          await withTransaction((conn) => orders.applyRefundOutcome(conn, t.refundId, {
            status: 'failed',
            gatewayStatus: 'rejected',
            failureReason: msg,
          }));
          failures.push({ payment_id: t.paymentId, refund_id: t.refundId, error: msg });
        }
      }
    }

    const rec = await withTransaction((conn) => orders.reconcileDisputeRefundState(conn, prep.disId, {
      by: adminUserId,
      note: prep.effectiveNote,
      ip,
    }));

    if (failures.length || ambiguous.length) {
      await audit(pool, {
        actorId: adminUserId,
        action: 'dispute.refund_incomplete',
        entityType: 'dispute',
        entityId: prep.disId,
        newValues: { failures, ambiguous, pendingCount: rec.pendingCount },
        ip,
      });
      throw new ApiError(502, ambiguous.length && !failures.length
        ? 'Refund confirmation timed out at the gateway. Check/reconcile status before retrying.'
        : 'One or more payment refunds failed at the gateway. Retry refund resolution to recover remaining payments.', {
        code: ambiguous.length && !failures.length ? 'REFUND_UNCONFIRMED_TIMEOUT' : 'REFUND_PARTIAL_OR_FAILED',
        failures,
        ambiguous,
        pending_count: rec.pendingCount,
        dispute_status: rec.status,
      });
    }

    if (!rec.finalized) {
      await audit(pool, {
        actorId: adminUserId,
        action: 'dispute.refund_pending',
        entityType: 'dispute',
        entityId: prep.disId,
        newValues: { pendingCount: rec.pendingCount, failedCount: rec.failedCount },
        ip,
      });
      return {
        httpStatus: 202,
        body: {
          ok: true,
          status: 'refund_pending',
          pending: true,
          pending_count: rec.pendingCount,
          failed_count: rec.failedCount,
          dispute_status: rec.status,
        },
      };
    }

    return { httpStatus: 200, body: { ok: true, status: 'resolved_refund', pending: false } };
  });
}

router.get('/disputes', ops, asyncHandler(async (req, res) => {
  const status = req.query.status ? String(req.query.status) : 'open';
  const { page, limit, offset } = parsePagination(req.query);
  const from = 'FROM order_disputes d JOIN orders o ON o.id = d.order_id JOIN hospitals h ON h.id = o.hospital_id JOIN suppliers s ON s.id = o.supplier_id';
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${from} WHERE d.status = ?`, [status]);
  const [rows] = await pool.query(
    `SELECT d.*, o.order_number, o.total_amount, o.dispatch_payout_policy, o.status AS order_status, h.hospital_name, s.company_name
       ${from}
      WHERE d.status = ? ORDER BY d.id DESC LIMIT ? OFFSET ?`, [status, limit, offset]);
  if (rows.length) {
    const orderIds = rows.map((r) => r.order_id);
    const [refRows] = await pool.query(
      `SELECT r.id, r.payment_id, p.order_id, r.refund_channel, r.razorpay_refund_id, r.amount, r.status, r.gateway_status, r.failure_reason, r.created_at, r.processed_at
         FROM refunds r JOIN payments p ON p.id = r.payment_id
        WHERE p.order_id IN (?) ORDER BY r.id`,
      [orderIds]
    );
    const byOrder = new Map();
    for (const rf of refRows) {
      if (!byOrder.has(rf.order_id)) byOrder.set(rf.order_id, []);
      byOrder.get(rf.order_id).push(rf);
    }
    for (const row of rows) row.refunds = byOrder.get(row.order_id) || [];
  }
  res.json({ disputes: rows, ...pageMeta(total, page, limit) });
}));

router.get('/disputes/:id/evidence', ops, asyncHandler(async (req, res) => {
  const [[dispute]] = await pool.query(
    `SELECT d.*, o.transport_quote_id, o.quotation_id, o.rfq_id, oi.item_name, oi.purchased_specifications
     FROM order_disputes d JOIN orders o ON o.id = d.order_id
     LEFT JOIN order_items oi ON oi.id = d.quality_order_item_id WHERE d.id = ?`, [idParam(req)]);
  if (!dispute) throw new ApiError(404, 'Dispute not found');
  const [negotiation] = await pool.query(
    `SELECT m.message_id AS id, m.sender, m.offer_amount, m.note AS body, m.sent_at AS created_at FROM negotiation_messages m
     WHERE m.negotiation_id IN (SELECT negotiation_id FROM order_items WHERE order_id = ?)
     ORDER BY m.message_id`, [dispute.order_id]);
  const [transport] = dispute.transport_quote_id ? await pool.query(
    `SELECT m.id, u.full_name AS sender, m.body, m.created_at FROM transport_messages m JOIN users u ON u.id = m.author_id
     WHERE m.thread_id = (SELECT thread_id FROM transport_quotes WHERE id = ?) ORDER BY m.id`, [dispute.transport_quote_id]) : [[]];
  const [[quotation]] = dispute.quotation_id ? await pool.query(
    'SELECT freight_charge, installation_charge, service_charge, service_terms, delivery_days FROM quotations WHERE id = ?', [dispute.quotation_id]) : [[]];
  const [[rfq]] = dispute.rfq_id ? await pool.query('SELECT * FROM rfqs WHERE id = ?', [dispute.rfq_id]) : [[]];
  await audit(pool, { actorId: req.user.id, action: 'dispute.evidence_viewed', entityType: 'dispute', entityId: dispute.id, ip: req.ip });
  res.json({ dispute, negotiation, transport, quotation, rfq });
}));

async function emitDisputeOrderChanged(disputeId) {
  try {
    const [[row]] = await pool.query('SELECT o.hospital_id, o.supplier_id FROM order_disputes d JOIN orders o ON o.id = d.order_id WHERE d.id = ?', [disputeId]);
    if (row) realtime.orderChanged({ hospitalId: row.hospital_id, supplierId: row.supplier_id, includeReports: true });
  } catch (_) { /* best-effort live hint after commit */ }
}

router.post('/disputes/:id/reconcile-refunds', ops, asyncHandler(async (req, res) => {
  const disputeId = idParam(req);
  try {
    const out = await runDisputeRefundWorkflow({
      disputeId,
      adminUserId: req.user.id,
      ip: req.ip,
      reconcileOnly: true,
    });
    res.status(out.httpStatus).json(out.body);
  } finally {
    await emitDisputeOrderChanged(disputeId);
  }
}));

router.post('/disputes/:id/resolve', ops, asyncHandler(async (req, res) => {
  const d = z.object({ resolution: z.enum(['release', 'refund', 'close']), note: z.string().trim().min(5, 'Add a short note').max(2000),
    quality_reviewed: z.boolean().default(false), recovery_note: optionalStr(1000) }).parse(req.body);
  const disputeId = idParam(req);
  const days = await settings.num('delivery_auto_confirm_days', 7);

  if (d.resolution !== 'refund') {
    const parties = await withDisputeLock(disputeId, () => withTransaction(async (conn) => {
      const [[dis]] = await conn.query('SELECT * FROM order_disputes WHERE id = ? FOR UPDATE', [disputeId]);
      if (!dis) throw new ApiError(404, 'Dispute not found');
      if (dis.status !== 'open') throw new ApiError(409, 'This dispute is already resolved');
      const [[o]] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [dis.order_id]);
      const [[refInFlight]] = await conn.query(
        `SELECT COUNT(*) AS n FROM refunds r JOIN payments p ON p.id = r.payment_id WHERE p.order_id = ? AND r.status IN ('requested','processed')`,
        [o.id]
      );
      if (refInFlight.n) throw new ApiError(409, 'A refund is active or already processed for this order');

      const next = { release: 'resolved_release', close: 'closed' }[d.resolution];
      await conn.query('UPDATE order_disputes SET status = ?, resolution_note = ?, resolved_by = ?, resolved_at = NOW() WHERE id = ?', [next, d.note, req.user.id, dis.id]);

      if (o.dispatch_payout_policy) {
        await conn.query(
          `UPDATE supplier_payouts sp JOIN deliveries dl ON dl.order_id = sp.order_id
           SET sp.status = 'eligible' WHERE sp.order_id = ? AND sp.status = 'held' AND dl.dispatched_at IS NOT NULL`, [o.id]);
      }
      if (d.resolution === 'release' && !o.dispatch_payout_policy) {
        if (!['dispatched', 'delivered', 'installed'].includes(o.status)) {
          throw new ApiError(409, `Cannot release this dispute while the order is ${o.status.replace(/_/g, ' ')}`);
        }
        await conn.query('UPDATE deliveries SET buyer_confirmed_at = COALESCE(buyer_confirmed_at, NOW()), installation_confirmed_at = IF(?, COALESCE(installation_confirmed_at, NOW()), installation_confirmed_at), auto_confirm_at = NULL WHERE order_id = ?', [o.installation_required, o.id]);
        await orders.completeOrder(conn, o.id, { by: req.user.id, note: 'Dispute resolved in favour of the supplier' });
      } else {
        // Nothing to change on the order. Delivered goods go back on the auto-confirm clock.
        if (['delivered', 'installed'].includes(o.status)) {
          await conn.query('UPDATE deliveries SET auto_confirm_at = DATE_ADD(NOW(), INTERVAL ? DAY) WHERE order_id = ? AND (buyer_confirmed_at IS NULL OR installed_at IS NOT NULL) AND installation_confirmed_at IS NULL', [days, o.id]);
        }
      }
      const text = d.resolution === 'release' && !o.dispatch_payout_policy ? 'The dispute was resolved and the order is complete' : 'The dispute was closed';
      await notify.toHospital(conn, o.hospital_id, { event: 'dispute_resolved', title: `${o.order_number}: ${text}`, body: d.note, entityType: 'order', entityId: o.id });
      await notify.toSupplier(conn, o.supplier_id, { event: 'dispute_resolved', title: `${o.order_number}: ${text}`, body: d.note, entityType: 'order', entityId: o.id });
      await audit(conn, { actorId: req.user.id, action: `dispute.${next}`, entityType: 'dispute', entityId: dis.id, ip: req.ip });
      return { hospitalId: o.hospital_id, supplierId: o.supplier_id };
    }));
    realtime.orderChanged({ hospitalId: parties.hospitalId, supplierId: parties.supplierId, includeReports: d.resolution === 'release', includeWarranties: d.resolution === 'release' });
    return res.json({ ok: true });
  }

  try {
    const out = await runDisputeRefundWorkflow({
      disputeId,
      adminUserId: req.user.id,
      note: d.note,
      ip: req.ip,
      reconcileOnly: false,
      qualityReviewed: d.quality_reviewed,
      recoveryNote: d.recovery_note,
    });
    res.status(out.httpStatus).json(out.body);
  } finally {
    await emitDisputeOrderChanged(disputeId);
  }
}));

// ------------------------------------------------------------------ Directory lookups for manual orders

router.get('/lookup/hospitals', ops, asyncHandler(async (_req, res) => {
  const [rows] = await pool.query(`SELECT id, hospital_name, city, state FROM hospitals WHERE verification_status = 'verified' ORDER BY hospital_name LIMIT 500`);
  res.json({ hospitals: rows });
}));
router.get('/lookup/suppliers', ops, asyncHandler(async (_req, res) => {
  const [rows] = await pool.query(
    `SELECT s.id, s.company_name, s.city, s.state FROM suppliers s JOIN supplier_verification v ON v.supplier_id = s.id WHERE v.verification_status = 'verified' ORDER BY s.company_name LIMIT 500`);
  res.json({ suppliers: rows });
}));

// ------------------------------------------------------------------ Stats and settings

router.get('/stats', asyncHandler(async (req, res) => {
  const role = req.user.adminRole;
  const can = (...roles) => role === 'super_admin' || roles.includes(role);
  const q = async (sql) => (await pool.query(sql))[0][0];
  const out = {};
  const jobs = [];

  jobs.push(q(`SELECT COUNT(*) AS n FROM orders WHERE status NOT IN ('completed','cancelled')`).then((r) => { out.orders_in_progress = r.n; }));
  if (can('verifier', 'support')) {
    jobs.push(q(`SELECT COUNT(*) AS n FROM supplier_verification WHERE verification_status IN ('pending','under_verification')`).then((r) => { out.suppliers_pending = r.n; }));
    jobs.push(q(`SELECT COUNT(*) AS n FROM hospitals WHERE verification_status = 'under_review'`).then((r) => { out.hospitals_pending = r.n; }));
  }
  if (can('catalog_manager')) {
    jobs.push(q(`SELECT COUNT(*) AS n FROM products WHERE status = 'pending_approval'`).then((r) => { out.products_pending = r.n; }));
  }
  if (can('support')) {
    jobs.push(q(`SELECT COUNT(*) AS n FROM manual_order_requests WHERE status IN ('new','contacted')`).then((r) => { out.manual_requests_open = r.n; }));
    jobs.push(q(`SELECT COUNT(*) AS n FROM order_disputes WHERE status = 'open'`).then((r) => { out.disputes_open = r.n; }));
    jobs.push(q(`SELECT COUNT(*) AS n, COALESCE(SUM(sp.net_amount - ${CREDITED_INSTALMENTS}), 0) AS amount FROM supplier_payouts sp WHERE status = 'eligible'`).then((r) => {
      out.payouts_ready = r.n;
      out.payouts_ready_amount = r.amount;
    }));
    jobs.push(q(`SELECT COALESCE(SUM(total_amount), 0) AS amount FROM orders WHERE status = 'completed'`).then((r) => { out.completed_value = r.amount; }));
  }

  await Promise.all(jobs);
  res.json(out);
}));

router.get('/settings', requireAdminRole(), asyncHandler(async (_req, res) => {
  const [rows] = await pool.query('SELECT setting_key, setting_value, description, updated_at FROM platform_settings ORDER BY setting_key');
  res.json({ settings: rows });
}));

router.put('/settings/:key', requireAdminRole(), asyncHandler(async (req, res) => {
  const { value } = z.object({ value: z.union([z.string(), z.number()]).transform((v) => String(v).trim()) }).parse(req.body);
  if (!value || value.length > 255) throw new ApiError(400, 'Enter a value');
  const key = String(req.params.key);
  const numeric = ['online_order_cap', 'negotiation_min_unit_price', 'negotiation_inactivity_days', 'price_lock_hours', 'delivery_auto_confirm_days', 'platform_fee_percent', 'default_gst_rate', 'rfq_default_quote_days'];
  if (numeric.includes(key) && (!Number.isFinite(Number(value)) || Number(value) < 0)) throw new ApiError(400, 'Enter a valid number');
  if (key === 'platform_fee_percent' && Number(value) > 100) throw new ApiError(400, 'Platform fee percent must be between 0 and 100');
  if (key === 'default_gst_rate' && Number(value) > 40) throw new ApiError(400, 'GST rate must be between 0 and 40');
  if (['new_order_policy', 'dispatch_payout_policy', 'checkout_freight_required'].includes(key) && !['true', 'false'].includes(value)) {
    throw new ApiError(400, 'Enter true or false');
  }
  if (key === 'quality_claim_days_after_completion' && !/^\d{1,3}$/.test(value)) {
    throw new ApiError(400, 'Enter a whole number of days');
  }
  if (key === 'payout_bank_holidays') {
    let dates;
    try { dates = JSON.parse(value); } catch { throw new ApiError(400, 'Enter a JSON array of YYYY-MM-DD dates'); }
    if (!Array.isArray(dates) || dates.some((date) => typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)
      || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)) {
      throw new ApiError(400, 'Enter a JSON array of valid YYYY-MM-DD dates');
    }
  }
  const [r] = await pool.query('UPDATE platform_settings SET setting_value = ?, updated_by = ? WHERE setting_key = ?', [value, req.user.id, key]);
  if (!r.affectedRows) throw new ApiError(404, 'Unknown setting');
  settings.clear();
  await audit(pool, { actorId: req.user.id, action: 'settings.updated', entityType: 'setting', entityId: null, newValues: { key, value }, ip: req.ip });
  realtime.settingsChanged();
  res.json({ ok: true });
}));

module.exports = router;

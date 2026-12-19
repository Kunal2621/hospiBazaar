'use strict';

const crypto = require('node:crypto');
const express = require('express');
const config = require('../config');
const { pool, withTransaction } = require('../db');
const { z } = require('../utils/validation');
const { ApiError, asyncHandler } = require('../utils/errors');
const { audit } = require('../utils/audit');
const payments = require('../services/payments');
const orders = require('../services/orders');
const { toPaise } = require('../services/money');
const realtime = require('../services/realtime');
const { authenticate } = require('../middleware/auth');
const { hospitalBuyer } = require('../middleware/guards');

const router = express.Router();

async function ownedPayment(conn, razorpayOrderId, hospitalId) {
  const [[p]] = await conn.query(
    `SELECT p.* FROM payments p JOIN orders o ON o.id = p.order_id WHERE p.razorpay_order_id = ? AND o.hospital_id = ?`, [razorpayOrderId, hospitalId]);
  if (!p) throw new ApiError(404, 'Payment not found');
  return p;
}

// Called by the browser after Razorpay Checkout succeeds. The signature proves the payment is genuine.
router.post('/verify', authenticate, hospitalBuyer, asyncHandler(async (req, res) => {
  const d = z.object({
    razorpay_order_id: z.string().min(5).max(64), razorpay_payment_id: z.string().min(5).max(64),
    razorpay_signature: z.string().min(10).max(200), method: z.string().max(30).optional(),
  }).parse(req.body);
  const local = await ownedPayment(pool, d.razorpay_order_id, req.user.hospitalId);
  if (!payments.verifyPaymentSignature(d.razorpay_order_id, d.razorpay_payment_id, d.razorpay_signature)) {
    throw new ApiError(400, 'We could not verify this payment. If money was deducted, it will be matched automatically within a few minutes.');
  }
  let verifiedPayload = null;
  if (!payments.isMock()) {
    if (local.razorpay_payment_id && local.razorpay_payment_id !== d.razorpay_payment_id) {
      throw new ApiError(409, 'This order has a different payment reference');
    }
    if (['captured', 'partially_refunded', 'refunded'].includes(local.status)) {
      return res.json({ ok: true, order_id: local.order_id, status: local.status });
    }
    try {
      verifiedPayload = await payments.fetchPayment(d.razorpay_payment_id);
    } catch {
      // A valid checkout signature alone does not confirm capture.
    }
    if (verifiedPayload && (verifiedPayload.id !== d.razorpay_payment_id ||
        verifiedPayload.order_id !== local.razorpay_order_id ||
        verifiedPayload.amount !== toPaise(local.amount) || verifiedPayload.currency !== local.currency)) {
      throw new ApiError(409, 'The payment reference does not match');
    }
    if (verifiedPayload?.status === 'failed') throw new ApiError(409, 'Payment failed. Check your order before retrying.');
    if (verifiedPayload?.status !== 'captured') {
      return res.status(202).json({ pending: true, order_id: local.order_id, status: 'awaiting_capture' });
    }
  }
  const out = await withTransaction(async (conn) => {
    const r = await orders.captureGatewayPayment(conn, {
      razorpayOrderId: d.razorpay_order_id,
      razorpayPaymentId: d.razorpay_payment_id,
      signature: d.razorpay_signature,
      method: verifiedPayload ? verifiedPayload.method || null : d.method || null,
      payload: verifiedPayload,
    });
    if (!r.already) await audit(conn, { actorId: req.user.id, action: 'payment.captured', entityType: 'order', entityId: r.orderId, ip: req.ip });
    return r;
  });
  if (!out.already) {
    try {
      const [[o]] = await pool.query('SELECT hospital_id, supplier_id FROM orders WHERE id = ?', [out.orderId]);
      if (o) realtime.orderChanged({ hospitalId: o.hospital_id, supplierId: o.supplier_id, includeReports: true });
    } catch (_) { /* best-effort */ }
  }
  res.json({ ok: true, order_id: out.orderId });
}));

// Mock mode only: stands in for the Razorpay checkout so the full flow can be tried without keys.
router.post('/mock-capture', authenticate, hospitalBuyer, asyncHandler(async (req, res) => {
  if (config.env === 'production' || !payments.isMock()) throw new ApiError(404, 'Not found');
  const { razorpay_order_id, method } = z.object({
    razorpay_order_id: z.string().min(5).max(64),
    method: z.enum(['mock', 'emi']).default('mock'),
  }).parse(req.body);
  await ownedPayment(pool, razorpay_order_id, req.user.hospitalId);
  const out = await withTransaction(async (conn) => {
    const r = await orders.captureGatewayPayment(conn, {
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: `pay_mock_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      method,
    });
    await audit(conn, { actorId: req.user.id, action: 'payment.captured_mock', entityType: 'order', entityId: r.orderId, ip: req.ip });
    return r;
  });
  if (!out.already) {
    try {
      const [[o]] = await pool.query('SELECT hospital_id, supplier_id FROM orders WHERE id = ?', [out.orderId]);
      if (o) realtime.orderChanged({ hospitalId: o.hospital_id, supplierId: o.supplier_id, includeReports: true });
    } catch (_) { /* best-effort */ }
  }
  res.json({ ok: true, order_id: out.orderId });
}));

// Razorpay calls this server-to-server. It settles payments even if the browser closed early.
router.post('/webhook', asyncHandler(async (req, res) => {
  const signature = req.get('x-razorpay-signature');
  if (!req.rawBody || !payments.verifyWebhookSignature(req.rawBody, signature)) throw new ApiError(400, 'Invalid signature');
  const event = req.body?.event;
  const entity = req.body?.payload?.payment?.entity;
  const refundEntity = req.body?.payload?.refund?.entity;
  const notifyOrderIds = new Set();
  if (entity?.order_id) {
    const orderId = await withTransaction(async (conn) => {
      if (event === 'payment.captured') {
        const r = await orders.captureGatewayPayment(conn, { razorpayOrderId: entity.order_id, razorpayPaymentId: entity.id, method: entity.method || null, payload: entity });
        return r.orderId;
      } else if (event === 'payment.failed') {
        await conn.query(`UPDATE payments SET status = 'failed', failure_reason = ?, gateway_payload = ? WHERE razorpay_order_id = ? AND status = 'created'`,
          [String(entity.error_description || 'Payment failed').slice(0, 500), JSON.stringify(entity), entity.order_id]);
        const [[p]] = await conn.query('SELECT order_id FROM payments WHERE razorpay_order_id = ? LIMIT 1', [entity.order_id]);
        return p?.order_id || null;
      }
      return null;
    });
    if (orderId) notifyOrderIds.add(orderId);
  }
  if (refundEntity?.id && ['refund.created', 'refund.processed', 'refund.failed'].includes(event)) {
    const out = await withTransaction(async (conn) => orders.recordRefundWebhook(conn, { event, refundEntity }));
    if (out?.orderId) notifyOrderIds.add(out.orderId);
  }
  if (notifyOrderIds.size) {
    try {
      const [rows] = await pool.query('SELECT DISTINCT hospital_id, supplier_id FROM orders WHERE id IN (?)', [[...notifyOrderIds]]);
      for (const o of rows) {
        realtime.orderChanged({ hospitalId: o.hospital_id, supplierId: o.supplier_id, includeReports: true });
      }
    } catch (_) { /* best-effort live hint after commit */ }
  }
  res.json({ ok: true });
}));

module.exports = router;

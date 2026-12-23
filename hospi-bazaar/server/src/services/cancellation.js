'use strict';

const { randomUUID } = require('node:crypto');
const { pool, withTransaction } = require('../db');
const { audit } = require('../utils/audit');
const { toPaise } = require('./money');
const { ApiError } = require('../utils/errors');
const orders = require('./orders');
const payments = require('./payments');
const wallet = require('./wallet');
const notify = require('./notify');
const realtime = require('./realtime');

async function queueRefunds(conn, orderId, actor, reason) {
  const [captured] = await conn.query(
    "SELECT * FROM payments WHERE order_id = ? AND status IN ('captured','partially_refunded','refunded') ORDER BY id FOR UPDATE", [orderId]);
  for (const p of captured) {
    const { rows, remaining } = await orders.refundBalance(conn, p);
    const requested = rows.filter((r) => r.status === 'requested').reduce((n, r) => n + toPaise(r.amount), 0);
    const due = toPaise(remaining) - requested;
    if (due <= 0 || rows.some((r) => r.cancellation_order_id != null && r.status === 'failed')) continue;
    const offline = orders.isOfflinePayment(p);
    await conn.query(
      `INSERT INTO refunds (payment_id,cancellation_order_id,cancellation_submission,refund_channel,idempotency_key,amount,reason,status,requested_by)
       VALUES (?,?,?,?,?,?,?,'requested',?)`,
      [p.id, orderId, offline ? 'offline' : 'queued', offline ? 'offline' : 'razorpay', randomUUID(), due / 100, reason, actor]);
  }
}

/** The caller checks role and time under the order row lock. */
async function cancel(conn, order, { actor, side, reason, fee = 0 }) {
  const [[existing]] = await conn.query('SELECT order_id FROM order_cancellations WHERE order_id = ?', [order.id]);
  if (existing) return;
  if (!['payment_pending', 'paid'].includes(order.status)) throw new ApiError(409, 'This order can no longer be cancelled');
  await conn.query('INSERT INTO order_cancellations (order_id,actor_user_id,actor_side,reason) VALUES (?,?,?,?)',
    [order.id, actor, side, reason]);
  await orders.cancelOrder(conn, order.id, { by: actor, reason });
  await queueRefunds(conn, order.id, actor, reason);
  const penalty = await wallet.chargePenalty(conn, order, fee, actor);
  if (penalty) {
    await notify.toSupplier(conn, order.supplier_id, {
      event: 'supplier_cancellation_penalty', title: `Cancellation charge for ${order.order_number}`,
      body: `₹${(penalty.amount / 100).toFixed(2)} was charged to your supplier wallet.`, entityId: order.id, entityType: 'order',
    });
    if (penalty.outstanding > 0) await notify.toAdmins(conn, {
      event: 'supplier_penalty_outstanding', title: `Supplier balance due for ${order.order_number}`,
      body: 'Review the outstanding cancellation charge in the supplier wallet queue.', entityId: order.id, entityType: 'order',
    }, ['super_admin', 'support']);
  }
  await conn.query("UPDATE overdue_order_reviews SET status = 'resolved', note = ?, reviewed_by = ? WHERE order_id = ?", [reason, actor, order.id]);
  await audit(conn, { actorId: actor, action: 'order.cancelled', entityType: 'order', entityId: order.id, newValues: { side, fee } });
}

async function saveProviderOutcome(task, result) {
  const status = orders.normalizeGatewayRefundStatus(result.status);
  return withTransaction((conn) => orders.applyRefundOutcome(conn, task.id, {
    razorpayRefundId: result.id, status, gatewayStatus: result.status,
    failureReason: status === 'failed' ? result.error_description || 'Refund failed at gateway' : null, payload: result,
  }));
}

async function submitQueuedRefunds() {
  const [rows] = await pool.query(
    `SELECT r.*, p.order_id, p.razorpay_payment_id, o.supplier_id, o.hospital_id
      FROM refunds r JOIN payments p ON p.id = r.payment_id JOIN orders o ON o.id = p.order_id
      WHERE r.cancellation_submission = 'queued' AND r.status = 'requested' ORDER BY r.id LIMIT 40`);
  for (const task of rows) {
    const [claim] = await pool.query(
      "UPDATE refunds SET cancellation_submission = 'attempted', gateway_status = 'submitting' WHERE id = ? AND cancellation_submission = 'queued' AND status = 'requested'",
      [task.id]);
    if (claim.affectedRows !== 1) continue;
    try {
      const result = await payments.refundPayment({ razorpayPaymentId: task.razorpay_payment_id, amount: task.amount,
        idempotencyKey: task.idempotency_key, receipt: task.idempotency_key, notes: { local_refund_id: String(task.id), idempotency_key: task.idempotency_key } });
      if (!result?.id) throw new Error('Refund response needs reconciliation');
      await saveProviderOutcome(task, result);
    } catch (error) {
      await withTransaction(async (conn) => {
        const [updated] = await conn.query(
          "UPDATE refunds SET gateway_status = ?, failure_reason = ?, status = ? WHERE id = ? AND status = 'requested' AND razorpay_refund_id IS NULL",
          [error.ambiguous === false ? 'failed' : 'ambiguous', 'Check the provider before taking further action',
            error.ambiguous === false ? 'failed' : 'requested', task.id]);
        if (updated.affectedRows) await notify.toAdmins(conn, {
          event: 'cancellation_refund_review', title: 'Cancellation refund needs review', body: 'Verify the refund with the payment provider.',
          entityType: 'order', entityId: task.order_id,
        }, ['super_admin', 'support']);
      });
    }
    realtime.orderChanged({ hospitalId: task.hospital_id, supplierId: task.supplier_id, includeReports: true });
  }
  return rows.length;
}

module.exports = { cancel, queueRefunds, submitQueuedRefunds, saveProviderOutcome };

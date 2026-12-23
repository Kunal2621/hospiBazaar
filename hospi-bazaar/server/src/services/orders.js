'use strict';

// The order engine: creating orders, moving them through their lifecycle, settling payments,
// holding and releasing supplier payouts, and creating warranties. Every function takes a
// transaction connection so a change and its audit/notification rows commit together.
const { ApiError } = require('../utils/errors');
const { audit } = require('../utils/audit');
const { priceLines, gstSplit, round2, toPaise } = require('./money');
const settings = require('./settings');
const notify = require('./notify');
const { createInstalments } = require('./payouts');
const policy = require('./orderPolicy');
const inventory = require('./inventory');

const pad = (id) => String(id).padStart(6, '0');

async function setStatus(conn, orderId, to, { by = null, note = null } = {}) {
  const [[o]] = await conn.query('SELECT status FROM orders WHERE id = ? FOR UPDATE', [orderId]);
  if (!o) throw new ApiError(404, 'Order not found');
  await conn.query('UPDATE orders SET status = ? WHERE id = ?', [to, orderId]);
  await conn.query(
    `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, note) VALUES (?, ?, ?, ?, ?)`,
    [orderId, o.status, to, by, note]
  );
}

/**
 * Create one order for one supplier.
 * items: [{ product_id?, negotiation_id?, item_name, model_number?, quantity, unit_price, gst_rate, warranty_months? }]
 */
async function createOrder(conn, p) {
  if (!p.items?.length) throw new ApiError(400, 'An order needs at least one item');
  const [[supplier]] = await conn.query('SELECT state FROM suppliers WHERE id = ?', [p.supplierId]);
  if (!supplier) throw new ApiError(404, 'Supplier not found');

  const [[flag]] = await conn.query("SELECT setting_value FROM platform_settings WHERE setting_key = 'new_order_policy'");
  const newOrder = flag?.setting_value === 'true';
  const initialStatus = newOrder ? 'payment_pending' : p.status || 'pending_supplier_confirmation';
  const { lines, subtotal, gst_total } = priceLines(p.items);
  if (newOrder) {
    for (const line of lines) {
      if (line.product_id) {
        const [[catalog]] = await conn.query('SELECT lead_time_days, warranty_months, catalog_defaults_need_review FROM products WHERE id = ? AND supplier_id = ?',
          [line.product_id, p.supplierId]);
        if (!catalog) throw new ApiError(409, 'An order item no longer belongs to this supplier');
        if (catalog.catalog_defaults_need_review) throw new ApiError(409, 'The supplier must confirm the catalog details before checkout');
        line.promised_dispatch_days = line.dispatch_days ?? catalog.lead_time_days;
        line.warranty_months = line.dispatch_days == null ? catalog.warranty_months : line.warranty_months;
      } else {
        line.promised_dispatch_days = line.dispatch_days;
      }
      if (line.promised_dispatch_days == null || line.promised_dispatch_days < 3 || line.promised_dispatch_days > 15) {
        throw new ApiError(409, 'Confirm a dispatch time of 3 to 15 days for each item');
      }
    }
  }
  const freight = round2(p.freight || 0);
  const install = round2(p.installation || 0);
  const service = round2(p.service || 0);
  const total = round2(subtotal + gst_total + freight + install + service);
  const split = gstSplit(supplier.state, p.delivery.state, gst_total);

  const [r] = await conn.query(
    `INSERT INTO orders (hospital_id, supplier_id, placed_by, source, created_via, rfq_id, quotation_id, manual_request_id,
       status, subtotal, gst_total, gst_type, cgst_total, sgst_total, igst_total, freight_charge, installation_charge,
       service_charge, total_amount, installation_required, delivery_address, delivery_city, delivery_state,
       delivery_pincode, payment_terms)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [p.hospitalId, p.supplierId, p.placedBy, p.source, p.createdVia || 'online', p.rfqId || null, p.quotationId || null,
      p.manualRequestId || null, initialStatus, subtotal, gst_total, split.gst_type,
      split.cgst_total, split.sgst_total, split.igst_total, freight, install, service, total,
      p.installationRequired ? 1 : 0, p.delivery.address, p.delivery.city, p.delivery.state, p.delivery.pincode,
      p.paymentTerms || null]
  );
  const orderId = r.insertId;
  const dispatchPolicy = !newOrder && await settings.get('dispatch_payout_policy') === 'true';
  const dispatchDays = newOrder ? Math.max(...lines.map((line) => line.promised_dispatch_days)) : null;
  await conn.query(
    `UPDATE orders SET order_number = ?, po_number = ?, transport_quote_id = ?, default_transport_percent = ?,
      dispatch_payout_policy = ?, order_platform_fee_rate = ?, order_policy_version = ?, promised_dispatch_days = ? WHERE id = ?`,
    [`HB-ORD-${pad(orderId)}`, `HB-PO-${pad(orderId)}`, p.transportQuoteId || null, p.defaultTransportPercent ?? null,
      dispatchPolicy ? 1 : 0, newOrder || dispatchPolicy ? 5 : null, newOrder ? 2 : 1, dispatchDays, orderId]);

  for (const l of lines) {
    const [[product]] = l.product_id
      ? await conn.query('SELECT specifications FROM products WHERE id = ?', [l.product_id])
      : [[]];
    const specifications = product?.specifications;
    await conn.query(
      `INSERT INTO order_items (order_id, product_id, negotiation_id, item_name, model_number, quantity, unit_price, gst_rate,
         line_subtotal, line_gst, warranty_months, purchased_specifications, promised_dispatch_days) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [orderId, l.product_id || null, l.negotiation_id || null, l.item_name, l.model_number || null, l.quantity, l.unit_price,
        l.gst_rate, l.line_subtotal, l.line_gst, l.warranty_months || null,
        typeof specifications === 'string' ? specifications : JSON.stringify(specifications ?? null), l.promised_dispatch_days ?? null]
    );
  }
  await conn.query(
    `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, note) VALUES (?, NULL, ?, ?, ?)`,
    [orderId, initialStatus, p.placedBy, p.createdVia === 'manual_admin' ? 'Created by the Hospi Bazaar team' : 'Order placed']
  );

  const number = `HB-ORD-${pad(orderId)}`;
  if (!newOrder) await notify.toSupplier(conn, p.supplierId, { event: 'order_placed', title: `New order ${number}`, body: 'Review and confirm the order.', entityType: 'order', entityId: orderId });
  await notify.toHospital(conn, p.hospitalId, { event: 'order_placed', title: `Order ${number} placed`,
    body: newOrder ? 'You can pay for this order now.' : 'Waiting for the supplier to confirm.', entityType: 'order', entityId: orderId });
  await audit(conn, { actorId: p.placedBy, action: 'order.created', entityType: 'order', entityId: orderId, newValues: { total, source: p.source, created_via: p.createdVia || 'online' } });
  return { id: orderId, order_number: number, total_amount: total, subtotal, gst_total };
}

/** Create the held payout row once an order is fully paid. Fee applies to the goods value (before GST). */
async function ensurePayout(conn, order) {
  const [[existing]] = await conn.query('SELECT id FROM supplier_payouts WHERE order_id = ?', [order.id]);
  if (existing) return;
  const rate = order.order_platform_fee_rate ?? await settings.num('platform_fee_percent', 3);
  const fee = policy.isNewPolicy(order) ? policy.feeAmount(order) : round2((order.subtotal * rate) / 100);
  const net = round2(order.total_amount - fee);
  const [result] = await conn.query(
    `INSERT INTO supplier_payouts (order_id, supplier_id, gross_amount, platform_fee_rate, platform_fee, net_amount, status)
     VALUES (?, ?, ?, ?, ?, ?, 'held')`,
    [order.id, order.supplier_id, order.total_amount, rate, fee, net]
  );
  if (order.dispatch_payout_policy) await createInstalments(conn, result.insertId, net);
}

/** Mark the order paid when captured payments cover the total. Returns true if it just became paid. */
async function settleIfPaid(conn, orderId, byUserId = null) {
  const [[order]] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [orderId]);
  if (!order || order.status !== 'payment_pending') return false;
  const [[sum]] = await conn.query(`SELECT COALESCE(SUM(amount), 0) AS paid FROM payments WHERE order_id = ? AND status = 'captured'`, [orderId]);
  if (toPaise(sum.paid) < toPaise(order.total_amount)) return false;

  await setStatus(conn, orderId, 'paid', { by: byUserId, note: 'Payment received' });
  await ensurePayout(conn, order);
  const paidAt = new Date();
  const newOrder = policy.isNewPolicy(order);
  let cutoffText;
  if (newOrder) {
    await inventory.allocate(conn, orderId);
    const { cancellationClosesAt, dispatchDueAt } = policy.datesAfterPayment(paidAt, order.promised_dispatch_days);
    await conn.query('UPDATE orders SET fully_paid_at = ?, cancellation_closes_at = ?, dispatch_due_at = ? WHERE id = ?',
      [paidAt, cancellationClosesAt, dispatchDueAt, orderId]);
    cutoffText = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(cancellationClosesAt);
  }
  await notify.toSupplier(conn, order.supplier_id, { event: 'order_paid', title: `${order.order_number} is paid`,
    body: newOrder ? `Please wait until ${cutoffText} IST before starting work. The hospital can cancel until then.` : 'You can dispatch the goods now.',
    entityType: 'order', entityId: orderId });
  await notify.toHospital(conn, order.hospital_id, { event: 'order_paid', title: `Payment received for ${order.order_number}`,
    body: newOrder ? `You can cancel until ${cutoffText} IST. The supplier will start work after that.` : 'Thank you. The supplier will now dispatch your order. We will tell you when it ships.',
    entityType: 'order', entityId: orderId });
  return true;
}

/** Record a captured gateway payment (from checkout verification or webhook). Safe to call twice. */
async function captureGatewayPayment(conn, { razorpayOrderId, razorpayPaymentId, signature = null, method = null, payload = null }) {
  const [[reference]] = await conn.query('SELECT order_id FROM payments WHERE razorpay_order_id = ?', [razorpayOrderId]);
  if (!reference) throw new ApiError(404, 'Payment not found');
  await conn.query('SELECT id FROM orders WHERE id = ? FOR UPDATE', [reference.order_id]);
  const [[pay]] = await conn.query('SELECT * FROM payments WHERE razorpay_order_id = ? FOR UPDATE', [razorpayOrderId]);
  if (!pay) throw new ApiError(404, 'Payment not found');
  if (pay.razorpay_payment_id && pay.razorpay_payment_id !== razorpayPaymentId) {
    throw new ApiError(409, 'This payment order already has a different gateway payment reference');
  }
  if (!razorpayPaymentId || (payload && (
    payload.id !== razorpayPaymentId || payload.order_id !== pay.razorpay_order_id ||
    (payload.amount != null && payload.amount !== toPaise(pay.amount)) ||
    (payload.currency != null && payload.currency !== pay.currency) ||
    (payload.status != null && payload.status !== 'captured')
  ))) throw new ApiError(409, 'Payment details do not match the order');
  if (['captured', 'refunded', 'partially_refunded'].includes(pay.status)) {
    if ((method && !pay.method) || (payload && !pay.gateway_payload)) {
      await conn.query(
        `UPDATE payments
            SET method = COALESCE(method, ?),
                is_emi = IF(COALESCE(method, ?) = 'emi', 1, is_emi),
                gateway_payload = COALESCE(gateway_payload, ?)
          WHERE id = ?`,
        [method, method, payload ? JSON.stringify(payload) : null, pay.id]
      );
    }
    return { orderId: pay.order_id, already: true, status: pay.status };
  }
  await conn.query(
    `UPDATE payments
        SET status = 'captured',
            razorpay_payment_id = COALESCE(razorpay_payment_id, ?),
            razorpay_signature = COALESCE(razorpay_signature, ?),
            method = COALESCE(method, ?),
            is_emi = IF(COALESCE(method, ?) = 'emi', 1, is_emi),
            captured_at = COALESCE(captured_at, NOW()),
            failure_reason = NULL,
            gateway_payload = COALESCE(gateway_payload, ?)
      WHERE id = ?`,
    [razorpayPaymentId, signature, method, method, payload ? JSON.stringify(payload) : null, pay.id]
  );
  const settled = await settleIfPaid(conn, pay.order_id);
  if (!settled) {
    const [[ord]] = await conn.query('SELECT id, order_number, status FROM orders WHERE id = ?', [pay.order_id]);
    if (ord && ['cancelled', 'pending_supplier_confirmation'].includes(ord.status)) {
      await notify.toAdmins(conn, {
        event: 'payment_needs_review',
        title: `Captured payment on ${ord.status.replace(/_/g, ' ')} order ${ord.order_number}`,
        body: `Payment ${razorpayPaymentId} was captured while the order is ${ord.status.replace(/_/g, ' ')}. Review for refund or reconciliation.`,
        entityType: 'order',
        entityId: ord.id,
      }, ['super_admin', 'support']);
      await audit(conn, {
        actorId: null,
        action: ord.status === 'cancelled' ? 'payment.captured_after_cancel' : 'payment.captured_unsettled',
        entityType: 'order',
        entityId: ord.id,
        newValues: { razorpay_payment_id: razorpayPaymentId, order_status: ord.status, amount: pay.amount },
      });
    }
  }
  return { orderId: pay.order_id, already: false, status: 'captured' };
}

/** Delivery and installation confirmed: complete the order, release the payout for admin, create warranties. */
async function completeOrder(conn, orderId, { by = null, note = 'Delivery confirmed' } = {}) {
  const [[order]] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [orderId]);
  await setStatus(conn, orderId, 'completed', { by, note });

  const [[open]] = await conn.query(`SELECT COUNT(*) AS n FROM order_disputes WHERE order_id = ? AND status = 'open'`, [orderId]);
  const [[refund]] = await conn.query(`SELECT 1 FROM refunds r JOIN payments p ON p.id=r.payment_id
    WHERE p.order_id=? AND r.status IN ('requested','processed') LIMIT 1`, [orderId]);
  if (!policy.isNewPolicy(order) && !order.dispatch_payout_policy && open.n === 0 && !refund) {
    await conn.query(`UPDATE supplier_payouts SET status = 'eligible', eligible_at = NOW() WHERE order_id = ? AND status = 'held'`, [orderId]);
  }

  const [[delivery]] = await conn.query('SELECT delivered_at, installed_at FROM deliveries WHERE order_id = ?', [orderId]);
  const base = delivery?.installed_at || delivery?.delivered_at || new Date();
  const [items] = await conn.query('SELECT * FROM order_items WHERE order_id = ? AND warranty_months > 0', [orderId]);
  for (const it of items) {
    await conn.query(
      `INSERT INTO warranties (order_item_id, hospital_id, supplier_id, product_id, model_number, purchase_date, installation_date,
         warranty_months, expires_on) VALUES (?, ?, ?, ?, ?, CURDATE(), ?, ?, DATE_ADD(DATE(?), INTERVAL ? MONTH))`,
      [it.id, order.hospital_id, order.supplier_id, it.product_id, it.model_number, delivery?.installed_at || null, it.warranty_months, base, it.warranty_months]
    );
  }

  await notify.toHospital(conn, order.hospital_id, { event: 'order_completed', title: `${order.order_number} completed`, body: items.length ? 'Warranty details are saved under Warranty and service.' : null, entityType: 'order', entityId: orderId });
  await notify.toSupplier(conn, order.supplier_id, { event: 'order_completed', title: `${order.order_number} completed`, body: (policy.isNewPolicy(order) || order.dispatch_payout_policy) ? null : 'Your payout is queued for release.', entityType: 'order', entityId: orderId });
  if (!policy.isNewPolicy(order) && !order.dispatch_payout_policy && open.n === 0 && !refund) await notify.toAdmins(conn, { event: 'payout_eligible', title: `Payout ready for ${order.order_number}`, entityType: 'order', entityId: orderId }, ['super_admin', 'support']);
}

async function confirmDelivery(conn, orderId, { by = null, system = false } = {}) {
  const [[order]] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [orderId]);
  await conn.query(
    `UPDATE deliveries SET buyer_confirmed_at = NOW(), confirmed_by_system = ?, auto_confirm_at = NULL WHERE order_id = ?`,
    [system ? 1 : 0, orderId]
  );
  if (order.installation_required) {
    await conn.query(`INSERT INTO order_status_history (order_id, from_status, to_status, changed_by, note) VALUES (?, 'delivered', 'delivered', ?, ?)`,
      [orderId, by, system ? 'Delivery auto-confirmed' : 'Delivery confirmed by the hospital']);
    await notify.toSupplier(conn, order.supplier_id, { event: 'delivery_confirmed', title: `Delivery confirmed for ${order.order_number}`, body: 'Mark installation once it is done.', entityType: 'order', entityId: orderId });
    return 'awaiting_installation';
  }
  await completeOrder(conn, orderId, { by, note: system ? 'Delivery auto-confirmed' : 'Delivery confirmed by the hospital' });
  return 'completed';
}

async function confirmInstallation(conn, orderId, { by = null, system = false } = {}) {
  await conn.query(`UPDATE deliveries SET installation_confirmed_at = NOW(), confirmed_by_system = ?, auto_confirm_at = NULL WHERE order_id = ?`, [system ? 1 : 0, orderId]);
  await completeOrder(conn, orderId, { by, note: system ? 'Installation auto-confirmed' : 'Installation confirmed by the hospital' });
}

async function cancelOrder(conn, orderId, { by, reason }) {
  const [[order]] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [orderId]);
  if (!order || order.status === 'cancelled') return;
  if (policy.isNewPolicy(order)) await inventory.release(conn, orderId);
  await conn.query('UPDATE orders SET cancelled_reason = ? WHERE id = ?', [reason || null, orderId]);
  await setStatus(conn, orderId, 'cancelled', { by, note: reason || null });
  await conn.query(`UPDATE supplier_payouts SET status = 'reversed' WHERE order_id = ? AND status IN ('held','eligible')`, [orderId]);
  const text = `${order.order_number} was cancelled`;
  await notify.toHospital(conn, order.hospital_id, { event: 'order_cancelled', title: text, body: reason, entityType: 'order', entityId: orderId });
  await notify.toSupplier(conn, order.supplier_id, { event: 'order_cancelled', title: text, body: reason, entityType: 'order', entityId: orderId });
}

const isOfflinePayment = (p) => (
  !p?.razorpay_payment_id
  || String(p.razorpay_order_id || '').startsWith('OFFLINE-')
  || ['bank_transfer', 'cheque', 'cash'].includes(p.method)
);

const normalizeGatewayRefundStatus = (gwStatus) => {
  if (gwStatus === 'processed') return 'processed';
  if (gwStatus === 'failed') return 'failed';
  return 'requested';
};

// Call with the payment locked. Use a current read even under MySQL REPEATABLE READ.
async function refundBalance(conn, pay) {
  if (!['captured', 'partially_refunded', 'refunded'].includes(pay.status)) {
    throw new ApiError(409, 'Payment capture must be confirmed before a refund');
  }
  const [rows] = await conn.query(
    'SELECT * FROM refunds WHERE payment_id = ? ORDER BY id DESC FOR UPDATE', [pay.id]);
  const paid = toPaise(pay.amount);
  const processed = rows.reduce((n, r) => n + (r.status === 'processed' ? toPaise(r.amount) : 0), 0);
  if (processed > paid) throw new ApiError(409, 'Refund total exceeds the captured payment');
  const status = processed === paid ? 'refunded' : processed ? 'partially_refunded' : 'captured';
  if (status !== pay.status) await conn.query('UPDATE payments SET status = ? WHERE id = ?', [status, pay.id]);
  return { rows, remaining: (paid - processed) / 100 };
}

/** Persist a single refund outcome consistently without prematurely finalizing pending or failed refunds. */
async function applyRefundOutcome(conn, refundId, { razorpayRefundId = null, status, failureReason = null, gatewayStatus = null, payload = null, refundChannel = null }) {
  const [[ref]] = await conn.query('SELECT * FROM refunds WHERE id = ? FOR UPDATE', [refundId]);
  if (!ref) throw new ApiError(404, 'Refund not found');
  const [[pay]] = await conn.query('SELECT * FROM payments WHERE id = ? FOR UPDATE', [ref.payment_id]);
  if (!pay) throw new ApiError(404, 'Payment not found');

  if ((payload?.payment_id && payload.payment_id !== pay.razorpay_payment_id)
      || (razorpayRefundId && ref.razorpay_refund_id && razorpayRefundId !== ref.razorpay_refund_id)
      || (payload?.amount != null && payload.amount !== toPaise(ref.amount))) {
    throw new ApiError(409, 'Gateway refund does not match the payment or requested amount');
  }
  if (ref.status === 'processed') {
    await refundBalance(conn, pay);
    return { refundId: ref.id, paymentId: pay.id, orderId: pay.order_id, disputeId: ref.dispute_id, status: ref.status };
  }
  // Do not let a delayed non-final webhook regress an already-failed gateway refund ID back to requested.
  if (ref.status === 'failed' && status === 'requested' && ref.razorpay_refund_id && razorpayRefundId === ref.razorpay_refund_id) {
    return { refundId: ref.id, paymentId: pay.id, orderId: pay.order_id, disputeId: ref.dispute_id, status: ref.status };
  }
  const jsonPayload = payload ? JSON.stringify(payload) : null;
  const effectiveReason = status === 'processed' ? null : failureReason;

  await conn.query(
    `UPDATE refunds
        SET razorpay_refund_id = COALESCE(?, razorpay_refund_id),
            refund_channel = COALESCE(?, refund_channel),
            status = ?,
            gateway_status = COALESCE(?, gateway_status),
            failure_reason = ?,
            gateway_payload = COALESCE(?, gateway_payload),
            processed_at = IF(? = 'processed', COALESCE(processed_at, NOW()), processed_at)
      WHERE id = ?`,
    [
      razorpayRefundId || null,
      refundChannel || null,
      status,
      gatewayStatus || null,
      effectiveReason ? String(effectiveReason).slice(0, 500) : null,
      jsonPayload,
      status,
      ref.id,
    ]
  );

  if (status === 'processed') await refundBalance(conn, pay);
  if (status !== 'failed') {
    await conn.query("UPDATE supplier_payouts SET status='held' WHERE order_id=? AND status='eligible'", [pay.order_id]);
  }
  return { refundId: ref.id, paymentId: pay.id, orderId: pay.order_id, disputeId: ref.dispute_id, status };
}

/** Finalize a dispute as refunded only once all refundable payments are confirmed processed. */
async function reconcileDisputeRefundState(conn, disputeId, { by = null, note = null, ip = null } = {}) {
  const [[dis]] = await conn.query('SELECT * FROM order_disputes WHERE id = ? FOR UPDATE', [disputeId]);
  if (!dis) throw new ApiError(404, 'Dispute not found');
  if (dis.status !== 'open') return { status: dis.status, finalized: dis.status === 'resolved_refund', pendingCount: 0, failedCount: 0 };

  const [[o]] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [dis.order_id]);
  await conn.query(`UPDATE supplier_payouts SET status = 'held' WHERE order_id = ? AND status = 'eligible'`, [o.id]);

  const [payStates] = await conn.query(
    `SELECT * FROM payments WHERE order_id = ? AND status IN ('captured','partially_refunded','refunded') FOR UPDATE`,
    [o.id]
  );

  let pendingCount = 0;
  let failedCount = 0;
  let refundedCount = 0;
  for (const row of payStates) {
    const { rows, remaining } = await refundBalance(conn, row);
    if (rows.some(r => r.status === 'requested')) {
      pendingCount += 1;
    } else if (remaining === 0) {
      refundedCount += 1;
    } else if (rows[0]?.status === 'failed') {
      failedCount += 1;
    } else {
      pendingCount += 1;
    }
  }

  const allRefunded = payStates.length > 0 && refundedCount === payStates.length && pendingCount === 0 && failedCount === 0;
  if (!allRefunded) {
    return { status: 'open', finalized: false, pendingCount, failedCount };
  }

  const finalNote = note || dis.resolution_note || 'Refund confirmed';
  await conn.query(
    `UPDATE order_disputes SET status = 'resolved_refund', resolution_note = ?, resolved_by = COALESCE(?, resolved_by), resolved_at = NOW() WHERE id = ?`,
    [finalNote, by || null, dis.id]
  );
  await cancelOrder(conn, o.id, { by, reason: `Refunded after a dispute: ${finalNote}` });
  await notify.toHospital(conn, o.hospital_id, { event: 'dispute_resolved', title: `${o.order_number}: The dispute was resolved with a refund`, body: finalNote, entityType: 'order', entityId: o.id });
  await notify.toSupplier(conn, o.supplier_id, { event: 'dispute_resolved', title: `${o.order_number}: The dispute was resolved with a refund`, body: finalNote, entityType: 'order', entityId: o.id });
  await audit(conn, { actorId: by || null, action: 'dispute.resolved_refund', entityType: 'dispute', entityId: dis.id, ip });
  return { status: 'resolved_refund', finalized: true, pendingCount: 0, failedCount: 0 };
}

/** Handle Razorpay refund webhook events (`refund.created`, `refund.processed`, `refund.failed`) idempotently. */
async function recordRefundWebhook(conn, { event, refundEntity }) {
  if (!refundEntity?.id) return null;
  let [[ref]] = await conn.query('SELECT * FROM refunds WHERE razorpay_refund_id = ? FOR UPDATE', [refundEntity.id]);
  if (!ref && refundEntity.notes?.local_refund_id) {
    [[ref]] = await conn.query(`SELECT r.* FROM refunds r JOIN payments p ON p.id=r.payment_id
      WHERE r.id=? AND p.razorpay_payment_id=? AND r.razorpay_refund_id IS NULL AND r.status='requested'
      AND (? IS NULL OR ROUND(r.amount * 100)=?)
      AND (r.idempotency_key IS NULL OR ? IS NULL OR r.idempotency_key=?) FOR UPDATE`,
    [
      Number(refundEntity.notes.local_refund_id),
      refundEntity.payment_id,
      refundEntity.amount ?? null,
      refundEntity.amount ?? null,
      refundEntity.notes.idempotency_key || null,
      refundEntity.notes.idempotency_key || null,
    ]);
  }
  if (!ref && refundEntity.payment_id && typeof refundEntity.receipt === 'string') {
    [[ref]] = await conn.query(
      `SELECT r.* FROM refunds r JOIN payments p ON p.id = r.payment_id
        WHERE p.razorpay_payment_id = ? AND r.idempotency_key = ? AND ROUND(r.amount * 100) = ?
          AND r.cancellation_submission = 'attempted' AND r.razorpay_refund_id IS NULL AND r.status = 'requested'
        FOR UPDATE`,
      [refundEntity.payment_id, refundEntity.receipt, refundEntity.amount]);
  }
  if (!ref && refundEntity.payment_id && !refundEntity.notes?.local_refund_id && !refundEntity.receipt) {
    [[ref]] = await conn.query(
      `SELECT r.* FROM refunds r JOIN payments p ON p.id = r.payment_id
        WHERE p.razorpay_payment_id = ? AND r.razorpay_refund_id IS NULL AND r.status='requested' AND ROUND(r.amount * 100) = ?
        ORDER BY r.id DESC LIMIT 1 FOR UPDATE`,
      [refundEntity.payment_id, refundEntity.amount]
    );
  }
  if (!ref && refundEntity.payment_id) {
    const [[pay]] = await conn.query('SELECT * FROM payments WHERE razorpay_payment_id = ? FOR UPDATE', [refundEntity.payment_id]);
    if (pay) {
      if (!Number.isSafeInteger(refundEntity.amount) || refundEntity.amount <= 0 || refundEntity.amount > toPaise(pay.amount)) {
        throw new ApiError(400, 'Invalid refund amount');
      }
      const [[openDis]] = await conn.query(`SELECT id FROM order_disputes WHERE order_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1 FOR UPDATE`, [pay.order_id]);
      const [ins] = await conn.query(
        `INSERT INTO refunds (payment_id, dispute_id, refund_channel, razorpay_refund_id, amount, reason, status)
         VALUES (?, ?, 'razorpay', ?, ?, 'Recorded from Razorpay webhook', 'requested')`,
        [pay.id, openDis?.id || null, refundEntity.id, refundEntity.amount / 100]
      );
      [[ref]] = await conn.query('SELECT * FROM refunds WHERE id = ? FOR UPDATE', [ins.insertId]);
    }
  }
  if (!ref) return null;

  const targetStatus = event === 'refund.processed' ? 'processed'
    : event === 'refund.failed' ? 'failed'
      : normalizeGatewayRefundStatus(refundEntity.status);
  const gwStatus = refundEntity.status || (event === 'refund.processed' ? 'processed' : event === 'refund.failed' ? 'failed' : 'pending');
  const failMsg = targetStatus === 'failed' ? (refundEntity.error_description || 'Refund failed') : null;

  const out = await applyRefundOutcome(conn, ref.id, {
    razorpayRefundId: refundEntity.id,
    status: targetStatus,
    failureReason: failMsg,
    gatewayStatus: gwStatus,
    payload: refundEntity,
    refundChannel: 'razorpay',
  });
  if (out.disputeId) {
    await reconcileDisputeRefundState(conn, out.disputeId);
  }
  return out;
}

module.exports = {
  setStatus, createOrder, ensurePayout, settleIfPaid, captureGatewayPayment,
  completeOrder, confirmDelivery, confirmInstallation, cancelOrder,
  isOfflinePayment, normalizeGatewayRefundStatus, applyRefundOutcome,
  reconcileDisputeRefundState, recordRefundWebhook, refundBalance,
};

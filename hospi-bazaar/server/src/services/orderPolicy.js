'use strict';

const { toPaise } = require('./money');

const DAY_MS = 24 * 60 * 60 * 1000;
const isNewPolicy = (order) => Number(order.order_policy_version) === 2;
const cutoff = (order) => order.cancellation_closes_at ? new Date(order.cancellation_closes_at).getTime() : null;

function workLocked(order, now = Date.now()) {
  if (!isNewPolicy(order)) return false;
  const closesAt = cutoff(order);
  return closesAt == null || now < closesAt;
}

function canCancel(order, side, now = Date.now()) {
  if (!isNewPolicy(order)) return side === 'hospital' && ['pending_supplier_confirmation', 'payment_pending'].includes(order.status);
  if (!['hospital', 'supplier'].includes(side)) return false;
  if (order.status === 'payment_pending') return true;
  return order.status === 'paid' && (side === 'supplier' || workLocked(order, now));
}

function feeAmount(order) {
  const base = Math.max(0, toPaise(order.total_amount) - toPaise(order.freight_charge || 0));
  return Math.round(base * 5 / 100) / 100;
}

function supplierCancellationFee(order, now = Date.now()) {
  return isNewPolicy(order) && order.status === 'paid' && !workLocked(order, now) ? feeAmount(order) : 0;
}

function datesAfterPayment(paidAt, preparationDays) {
  return {
    cancellationClosesAt: new Date(+paidAt + DAY_MS),
    dispatchDueAt: new Date(+paidAt + (1 + preparationDays) * DAY_MS),
  };
}

module.exports = { isNewPolicy, workLocked, canCancel, feeAmount, supplierCancellationFee, datesAfterPayment };

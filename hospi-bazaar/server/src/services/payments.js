'use strict';

// Razorpay wrapper. Real mode calls Razorpay's REST API; mock mode simulates it so the whole
// flow can be tried without keys. Switch with RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET.
const crypto = require('crypto');
const config = require('../config');
const { toPaise } = require('./money');

const MOCK_SECRET = 'mock-secret-not-for-production';
const isMock = () => config.env !== 'production' && config.payments.mode === 'mock';
const secret = () => (isMock() ? MOCK_SECRET : config.payments.keySecret);

function hmac(data, key) { return crypto.createHmac('sha256', key).update(data).digest('hex'); }

function safeEqual(a, b) {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

const verifyPaymentSignature = (orderId, paymentId, signature) => safeEqual(hmac(`${orderId}|${paymentId}`, secret()), signature || '');
const verifyWebhookSignature = (rawBody, signature) => (!isMock() && !config.payments.webhookSecret ? false : safeEqual(hmac(rawBody, isMock() ? MOCK_SECRET : config.payments.webhookSecret), signature || ''));
/** Used by mock mode (and tests) to produce a valid checkout signature. */
const signForMock = (orderId, paymentId) => hmac(`${orderId}|${paymentId}`, MOCK_SECRET);

async function api(method, path, body, extraHeaders = {}) {
  const auth = Buffer.from(`${config.payments.keyId}:${config.payments.keySecret}`).toString('base64');
  let res;
  try {
    res = await fetch(`https://api.razorpay.com/v1${path}`, {
      method,
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json', ...extraHeaders },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
  } catch (netErr) {
    const err = new Error(netErr?.message || 'Payment gateway request timed out or failed');
    err.status = 504;
    err.ambiguous = true;
    throw err;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.description || 'Payment gateway error');
    err.httpStatus = res.status;
    err.status = 502;
    err.gatewayCode = data?.error?.code || null;
    // 5xx, 429, 408, or 409 (in-flight idempotency conflict) leave provider state uncertain.
    err.ambiguous = res.status >= 500 || res.status === 429 || res.status === 408 || res.status === 409;
    throw err;
  }
  return data;
}

/** Create a gateway order for an amount in rupees. */
async function createGatewayOrder({ amount, receipt }) {
  if (isMock()) return { id: `order_mock_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, amount: toPaise(amount), currency: 'INR' };
  return api('POST', '/orders', { amount: toPaise(amount), currency: 'INR', receipt, payment_capture: 1 });
}

/** Issue a Razorpay refund with optional provider idempotency key (`X-Refund-Idempotency`). */
async function refundPayment({ razorpayPaymentId, amount, idempotencyKey = null, receipt = null, notes = null }) {
  if (!razorpayPaymentId || String(razorpayPaymentId).startsWith('OFFLINE')) {
    const err = new Error('Offline payments cannot be refunded through Razorpay');
    err.status = 400;
    err.ambiguous = false;
    throw err;
  }
  if (isMock()) return { id: `rfnd_mock_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, status: 'processed' };
  const payload = {
    speed: 'normal',
    amount: toPaise(amount),
    ...(receipt ? { receipt: String(receipt).slice(0, 40) } : {}),
    ...(notes ? { notes } : {}),
  };
  return api('POST', `/payments/${encodeURIComponent(razorpayPaymentId)}/refund`, payload, idempotencyKey ? { 'X-Refund-Idempotency': idempotencyKey } : {});
}

/** Fetch a single payment by Razorpay payment ID to confirm method/EMI details. */
async function fetchPayment(razorpayPaymentId) {
  if (isMock() || !razorpayPaymentId) return null;
  return api('GET', `/payments/${encodeURIComponent(razorpayPaymentId)}`);
}

/** Fetch a single refund by Razorpay refund ID for reconciliation. */
async function fetchRefund(razorpayRefundId) {
  if (isMock() || !razorpayRefundId) return null;
  return api('GET', `/refunds/${encodeURIComponent(razorpayRefundId)}`);
}

/** Fetch all refunds associated with a Razorpay payment ID for timeout reconciliation. */
async function fetchPaymentRefunds(razorpayPaymentId) {
  if (isMock() || !razorpayPaymentId) return { items: [] };
  const items = [];
  for (;;) {
    const page = await api('GET', `/payments/${encodeURIComponent(razorpayPaymentId)}/refunds?count=100&skip=${items.length}`);
    if (!Array.isArray(page.items) || (page.items.length && items.some(r => r.id === page.items[0].id))) {
      throw new Error('Incomplete refund history');
    }
    items.push(...page.items);
    if (page.items.length < 100) return { items };
  }
}

async function fetchOrderPayments(orderId) {
  const result = await api('GET', '/orders/' + encodeURIComponent(orderId) + '/payments');
  if (!Array.isArray(result.items) || result.count !== result.items.length) {
    throw new Error('Incomplete payment history');
  }
  return result.items;
}

const publicConfig = () => ({ mode: config.payments.mode, key_id: isMock() ? 'mock' : config.payments.keyId });

module.exports = {
  isMock, createGatewayOrder, refundPayment, fetchPayment, fetchOrderPayments, fetchRefund, fetchPaymentRefunds,
  verifyPaymentSignature, verifyWebhookSignature, signForMock, publicConfig,
};

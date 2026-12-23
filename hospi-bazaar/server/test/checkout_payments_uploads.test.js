'use strict';
const { listingDetails } = require('./fixtures/portalPlan');

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const request = require('supertest');
const bcrypt = require('bcryptjs');

process.env.NODE_ENV = 'test';
const app = require('../src/app');
const { pool } = require('../src/db');
const jobs = require('../src/jobs');
const paymentsService = require('../src/services/payments');

const run = Date.now().toString().slice(-8);
const d4 = run.slice(-4);
const api = (method, url, token) => {
  const r = request(app)[method](url);
  return token ? r.set('Authorization', `Bearer ${token}`) : r;
};

let adminToken;
let catId;
let h1;
let h2;
let s1;
let s2;

const deliveryBody = {
  delivery_address: '15 Link Road',
  delivery_city: 'Bhopal',
  delivery_state: 'Madhya Pradesh',
  delivery_pincode: '462001',
};

before(async () => {
  const [[c]] = await pool.query(`SELECT id FROM categories WHERE slug = 'ot-tables'`);
  catId = c.id;
  const hash = await bcrypt.hash('Pass1234', 4);
  const adminEmail = `cpu.admin.${run}@hb.test`;
  await pool.query(
    `INSERT INTO users (full_name, email, mobile, password_hash, user_type, admin_role) VALUES ('CPU Admin', ?, '9000000020', ?, 'admin', 'super_admin')`,
    [adminEmail, hash]
  );
  adminToken = (await api('post', '/api/auth/login').send({ email: adminEmail, password: 'Pass1234' })).body.token;

  const regHosp = async (tag, gstin) => {
    const email = `cpu.h.${tag}.${run}@hosp.in`;
    const r = await api('post', '/api/auth/register/hospital').send({
      hospital: {
        hospital_name: `CPU Hosp ${tag}`, hospital_type: 'private', registration_number: `CPUH-${tag}-${run}`,
        registered_address: '15 Link Road', city: 'Bhopal', state: 'Madhya Pradesh', pincode: '462001',
        phone: '0755222344', email, contact_person_name: 'Dr C', contact_person_designation: 'MD',
        contact_person_mobile: '9876500021', contact_person_email: email, gstin, pan: gstin.slice(2, 12),
      },
      user: { full_name: `Dr ${tag}`, email, mobile: '9876500021', password: 'Secret123' },
      terms_accepted: true,
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    await pool.query(`UPDATE hospitals SET verification_status = 'verified' WHERE id = ?`, [r.body.user.hospitalId]);
    await pool.query(`UPDATE users SET email_verified_at = NOW() WHERE id = ?`, [r.body.user.id]);
    return { token: r.body.token, hospitalId: r.body.user.hospitalId, userId: r.body.user.id };
  };

  const regSup = async (tag, gstin) => {
    const email = `cpu.s.${tag}.${run}@sup.in`;
    const r = await api('post', '/api/auth/register/supplier').send({
      supplier: {
        company_name: `CPU Sup ${tag}`, supplier_type: 'manufacturer', registered_address: 'Plot 9',
        city: 'Pune', state: 'Maharashtra', pincode: '411001', phone: '0202223344', email,
        pan: gstin.slice(2, 12), gstin, business_proof_type: 'udyam', business_proof_number: `UDY-CPU-${tag}`,
        has_own_factory: true, factory_address: 'Plot 9 Pune', trademark_number: 'TMCPU',
      },
      user: { full_name: `Sup ${tag}`, email, mobile: '9123400021', password: 'Secret123' },
      categories: [catId], brands: ['CPUMed'], service_locations: [{ state: 'Madhya Pradesh', city: 'Bhopal' }],
      bank: { account_holder_name: 'CPU Sup', account_number: '123456789012', ifsc: 'HDFC0001234', cancelled_cheque_url: 'https://files.example.com/c.pdf' },
      documents: [{ document_type: 'factory_license', file_url: 'https://files.example.com/f.pdf' }],
      terms_accepted: true,
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    await pool.query(`UPDATE supplier_verification SET verification_status = 'verified' WHERE supplier_id = ?`, [r.body.user.supplierId]);
    await pool.query(`UPDATE suppliers SET account_status = 'active' WHERE id = ?`, [r.body.user.supplierId]);
    return { token: r.body.token, supplierId: r.body.user.supplierId };
  };

  h1 = await regHosp('a', `23CPUHA${d4}F1Z5`);
  h2 = await regHosp('b', `23CPUHB${d4}F1Z6`);
  s1 = await regSup('one', `27CPUSA${d4}B1Z5`);
  s2 = await regSup('two', `27CPUSB${d4}B1Z6`);
});

after(async () => {
  await pool.end();
});

async function mkProduct(supToken, unitPrice, name, gstRate = 0) {
  const c = await api('post', '/api/supplier/products', supToken).send({
    ...listingDetails,
    category_id: catId, brand: 'CPUMed', name, unit_price: unitPrice, gst_rate: 12,
    stock_status: 'in_stock', min_order_qty: 1, warranty_months: 12,
  });
  assert.equal(c.status, 201, JSON.stringify(c.body));
  await pool.query('UPDATE products SET gst_rate = ? WHERE id = ?', [gstRate, c.body.id]);
  await api('post', `/api/supplier/products/${c.body.id}/submit`, supToken);
  await api('post', `/api/admin/products/${c.body.id}/approve`, adminToken);
  return c.body.id;
}

test('HB-11: negotiation ₹5,000 vs ₹5,001, stale price rejection on checkout, and ₹5,00,000 vs ₹5,00,001 boundaries', async () => {
  // Negotiation boundary: ₹5,000 blocked (400), ₹5,001 allowed (201)
  const p5000 = await mkProduct(s1.token, 5000, `Exact 5000 ${run}`);
  const p5001 = await mkProduct(s1.token, 5001, `Over 5001 ${run}`);
  assert.equal((await api('post', '/api/negotiations', h1.token).send({ product_id: p5000, quantity: 1, offer_amount: 4500 })).status, 400);
  const okNeg = await api('post', '/api/negotiations', h1.token).send({ product_id: p5001, quantity: 1, offer_amount: 4500 });
  assert.equal(okNeg.status, 201);
  await api('post', `/api/negotiations/${okNeg.body.id}/messages`, s1.token).send({ accept: true });
  assert.equal((await api('post', '/api/cart/items/negotiated', h1.token).send({ negotiation_id: okNeg.body.id })).status, 201);

  // Expire lock right before checkout -> 409 CART_PRICE_CHANGED (NOT silent jump to 5001!)
  await pool.query(
    `UPDATE cart_items SET price_locked_until = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE negotiation_id = ?`,
    [okNeg.body.id]
  );
  const staleRes = await api('post', '/api/cart/checkout', h1.token).send({ ...deliveryBody, expected_total: 4500 });
  assert.equal(staleRes.status, 409);
  assert.equal(staleRes.body.details.code, 'CART_PRICE_CHANGED');
  assert.equal(staleRes.body.details.reason, 'price_lock_expired');
  assert.equal(staleRes.body.details.current_total, 5001);

  // Refreshed cart shows listed price 5001; submitting with updated expected_total succeeds
  const refreshed = await api('get', '/api/cart', h1.token);
  assert.equal(refreshed.body.total, 5001);
  const okAfterRefresh = await api('post', '/api/cart/checkout', h1.token).send({ ...deliveryBody, expected_total: 5001 });
  assert.equal(okAfterRefresh.status, 201);

  // Stale expected_total on listed price change
  const pDynamic = await mkProduct(s1.token, 10000, `Dynamic ${run}`);
  await api('post', '/api/cart/items', h1.token).send({ product_id: pDynamic, quantity: 1 });
  const cBefore = (await api('get', '/api/cart', h1.token)).body;
  await api('patch', `/api/supplier/products/${pDynamic}/price-stock`, s1.token).send({ unit_price: 12000, stock_status: 'in_stock' });
  const staleListed = await api('post', '/api/cart/checkout', h1.token).send({ ...deliveryBody, expected_total: cBefore.total });
  assert.equal(staleListed.status, 409);
  assert.equal(staleListed.body.details.code, 'CART_PRICE_CHANGED');
  assert.equal(staleListed.body.details.current_total, 12000);
  // Clean up cart line
  const cAfter = (await api('get', '/api/cart', h1.token)).body;
  await api('delete', `/api/cart/items/${cAfter.items[0].id}`, h1.token);

  // Apply the cap to one supplier and keep the other supplier's items in the cart.
  const pS1 = await mkProduct(s1.token, 500000, `Cap S1 ${run}`);
  const pS2 = await mkProduct(s2.token, 500001, `Cap S2 ${run}`);

  await api('post', '/api/cart/items', h1.token).send({ product_id: pS1, quantity: 1 });
  await api('post', '/api/cart/items', h1.token).send({ product_id: pS2, quantity: 1 });
  assert.equal((await api('post', '/api/cart/checkout', h1.token).send(deliveryBody)).status, 409);
  const atCap = await api('post', '/api/cart/checkout', h1.token).send({ ...deliveryBody, supplier_id: s1.supplierId, expected_total: 500000 });
  assert.equal(atCap.status, 201, JSON.stringify(atCap.body));
  assert.equal(atCap.body.orders.length, 1);

  const [[beforeOver]] = await pool.query('SELECT COUNT(*) AS n FROM orders WHERE hospital_id = ?', [h1.hospitalId]);
  const overCap = await api('post', '/api/cart/checkout', h1.token).send({ ...deliveryBody, supplier_id: s2.supplierId, expected_total: 500001 });
  assert.equal(overCap.status, 202, JSON.stringify(overCap.body));
  assert.equal(overCap.body.manual, true);
  const [[afterOver]] = await pool.query('SELECT COUNT(*) AS n FROM orders WHERE hospital_id = ?', [h1.hospitalId]);
  assert.equal(afterOver.n, beforeOver.n);

  // RFQ accept cap: ₹5,00,000 -> 201 vs ₹5,00,001 -> 202
  const rfq = await api('post', '/api/rfqs', h1.token).send({
    title: `Cap RFQ ${run}`, ...deliveryBody, items: [{ category_id: catId, item_name: 'Monitor', quantity: 1 }],
  });
  const rfqId = rfq.body.id;
  const itemId = (await api('get', `/api/supplier/rfqs/${rfqId}`, s1.token)).body.items[0].id;
  const validUntil = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
  const q1 = await api('post', `/api/supplier/rfqs/${rfqId}/quote`, s1.token).send({
    delivery_days: 5, valid_until: validUntil, items: [{ rfq_item_id: itemId, unit_price: 500000, gst_rate: 0 }],
  });
  const q2 = await api('post', `/api/supplier/rfqs/${rfqId}/quote`, s2.token).send({
    delivery_days: 5, valid_until: validUntil, items: [{ rfq_item_id: itemId, unit_price: 500001, gst_rate: 0 }],
  });
  const overRfq = await api('post', `/api/rfqs/${rfqId}/accept`, h1.token).send({ quotation_id: q2.body.id });
  assert.equal(overRfq.status, 202);
  assert.equal(overRfq.body.manual, true);
  const atRfq = await api('post', `/api/rfqs/${rfqId}/accept`, h1.token).send({ quotation_id: q1.body.id });
  assert.equal(atRfq.status, 201);
  assert.equal(atRfq.body.manual, false);
});

test('02.1: reconcile an interrupted payment only after matching capture, including concurrent checks', async () => {
  const pid = await mkProduct(s1.token, 51000, `Recovery ${run}`);
  await api('post', '/api/cart/items', h1.token).send({ product_id: pid, quantity: 1 });
  const co = await api('post', '/api/cart/checkout', h1.token).send(deliveryBody);
  const id = co.body.orders[0].id;
  const path = '/api/orders/' + id;
  await api('post', path + '/confirm', s1.token).send({});
  const start = () => api('post', path + '/pay', h1.token);
  const check = token => api('post', path + '/payment-status', token);
  const [a,b] = await Promise.all([start(), start()]);
  const gateway = a.body.razorpay_order_id;
  assert.ok(gateway);
  assert.equal(b.body.razorpay_order_id, gateway);
  assert.equal((await check(h2.token)).status, 404);
  assert.equal((await check(s1.token)).status, 403);
  const p = { id: 'pay_recovery_' + run, order_id: gateway, amount: a.body.amount_paise, currency: 'INR', status: 'authorized', method: 'card' };
  const { isMock, fetchOrderPayments, fetchPayment } = paymentsService;
  try {
    paymentsService.isMock = () => false;
    paymentsService.fetchPayment = async () => p;
    paymentsService.fetchOrderPayments = async () => { throw Error('timeout'); };
    assert.equal((await start()).status, 503);
    paymentsService.fetchOrderPayments = async () => [p];
    const verify = await api('post', '/api/payments/verify', h1.token).send({
      razorpay_order_id: gateway, razorpay_payment_id: p.id, razorpay_signature: paymentsService.signForMock(gateway, p.id),
    });
    assert.equal(verify.status, 202);
    assert.equal((await start()).status, 202);
    p.status = 'captured';
    p.amount++;
    assert.equal((await check(h1.token)).status, 409);
    assert.equal((await pool.query('SELECT status FROM orders WHERE id=?',[id]))[0][0].status, 'payment_pending');
    p.amount--;
    const results = await Promise.all([check(h1.token), check(h1.token)]);
    assert.ok(results.every(r => ['captured','closed'].includes(r.body.status)));
    assert.equal((await start()).status, 409);
    const [rows] = await pool.query('SELECT status, razorpay_payment_id FROM payments WHERE order_id=?',[id]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, 'captured');
    assert.equal(rows[0].razorpay_payment_id, p.id);
    assert.equal((await pool.query('SELECT id FROM supplier_payouts WHERE order_id=?',[id]))[0].length, 1);
  } finally { Object.assign(paymentsService, { isMock, fetchOrderPayments, fetchPayment }); }
});

test('HB-12: payment reference preservation, out-of-order events, partial refund failure & retry recovery', async () => {
  const pid = await mkProduct(s1.token, 50000, `Refund Bed ${run}`);
  await api('post', '/api/cart/items', h1.token).send({ product_id: pid, quantity: 1 });
  const co = await api('post', '/api/cart/checkout', h1.token).send(deliveryBody);
  const oid = co.body.orders[0].id;
  await api('post', `/api/orders/${oid}/confirm`, s1.token).send({});

  // Start online payment -> capture via signed verify
  const payStart = await api('post', `/api/orders/${oid}/pay`, h1.token);
  const rzpOrd = payStart.body.razorpay_order_id;
  const sig = paymentsService.signForMock(rzpOrd, `pay_first_${run}`);
  assert.equal((await api('post', '/api/payments/verify', h1.token).send({
    razorpay_order_id: rzpOrd, razorpay_payment_id: `pay_first_${run}`, razorpay_signature: sig, method: 'card',
  })).status, 200);

  // Repeated capture with same payment id is idempotent
  assert.equal((await api('post', '/api/payments/verify', h1.token).send({
    razorpay_order_id: rzpOrd, razorpay_payment_id: `pay_first_${run}`, razorpay_signature: sig, method: 'card',
  })).status, 200);

  // Conflicting payment id on same order id is rejected (409) and original reference is preserved
  const sigConflict = paymentsService.signForMock(rzpOrd, `pay_conflict_${run}`);
  assert.equal((await api('post', '/api/payments/verify', h1.token).send({
    razorpay_order_id: rzpOrd, razorpay_payment_id: `pay_conflict_${run}`, razorpay_signature: sigConflict,
  })).status, 409);

  // Out-of-order payment.failed webhook after capture leaves payment captured
  const failPayload = JSON.stringify({ event: 'payment.failed', payload: { payment: { entity: { order_id: rzpOrd, error_description: 'late fail' } } } });
  const failSig = crypto.createHmac('sha256', 'mock-secret-not-for-production').update(failPayload).digest('hex');
  assert.equal((await request(app).post('/api/payments/webhook').set('x-razorpay-signature', failSig).set('Content-Type', 'application/json').send(failPayload)).status, 200);
  const [[payRow]] = await pool.query('SELECT status, razorpay_payment_id FROM payments WHERE razorpay_order_id = ?', [rzpOrd]);
  assert.equal(payRow.status, 'captured');
  assert.equal(payRow.razorpay_payment_id, `pay_first_${run}`);

  // Add a second captured payment row to simulate multi-payment partial failure recovery
  await pool.query(
    `INSERT INTO payments (order_id, razorpay_order_id, razorpay_payment_id, amount, method, status, captured_at)
     VALUES (?, ?, ?, 10000, 'card', 'captured', NOW())`,
    [oid, `order_second_${run}`, `pay_second_${run}`]
  );

  await api('post', `/api/orders/${oid}/dispatch`, s1.token).send({ carrier_name: 'VRL', supplier_invoice_number: `INV-R-${run}` });
  await api('post', `/api/orders/${oid}/mark-delivered`, s1.token);
  const dis = await api('post', `/api/orders/${oid}/dispute`, h1.token).send({ reason: 'Defective hydraulics on arrival' });
  assert.equal(dis.status, 201);

  // Disputed payout cannot be released
  const [[po]] = await pool.query('SELECT id, status FROM supplier_payouts WHERE order_id = ?', [oid]);
  assert.equal(po.status, 'held');
  assert.equal((await api('post', `/api/admin/payouts/${po.id}/release`, adminToken).send({ bank_reference: 'UTR-NO' })).status, 409);

  // Stub refundPayment: first payment succeeds, second payment throws gateway timeout
  const origRefund = paymentsService.refundPayment;
  const calls = [];
  let failSecond = true;
  paymentsService.refundPayment = async ({ razorpayPaymentId, amount }) => {
    calls.push(razorpayPaymentId);
    if (failSecond && razorpayPaymentId === `pay_second_${run}`) {
      const err = new Error('Gateway timeout on second refund');
      err.status = 502;
      throw err;
    }
    return { id: `rfnd_stub_${razorpayPaymentId}`, status: 'processed' };
  };

  try {
    const partialRes = await api('post', `/api/admin/disputes/${dis.body.id}/resolve`, adminToken).send({
      resolution: 'refund', note: 'Refunding damaged delivery',
    });
    assert.equal(partialRes.status, 502);
    assert.equal(partialRes.body.details.code, 'REFUND_PARTIAL_OR_FAILED');
    assert.equal(calls.length, 2);

    const [[disMid]] = await pool.query('SELECT status FROM order_disputes WHERE id = ?', [dis.body.id]);
    const [[poMid]] = await pool.query('SELECT status FROM supplier_payouts WHERE order_id = ?', [oid]);
    assert.equal(disMid.status, 'open');
    assert.equal(poMid.status, 'held');

    // Check DB state: pay_first refunded/processed, pay_second captured/failed, dispute still open, payout still held
    const [rfRows1] = await pool.query(
      `SELECT r.status, r.failure_reason, p.razorpay_payment_id, p.status AS pay_status
         FROM refunds r JOIN payments p ON p.id = r.payment_id WHERE p.order_id = ? ORDER BY r.id`, [oid]
    );
    assert.equal(rfRows1[0].status, 'processed');
    assert.equal(rfRows1[0].pay_status, 'refunded');
    assert.equal(rfRows1[1].status, 'failed');
    assert.equal(rfRows1[1].pay_status, 'captured');
    assert.match(rfRows1[1].failure_reason, /Gateway timeout/);

    // Out-of-order capture webhook on already-refunded pay_first must NOT overwrite refunded -> captured
    const lateCap = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { order_id: rzpOrd, id: `pay_first_${run}`, method: 'card' } } } });
    const lateSig = crypto.createHmac('sha256', 'mock-secret-not-for-production').update(lateCap).digest('hex');
    assert.equal((await request(app).post('/api/payments/webhook').set('x-razorpay-signature', lateSig).set('Content-Type', 'application/json').send(lateCap)).status, 200);
    const [[p1AfterLate]] = await pool.query('SELECT status FROM payments WHERE razorpay_order_id = ?', [rzpOrd]);
    assert.equal(p1AfterLate.status, 'refunded');

    // Now retry when gateway recovers: pay_first must NOT be called again!
    calls.length = 0;
    failSecond = false;
    const retryRes = await api('post', `/api/admin/disputes/${dis.body.id}/resolve`, adminToken).send({
      resolution: 'refund', note: 'Retrying refund resolution',
    });
    assert.equal(retryRes.status, 200, JSON.stringify(retryRes.body));
    assert.deepEqual(calls, [`pay_second_${run}`]);

    const ordAfter = await api('get', `/api/orders/${oid}`, adminToken);
    assert.equal(ordAfter.body.order.status, 'cancelled');
    assert.equal(ordAfter.body.payout.status, 'reversed');
    assert.equal(ordAfter.body.refunds.length, 2);
    assert.ok(ordAfter.body.refunds.every((r) => r.status === 'processed'));
  } finally {
    paymentsService.refundPayment = origRefund;
  }
});

async function mkPaidDisputedOrder(tag, amount = 40000) {
  const pid = await mkProduct(s1.token, amount, `Async Refund ${tag} ${run}`);
  await api('post', '/api/cart/items', h1.token).send({ product_id: pid, quantity: 1 });
  const co = await api('post', '/api/cart/checkout', h1.token).send(deliveryBody);
  const oid = co.body.orders[0].id;
  await api('post', `/api/orders/${oid}/confirm`, s1.token).send({});
  const payStart = await api('post', `/api/orders/${oid}/pay`, h1.token);
  const rzpOrd = payStart.body.razorpay_order_id;
  const rzpPay = `pay_${tag}_${run}`;
  const sig = paymentsService.signForMock(rzpOrd, rzpPay);
  assert.equal((await api('post', '/api/payments/verify', h1.token).send({
    razorpay_order_id: rzpOrd, razorpay_payment_id: rzpPay, razorpay_signature: sig, method: 'card',
  })).status, 200);
  await api('post', `/api/orders/${oid}/dispatch`, s1.token).send({ carrier_name: 'Gati', supplier_invoice_number: `INV-${tag}-${run}` });
  await api('post', `/api/orders/${oid}/mark-delivered`, s1.token);
  const dis = await api('post', `/api/orders/${oid}/dispute`, h1.token).send({ reason: `Dispute ${tag} defective unit` });
  assert.equal(dis.status, 201);
  return { oid, disId: dis.body.id, rzpOrd, rzpPay };
}

function sendSignedWebhook(payloadObj) {
  const raw = JSON.stringify(payloadObj);
  const sig = crypto.createHmac('sha256', 'mock-secret-not-for-production').update(raw).digest('hex');
  return request(app).post('/api/payments/webhook').set('x-razorpay-signature', sig).set('Content-Type', 'application/json').send(raw);
}

test('HB-12: partial refunds accumulate once, hold payout and retry only the balance', async () => {
  const { oid, disId, rzpPay } = await mkPaidDisputedOrder('parts');
  const event = (suffix, amount) => sendSignedWebhook({
    event: 'refund.processed',
    payload: { refund: { entity: { id: `rfnd_${suffix}_${run}`, payment_id: rzpPay, status: 'processed', amount } } },
  });
  for (const suffix of ['first', 'first', 'second']) assert.equal((await event(suffix, 10001)).status, 200);
  assert.equal((await event('first', 10002)).status, 409);
  assert.equal((await event('too_large', 4000000)).status, 409);
  const state = async () => (await pool.query(
    `SELECT p.status payment, d.status dispute, sp.status payout, o.status order_status,
       (SELECT SUM(amount) FROM refunds WHERE payment_id=p.id AND status='processed') refunded
       FROM payments p JOIN orders o ON o.id=p.order_id JOIN order_disputes d ON d.order_id=o.id
       JOIN supplier_payouts sp ON sp.order_id=o.id WHERE o.id=?`, [oid]))[0][0];
  assert.deepEqual(await state(), { payment: 'partially_refunded', dispute: 'open', payout: 'held', order_status: 'delivered', refunded: 200.02 });
  const original = paymentsService.refundPayment;
  try {
    let requested;
    paymentsService.refundPayment = async ({ amount }) => {
      requested = amount;
      return { id: `rfnd_rest_${run}`, status: 'processed', amount: 3979998, payment_id: rzpPay };
    };
    const result = await api('post', `/api/admin/disputes/${disId}/resolve`, adminToken).send({ resolution: 'refund', note: 'Refund the balance' });
    assert.equal(requested, 39799.98);
    assert.equal(result.status, 200);
    assert.equal((await event('rest', 3979998)).status, 200);
    assert.deepEqual(await state(), { payment: 'refunded', dispute: 'resolved_refund', payout: 'reversed', order_status: 'cancelled', refunded: 40000 });
  } finally { paymentsService.refundPayment = original; }
});

test('HB-12: recover a missed external partial refund before submitting the balance', async () => {
  const { oid, disId, rzpPay } = await mkPaidDisputedOrder('missed');
  const { isMock, fetchPaymentRefunds, refundPayment } = paymentsService;
  try {
    paymentsService.isMock = () => false;
    let requested;
    paymentsService.refundPayment = async ({ amount }) => {
      requested = amount;
      return { id: `rfnd_balance_${run}`, status: 'processed', amount: 3990000, payment_id: rzpPay };
    };
    const resolve = () => api('post', `/api/admin/disputes/${disId}/resolve`, adminToken)
      .send({ resolution: 'refund', note: 'Refund remaining balance' });
    paymentsService.fetchPaymentRefunds = async () => { throw new Error('Unavailable'); };
    assert.equal((await resolve()).status, 502);
    assert.equal(requested, undefined);
    paymentsService.fetchPaymentRefunds = async () => ({
      items: [{ id: `rfnd_external_${run}`, payment_id: rzpPay, amount: 10000, status: 'processed' }],
    });
    assert.equal((await resolve()).status, 200);
    assert.equal(requested, 39900);
    const [[order]] = await pool.query('SELECT status FROM orders WHERE id=?', [oid]);
    assert.equal(order.status, 'cancelled');
  } finally { Object.assign(paymentsService, { isMock, fetchPaymentRefunds, refundPayment }); }
});

test('HB-12 async refunds: pending->failed, pending->processed, early/out-of-order webhooks, and release guards', async () => {
  const { oid, disId, rzpPay } = await mkPaidDisputedOrder('async1');
  const origRefund = paymentsService.refundPayment;
  const origFetchRefund = paymentsService.fetchRefund;
  const origFetchPayRefunds = paymentsService.fetchPaymentRefunds;

  try {
    // 1. Gateway returns pending (non-final). Payment MUST stay captured, dispute open, payout held, order NOT cancelled.
    let step = 1;
    paymentsService.refundPayment = async ({ notes }) => {
      if (step === 1) return { id: `rfnd_pend1_${run}`, status: 'pending', notes };
      return { id: `rfnd_pend2_${run}`, status: 'pending', notes };
    };
    paymentsService.fetchRefund = async (id) => ({ id, status: 'pending' });

    const pendRes = await api('post', `/api/admin/disputes/${disId}/resolve`, adminToken).send({
      resolution: 'refund', note: 'Initiating async refund',
    });
    assert.equal(pendRes.status, 202, JSON.stringify(pendRes.body));
    assert.equal(pendRes.body.pending, true);

    const [[pay1]] = await pool.query('SELECT status FROM payments WHERE order_id = ?', [oid]);
    const [[ord1]] = await pool.query('SELECT status FROM orders WHERE id = ?', [oid]);
    const [[dis1]] = await pool.query('SELECT status FROM order_disputes WHERE id = ?', [disId]);
    const [[po1]] = await pool.query('SELECT id, status FROM supplier_payouts WHERE order_id = ?', [oid]);
    const [[rf1]] = await pool.query('SELECT status, razorpay_refund_id FROM refunds WHERE payment_id IN (SELECT id FROM payments WHERE order_id = ?)', [oid]);
    assert.equal(pay1.status, 'captured');
    assert.equal(ord1.status, 'delivered');
    assert.equal(dis1.status, 'open');
    assert.equal(po1.status, 'held');
    assert.equal(rf1.status, 'requested');

    // While refund is pending: admin release/close and payout release must be blocked (409)
    assert.equal((await api('post', `/api/admin/disputes/${disId}/resolve`, adminToken).send({
      resolution: 'release', note: 'Trying release mid-refund',
    })).status, 409);
    assert.equal((await api('post', `/api/admin/disputes/${disId}/resolve`, adminToken).send({
      resolution: 'close', note: 'Trying close mid-refund',
    })).status, 409);
    assert.equal((await api('post', `/api/admin/payouts/${po1.id}/release`, adminToken).send({ bank_reference: 'UTR-MID' })).status, 409);

    // 2. refund.failed webhook arrives -> refund failed, payment stays captured, dispute open, order NOT cancelled
    assert.equal((await sendSignedWebhook({
      event: 'refund.failed',
      payload: { refund: { entity: { id: `rfnd_pend1_${run}`, payment_id: rzpPay, status: 'failed', error_description: 'Bank declined refund' } } },
    })).status, 200);

    const [[pay2]] = await pool.query('SELECT status FROM payments WHERE order_id = ?', [oid]);
    const [[ord2]] = await pool.query('SELECT status FROM orders WHERE id = ?', [oid]);
    const [[dis2]] = await pool.query('SELECT status FROM order_disputes WHERE id = ?', [disId]);
    const [[rf2]] = await pool.query('SELECT status, failure_reason FROM refunds WHERE razorpay_refund_id = ?', [`rfnd_pend1_${run}`]);
    assert.equal(pay2.status, 'captured');
    assert.equal(ord2.status, 'delivered');
    assert.equal(dis2.status, 'open');
    assert.equal(rf2.status, 'failed');
    assert.match(rf2.failure_reason, /Bank declined/);

    // 3. Admin retries -> pending again -> simulate webhook arriving BEFORE razorpay_refund_id saved locally (matched by payment_id!)
    step = 2;
    const retryPend = await api('post', `/api/admin/disputes/${disId}/resolve`, adminToken).send({
      resolution: 'refund', note: 'Retrying after bank error',
    });
    assert.equal(retryPend.status, 202);
    // Clear razorpay_refund_id to test webhook arrival before local gateway reference persistence
    await pool.query('UPDATE refunds SET razorpay_refund_id = NULL WHERE payment_id IN (SELECT id FROM payments WHERE order_id = ?)', [oid]);
    assert.equal((await sendSignedWebhook({
      event: 'refund.processed',
      payload: { refund: { entity: { id: `rfnd_early_${run}`, payment_id: rzpPay, status: 'processed', amount: 4000000 } } },
    })).status, 200);

    const [[pay3]] = await pool.query('SELECT status FROM payments WHERE order_id = ?', [oid]);
    const [[ord3]] = await pool.query('SELECT status FROM orders WHERE id = ?', [oid]);
    const [[dis3]] = await pool.query('SELECT status FROM order_disputes WHERE id = ?', [disId]);
    const [[po3]] = await pool.query('SELECT status FROM supplier_payouts WHERE order_id = ?', [oid]);
    const [[rf3]] = await pool.query('SELECT status, razorpay_refund_id FROM refunds WHERE payment_id IN (SELECT id FROM payments WHERE order_id = ?) ORDER BY id DESC LIMIT 1', [oid]);
    assert.equal(rf3.status, 'processed');
    assert.equal(rf3.razorpay_refund_id, `rfnd_early_${run}`);
    assert.equal(pay3.status, 'refunded');
    assert.equal(dis3.status, 'resolved_refund');
    assert.equal(ord3.status, 'cancelled');
    assert.equal(po3.status, 'reversed');

    // 4. Duplicate refund.processed and out-of-order refund.failed after processed must NOT regress state
    assert.equal((await sendSignedWebhook({
      event: 'refund.processed',
      payload: { refund: { entity: { id: `rfnd_early_${run}`, payment_id: rzpPay, status: 'processed' } } },
    })).status, 200);
    assert.equal((await sendSignedWebhook({
      event: 'refund.failed',
      payload: { refund: { entity: { id: `rfnd_early_${run}`, payment_id: rzpPay, status: 'failed', error_description: 'Stale out-of-order fail' } } },
    })).status, 200);
    const [[rf4]] = await pool.query('SELECT status FROM refunds WHERE razorpay_refund_id = ?', [`rfnd_early_${run}`]);
    const [[pay4]] = await pool.query('SELECT status FROM payments WHERE order_id = ?', [oid]);
    assert.equal(rf4.status, 'processed');
    assert.equal(pay4.status, 'refunded');
  } finally {
    paymentsService.refundPayment = origRefund;
    paymentsService.fetchRefund = origFetchRefund;
    paymentsService.fetchPaymentRefunds = origFetchPayRefunds;
  }
});

test('HB-12 timeout reconciliation, concurrent submission guard, zero-payment 409, and offline refund distinction', async () => {
  const { oid, disId, rzpPay } = await mkPaidDisputedOrder('timeout1');
  const origRefund = paymentsService.refundPayment;
  const origFetchPayRefunds = paymentsService.fetchPaymentRefunds;

  try {
    // 1. Ambiguous timeout -> stays requested (gateway_status='ambiguous'), preserves idempotency_key, leaves payment/dispute/order unfinalized
    let createCalls = 0;
    const seenKeys = [];
    paymentsService.refundPayment = async ({ idempotencyKey }) => {
      createCalls += 1;
      seenKeys.push(idempotencyKey);
      const err = new Error('Socket hang up');
      err.status = 504;
      err.ambiguous = true;
      throw err;
    };
    const timeoutRes = await api('post', `/api/admin/disputes/${disId}/resolve`, adminToken).send({
      resolution: 'refund', note: 'Refund with timeout',
    });
    assert.equal(timeoutRes.status, 502);
    assert.equal(timeoutRes.body.details.code, 'REFUND_UNCONFIRMED_TIMEOUT');
    assert.ok(seenKeys[0] && seenKeys[0].length >= 10);

    const [[rfAmb]] = await pool.query('SELECT id, status, gateway_status, idempotency_key FROM refunds WHERE payment_id IN (SELECT id FROM payments WHERE order_id = ?)', [oid]);
    assert.equal(rfAmb.status, 'requested');
    assert.equal(rfAmb.gateway_status, 'ambiguous');
    assert.equal(rfAmb.idempotency_key, seenKeys[0]);

    // 2. Reconcile finds that Razorpay actually created & processed the refund for that idempotency_key -> NO duplicate refundPayment call!
    paymentsService.fetchPaymentRefunds = async () => ({
      items: [{
        id: `rfnd_reconciled_${run}`,
        payment_id: rzpPay,
        status: 'processed',
        notes: { local_refund_id: String(rfAmb.id), idempotency_key: rfAmb.idempotency_key },
      }],
    });
    const recRes = await api('post', `/api/admin/disputes/${disId}/reconcile-refunds`, adminToken);
    assert.equal(recRes.status, 200, JSON.stringify(recRes.body));
    assert.equal(createCalls, 1, 'must NOT issue a second refund when reconciliation finds provider success');
    const [[ordAfter]] = await pool.query('SELECT status FROM orders WHERE id = ?', [oid]);
    assert.equal(ordAfter.status, 'cancelled');

    // 3. Concurrent admin submissions on same dispute are rejected (409)
    const { oid: oid2, disId: dis2 } = await mkPaidDisputedOrder('conc2');
    let releaseFirst;
    try {
      const gate = new Promise((res) => { releaseFirst = res; });
      paymentsService.refundPayment = async () => {
        await gate;
        return { id: `rfnd_conc_${run}`, status: 'processed' };
      };
      // Invoke .then() immediately because Superagent requests are lazy until awaited/.then().
      const pReq1 = api('post', `/api/admin/disputes/${dis2}/resolve`, adminToken).send({ resolution: 'refund', note: 'First concurrent' }).then((r) => r);
      await new Promise((r) => setTimeout(r, 150));
      const pReq2 = await api('post', `/api/admin/disputes/${dis2}/resolve`, adminToken).send({ resolution: 'refund', note: 'Second concurrent' });
      assert.equal(pReq2.status, 409);
      releaseFirst();
      releaseFirst = null;
      assert.equal((await pReq1).status, 200);
      const [[ord2]] = await pool.query('SELECT status FROM orders WHERE id = ?', [oid2]);
      assert.equal(ord2.status, 'cancelled');
    } finally {
      if (releaseFirst) releaseFirst();
    }

    // 4. Dispute on order with ZERO refundable payments must fail explicitly (409), NOT falsely resolve
    const pidZero = await mkProduct(s1.token, 10000, `Zero Pay ${run}`);
    await api('post', '/api/cart/items', h1.token).send({ product_id: pidZero, quantity: 1 });
    const coZero = await api('post', '/api/cart/checkout', h1.token).send(deliveryBody);
    const oidZero = coZero.body.orders[0].id;
    await pool.query(`UPDATE orders SET status = 'delivered' WHERE id = ?`, [oidZero]);
    const disZero = await api('post', `/api/orders/${oidZero}/dispute`, h1.token).send({ reason: 'Zero payment dispute guard check' });
    assert.equal(disZero.status, 201);
    const zeroRes = await api('post', `/api/admin/disputes/${disZero.body.id}/resolve`, adminToken).send({ resolution: 'refund', note: 'No captured payment exists' });
    assert.equal(zeroRes.status, 409);

    // 5. Offline payment refund stays distinct (refund_channel='offline', razorpay_refund_id=NULL)
    const { oid: oidOff, disId: disOff } = await mkPaidDisputedOrder('offline1');
    await pool.query(`UPDATE payments SET razorpay_order_id = ?, razorpay_payment_id = NULL, method = 'bank_transfer' WHERE order_id = ?`, [`OFFLINE-${oidOff}-1`, oidOff]);
    let rzpCalledForOffline = false;
    paymentsService.refundPayment = async () => { rzpCalledForOffline = true; return { id: 'bad', status: 'processed' }; };
    const offRes = await api('post', `/api/admin/disputes/${disOff}/resolve`, adminToken).send({ resolution: 'refund', note: 'Offline refund settled via bank' });
    assert.equal(offRes.status, 200);
    assert.equal(rzpCalledForOffline, false);
    const ordOff = await api('get', `/api/orders/${oidOff}`, adminToken);
    assert.equal(ordOff.body.refunds[0].refund_channel, 'offline');
    assert.equal(ordOff.body.refunds[0].razorpay_refund_id, null);
    assert.equal(ordOff.body.refunds[0].status, 'processed');
  } finally {
    paymentsService.refundPayment = origRefund;
    paymentsService.fetchPaymentRefunds = origFetchPayRefunds;
  }
});

test('HB-13: upload content validation rejects MIME spoofing while allowing valid formats and keeping privacy rules', async () => {
  const validPdf = Buffer.from('%PDF-1.4\n%test\n');
  const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const validJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const validWebp = Buffer.from('RIFF\x00\x00\x00\x00WEBP');
  const fakeHtml = Buffer.from('<html><script>alert(1)</script></html>');

  // Registration upload rejects spoofed PDF and mismatched PNG->JPEG
  const spoofReg = await api('post', '/api/uploads/registration')
    .attach('file', fakeHtml, { filename: 'evil.pdf', contentType: 'application/pdf' });
  assert.equal(spoofReg.status, 415);

  const mismatchReg = await api('post', '/api/uploads/registration')
    .attach('file', validPng, { filename: 'photo.jpg', contentType: 'image/jpeg' });
  assert.equal(mismatchReg.status, 415);

  const okReg = await api('post', '/api/uploads/registration')
    .attach('file', validPdf, { filename: 'license.pdf', contentType: 'application/pdf' });
  assert.equal(okReg.status, 201);
  assert.match(okReg.body.url, /^\/files\/[a-f0-9]{32}\.pdf$/);

  // Authenticated upload rejects spoofed PNG, accepts valid JPEG/WebP
  const spoofAuth = await api('post', '/api/uploads?visibility=public', s1.token)
    .attach('file', fakeHtml, { filename: 'evil.png', contentType: 'image/png' });
  assert.equal(spoofAuth.status, 415);

  const okJpg = await api('post', '/api/uploads?visibility=public', s1.token)
    .attach('file', validJpg, { filename: 'bed.jpg', contentType: 'image/jpeg' });
  assert.equal(okJpg.status, 201);
  assert.match(okJpg.body.url, /^\/uploads\/[a-f0-9]{32}\.jpg$/);

  const okWebp = await api('post', '/api/uploads?visibility=private', h1.token)
    .attach('file', validWebp, { filename: 'doc.webp', contentType: 'image/webp' });
  assert.equal(okWebp.status, 201);
  const privName = okWebp.body.url.split('/').pop();

  // Privacy rules preserved: owner gets signed link (200), other hospital denied (403), /uploads returns 404
  assert.equal((await api('get', `/api/uploads/link/${privName}`, h1.token)).status, 200);
  assert.equal((await api('get', `/api/uploads/link/${privName}`, h2.token)).status, 403);
  assert.equal((await api('get', `/uploads/${privName}`)).status, 404);
});

test('HB-14: health DB check, job advisory lock/stop, and isolated login rate-limit check', async () => {
  const health = await api('get', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.ok, true);
  assert.equal(health.body.db, 'up');

  let ran = 0;
  await jobs.withJobLock(`hb_test_lock_${run}`, async () => { ran += 1; });
  assert.equal(ran, 1);
  const handle = jobs.start(60000);
  handle.stop();

  // Verify shared-IP login key isolation and /api/auth/me not counted in login limit
  const prevLimitFlag = process.env.ENABLE_RATE_LIMITS;
  process.env.ENABLE_RATE_LIMITS = '1';
  try {
    for (let i = 0; i < 25; i++) {
      const me = await api('get', '/api/auth/me', h1.token);
      assert.equal(me.status, 200);
    }
    // GET reads on /api/rfqs are exempt from write limiter
    for (let i = 0; i < 125; i++) {
      const r = await api('get', '/api/rfqs', h1.token);
      assert.equal(r.status, 200);
    }
    // Exhaust login quota for wrong1@test.in (20 attempts, each returns 401 before 429 on 21st)
    for (let i = 0; i < 20; i++) {
      const bad = await api('post', '/api/auth/login').send({ email: `wrong1.${run}@test.in`, password: 'bad' });
      assert.equal(bad.status, 401);
    }
    const locked1 = await api('post', '/api/auth/login').send({ email: `wrong1.${run}@test.in`, password: 'bad' });
    assert.equal(locked1.status, 429);

    // Different email from same IP is NOT blocked!
    const otherUser = await api('post', '/api/auth/login').send({ email: `wrong2.${run}@test.in`, password: 'bad' });
    assert.equal(otherUser.status, 401);
  } finally {
    if (prevLimitFlag === undefined) delete process.env.ENABLE_RATE_LIMITS;
    else process.env.ENABLE_RATE_LIMITS = prevLimitFlag;
  }
});

test('HB-15: §17 manual orders (cart & RFQ > ₹5L) require supplier confirmation before payment, reject/fulfil cleanly, and EMI eligibility', async () => {
  // 1. Over-cap RFQ (> ₹5L) -> manual request -> admin creates order -> pending_supplier_confirmation -> supplier rejects -> cancelled
  const rfqOver = await api('post', '/api/rfqs', h1.token).send({
    title: `Manual RFQ Reject ${run}`, delivery_address: '10 Road', delivery_city: 'Bhopal',
    delivery_state: 'Madhya Pradesh', delivery_pincode: '462001',
    items: [{ category_id: catId, item_name: 'OT Suite', quantity: 1 }],
  });
  const rfqDet = await api('get', `/api/supplier/rfqs/${rfqOver.body.id}`, s1.token);
  const qOver = await api('post', `/api/supplier/rfqs/${rfqOver.body.id}/quote`, s1.token).send({
    delivery_days: 7, valid_until: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10),
    items: [{ rfq_item_id: rfqDet.body.items[0].id, unit_price: 550000, gst_rate: 0 }],
  });
  const reqRfq = await api('post', `/api/rfqs/${rfqOver.body.id}/accept`, h1.token).send({ quotation_id: qOver.body.id });
  assert.equal(reqRfq.status, 202);
  const manRfqOrd = await api('post', '/api/admin/orders', adminToken).send({ manual_request_id: reqRfq.body.manual_request_id });
  assert.equal(manRfqOrd.status, 201);
  const oidRej = manRfqOrd.body.orders[0].id;

  const supViewRej = await api('get', `/api/orders/${oidRej}`, s1.token);
  assert.equal(supViewRej.body.order.status, 'pending_supplier_confirmation');
  assert.deepEqual(supViewRej.body.actions.sort(), ['confirm', 'reject']);
  assert.equal((await api('post', `/api/admin/orders/${oidRej}/payments`, adminToken).send({ amount: 550000, reference: 'UTR-PRE' })).status, 409);
  assert.equal((await api('post', `/api/orders/${oidRej}/reject`, s1.token).send({ reason: 'Out of stock for full OT suite' })).status, 200);
  assert.equal((await api('get', `/api/orders/${oidRej}`, h1.token)).body.order.status, 'cancelled');

  // 2. Over-cap Cart (> ₹5L) -> manual request -> admin creates order -> supplier confirms -> offline payment -> fulfilment completed
  const pidOver = await mkProduct(s1.token, 520000, `Manual Cart Prod ${run}`);
  await api('post', '/api/cart/items', h1.token).send({ product_id: pidOver, quantity: 1 });
  const reqCart = await api('post', '/api/cart/checkout', h1.token).send(deliveryBody);
  assert.equal(reqCart.status, 202);
  const manCartOrd = await api('post', '/api/admin/orders', adminToken).send({ manual_request_id: reqCart.body.manual_request_id });
  assert.equal(manCartOrd.status, 201);
  const oidOk = manCartOrd.body.orders[0].id;

  assert.equal((await api('get', `/api/orders/${oidOk}`, adminToken)).body.order.status, 'pending_supplier_confirmation');
  assert.equal((await api('post', `/api/orders/${oidOk}/confirm`, s1.token).send({})).status, 200);
  const hospView = await api('get', `/api/orders/${oidOk}`, h1.token);
  assert.equal(hospView.body.order.status, 'payment_pending');
  assert.ok(!hospView.body.actions.includes('pay'));
  assert.equal(hospView.body.emi_eligible, false);

  assert.equal((await api('post', `/api/admin/orders/${oidOk}/payments`, adminToken).send({ amount: 520000, reference: 'NEFT-MAN-1' })).status, 201);
  assert.equal((await api('post', `/api/orders/${oidOk}/dispatch`, s1.token).send({ carrier_name: 'SafeX', supplier_invoice_number: `INV-M-${run}` })).status, 200);
  assert.equal((await api('post', `/api/orders/${oidOk}/mark-delivered`, s1.token)).status, 200);
  assert.equal((await api('post', `/api/orders/${oidOk}/confirm-delivery`, h1.token)).status, 200);
  assert.equal((await api('get', `/api/orders/${oidOk}`, adminToken)).body.order.status, 'completed');

  // 3. Online EMI eligibility (>= ₹3,000 eligible, < ₹3,000 not eligible) + webhook backfill of EMI method
  const pidSmall = await mkProduct(s1.token, 2500, `Small Item ${run}`);
  const pidEmi = await mkProduct(s1.token, 4000, `EMI Item ${run}`);

  await api('post', '/api/cart/items', h1.token).send({ product_id: pidSmall, quantity: 1 });
  const ordSmall = (await api('post', '/api/cart/checkout', h1.token).send(deliveryBody)).body.orders[0].id;
  await api('post', `/api/orders/${ordSmall}/confirm`, s1.token).send({});
  const paySmall = await api('post', `/api/orders/${ordSmall}/pay`, h1.token);
  assert.equal(paySmall.body.emi_eligible, false);

  await api('post', '/api/cart/items', h1.token).send({ product_id: pidEmi, quantity: 1 });
  const ordEmi = (await api('post', '/api/cart/checkout', h1.token).send(deliveryBody)).body.orders[0].id;
  await api('post', `/api/orders/${ordEmi}/confirm`, s1.token).send({});
  const payEmi = await api('post', `/api/orders/${ordEmi}/pay`, h1.token);
  assert.equal(payEmi.body.emi_eligible, true);
  const emiSig = paymentsService.signForMock(payEmi.body.razorpay_order_id, `pay_emi_${run}`);
  assert.equal((await api('post', '/api/payments/verify', h1.token).send({
    razorpay_order_id: payEmi.body.razorpay_order_id, razorpay_payment_id: `pay_emi_${run}`, razorpay_signature: emiSig,
  })).status, 200);
  // Simulate webhook arriving afterward with method='emi'
  assert.equal((await sendSignedWebhook({
    event: 'payment.captured',
    payload: { payment: { entity: { order_id: payEmi.body.razorpay_order_id, id: `pay_emi_${run}`, method: 'emi' } } },
  })).status, 200);
  const emiView = await api('get', `/api/orders/${ordEmi}`, h1.token);
  assert.equal(emiView.body.payments[0].method, 'emi');
  assert.equal(emiView.body.payments[0].is_emi, 1);
});

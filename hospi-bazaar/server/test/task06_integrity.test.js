'use strict';
const { listingDetails, serviceEvidence } = require('./fixtures/portalPlan');

// Task 06: business flow & financial integrity regression and concurrency tests.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const request = require('supertest');
const bcrypt = require('bcryptjs');

process.env.NODE_ENV = 'test';
const app = require('../src/app');
const { pool, withTransaction } = require('../src/db');
const paymentsService = require('../src/services/payments');
const ordersService = require('../src/services/orders');
const invoiceModule = require('../src/services/invoice');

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

const deliveryBody = {
  delivery_address: '21 Integrity Lane',
  delivery_city: 'Bhopal',
  delivery_state: 'Madhya Pradesh',
  delivery_pincode: '462001',
};

function sendSignedWebhook(payloadObj) {
  const raw = JSON.stringify(payloadObj);
  const sig = crypto.createHmac('sha256', 'mock-secret-not-for-production').update(raw).digest('hex');
  return request(app)
    .post('/api/payments/webhook')
    .set('x-razorpay-signature', sig)
    .set('Content-Type', 'application/json')
    .send(raw);
}

async function mkProduct(supToken, unitPrice, name, gstRate = 0, warrantyMonths = 12) {
  const c = await api('post', '/api/supplier/products', supToken).send({
    ...listingDetails,
    category_id: catId, brand: 'T06Med', name, unit_price: unitPrice, gst_rate: 12,
    stock_status: 'in_stock', min_order_qty: 1, warranty_months: 12,
  });
  assert.equal(c.status, 201, JSON.stringify(c.body));
  await pool.query('UPDATE products SET gst_rate = ?, warranty_months = ? WHERE id = ?', [gstRate, warrantyMonths, c.body.id]);
  assert.equal((await api('post', `/api/supplier/products/${c.body.id}/submit`, supToken)).status, 200);
  assert.equal((await api('post', `/api/admin/products/${c.body.id}/approve`, adminToken)).status, 200);
  return c.body.id;
}

async function mkOrderFromCart(prodId, qty = 1) {
  assert.equal((await api('post', '/api/cart/items', h1.token).send({ product_id: prodId, quantity: qty })).status, 201);
  const co = await api('post', '/api/cart/checkout', h1.token).send(deliveryBody);
  assert.equal(co.status, 201, JSON.stringify(co.body));
  return co.body.orders[0].id;
}

before(async () => {
  const [[c]] = await pool.query(`SELECT id FROM categories WHERE slug = 'ot-tables'`);
  catId = c.id;
  const hash = await bcrypt.hash('Pass1234', 4);
  const adminEmail = `t06.admin.${run}@hb.test`;
  await pool.query(
    `INSERT INTO users (full_name, email, mobile, password_hash, user_type, admin_role) VALUES ('T06 Admin', ?, '9000000060', ?, 'admin', 'super_admin')`,
    [adminEmail, hash]
  );
  adminToken = (await api('post', '/api/auth/login').send({ email: adminEmail, password: 'Pass1234' })).body.token;

  const regHosp = async (tag, gstin) => {
    const email = `t06.h.${tag}.${run}@hosp.in`;
    const r = await api('post', '/api/auth/register/hospital').send({
      hospital: {
        hospital_name: `T06 Hosp ${tag}`, hospital_type: 'private', registration_number: `T06H-${tag}-${run}`,
        registered_address: '21 Integrity Lane', city: 'Bhopal', state: 'Madhya Pradesh', pincode: '462001',
        phone: '0755666777', email, contact_person_name: 'Dr T', contact_person_designation: 'MD',
        contact_person_mobile: '9876600061', contact_person_email: email, gstin, pan: gstin.slice(2, 12),
      },
      user: { full_name: `Dr T06 ${tag}`, email, mobile: '9876600061', password: 'Secret123' },
      terms_accepted: true,
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    await pool.query(`UPDATE hospitals SET verification_status = 'verified' WHERE id = ?`, [r.body.user.hospitalId]);
    await pool.query(`UPDATE users SET email_verified_at = NOW() WHERE id = ?`, [r.body.user.id]);
    return { token: r.body.token, hospitalId: r.body.user.hospitalId, userId: r.body.user.id };
  };

  const regSup = async (tag, gstin) => {
    const email = `t06.s.${tag}.${run}@sup.in`;
    const r = await api('post', '/api/auth/register/supplier').send({
      supplier: {
        company_name: `T06 Sup ${tag}`, supplier_type: 'manufacturer', registered_address: 'Plot 6',
        city: 'Pune', state: 'Maharashtra', pincode: '411001', phone: '0206667788', email,
        pan: gstin.slice(2, 12), gstin, business_proof_type: 'udyam', business_proof_number: `UDY-T06-${tag}`,
        has_own_factory: true, factory_address: 'Plot 6 Pune', trademark_number: 'TMT06',
      },
      user: { full_name: `Sup T06 ${tag}`, email, mobile: '9123600061', password: 'Secret123' },
      categories: [catId], brands: ['T06Med'], service_locations: [{ state: 'Madhya Pradesh', city: 'Bhopal' }],
      bank: { account_holder_name: 'T06 Sup', account_number: '123456789012', ifsc: 'HDFC0001234', cancelled_cheque_url: 'https://files.example.com/c.pdf' },
      documents: [{ document_type: 'factory_license', file_url: 'https://files.example.com/f.pdf' }],
      terms_accepted: true,
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    await pool.query(`UPDATE supplier_verification SET verification_status = 'verified' WHERE supplier_id = ?`, [r.body.user.supplierId]);
    await pool.query(`UPDATE suppliers SET account_status = 'active' WHERE id = ?`, [r.body.user.supplierId]);
    return { token: r.body.token, supplierId: r.body.user.supplierId };
  };

  h1 = await regHosp('a', `23TSXHA${d4}F1Z5`);
  h2 = await regHosp('b', `23TSXHB${d4}F1Z6`);
  s1 = await regSup('one', `27TSXSA${d4}B1Z5`);
});

after(async () => {
  await pool.end();
});

test('Task 06: out-of-stock blocks cart checkout and negotiated cart add', async () => {
  const pid = await mkProduct(s1.token, 12000, `T06 OOS ${run}`);
  assert.equal((await api('post', '/api/cart/items', h1.token).send({ product_id: pid, quantity: 1 })).status, 201);
  assert.equal((await api('patch', `/api/supplier/products/${pid}/price-stock`, s1.token).send({ unit_price: 12000, stock_status: 'out_of_stock' })).status, 200);

  const cart = await api('get', '/api/cart', h1.token);
  assert.equal(cart.body.items[0].out_of_stock, true);
  assert.equal((await api('post', '/api/cart/checkout', h1.token).send(deliveryBody)).status, 409);
  assert.equal((await api('delete', `/api/cart/items/${cart.body.items[0].id}`, h1.token)).status, 200);

  // Negotiated item going out of stock before add-to-cart is rejected
  assert.equal((await api('patch', `/api/supplier/products/${pid}/price-stock`, s1.token).send({ unit_price: 12000, stock_status: 'in_stock' })).status, 200);
  const neg = await api('post', '/api/negotiations', h1.token).send({ product_id: pid, quantity: 1, offer_amount: 10000 });
  assert.equal(neg.status, 201);
  assert.equal((await api('post', `/api/negotiations/${neg.body.id}/messages`, s1.token).send({ accept: true })).status, 201);
  assert.equal((await api('patch', `/api/supplier/products/${pid}/price-stock`, s1.token).send({ unit_price: 12000, stock_status: 'out_of_stock' })).status, 200);
  assert.equal((await api('post', '/api/cart/items/negotiated', h1.token).send({ negotiation_id: neg.body.id })).status, 409);
});

test('Task 06: RFQ lifecycle guards & concurrent quote vs cancel serialization', async () => {
  const validUntil = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
  const rfq1 = await api('post', '/api/rfqs', h1.token).send({
    title: `T06 Manual Withdraw Guard ${run}`, ...deliveryBody, items: [{ category_id: catId, item_name: 'Suite', quantity: 1 }],
  });
  const rfq1Item = (await api('get', `/api/supplier/rfqs/${rfq1.body.id}`, s1.token)).body.items[0].id;
  const q1 = await api('post', `/api/supplier/rfqs/${rfq1.body.id}/quote`, s1.token).send({
    delivery_days: 7, valid_until: validUntil, items: [{ rfq_item_id: rfq1Item, unit_price: 550000, gst_rate: 0 }],
  });
  assert.equal(q1.status, 201);
  const mor = await api('post', `/api/rfqs/${rfq1.body.id}/accept`, h1.token).send({ quotation_id: q1.body.id });
  assert.equal(mor.status, 202);

  // Cannot withdraw quote while manual request is active
  assert.equal((await api('post', `/api/supplier/rfqs/${rfq1.body.id}/withdraw`, s1.token)).status, 409);

  // Concurrent manual conversion only succeeds once
  const [c1, c2] = await Promise.all([
    api('post', '/api/admin/orders', adminToken).send({ manual_request_id: mor.body.manual_request_id }),
    api('post', '/api/admin/orders', adminToken).send({ manual_request_id: mor.body.manual_request_id }),
  ]);
  const statuses = [c1.status, c2.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [201, 409]);

  // Cannot decline after RFQ is awarded
  assert.equal((await api('post', `/api/supplier/rfqs/${rfq1.body.id}/decline`, s1.token)).status, 409);

  // Concurrent cancel vs quote on fresh RFQ
  const rfq2 = await api('post', '/api/rfqs', h1.token).send({
    title: `T06 Race RFQ ${run}`, ...deliveryBody, items: [{ category_id: catId, item_name: 'Bed', quantity: 1 }],
  });
  const rfq2Item = (await api('get', `/api/supplier/rfqs/${rfq2.body.id}`, s1.token)).body.items[0].id;
  const [canc, qt] = await Promise.all([
    api('post', `/api/rfqs/${rfq2.body.id}/cancel`, h1.token),
    api('post', `/api/supplier/rfqs/${rfq2.body.id}/quote`, s1.token).send({
      delivery_days: 5, valid_until: validUntil, items: [{ rfq_item_id: rfq2Item, unit_price: 20000, gst_rate: 0 }],
    }),
  ]);
  assert.equal(canc.status, 200);
  assert.ok([201, 409].includes(qt.status));
  const [[rfq2Row]] = await pool.query('SELECT status FROM rfqs WHERE id = ?', [rfq2.body.id]);
  assert.equal(rfq2Row.status, 'cancelled', 'quote must never revive a cancelled RFQ');
});

test('Task 06: concurrent offline part-payments never collide and enforce exact paise balance', async () => {
  const res = await api('post', '/api/admin/orders', adminToken).send({
    hospital_id: h1.hospitalId,
    supplier_id: s1.supplierId,
    items: [{ item_name: 'Custom OT Light', quantity: 1, unit_price: 600000.01, gst_rate: 0, warranty_months: 12 }],
    ...deliveryBody,
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const oid = res.body.orders[0].id;
  assert.equal((await api('post', `/api/orders/${oid}/confirm`, s1.token).send({})).status, 200);

  const [p1, p2] = await Promise.all([
    api('post', `/api/admin/orders/${oid}/payments`, adminToken).send({ amount: 300000, reference: `NEFT-A-${run}` }),
    api('post', `/api/admin/orders/${oid}/payments`, adminToken).send({ amount: 300000, reference: `NEFT-B-${run}` }),
  ]);
  assert.equal(p1.status, 201, JSON.stringify(p1.body));
  assert.equal(p2.status, 201, JSON.stringify(p2.body));
  assert.equal((await api('post', `/api/admin/orders/${oid}/payments`, adminToken).send({ amount: 0.02, reference: `NEFT-OVR-${run}` })).status, 400);
  const p3 = await api('post', `/api/admin/orders/${oid}/payments`, adminToken).send({ amount: 0.01, reference: `NEFT-FIN-${run}` });
  assert.equal(p3.status, 201);
  assert.equal(p3.body.paid, true);
  assert.equal(p3.body.balance, 0);
});

test('Task 06: late capture webhook on cancelled order alerts admins without resurrecting order', async () => {
  const pid = await mkProduct(s1.token, 15000, `T06 LateCap ${run}`);
  const oid = await mkOrderFromCart(pid);
  assert.equal((await api('post', `/api/orders/${oid}/confirm`, s1.token).send({})).status, 200);
  const start = await api('post', `/api/orders/${oid}/pay`, h1.token);
  const rzpOrd = start.body.razorpay_order_id;
  assert.equal((await api('post', `/api/orders/${oid}/cancel`, h1.token).send({ reason: 'Changed mind' })).status, 200);

  const payId = `pay_late_${run}`;
  const wh = await sendSignedWebhook({
    event: 'payment.captured',
    payload: { payment: { entity: { id: payId, order_id: rzpOrd, amount: start.body.amount_paise, currency: 'INR', status: 'captured', method: 'upi' } } },
  });
  assert.equal(wh.status, 200);

  const [[ord]] = await pool.query('SELECT status FROM orders WHERE id = ?', [oid]);
  const [[pay]] = await pool.query('SELECT status FROM payments WHERE razorpay_order_id = ?', [rzpOrd]);
  const [[aud]] = await pool.query(`SELECT action FROM audit_logs WHERE entity_type = 'order' AND entity_id = ? AND action = 'payment.captured_after_cancel'`, [oid]);
  const [[notif]] = await pool.query(`SELECT event_type FROM notifications WHERE entity_type = 'order' AND entity_id = ? AND event_type = 'payment_needs_review' LIMIT 1`, [oid]);
  assert.equal(ord.status, 'cancelled');
  assert.equal(pay.status, 'captured');
  assert.ok(aud, 'audit log must record captured payment on cancelled order');
  assert.ok(notif, 'admin notification must alert on captured payment on cancelled order');
});

test('Task 06: refund webhook edge cases, immutable failed refund history, invoice after partial refund & completeOrder alert guard', async () => {
  const pid = await mkProduct(s1.token, 20000, `T06 RefEdge ${run}`, 0, 12);
  const oid = await mkOrderFromCart(pid);
  assert.equal((await api('post', `/api/orders/${oid}/confirm`, s1.token).send({})).status, 200);
  const start = await api('post', `/api/orders/${oid}/pay`, h1.token);
  const rzpOrd = start.body.razorpay_order_id;
  const rzpPay = `pay_redge_${run}`;
  assert.equal((await api('post', '/api/payments/verify', h1.token).send({
    razorpay_order_id: rzpOrd, razorpay_payment_id: rzpPay,
    razorpay_signature: paymentsService.signForMock(rzpOrd, rzpPay), method: 'card',
  })).status, 200);
  assert.equal((await api('post', `/api/orders/${oid}/dispatch`, s1.token).send({ carrier_name: 'VRL', supplier_invoice_number: `INV-T06-${run}` })).status, 200);
  assert.equal((await api('post', `/api/orders/${oid}/mark-delivered`, s1.token)).status, 200);
  const dis = await api('post', `/api/orders/${oid}/dispute`, h1.token).send({ reason: 'Checking refund edge cases' });
  assert.equal(dis.status, 201);

  const origBuild = invoiceModule.buildInvoice;
  const origRefund = paymentsService.refundPayment;
  const origFetchRefund = paymentsService.fetchRefund;
  const origFetchPayRefunds = paymentsService.fetchPaymentRefunds;
  const origIsMock = paymentsService.isMock;

  try {
    // 1. Partial refund via webhook (5000.00 of 20000.00) -> invoice still lists original payment + refunded note
    assert.equal((await sendSignedWebhook({
      event: 'refund.processed',
      payload: { refund: { entity: { id: `rfnd_part_${run}`, payment_id: rzpPay, status: 'processed', amount: 500000 } } },
    })).status, 200);

    // Non-refund event with refund entity is ignored
    assert.equal((await sendSignedWebhook({
      event: 'refund.speed_changed',
      payload: { refund: { entity: { id: `rfnd_ignored_${run}`, payment_id: rzpPay, status: 'processed', amount: 1500000 } } },
    })).status, 200);
    const [[ignoredCnt]] = await pool.query(`SELECT COUNT(*) AS n FROM refunds WHERE razorpay_refund_id = ?`, [`rfnd_ignored_${run}`]);
    assert.equal(ignoredCnt.n, 0);

    let capturedInvoicePaymentText = '';
    const { invoiceForOrder } = require('../src/services/invoiceData');
    // Verify PDF endpoint still returns valid PDF bytes
    const pdfRes = await api('get', `/api/orders/${oid}/invoice`, h1.token).buffer(true).parse((res, cb) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.body.subarray(0, 4).toString(), '%PDF');
    // Verify exact payment text handed to buildInvoice includes reference and refunded note
    invoiceModule.buildInvoice = async (d) => { capturedInvoicePaymentText = d.payment; return Buffer.from('%PDF-test'); };
    const [[ordRow]] = await pool.query('SELECT * FROM orders WHERE id = ?', [oid]);
    // Clear module cache only for invoiceData isn't needed if we stub before requiring; require cached ref directly
    delete require.cache[require.resolve('../src/services/invoiceData')];
    await require('../src/services/invoiceData').invoiceForOrder(pool, ordRow);
    invoiceModule.buildInvoice = origBuild;
    assert.match(capturedInvoicePaymentText, new RegExp(rzpPay));
    assert.match(capturedInvoicePaymentText, /refunded/i);
    assert.ok(invoiceForOrder);

    // 2. Late refund.created (pending) after refund.failed for the same razorpay_refund_id must NOT regress status
    paymentsService.refundPayment = async () => ({ id: `rfnd_fail1_${run}`, status: 'pending' });
    const pend = await api('post', `/api/admin/disputes/${dis.body.id}/resolve`, adminToken).send({ resolution: 'refund', note: 'Refund remaining 15000' });
    assert.equal(pend.status, 202);
    assert.equal((await sendSignedWebhook({
      event: 'refund.failed',
      payload: { refund: { entity: { id: `rfnd_fail1_${run}`, payment_id: rzpPay, status: 'failed', error_description: 'Declined' } } },
    })).status, 200);
    assert.equal((await sendSignedWebhook({
      event: 'refund.created',
      payload: { refund: { entity: { id: `rfnd_fail1_${run}`, payment_id: rzpPay, status: 'pending', amount: 1500000 } } },
    })).status, 200);
    const [[afterLateCreated]] = await pool.query(`SELECT status FROM refunds WHERE razorpay_refund_id = ?`, [`rfnd_fail1_${run}`]);
    assert.equal(afterLateCreated.status, 'failed');

    // 3. local_refund_id webhook WITHOUT idempotency_key matches pending local row (no duplicate insert!)
    const [[payRow]] = await pool.query('SELECT id FROM payments WHERE order_id = ?', [oid]);
    const localKey = crypto.randomUUID();
    const [insReq] = await pool.query(
      `INSERT INTO refunds (payment_id, dispute_id, refund_channel, idempotency_key, amount, reason, status)
       VALUES (?, ?, 'razorpay', ?, 15000, 'Local null-key test', 'requested')`,
      [payRow.id, dis.body.id, localKey]
    );
    const localRefId = insReq.insertId;
    assert.equal((await sendSignedWebhook({
      event: 'refund.created',
      payload: { refund: { entity: { id: `rfnd_match_${run}`, payment_id: rzpPay, status: 'pending', amount: 1500000, notes: { local_refund_id: String(localRefId) } } } },
    })).status, 200);
    const [[matched]] = await pool.query(`SELECT razorpay_refund_id FROM refunds WHERE id = ?`, [localRefId]);
    assert.equal(matched.razorpay_refund_id, `rfnd_match_${run}`);
    const [[dupCheck]] = await pool.query(`SELECT COUNT(*) AS n FROM refunds WHERE razorpay_refund_id = ?`, [`rfnd_match_${run}`]);
    assert.equal(dupCheck.n, 1);

    // 4. Reconciliation confirms rfnd_match failed; retry preserves rfnd_match row immutably & inserts a NEW row
    paymentsService.isMock = () => false;
    paymentsService.fetchPaymentRefunds = async () => ({ items: [] });
    paymentsService.fetchRefund = async () => ({ id: `rfnd_match_${run}`, payment_id: rzpPay, status: 'failed', amount: 1500000, error_description: 'Bank reject' });
    paymentsService.refundPayment = async ({ idempotencyKey }) => {
      assert.notEqual(idempotencyKey, localKey, 'retry must use a fresh idempotency key');
      return { id: `rfnd_retry_ok_${run}`, payment_id: rzpPay, status: 'processed', amount: 1500000 };
    };
    const retry = await api('post', `/api/admin/disputes/${dis.body.id}/resolve`, adminToken).send({ resolution: 'refund', note: 'Retry balance' });
    assert.equal(retry.status, 200, JSON.stringify(retry.body));
    const [[oldRow]] = await pool.query(`SELECT status, razorpay_refund_id, idempotency_key FROM refunds WHERE id = ?`, [localRefId]);
    assert.equal(oldRow.status, 'failed');
    assert.equal(oldRow.razorpay_refund_id, `rfnd_match_${run}`);
    assert.equal(oldRow.idempotency_key, localKey);
    const [[newRow]] = await pool.query(`SELECT status, idempotency_key FROM refunds WHERE razorpay_refund_id = ?`, [`rfnd_retry_ok_${run}`]);
    assert.equal(newRow.status, 'processed');
    assert.notEqual(newRow.idempotency_key, localKey);

    // 5. Payout/dispute release guards on cancelled order
    assert.equal((await api('post', `/api/admin/disputes/${dis.body.id}/resolve`, adminToken).send({ resolution: 'release', note: 'Too late' })).status, 409);
  } finally {
    invoiceModule.buildInvoice = origBuild;
    paymentsService.refundPayment = origRefund;
    paymentsService.fetchRefund = origFetchRefund;
    paymentsService.fetchPaymentRefunds = origFetchPayRefunds;
    paymentsService.isMock = origIsMock;
  }

  // 6. completeOrder with processed partial refund keeps payout held and sends NO payout_eligible admin alert
  const pid2 = await mkProduct(s1.token, 10000, `T06 HoldAlert ${run}`, 0, 0);
  const oid2 = await mkOrderFromCart(pid2);
  await api('post', `/api/orders/${oid2}/confirm`, s1.token).send({});
  const pay2 = await api('post', `/api/orders/${oid2}/pay`, h1.token);
  await api('post', '/api/payments/verify', h1.token).send({
    razorpay_order_id: pay2.body.razorpay_order_id, razorpay_payment_id: `pay_hold_${run}`,
    razorpay_signature: paymentsService.signForMock(pay2.body.razorpay_order_id, `pay_hold_${run}`), method: 'card',
  });
  await sendSignedWebhook({
    event: 'refund.processed',
    payload: { refund: { entity: { id: `rfnd_hold_${run}`, payment_id: `pay_hold_${run}`, status: 'processed', amount: 100000 } } },
  });
  await withTransaction((conn) => ordersService.completeOrder(conn, oid2, { by: null, note: 'Test partial refund completion' }));
  const [[po2]] = await pool.query('SELECT status FROM supplier_payouts WHERE order_id = ?', [oid2]);
  assert.equal(po2.status, 'held');
  const [[eligNotif]] = await pool.query(`SELECT id FROM notifications WHERE entity_type = 'order' AND entity_id = ? AND event_type = 'payout_eligible' LIMIT 1`, [oid2]);
  assert.equal(eligNotif, undefined, 'must not alert payout_eligible when payout stays held due to refund');
});

test('Task 06: payout release guard, settings bounds, warranty ownership, service close race & EMI cap consistency', async () => {
  // Settings bounds
  assert.equal((await api('put', '/api/admin/settings/platform_fee_percent', adminToken).send({ value: 101 })).status, 400);
  assert.equal((await api('put', '/api/admin/settings/default_gst_rate', adminToken).send({ value: 41 })).status, 400);

  // Create completed order + warranty
  const pid = await mkProduct(s1.token, 4000, `T06 EmiWar ${run}`, 0, 12);
  const oid = await mkOrderFromCart(pid);
  await api('post', `/api/orders/${oid}/confirm`, s1.token).send({});

  // EMI cap consistency on GET /orders/:id
  await api('put', '/api/admin/settings/online_order_cap', adminToken).send({ value: 3500 });
  assert.equal((await api('get', `/api/orders/${oid}`, h1.token)).body.emi_eligible, false);
  await api('put', '/api/admin/settings/online_order_cap', adminToken).send({ value: 500000 });
  assert.equal((await api('get', `/api/orders/${oid}`, h1.token)).body.emi_eligible, true);

  const pay = await api('post', `/api/orders/${oid}/pay`, h1.token);
  await api('post', '/api/payments/mock-capture', h1.token).send({ razorpay_order_id: pay.body.razorpay_order_id, method: 'emi' });

  // Payout cannot be released even if somehow marked eligible while order is not completed
  const [[po]] = await pool.query('SELECT id FROM supplier_payouts WHERE order_id = ?', [oid]);
  await pool.query(`UPDATE supplier_payouts SET status = 'eligible' WHERE id = ?`, [po.id]);
  assert.equal((await api('post', `/api/admin/payouts/${po.id}/release`, adminToken).send({ bank_reference: 'UTR-PREMATURE' })).status, 409);
  await pool.query(`UPDATE supplier_payouts SET status = 'held' WHERE id = ?`, [po.id]);

  await api('post', `/api/orders/${oid}/dispatch`, s1.token).send({ carrier_name: 'Gati', supplier_invoice_number: `INV-W-${run}` });
  await api('post', `/api/orders/${oid}/mark-delivered`, s1.token);
  await api('post', `/api/orders/${oid}/confirm-delivery`, h1.token);

  // Warranty ownership: supplier 403, other hospital 404, owning hospital 200
  const ws = await api('get', '/api/warranties', h1.token);
  const wid = ws.body.warranties.find((w) => w.order_id === oid).id;
  assert.equal((await api('patch', `/api/warranties/${wid}`, s1.token).send({ serial_number: 'BAD-SUP' })).status, 403);
  assert.equal((await api('patch', `/api/warranties/${wid}`, h2.token).send({ serial_number: 'BAD-H2' })).status, 404);
  assert.equal((await api('patch', `/api/warranties/${wid}`, h1.token).send({ serial_number: 'OK-H1' })).status, 200);

  // Concurrent service request close only records one close update
  const sr = await api('post', '/api/service-requests', h1.token).send({ ...(await serviceEvidence(api, h1.token)), warranty_id: wid, issue_summary: 'Close race test', priority: 'normal' });
  assert.equal(sr.status, 201);
  const [cl1, cl2] = await Promise.all([
    api('post', `/api/service-requests/${sr.body.id}/close`, h1.token),
    api('post', `/api/service-requests/${sr.body.id}/close`, h1.token),
  ]);
  assert.deepEqual([cl1.status, cl2.status].sort((a, b) => a - b), [200, 409]);
  const [[closeRows]] = await pool.query(`SELECT COUNT(*) AS n FROM service_request_updates WHERE service_request_id = ? AND new_status = 'closed'`, [sr.body.id]);
  assert.equal(closeRows.n, 1);

  // Cannot release dispute on already-completed order
  await pool.query(`INSERT INTO order_disputes (order_id, raised_by, reason) VALUES (?, ?, 'Post-complete guard test')`, [oid, h1.userId]);
  const [[dRow]] = await pool.query(`SELECT id FROM order_disputes WHERE order_id = ? ORDER BY id DESC LIMIT 1`, [oid]);
  assert.equal((await api('post', `/api/admin/disputes/${dRow.id}/resolve`, adminToken).send({ resolution: 'release', note: 'Already completed' })).status, 409);
});

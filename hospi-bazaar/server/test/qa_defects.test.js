'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const app = require('../src/app');
const { pool } = require('../src/db');
const { signToken } = require('../src/middleware/auth');
const { expireQuotations } = require('../src/jobs');
const { listingDetails } = require('./fixtures/portalPlan');

const run = Date.now().toString().slice(-8);
const address = { address: '20 Test Road', city: 'Bhopal', state: 'Madhya Pradesh', pincode: '462001' };
const password = 'ExampleDefectTests2026';
const api = (method, url, token) => {
  const req = request(server)[method](url);
  return token ? req.set('Authorization', 'Bearer ' + token) : req;
};
const verifiedEmail = (role, n) => 'qa-' + role + '-' + run + '-' + n + '@example.test';
const taxDigits = (n) => String((Number(run) + n) % 10000).padStart(4, '0');
const date = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const expectStatus = (res, status, name) => {
  assert.equal(res.status, status, name);
  return res.body;
};
function expectStatuses(responses, expected) {
  assert.deepEqual(responses.map(({ status }) => status).sort(), expected);
}

let server;
let adminId;
let adminToken;
let categoryId;
before(async () => {
  server = app.listen(0, '127.0.0.1');
  const [admin] = await pool.query(
    "INSERT INTO users (full_name,email,mobile,password_hash,user_type,admin_role) VALUES ('Synthetic Regression Admin',?,?,?,'admin','super_admin')",
    [verifiedEmail('admin', 0), '90' + run, await bcrypt.hash(password, 4)]);
  adminId = admin.insertId;
  adminToken = signToken(adminId, null);
  const [[category]] = await pool.query("SELECT id FROM categories WHERE slug='ot-tables'");
  categoryId = category.id;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  await pool.end();
});

async function hospital(n) {
  const email = verifiedEmail('hospital', n);
  const pan = 'QDHAA' + taxDigits(n) + 'F';
  const response = await api('post', '/api/auth/register/hospital').send({
    hospital: {
      hospital_name: 'Synthetic QA Hospital ' + run + '-' + n, hospital_type: 'private',
      registration_number: 'QD-H-' + run + '-' + n, registered_address: address.address,
      city: address.city, state: address.state, pincode: address.pincode, phone: '0755222333',
      email, contact_person_name: 'Test Buyer', contact_person_designation: 'MD',
      contact_person_mobile: '9876500001', contact_person_email: email, gstin: '23' + pan + '1Z5', pan,
    },
    user: { full_name: 'Test Buyer', email, mobile: '9876500001', password }, terms_accepted: true,
  });
  const { user, token } = expectStatus(response, 201, 'Hospital fixture');
  await pool.query("UPDATE hospitals SET verification_status='verified' WHERE id=?", [user.hospitalId]);
  await pool.query('UPDATE users SET email_verified_at=NOW() WHERE id=?', [user.id]);
  return { token, id: user.hospitalId };
}

async function supplier(n) {
  const email = verifiedEmail('supplier', n);
  const pan = 'QDSAA' + taxDigits(n) + 'B';
  const company = 'Synthetic QA Supplier ' + run + '-' + n;
  const response = await api('post', '/api/auth/register/supplier').send({
    supplier: {
      company_name: company, supplier_type: 'manufacturer', registered_address: 'Plot 8',
      city: 'Pune', state: 'Maharashtra', pincode: '411001', phone: '0202223334', email, pan,
      gstin: '27' + pan + '1Z5', business_proof_type: 'udyam',
      business_proof_number: 'QD-S-' + run + '-' + n, has_own_factory: true,
      factory_address: 'Plot 8 Pune', trademark_number: 'T-QD-' + run + '-' + n,
    },
    user: { full_name: 'Test Supplier', email, mobile: '9123400001', password },
    categories: [categoryId], brands: ['PanelMed'],
    service_locations: [{ state: address.state, city: address.city }], terms_accepted: true,
    bank: {
      account_holder_name: company, account_number: '123456789012', ifsc: 'HDFC0001234',
      cancelled_cheque_url: 'https://files.example.test/check.pdf',
    },
    documents: [{ document_type: 'factory_license', file_url: 'https://files.example.test/license.pdf' }],
  });
  const { user, token } = expectStatus(response, 201, 'Supplier fixture');
  await pool.query("UPDATE supplier_verification SET verification_status='verified' WHERE supplier_id=?", [user.supplierId]);
  await pool.query("UPDATE suppliers SET account_status='active' WHERE id=?", [user.supplierId]);
  return { token, id: user.supplierId };
}

test('SEC-042 rejects JSON above the configured byte limit and preserves invalid JSON handling', async () => {
  const post = (body) => api('post', '/api/auth/login').type('json').send(body);
  const jsonOfSize = (bytes) => {
    const body = JSON.stringify({ note: 'x'.repeat(bytes - Buffer.byteLength('{"note":""}')) });
    assert.equal(Buffer.byteLength(body), bytes);
    return body;
  };
  const limit = 1024 * 1024;
  assert.equal((await post(jsonOfSize(limit - 1))).status, 400);
  assert.equal((await post(jsonOfSize(limit))).status, 400);
  const oversized = await post(jsonOfSize(limit + 1));
  assert.equal(oversized.status, 413);
  assert.deepEqual(oversized.body, { error: 'The request body is too large' });
  assert.deepEqual((await post('{')).body, { error: 'Invalid JSON' });
});

test('SEC-048 successful login sends no-store', async () => {
  const response = await api('post', '/api/auth/login').send({ email: verifiedEmail('admin', 0), password });
  assert.equal(response.status, 200);
  assert.equal(response.headers['cache-control'], 'no-store');
});

test('SEC-048 authenticated profile independently sends no-store', async () => {
  const response = await api('get', '/api/auth/me', adminToken);
  assert.equal(response.status, 200);
  assert.equal(response.body.user.id, adminId);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.equal((await api('get', '/api/auth/me')).status, 401);
});

test('PERF-012 and PERF-013 first quotes on independent records and revisions on one record', async (t) => {
  const buyers = [];
  for (let index = 0; index < 10; index++) buyers.push(await hospital(index));
  const seller = await supplier(20);
  const created = await api('post', '/api/supplier/products', seller.token).send({
    ...listingDetails, category_id: categoryId, name: 'Synthetic Table ' + run, brand: 'PanelMed',
    unit_price: 1000, gst_rate: 12, stock_status: 'in_stock', min_order_qty: 1, warranty_months: 12,
  });
  const productId = expectStatus(created, 201, 'Product fixture').id;
  expectStatus(await api('post', '/api/supplier/products/' + productId + '/submit', seller.token), 200, 'Submit product');
  expectStatus(await api('post', '/api/admin/products/' + productId + '/approve', adminToken), 200, 'Approve product');

  const rfqs = (await Promise.all(buyers.map((buyer, index) => api('post', '/api/rfqs', buyer.token).send({
    title: 'Synthetic Table RFQ ' + run + '-' + index,
    delivery_address: address.address, delivery_city: address.city,
    delivery_state: address.state, delivery_pincode: address.pincode,
    items: [{ category_id: categoryId, item_name: 'Table', quantity: 1 }],
  })))).map(response => expectStatus(response, 201, 'Create RFQ').id);
  const [items] = await pool.query('SELECT id,rfq_id FROM rfq_items WHERE rfq_id IN (?)', [rfqs]);
  assert.equal(items.length, 10);
  const quote = (item, unitPrice) => api('post', '/api/supplier/rfqs/' + item.rfq_id + '/quote', seller.token).send({
    delivery_days: 5, valid_until: date(5),
    items: [{ rfq_item_id: item.id, product_id: productId, unit_price: unitPrice, gst_rate: 12 }],
  });
  expectStatuses(await Promise.all(items.map(item => quote(item, 1000))), Array(10).fill(201));
  const [quotes] = await pool.query(
    'SELECT rfq_id,supplier_id,total_amount FROM quotations WHERE rfq_id IN (?)', [rfqs]);
  assert.equal(quotes.length, 10);
  assert.equal(new Set(quotes.map(row => row.rfq_id)).size, 10);
  assert(quotes.every(row => row.supplier_id === seller.id && row.total_amount === 1120));
  const revisions = await Promise.all([quote(items[0], 1100), quote(items[0], 1200)]);
  expectStatuses(revisions, [201, 201]);
  assert.equal(revisions[0].body.id, revisions[1].body.id);
  const [[updated]] = await pool.query(
    'SELECT q.total_amount, qi.unit_price FROM quotations q JOIN quotation_items qi ON qi.quotation_id=q.id WHERE q.id=?',
    [revisions[0].body.id]);
  assert([1100, 1200].includes(updated.unit_price));
  assert.equal(updated.total_amount, Math.round(updated.unit_price * 1.12));

  const quoteId = revisions[0].body.id;
  await t.test('expiry job preserves a quote renewed after the scan', async (expiryTest) => {
    await pool.query('UPDATE quotations SET valid_until=? WHERE id=?', [date(-2), quoteId]);
    const query = pool.query.bind(pool);
    let renewed = false;
    expiryTest.mock.method(pool, 'query', async (...args) => {
      const result = await query(...args);
      if (typeof args[0] === 'string' && args[0].startsWith('SELECT q.id, q.supplier_id, r.hospital_id')) {
        assert(result[0].some(row => row.id === quoteId));
        await query('UPDATE quotations SET valid_until=? WHERE id=?', [date(5), quoteId]);
        renewed = true;
      }
      return result;
    });
    await expireQuotations();
    assert(renewed);
    const [[row]] = await query('SELECT status FROM quotations WHERE id=?', [quoteId]);
    assert.equal(row.status, 'submitted');
  });

  const buyer = buyers[rfqs.indexOf(items[0].rfq_id)];
  const [award, competingRevision] = await Promise.all([
    api('post', '/api/rfqs/' + items[0].rfq_id + '/accept', buyer.token).send({ quotation_id: quoteId }),
    quote(items[0], 1300),
  ]);
  assert.equal(award.status, 201);
  assert([201, 409].includes(competingRevision.status));
  const [[decided]] = await pool.query('SELECT status,total_amount FROM quotations WHERE id=?', [quoteId]);
  assert.equal(decided.status, 'accepted');
  assert.equal(Number(award.body.order.total_amount), decided.total_amount);

  const threads = (await Promise.all(buyers.map(buyer => api('post', '/api/transport', buyer.token).send({
    destination: address, items: [{ product_id: productId, quantity: 1 }],
  })))).map(response => expectStatus(response, 201, 'Create freight thread').id);
  const freight = (id, amount) => api('post', '/api/transport/' + id + '/quotes', seller.token).send({ amount });
  const accept = (index, id) => api('post', '/api/transport/' + threads[index] + '/quotes/' + id + '/accept', buyers[index].token);
  const freightQuotes = (await Promise.all(threads.map(id => freight(id, '123.45'))))
    .map(response => expectStatus(response, 201, 'Submit freight').id);
  expectStatuses(await Promise.all(freightQuotes.map((id, index) => accept(index, id))), Array(10).fill(200));
  const [accepted] = await pool.query(
    'SELECT thread_id,amount_paise,accepted_at FROM transport_quotes WHERE thread_id IN (?)', [threads]);
  assert.equal(accepted.length, 10);
  assert(accepted.every(row => row.amount_paise === 12345 && row.accepted_at));
  const repeated = await Promise.all([freight(threads[0], '130.00'), freight(threads[0], '130.00')]);
  expectStatuses(repeated, [201, 201]);
  assert.equal(repeated[0].body.id, repeated[1].body.id);
  assert.equal((await accept(0, freightQuotes[0])).status, 409);
  assert.equal((await accept(0, repeated[0].body.id)).status, 200);
  const [versions] = await pool.query(
    'SELECT version,amount_paise FROM transport_quotes WHERE thread_id=? ORDER BY version', [threads[0]]);
  assert.deepEqual(versions, [{ version: 1, amount_paise: 12345 }, { version: 2, amount_paise: 13000 }]);
});

test('PERF-016 concurrent wallet requests reserve and settle one withdrawal', async () => {
  const seller = await supplier(30);
  const withdraw = (key, amount) => api('post', '/api/supplier/wallet/withdrawals', seller.token)
    .send({ request_key: key, amount_paise: amount });
  assert.equal((await withdraw(randomUUID(), 60000)).status, 409, 'First wallet use');
  assert.equal((await api('get', '/api/supplier/wallet', seller.token)).body.balance_paise, 0,
    'Rejected first use does not commit a wallet or balance');
  await pool.query('INSERT INTO supplier_wallets (supplier_id,balance_paise) VALUES (?,100000)', [seller.id]);
  const keys = Array.from({ length: 10 }, () => randomUUID());
  const responses = await Promise.all(keys.map(key => withdraw(key, 60000)));
  expectStatuses(responses, [201, ...Array(9).fill(409)]);
  assert(responses.filter(response => response.status === 409)
    .every(response => response.body.error === 'This amount exceeds your available wallet balance'));
  const winner = responses.findIndex(response => response.status === 201);
  const id = responses[winner].body.id;
  const duplicates = await Promise.all(Array.from({ length: 3 }, () => withdraw(keys[winner], 60000)));
  assert(duplicates.every(response => response.status === 201 && response.body.id === id));
  assert.equal((await withdraw(keys[winner], 10000)).status, 409);

  const snapshot = async () => {
    const [[wallet]] = await pool.query(
      'SELECT balance_paise,reserved_paise FROM supplier_wallets WHERE supplier_id=?', [seller.id]);
    const [[{ count }]] = await pool.query('SELECT COUNT(*) AS count FROM supplier_withdrawals WHERE supplier_id=?', [seller.id]);
    assert.equal(count, 1);
    return wallet;
  };
  assert.deepEqual(await snapshot(), { balance_paise: 100000, reserved_paise: 60000 });
  const settle = (action, details) => api('post', '/api/admin/wallet/withdrawals/' + id, adminToken).send({ action, ...details });
  assert.equal((await settle('approve')).status, 200);
  assert.equal((await settle('mark_uncertain', { note: 'Synthetic transfer needs reconciliation' })).status, 200);
  assert.deepEqual(await snapshot(), { balance_paise: 100000, reserved_paise: 60000 });
  const reference = { bank_reference: 'SYNTHETIC-' + run };
  assert.equal((await settle('record_paid', reference)).status, 200);
  assert.equal((await settle('record_paid', reference)).status, 200);
  assert.deepEqual(await snapshot(), { balance_paise: 40000, reserved_paise: 0 });
  const [entries] = await pool.query(
    'SELECT amount_paise FROM supplier_wallet_entries WHERE supplier_id=? AND event_key=?', [seller.id, 'withdrawal-' + id]);
  assert.deepEqual(entries, [{ amount_paise: -60000 }]);
});

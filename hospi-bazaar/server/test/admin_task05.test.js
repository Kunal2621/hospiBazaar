'use strict';
const { listingDetails } = require('./fixtures/portalPlan');

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const ExcelJS = require('exceljs');
const app = require('../src/app');
const { pool } = require('../src/db');
const { reportPeriod } = require('../src/services/reporting');

const run = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const base = Number(run.slice(-4)) % 8000 + 1000;
const pan = (n) => `ADMTE${String(n % 10000).padStart(4, '0')}F`;
const gst = (n) => `27${pan(n)}1Z5`;
const mob = (n) => `97${String(10000000 + (n % 89999999)).slice(-8)}`;
const mail = (tag) => `t05-${tag}-${run}@example.test`;
const pad = (n) => String(n).padStart(2, '0');
const utcDay = (offset = 0) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

let catId, rootCatId;
let superAdmin, supportAdmin, verifierAdmin, catalogAdmin;
let h1, h2, hUnver, s1, s2, sPendingVer, sPendingUnver, sUnderVer;
let prodApprovedS1, prodPending1, prodPending2, prodDraft;

const auth = (req, token) => (token ? req.set('Authorization', `Bearer ${token}`) : req);
const api = (method, url, token) => auth(request(app)[method](url), token);

async function createAdmin(tag, role) {
  const em = mail(`adm-${tag}`);
  const hash = await bcrypt.hash('Password1', 4);
  const [r] = await pool.query(
    `INSERT INTO users (full_name, email, mobile, password_hash, user_type, admin_role, status, email_verified_at)
     VALUES (?, ?, ?, ?, 'admin', ?, 'active', NOW())`,
    [`Admin ${tag}`, em, mob(base + Math.floor(Math.random() * 50000)), hash, role]
  );
  const login = await request(app).post('/api/auth/login').send({ email: em, password: 'Password1' });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  return { id: r.insertId, email: em, token: login.body.token };
}

async function seedHospital(tag, n, { verify = false, status = 'unverified' } = {}) {
  const em = mail(`h-${tag}`);
  const hash = await bcrypt.hash('Password1', 4);
  const [hr] = await pool.query(
    `INSERT INTO hospitals (hospital_name, hospital_type, registration_number, registered_address, city, state, pincode, phone, email,
       contact_person_name, contact_person_designation, contact_person_mobile, contact_person_email, gstin, pan, verification_status, verified_at)
     VALUES (?, 'private', ?, '10 Health Rd', 'Bhopal', 'Madhya Pradesh', '462001', '07551234567', ?,
       'Dr Buyer', 'Director', ?, ?, ?, ?, ?, ?)`,
    [`T05 Hospital ${tag}`, `T05H-${n}-${run}`, `org-${em}`, mob(n), em, gst(n), pan(n), status, verify ? new Date() : null]
  );
  const [ur] = await pool.query(
    `INSERT INTO users (full_name, email, mobile, password_hash, user_type, status, email_verified_at)
     VALUES (?, ?, ?, ?, 'hospital_user', 'active', NOW())`,
    [`Buyer ${tag}`, em, mob(n + 10), hash]
  );
  await pool.query(
    `INSERT INTO hospital_users (hospital_id, user_id, full_name, mobile, email, role, status) VALUES (?, ?, ?, ?, ?, 'hospital_admin', 'active')`,
    [hr.insertId, ur.insertId, `Buyer ${tag}`, mob(n + 10), em]
  );
  const login = await request(app).post('/api/auth/login').send({ email: em, password: 'Password1' });
  assert.equal(login.status, 200);
  return { hospitalId: hr.insertId, userId: ur.insertId, email: em, token: login.body.token };
}

async function seedSupplier(tag, n, { verifStatus = 'verified', emailVerified = true } = {}) {
  const em = mail(`s-${tag}`);
  const hash = await bcrypt.hash('Password1', 4);
  const [sr] = await pool.query(
    `INSERT INTO suppliers (company_name, supplier_type, registered_address, city, state, pincode, phone, email, pan, gstin,
       business_proof_type, business_proof_number, has_own_factory, account_status)
     VALUES (?, 'manufacturer', '20 Ind Area', 'Pune', 'Maharashtra', '411001', '02012345678', ?, ?, ?,
       'udyam', ?, 0, ?)`,
    [`T05 Supplier ${tag}`, `org-${em}`, pan(n), gst(n), `UDYAM-${n}-${run}`, verifStatus === 'verified' ? 'active' : 'pending']
  );
  await pool.query(
    `INSERT INTO supplier_verification (supplier_id, verification_status, verified_at) VALUES (?, ?, ?)`,
    [sr.insertId, verifStatus, verifStatus === 'verified' ? new Date() : null]
  );
  await pool.query(`INSERT INTO supplier_categories (supplier_id, category_id) VALUES (?, ?)`, [sr.insertId, catId]);
  const [ur] = await pool.query(
    `INSERT INTO users (full_name, email, mobile, password_hash, user_type, status, email_verified_at)
     VALUES (?, ?, ?, ?, 'supplier_user', 'active', ?)`,
    [`Seller ${tag}`, em, mob(n + 20), hash, emailVerified ? new Date() : null]
  );
  await pool.query(
    `INSERT INTO supplier_users (supplier_id, user_id, role, status) VALUES (?, ?, 'owner', 'active')`,
    [sr.insertId, ur.insertId]
  );
  const login = await request(app).post('/api/auth/login').send({ email: em, password: 'Password1' });
  assert.equal(login.status, 200);
  return { supplierId: sr.insertId, userId: ur.insertId, email: em, token: login.body.token };
}

before(async () => {
  const [[root]] = await pool.query('SELECT id FROM categories WHERE parent_id IS NULL ORDER BY id LIMIT 1');
  const [[sub]] = await pool.query('SELECT id FROM categories WHERE parent_id IS NOT NULL ORDER BY id LIMIT 1');
  rootCatId = root.id;
  catId = sub.id;

  superAdmin = await createAdmin('super', 'super_admin');
  supportAdmin = await createAdmin('support', 'support');
  verifierAdmin = await createAdmin('verifier', 'verifier');
  catalogAdmin = await createAdmin('catalog', 'catalog_manager');

  h1 = await seedHospital('H1', base + 100, { verify: true, status: 'verified' });
  h2 = await seedHospital('H2', base + 200, { status: 'under_review' });
  hUnver = await seedHospital('HUnv', base + 300, { status: 'unverified' });

  s1 = await seedSupplier('S1', base + 400, { verifStatus: 'verified' });
  s2 = await seedSupplier('S2', base + 500, { verifStatus: 'verified' });
  sPendingVer = await seedSupplier('SPV', base + 600, { verifStatus: 'pending', emailVerified: true });
  sPendingUnver = await seedSupplier('SPU', base + 700, { verifStatus: 'pending', emailVerified: false });
  sUnderVer = await seedSupplier('SUV', base + 800, { verifStatus: 'under_verification', emailVerified: true });

  // Products
  const mkProd = async (tok, name, price, status = 'pending_approval') => {
    const r = await api('post', '/api/supplier/products', tok).send({
      ...listingDetails,
      category_id: catId, brand: 'T05Brand', name, unit_price: price, gst_rate: 12,
      stock_status: 'in_stock', min_order_qty: 1, warranty_months: 12,
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    if (status === 'pending_approval' || status === 'approved') {
      assert.equal((await api('post', `/api/supplier/products/${r.body.id}/submit`, tok)).status, 200);
    }
    if (status === 'approved') {
      assert.equal((await api('post', `/api/admin/products/${r.body.id}/approve`, catalogAdmin.token)).status, 200);
    }
    return r.body.id;
  };
  prodApprovedS1 = await mkProd(s1.token, `T05 ICU Bed ${run}`, 10000, 'approved');
  prodPending1 = await mkProd(s1.token, `T05 Monitor A ${run}`, 20000, 'pending_approval');
  prodPending2 = await mkProd(s2.token, `T05 Pump B ${run}`, 15000, 'pending_approval');
  prodDraft = await mkProd(s2.token, `T05 Draft C ${run}`, 8000, 'draft');
});

let createdCatIds = [];

after(async () => {
  // Remove synthetic catalog records created by this suite so sibling tests expecting
  // baseline seeded categories/products remain unaffected regardless of test runner ordering.
  try {
    await pool.query(`DELETE FROM order_items WHERE product_id IN (SELECT id FROM products WHERE name LIKE ?)`, [`T05 %${run}%`]);
    await pool.query(`DELETE FROM cart_items WHERE product_id IN (SELECT id FROM products WHERE name LIKE ?)`, [`T05 %${run}%`]);
    await pool.query(`DELETE FROM products WHERE name LIKE ?`, [`T05 %${run}%`]);
    if (createdCatIds.length) {
      await pool.query(`DELETE FROM audit_logs WHERE entity_type = 'category' AND entity_id IN (?)`, [createdCatIds]);
      await pool.query(`DELETE FROM categories WHERE id IN (?)`, [createdCatIds]);
    }
  } catch { /* ignore cleanup errors */ }
  await pool.end();
});

test('sub-role authorization matrix & non-admin denial across all Task 05 endpoints', async () => {
  const approved = await api('get', '/api/admin/hospitals?status=verified', verifierAdmin.token);
  assert.equal(approved.status, 200);
  assert.equal(approved.body.hospitals.find(({ id }) => id === h1.hospitalId).evidence_follow_up, 1);
  // Unauthenticated -> 401
  for (const p of ['/api/admin/analytics', '/api/admin/suppliers/performance', '/api/admin/audit-logs', '/api/admin/categories']) {
    assert.equal((await api('get', p)).status, 401, p);
  }

  // Non-admin -> 403
  for (const tok of [h1.token, s1.token]) {
    for (const p of ['/api/admin/analytics', '/api/admin/suppliers/performance', '/api/admin/suppliers/performance.xlsx', '/api/admin/audit-logs', '/api/admin/categories', '/api/admin/stats']) {
      assert.equal((await api('get', p, tok)).status, 403, p);
    }
    assert.equal((await api('post', '/api/admin/products/bulk', tok).send({ action: 'approve', ids: [prodPending1] })).status, 403);
    assert.equal((await api('post', '/api/admin/suppliers/bulk', tok).send({ action: 'start_verification', ids: [sPendingVer.supplierId] })).status, 403);
    assert.equal((await api('post', '/api/admin/hospitals/bulk', tok).send({ action: 'verify', ids: [h2.hospitalId] })).status, 403);
  }

  // Analytics & supplier performance: super_admin & support only
  assert.equal((await api('get', '/api/admin/analytics', superAdmin.token)).status, 200);
  assert.equal((await api('get', '/api/admin/analytics', supportAdmin.token)).status, 200);
  assert.equal((await api('get', '/api/admin/analytics', verifierAdmin.token)).status, 403);
  assert.equal((await api('get', '/api/admin/analytics', catalogAdmin.token)).status, 403);

  assert.equal((await api('get', '/api/admin/suppliers/performance', supportAdmin.token)).status, 200);
  assert.equal((await api('get', '/api/admin/suppliers/performance', verifierAdmin.token)).status, 403);
  assert.equal((await api('get', '/api/admin/suppliers/performance', catalogAdmin.token)).status, 403);

  // Audit logs: super_admin only
  assert.equal((await api('get', '/api/admin/audit-logs', superAdmin.token)).status, 200);
  for (const tok of [supportAdmin.token, verifierAdmin.token, catalogAdmin.token]) {
    assert.equal((await api('get', '/api/admin/audit-logs', tok)).status, 403);
  }

  // Categories: super_admin & catalog_manager only
  assert.equal((await api('get', '/api/admin/categories', superAdmin.token)).status, 200);
  assert.equal((await api('get', '/api/admin/categories', catalogAdmin.token)).status, 200);
  assert.equal((await api('get', '/api/admin/categories', verifierAdmin.token)).status, 403);
  assert.equal((await api('get', '/api/admin/categories', supportAdmin.token)).status, 403);

  // Bulk role checks
  assert.equal((await api('post', '/api/admin/products/bulk', verifierAdmin.token).send({ action: 'approve', ids: [prodPending1] })).status, 403);
  assert.equal((await api('post', '/api/admin/products/bulk', supportAdmin.token).send({ action: 'approve', ids: [prodPending1] })).status, 403);
  assert.equal((await api('post', '/api/admin/suppliers/bulk', catalogAdmin.token).send({ action: 'start_verification', ids: [sPendingVer.supplierId] })).status, 403);
  assert.equal((await api('post', '/api/admin/suppliers/bulk', supportAdmin.token).send({ action: 'start_verification', ids: [sPendingVer.supplierId] })).status, 403);
  assert.equal((await api('post', '/api/admin/hospitals/bulk', catalogAdmin.token).send({ action: 'verify', ids: [h2.hospitalId] })).status, 403);
  assert.equal((await api('post', '/api/admin/hospitals/bulk', supportAdmin.token).send({ action: 'verify', ids: [h2.hospitalId] })).status, 403);

  // Least-privilege /api/admin/stats scoping
  const vStats = (await api('get', '/api/admin/stats', verifierAdmin.token)).body;
  assert.equal(typeof vStats.suppliers_pending, 'number');
  assert.equal(typeof vStats.hospitals_pending, 'number');
  assert.equal(typeof vStats.orders_in_progress, 'number');
  assert.equal(vStats.payouts_ready_amount, undefined);
  assert.equal(vStats.completed_value, undefined);
  assert.equal(vStats.products_pending, undefined);

  const cStats = (await api('get', '/api/admin/stats', catalogAdmin.token)).body;
  assert.equal(typeof cStats.products_pending, 'number');
  assert.equal(cStats.suppliers_pending, undefined);
  assert.equal(cStats.disputes_open, undefined);
  assert.equal(cStats.payouts_ready_amount, undefined);
});

test('bad-path validation for dates, statuses, sorts, bulk bounds and §19 bulk verify refusal', async () => {
  // Date range validation
  assert.equal((await api('get', '/api/admin/analytics?from=2026-12-10&to=2026-12-01', superAdmin.token)).status, 400);
  assert.equal((await api('get', '/api/admin/analytics?from=2026-02-31&to=2026-03-01', superAdmin.token)).status, 400);
  assert.equal((await api('get', '/api/admin/analytics?from=2020-01-01&to=2026-12-01', superAdmin.token)).status, 400);
  assert.equal((await api('get', '/api/admin/suppliers/performance?sort=bad_sort', superAdmin.token)).status, 400);
  assert.equal((await api('get', '/api/admin/suppliers/performance?status=invalid', superAdmin.token)).status, 400);
  assert.equal((await api('get', '/api/admin/products?status=not_a_status', catalogAdmin.token)).status, 400);
  assert.equal((await api('get', '/api/orders?status=bogus', superAdmin.token)).status, 400);
  assert.equal((await api('get', '/api/orders?from=2026-12-10&to=2026-12-01', superAdmin.token)).status, 400);
  assert.equal((await api('get', '/api/admin/audit-logs?from=2026-02-30', superAdmin.token)).status, 400);
  assert.equal((await api('get', '/api/admin/audit-logs?entity_id=abc', superAdmin.token)).status, 400);

  // Bulk bounds and §19 rule
  const tooMany = Array.from({ length: 51 }, (_, i) => i + 1);
  assert.equal((await api('post', '/api/admin/products/bulk', catalogAdmin.token).send({ action: 'approve', ids: [] })).status, 400);
  assert.equal((await api('post', '/api/admin/products/bulk', catalogAdmin.token).send({ action: 'approve', ids: tooMany })).status, 400);
  assert.equal((await api('post', '/api/admin/products/bulk', catalogAdmin.token).send({ action: 'reject', ids: [prodPending1], reason: 'no' })).status, 400);

  // §19: suppliers MUST NOT be bulk-verified
  const bulkVer = await api('post', '/api/admin/suppliers/bulk', verifierAdmin.token).send({ action: 'verify', ids: [sUnderVer.supplierId] });
  assert.equal(bulkVer.status, 400);
  assert.match(bulkVer.body.error, /checklist/i);
  assert.equal((await api('post', '/api/admin/suppliers/bulk', verifierAdmin.token).send({ action: 'reject', ids: [sUnderVer.supplierId], reason: 'x' })).status, 400);
  assert.equal((await api('post', '/api/admin/hospitals/bulk', verifierAdmin.token).send({ action: 'reject', ids: [h2.hospitalId] })).status, 400);
});

test('category management CRUD, validations and audit', async () => {
  // Invalid slug / 3-level nesting
  assert.equal((await api('post', '/api/admin/categories', catalogAdmin.token).send({ name: 'Bad', parent_id: catId })).status, 400);
  const created = await api('post', '/api/admin/categories', catalogAdmin.token).send({
    name: `T05 Test Cat ${run}`, parent_id: rootCatId, sort_order: 99, is_active: true,
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const newId = created.body.category.id;
  createdCatIds.push(newId);

  // Duplicate slug
  assert.equal((await api('post', '/api/admin/categories', catalogAdmin.token).send({
    name: 'Duplicate', slug: created.body.category.slug,
  })).status, 409);

  // Self-parent
  assert.equal((await api('patch', `/api/admin/categories/${newId}`, catalogAdmin.token).send({ parent_id: newId })).status, 400);

  // Parent with children cannot move under another group
  const newGroup = await api('post', '/api/admin/categories', catalogAdmin.token).send({ name: `T05 Grp ${run}`, sort_order: 100 });
  assert.equal(newGroup.status, 201);
  createdCatIds.push(newGroup.body.category.id);
  assert.equal((await api('patch', `/api/admin/categories/${rootCatId}`, catalogAdmin.token).send({ parent_id: newGroup.body.category.id })).status, 409);

  // Deactivate safely (no delete)
  const patched = await api('patch', `/api/admin/categories/${newId}`, catalogAdmin.token).send({ is_active: false, sort_order: 105 });
  assert.equal(patched.status, 200);
  assert.equal(patched.body.category.is_active, false);

  // Verify hidden from public tree, visible in admin list
  const pub = await api('get', '/api/categories');
  const flatPub = pub.body.categories.flatMap((c) => [c, ...(c.children || [])]);
  assert.ok(!flatPub.some((c) => c.id === newId));
  const adm = await api('get', '/api/admin/categories', catalogAdmin.token);
  assert.ok(adm.body.categories.some((c) => c.id === newId && c.is_active === false));

  // Verify audited
  const logs = await api('get', `/api/admin/audit-logs?entity_type=category&entity_id=${newId}`, superAdmin.token);
  assert.equal(logs.status, 200);
  assert.ok(logs.body.total >= 2);
});

test('bounded bulk product, supplier and hospital workflows record per-record outcomes and batch audit', async () => {
  // 1) Product bulk approve: mix pending1 (ok), draft (fail), missing 999999 (fail)
  const pBulk = await api('post', '/api/admin/products/bulk', catalogAdmin.token).send({
    action: 'approve', ids: [prodPending1, prodDraft, 999999, prodPending1],
  });
  assert.equal(pBulk.status, 200);
  assert.equal(pBulk.body.summary.requested, 3); // deduplicated
  assert.equal(pBulk.body.summary.updated, 1);
  assert.equal(pBulk.body.summary.failed, 2);
  assert.ok(pBulk.body.batch_id);
  const pLogs = await api('get', `/api/admin/audit-logs?batch_id=${pBulk.body.batch_id}`, superAdmin.token);
  assert.equal(pLogs.body.total, 1);
  assert.equal(pLogs.body.logs[0].action, 'product.approved');

  // Product bulk reject: pending2 (ok), already-approved pending1 (fail)
  const pRej = await api('post', '/api/admin/products/bulk', catalogAdmin.token).send({
    action: 'reject', ids: [prodPending2, prodPending1], reason: 'Upload clearer specification sheet',
  });
  assert.equal(pRej.status, 200);
  assert.equal(pRej.body.summary.updated, 1);
  assert.equal(pRej.body.summary.failed, 1);

  // 2) Supplier bulk start_verification: verified-email pending (ok), unverified-email pending (fail), already-verified (fail)
  const sBulk = await api('post', '/api/admin/suppliers/bulk', verifierAdmin.token).send({
    action: 'start_verification', ids: [sPendingVer.supplierId, sPendingUnver.supplierId, s1.supplierId],
  });
  assert.equal(sBulk.status, 200);
  assert.equal(sBulk.body.summary.updated, 1);
  assert.equal(sBulk.body.summary.failed, 2);
  assert.match(sBulk.body.outcomes.find((o) => o.id === sPendingUnver.supplierId).message, /email/i);

  // Supplier bulk reject: under_verification (ok), pending unverified (fail)
  const sRej = await api('post', '/api/admin/suppliers/bulk', verifierAdmin.token).send({
    action: 'reject', ids: [sUnderVer.supplierId, sPendingUnver.supplierId], reason: 'Dealer authorisation expired',
  });
  assert.equal(sRej.status, 200);
  assert.equal(sRej.body.summary.updated, 1);
  assert.equal(sRej.body.summary.failed, 1);

  // Hospital approval requires the individual evidence checklist.
  const hBulk = await api('post', '/api/admin/hospitals/bulk', verifierAdmin.token).send({
    action: 'verify', ids: [h2.hospitalId, hUnver.hospitalId, 999998],
  });
  assert.equal(hBulk.status, 400);

  // Verify queue search returns expected records
  const sSearch = await api('get', `/api/admin/suppliers?q=${encodeURIComponent('T05 Supplier SPV')}`, verifierAdmin.token);
  assert.equal(sSearch.status, 200);
  assert.equal(sSearch.body.total, 1);
  assert.equal(sSearch.body.suppliers[0].id, sPendingVer.supplierId);
});

test('measurable analytics, supplier performance, Excel export, audit redaction & orders scoping', async () => {
  const today = reportPeriod({ preset: 'today' }).range.to;

  // Create an RFQ, S1 quotes, S2 declines, H1 accepts S1, pays, completes
  const rfq = await api('post', '/api/rfqs', h1.token).send({
    title: `T05 RFQ ${run}`, delivery_address: '10 Rd', delivery_city: 'Bhopal', delivery_state: 'Madhya Pradesh', delivery_pincode: '462001',
    items: [{ category_id: catId, item_name: 'ICU Monitor', quantity: 2 }],
  });
  assert.equal(rfq.status, 201);
  const q1 = await api('post', `/api/supplier/rfqs/${rfq.body.id}/quote`, s1.token).send({
    delivery_days: 5, valid_until: utcDay(10),
    items: [{ rfq_item_id: (await api('get', `/api/supplier/rfqs/${rfq.body.id}`, s1.token)).body.items[0].id, unit_price: 10000, gst_rate: 12 }],
  });
  assert.equal(q1.status, 201, JSON.stringify(q1.body));
  assert.equal((await api('post', `/api/supplier/rfqs/${rfq.body.id}/decline`, s2.token)).status, 200);
  const acc = await api('post', `/api/rfqs/${rfq.body.id}/accept`, h1.token).send({ quotation_id: q1.body.id });
  assert.equal(acc.status, 201);
  const oid1 = acc.body.order.id;
  assert.equal((await api('post', `/api/orders/${oid1}/confirm`, s1.token).send({})).status, 200);
  const pay1 = await api('post', `/api/orders/${oid1}/pay`, h1.token);
  await api('post', '/api/payments/mock-capture', h1.token).send({ razorpay_order_id: pay1.body.razorpay_order_id });
  await api('post', `/api/orders/${oid1}/dispatch`, s1.token).send({ carrier_name: 'VRL', supplier_invoice_number: `INV-T05-${oid1}` });
  await api('post', `/api/orders/${oid1}/mark-delivered`, s1.token);
  await api('post', `/api/orders/${oid1}/confirm-delivery`, h1.token);

  // Second order for H1 (repeat buyer) -> cancelled
  assert.equal((await api('post', '/api/cart/items', h1.token).send({ product_id: prodApprovedS1, quantity: 1 })).status, 201);
  const co2 = await api('post', '/api/cart/checkout', h1.token).send({
    delivery_address: '10 Rd', delivery_city: 'Bhopal', delivery_state: 'Madhya Pradesh', delivery_pincode: '462001',
  });
  assert.equal(co2.status, 201);
  const oid2 = co2.body.orders[0].id;
  assert.equal((await api('post', `/api/orders/${oid2}/cancel`, h1.token).send({ reason: 'Ordered by mistake' })).status, 200);

  // Analytics in today's range
  const an = await api('get', '/api/admin/analytics?preset=today', superAdmin.token);
  assert.equal(an.status, 200);
  assert.equal(an.body.timezone, 'Asia/Kolkata');
  assert.ok(an.body.definitions.rfq_to_completed_order_rate);
  assert.ok(an.body.definitions.neutrality_note);
  assert.ok(an.body.kpis.rfqs_completed >= 1);
  assert.ok(an.body.kpis.orders_completed >= 1);
  assert.ok(an.body.kpis.orders_cancelled >= 1);
  assert.ok(an.body.kpis.platform_fee_earned > 0);
  assert.ok(an.body.funnel.length === 7);

  // Out-of-range future day -> 0 orders
  const nextDay = reportPeriod({ preset: 'today' }, '90d', new Date(Date.now() + 864e5)).range.to;
  const futureAn = await api('get', `/api/admin/analytics?from=${nextDay}&to=${nextDay}`, superAdmin.token);
  assert.equal(futureAn.status, 200);
  assert.equal(futureAn.body.kpis.orders_total, 0);
  assert.equal(futureAn.body.kpis.gmv, 0);

  // Supplier performance: pagination totals + search + sort + Excel
  const spAll = await api('get', `/api/admin/suppliers/performance?from=${today}&to=${today}&limit=2&page=1`, supportAdmin.token);
  assert.equal(spAll.status, 200);
  assert.ok(spAll.body.total >= 5);
  assert.equal(spAll.body.suppliers.length, 2);
  assert.equal(spAll.body.pages, Math.ceil(spAll.body.total / 2));

  const spS1 = await api('get', `/api/admin/suppliers/performance?from=${today}&to=${today}&q=${encodeURIComponent('T05 Supplier S1')}`, supportAdmin.token);
  assert.equal(spS1.body.total, 1);
  const rowS1 = spS1.body.suppliers[0];
  assert.equal(rowS1.orders_completed, 1);
  assert.equal(rowS1.orders_cancelled, 1);
  assert.equal(rowS1.rfqs_quoted, 1);
  assert.equal(rowS1.response_rate, 100);

  const xlsxRes = await api('get', `/api/admin/suppliers/performance.xlsx?from=${today}&to=${today}`, supportAdmin.token)
    .buffer(true)
    .parse((res, cb) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
  assert.equal(xlsxRes.status, 200);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(xlsxRes.body);
  assert.ok(wb.getWorksheet('Supplier Performance'));
  assert.ok(wb.getWorksheet('Definitions'));

  // Audit log redaction
  const [ins] = await pool.query(
    `INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, old_values, new_values)
     VALUES (?, 'test.redact', 'user', ?, ?, ?)`,
    [superAdmin.id, superAdmin.id, JSON.stringify({ account_number: '1234567890', safe: 'ok' }), JSON.stringify({ secret: 'topsecret', token: 'abc', nested: { password: 'pw' } })]
  );
  const redLogs = await api('get', `/api/admin/audit-logs?action=test.redact&entity_id=${superAdmin.id}`, superAdmin.token);
  assert.equal(redLogs.status, 200);
  const rec = redLogs.body.logs.find((l) => l.id === ins.insertId);
  assert.equal(rec.old_values.account_number, '[redacted]');
  assert.equal(rec.old_values.safe, 'ok');
  assert.equal(rec.new_values.secret, '[redacted]');
  assert.equal(rec.new_values.token, '[redacted]');
  assert.equal(rec.new_values.nested.password, '[redacted]');

  // Orders search & tenant-scoped filter safety
  const admOrd = await api('get', `/api/orders?supplier_id=${s1.supplierId}`, superAdmin.token);
  assert.equal(admOrd.status, 200);
  assert.equal(admOrd.body.total, 2);
  // Hospital cannot bypass scope using hospital_id param
  const h2Ord = await api('get', `/api/orders?hospital_id=${h1.hospitalId}`, h2.token);
  assert.equal(h2Ord.status, 200);
  assert.equal(h2Ord.body.total, 0);
});

test('report presets use IST midnight, Monday and calendar-month boundaries', () => {
  const now = new Date('2034-12-31T18:30:00Z'); // Monday 1 January in India
  const expected = {
    today: ['2035-01-01', '2035-01-01', 'hour'],
    week: ['2035-01-01', '2035-01-01', 'day'],
    last_week: ['2034-12-25', '2034-12-31', 'day'],
    month: ['2035-01-01', '2035-01-01', 'day'],
    '3m': ['2034-11-01', '2035-01-01', 'month'],
  };
  for (const [preset, [from, to, grain]] of Object.entries(expected)) {
    const window = reportPeriod({ preset }, '90d', now);
    assert.deepEqual(window.range, { from, to });
    assert.equal(window.period.grain, grain);
  }
  const endOfYear = reportPeriod({ preset: 'today' }, '90d', new Date(+now - 1));
  assert.equal(endOfYear.range.from, '2034-12-31');
  assert.equal(endOfYear.end.toISOString(), now.toISOString());
});

test('reports scope event-dated orders, payments, refunds and payouts, with Excel parity', async () => {
  const boundary = new Date('2034-12-31T18:30:00Z');
  const before = new Date(+boundary - 1000);
  const nextDay = new Date(+boundary + 864e5);
  const justBeforeEnd = new Date(+nextDay - 1000);
  const createOrder = async (hospital, supplier, date, amount, suffix) => {
    const [order] = await pool.query(
      `INSERT INTO orders (order_number, hospital_id, supplier_id, placed_by, source, status, subtotal, total_amount,
          delivery_address, delivery_city, delivery_state, delivery_pincode, created_at)
       VALUES (?, ?, ?, ?, 'cart', 'completed', ?, ?, '10 Main Road', 'Pune', 'Maharashtra', '411001', ?)`,
      [`R${run.slice(-10)}${suffix}`, hospital.hospitalId, supplier.supplierId, hospital.userId, amount, amount, date]);
    return order.insertId;
  };
  const prior = await createOrder(h1, s1, before, 100, 'a');
  const current = await createOrder(h1, s1, boundary, 510, 'b');
  const other = await createOrder(h2, s2, justBeforeEnd, 260, 'c');
  await createOrder(h1, s1, nextDay, 20, 'd');
  const [payment] = await pool.query(
    `INSERT INTO payments (order_id, razorpay_order_id, amount, status, captured_at)
     VALUES (?, ?, 100, 'partially_refunded', ?), (?, ?, 510, 'captured', ?), (?, ?, 260, 'captured', ?)`,
    [prior, `report_${run}_a`, before, current, `report_${run}_b`, justBeforeEnd, other, `report_${run}_c`, boundary]);
  await pool.query(`INSERT INTO refunds (payment_id, amount, status, processed_at) VALUES (?, 45, 'processed', ?), (?, 10, 'requested', ?)`,
    [payment.insertId, boundary, payment.insertId, boundary]);
  await pool.query(`INSERT INTO supplier_payouts (order_id, supplier_id, gross_amount, platform_fee_rate, platform_fee, net_amount,
      status, created_at, eligible_at, released_at) VALUES
      (?, ?, 55, 10, 5.5, 49.5, 'released', ?, ?, ?), (?, ?, 510, 10, 51, 459, 'held', ?, NULL, NULL)`,
    [prior, s1.supplierId, before, before, justBeforeEnd, current, s1.supplierId, boundary]);

  const query = 'from=2035-01-01&to=2035-01-01&grain=hour';
  const get = async (token, url = '/api/reports/summary') => {
    const result = await api('get', `${url}?${query}`, token);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    return result.body;
  };
  const buyer = await get(h1.token);
  assert.deepEqual(buyer.events.totals, { placed: 510, captured: 510, refunded: 45, net: 465 });
  assert.equal(buyer.events.series.length, 24);
  assert.deepEqual(buyer.events.series[0], { bucket: '2035-01-01 00:00', placed: 510, captured: 0, refunded: 45, net: -45 });
  assert.equal(buyer.events.series[1].net, 0);
  assert.equal(buyer.events.series[23].captured, 510);
  assert.equal((await get(h2.token)).events.totals.net, 260);
  const supplier = await get(s1.token);
  assert.equal(supplier.events.totals.held, 459);
  assert.equal(supplier.events.totals.released, 49.5);
  assert.equal((await get(s2.token)).events.totals.released, 0);
  const admin = await get(superAdmin.token, '/api/admin/analytics');
  assert.equal(admin.events.totals.placed, 770);
  assert.equal(admin.events.totals.net, 725);
  assert.equal(admin.events.totals.fee, 0);
  assert.equal(admin.statuses.find(({ status }) => status === 'completed').orders, 2);
  const previous = await api('get', '/api/admin/analytics?from=2034-12-31&to=2034-12-31', superAdmin.token);
  assert.equal(previous.body.events.totals.fee, 5.5);
  const empty = await api('get', '/api/reports/summary?from=2035-02-01&to=2035-02-02', h1.token);
  assert.equal(empty.body.events.series.length, 2);
  assert.equal(empty.body.events.totals.net, 0);

  const xlsx = await api('get', `/api/reports/orders.xlsx?${query}`, h1.token).buffer(true).parse((res, cb) => {
    const data = [];
    res.on('data', (chunk) => data.push(chunk));
    res.on('end', () => cb(null, Buffer.concat(data)));
  });
  assert.equal(xlsx.status, 200);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(xlsx.body);
  assert.equal(wb.getWorksheet('Orders').getCell('C2').value, '2035-01-01');
  const activity = wb.getWorksheet('Period activity');
  assert.equal(activity.actualRowCount, 26);
  assert.deepEqual(activity.getRow(2).values.slice(1), ['Total', 510, 510, 45, 465]);
  assert.deepEqual(activity.getRow(3).values.slice(1), ['2035-01-01 00:00', 510, 0, 45, -45]);
});

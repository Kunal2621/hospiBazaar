'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../src/app');
const { pool } = require('../src/db');
const { parsePagination, pageMeta } = require('../src/utils/pagination');

const run = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const shortRun = run.slice(-6);
const pan = (n) => `ABCDE${String(n).padStart(4, '0')}F`;
const gst = (n) => `27${pan(n)}1Z5`;
const phone = (n) => `98${String(10000000 + n).slice(-8)}`;
const email = (tag) => `pg-${tag}-${run}@example.test`;

async function login(em, password = 'Password1') {
  const r = await request(app).post('/api/auth/login').send({ email: em, password });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.token;
}

async function seedAdmin(tag, role = 'super_admin') {
  const bcrypt = require('bcryptjs');
  const hash = await bcrypt.hash('Password1', 4);
  const em = email(tag);
  const [r] = await pool.query(
    `INSERT INTO users (full_name, email, mobile, password_hash, user_type, admin_role, status, email_verified_at)
     VALUES (?, ?, ?, ?, 'admin', ?, 'active', NOW())`,
    [`Admin ${tag}`, em, phone(Math.floor(Math.random() * 9000000) + 100000), hash, role]
  );
  return { id: r.insertId, email: em, token: await login(em) };
}

async function seedHospital(tag, n) {
  const em = email(tag);
  const reg = await request(app).post('/api/auth/register/hospital').send({
    hospital: {
      hospital_name: `PG Hospital ${tag}`,
      hospital_type: 'private',
      registration_number: `PGH-${n}-${run}`,
      gstin: gst(n),
      pan: pan(n),
      registered_address: '10 Test Road',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      phone: '02012345678',
      email: `org-${em}`,
      contact_person_name: 'Dr Test',
      contact_person_designation: 'Director',
      contact_person_mobile: phone(n),
      contact_person_email: em,
    },
    user: {
      full_name: `Buyer ${tag}`,
      email: em,
      mobile: phone(n + 500),
      password: 'Password1',
    },
    terms_accepted: true,
  });
  assert.equal(reg.status, 201, JSON.stringify(reg.body));
  const [[hu]] = await pool.query('SELECT hospital_id FROM hospital_users WHERE user_id = ?', [reg.body.user.id]);
  await pool.query(`UPDATE hospitals SET verification_status = 'verified' WHERE id = ?`, [hu.hospital_id]);
  return { token: reg.body.token, hospitalId: hu.hospital_id, userId: reg.body.user.id };
}

async function seedSupplier(tag, n, categoryId) {
  const em = email(tag);
  const [sr] = await pool.query(
    `INSERT INTO suppliers (company_name, supplier_type, pan, gstin, business_proof_type, business_proof_number,
       registered_address, city, state, pincode, phone, email, account_status)
     VALUES (?, 'manufacturer', ?, ?, 'udyam', ?, '20 Ind Park', 'Pune', 'Maharashtra', '411001', '02022345678', ?, 'active')`,
    [`PG Supplier ${tag}`, pan(n), gst(n), `BP-${n}-${run}`, `org-${em}`]
  );
  const supplierId = sr.insertId;
  await pool.query(`INSERT INTO supplier_verification (supplier_id, verification_status, verified_at) VALUES (?, 'verified', NOW())`, [supplierId]);
  await pool.query('INSERT INTO supplier_categories (supplier_id, category_id) VALUES (?, ?)', [supplierId, categoryId]);
  const bcrypt = require('bcryptjs');
  const hash = await bcrypt.hash('Password1', 4);
  const [ur] = await pool.query(
    `INSERT INTO users (full_name, email, mobile, password_hash, user_type, status, email_verified_at)
     VALUES (?, ?, ?, ?, 'supplier_user', 'active', NOW())`,
    [`Seller ${tag}`, em, phone(n + 900), hash]
  );
  await pool.query(`INSERT INTO supplier_users (supplier_id, user_id, role, status) VALUES (?, ?, 'owner', 'active')`, [supplierId, ur.insertId]);
  return { token: await login(em), supplierId, userId: ur.insertId };
}

let admin;
let verifier;
let h1;
let h2;
let s1;
let s2;
let catId;
const api = (method, path, token) => request(app)[method](path).set('Authorization', `Bearer ${token}`);

before(async () => {
  admin = await seedAdmin('super', 'super_admin');
  verifier = await seedAdmin('verif', 'verifier');
  const [[cat]] = await pool.query('SELECT id FROM categories WHERE parent_id IS NOT NULL AND is_active = 1 LIMIT 1');
  assert.ok(cat, 'expected seeded subcategory');
  catId = cat.id;
  h1 = await seedHospital('h1', 101);
  h2 = await seedHospital('h2', 102);
  s1 = await seedSupplier('s1', 201, catId);
  s2 = await seedSupplier('s2', 202, catId);

  // Seed 4 products for s1 with identical updated_at to test tie-breaker stability.
  const sameTs = '2026-12-01 10:00:00';
  const productIds = [];
  for (let i = 1; i <= 4; i++) {
    const slug = `pg-tie-${i}-${run}`;
    const [r] = await pool.query(
      `INSERT INTO products (supplier_id, category_id, slug, name, unit_price, gst_rate, min_order_qty, stock_status, status, updated_at, created_at)
       VALUES (?, ?, ?, ?, 10000, 12, 1, 'in_stock', 'approved', ?, ?)`,
      [s1.supplierId, catId, slug, `Tie Monitor ${run}`, sameTs, sameTs]
    );
    productIds.push(r.insertId);
  }
  // Seed 1 product for s2.
  await pool.query(
    `INSERT INTO products (supplier_id, category_id, slug, name, unit_price, gst_rate, min_order_qty, stock_status, status, updated_at, created_at)
     VALUES (?, ?, ?, ?, 12000, 12, 1, 'in_stock', 'pending_approval', ?, ?)`,
    [s2.supplierId, catId, `pg-s2-${run}`, `Other Supplier Item ${run}`, sameTs, sameTs]
  );

  // Seed 3 orders for h1/s1 and 1 for h2/s2, plus 2 warranties and 2 service requests for h1/s1.
  for (let i = 1; i <= 3; i++) {
    const [or] = await pool.query(
      `INSERT INTO orders (order_number, hospital_id, supplier_id, placed_by, source, created_via, status, subtotal, gst_total, total_amount, delivery_address, delivery_city, delivery_state, delivery_pincode)
       VALUES (?, ?, ?, ?, 'cart', 'online', ?, 10000, 1200, 11200, 'Addr', 'Pune', 'Maharashtra', '411001')`,
      [`PG-ORD-${i}-${shortRun}`, h1.hospitalId, s1.supplierId, h1.userId, i === 3 ? 'completed' : 'paid']
    );
    const [oi] = await pool.query(
      `INSERT INTO order_items (order_id, product_id, item_name, quantity, unit_price, gst_rate, line_subtotal, line_gst)
       VALUES (?, ?, ?, 1, 10000, 12, 10000, 1200)`,
      [or.insertId, productIds[0], `Item ${i}`]
    );
    if (i <= 2) {
      const [wr] = await pool.query(
        `INSERT INTO warranties (order_item_id, hospital_id, supplier_id, product_id, purchase_date, warranty_months, expires_on)
         VALUES (?, ?, ?, ?, '2026-12-01', 12, '2027-12-01')`,
        [oi.insertId, h1.hospitalId, s1.supplierId, productIds[0]]
      );
      await pool.query(
        `INSERT INTO service_requests (ticket_number, hospital_id, supplier_id, warranty_id, raised_by, issue_summary, priority, status)
         VALUES (?, ?, ?, ?, ?, ?, 'normal', 'open')`,
        [`PG-SR-${i}-${shortRun}`, h1.hospitalId, s1.supplierId, wr.insertId, h1.userId, `Service check ${i}`]
      );
    }
    if (i === 1) {
      await pool.query(
        `INSERT INTO supplier_payouts (order_id, supplier_id, gross_amount, platform_fee_rate, platform_fee, net_amount, status)
         VALUES (?, ?, 11200, 5, 560, 10640, 'eligible')`,
        [or.insertId, s1.supplierId]
      );
      await pool.query(
        `INSERT INTO order_disputes (order_id, raised_by, reason, status)
         VALUES (?, ?, 'Sample dispute for pagination test', 'open')`,
        [or.insertId, h1.userId]
      );
    }
  }
  await pool.query(
    `INSERT INTO orders (order_number, hospital_id, supplier_id, placed_by, source, created_via, status, subtotal, gst_total, total_amount, delivery_address, delivery_city, delivery_state, delivery_pincode)
     VALUES (?, ?, ?, ?, 'cart', 'online', 'paid', 10000, 1200, 11200, 'Addr', 'Pune', 'Maharashtra', '411001')`,
    [`PG-ORD-H2-${shortRun}`, h2.hospitalId, s2.supplierId, h2.userId]
  );

  // Seed 2 RFQs for h1 sent to s1 and 2 negotiations between h1 and s1.
  for (let i = 1; i <= 2; i++) {
    const [rr] = await pool.query(
      `INSERT INTO rfqs (rfq_number, hospital_id, created_by, title, delivery_address, delivery_city, delivery_state, delivery_pincode, status)
       VALUES (?, ?, ?, ?, 'Addr', 'Pune', 'Maharashtra', '411001', 'open')`,
      [`PG-RFQ-${i}-${shortRun}`, h1.hospitalId, h1.userId, `PG RFQ ${i}`]
    );
    await pool.query(`INSERT INTO rfq_recipients (rfq_id, supplier_id, status) VALUES (?, ?, 'sent')`, [rr.insertId, s1.supplierId]);
    await pool.query(
      `INSERT INTO negotiations (product_id, buyer_id, supplier_id, started_by_user_id, quantity, listed_price, status, last_activity_at, expires_at)
       VALUES (?, ?, ?, ?, 1, 10000, 'open', ?, DATE_ADD(NOW(), INTERVAL 7 DAY))`,
      [productIds[i - 1], h1.hospitalId, s1.supplierId, h1.userId, sameTs]
    );
  }

  // Seed 2 manual requests.
  for (let i = 1; i <= 2; i++) {
    await pool.query(
      `INSERT INTO manual_order_requests (hospital_id, requested_by, source, total_amount, status)
       VALUES (?, ?, 'cart', 600000, 'new')`,
      [h1.hospitalId, h1.userId]
    );
  }
});

after(async () => {
  await pool.end();
});

test('parsePagination validates defaults, bounds and rejects invalid values', () => {
  assert.deepEqual(parsePagination({}), { page: 1, limit: 20, offset: 0 });
  assert.deepEqual(parsePagination({ page: '3', limit: '10' }), { page: 3, limit: 10, offset: 20 });
  assert.deepEqual(pageMeta(41, 2, 20), { total: 41, page: 2, limit: 20, pages: 3 });
  assert.deepEqual(pageMeta(0, 1, 20), { total: 0, page: 1, limit: 20, pages: 1 });
  for (const bad of [{ page: '0' }, { page: '-1' }, { page: '1.5' }, { page: 'abc' }, { limit: '0' }, { limit: '-2' }, { limit: '101' }]) {
    assert.throws(() => parsePagination(bad));
  }
});

test('hospital favorites are personal, idempotent, paginated and survive product withdrawal', async () => {
  const [[{ id }]] = await pool.query("SELECT id FROM products WHERE supplier_id=? AND status='approved' ORDER BY id LIMIT 1", [s1.supplierId]);
  const auth = (req, actor) => req.set('Authorization', 'Bearer ' + actor.token);
  const list = actor => auth(request(app).get('/api/favorites?limit=1'), actor);
  const save = actor => auth(request(app).put('/api/favorites/' + id), actor);
  const remove = actor => auth(request(app).delete('/api/favorites/' + id), actor);
  await pool.query("UPDATE hospitals SET verification_status='unverified' WHERE id=?", [h1.hospitalId]);
  try {
    assert.equal((await save(s1)).status, 403);
    assert.equal((await save(h1)).status, 200);
    assert.equal((await save(h1)).status, 200);
    const state = await list(h1);
    assert.equal(state.status, 200);
    assert.equal(state.body.total, 1);
    assert.equal(state.body.favorites[0].id, id);
    assert.equal((await list(h2)).body.total, 0);
    assert.equal((await remove(h2)).status, 200);
    assert.deepEqual((await auth(request(app).get('/api/favorites/membership?ids=' + id), h1)).body.ids, [id]);
    await pool.query("UPDATE products SET stock_status='out_of_stock', updated_at=updated_at WHERE id=?", [id]);
    assert.equal((await list(h1)).body.favorites[0].slug, null);
    assert.equal((await remove(h1)).status, 200);
    assert.equal((await remove(h1)).status, 200);
    assert.equal((await list(h1)).body.total, 0);
  } finally {
    await pool.query("UPDATE hospitals SET verification_status='verified' WHERE id=?", [h1.hospitalId]);
    await pool.query("UPDATE products SET stock_status='in_stock', updated_at=updated_at WHERE id=?", [id]);
  }
});

test('marketplace products keep deterministic tie-breaker order and reject over-limit requests', async () => {
  const p1 = await request(app).get(`/api/products?q=${encodeURIComponent(`Tie Monitor ${run}`)}&sort=name&page=1&limit=2`);
  const p2 = await request(app).get(`/api/products?q=${encodeURIComponent(`Tie Monitor ${run}`)}&sort=name&page=2&limit=2`);
  const p9 = await request(app).get(`/api/products?q=${encodeURIComponent(`Tie Monitor ${run}`)}&sort=name&page=9&limit=2`);
  assert.equal(p1.status, 200);
  assert.equal(p2.status, 200);
  assert.equal(p1.body.total, 4);
  assert.equal(p1.body.pages, 2);
  assert.equal(p1.body.limit, 2);
  const ids = [...p1.body.products, ...p2.body.products].map((x) => x.id);
  assert.equal(new Set(ids).size, 4);
  assert.deepEqual(ids, [...ids].sort((a, b) => b - a));
  assert.deepEqual(p9.body.products, []);
  assert.equal(p9.body.page, 9);
  assert.equal(p9.body.pages, 2);
  assert.equal((await request(app).get('/api/products?limit=49')).status, 400);
});

test('supplier products paginate with tenant isolation and tie-breaker order', async () => {
  const p1 = await api('get', '/api/supplier/products?page=1&limit=2', s1.token);
  const p2 = await api('get', '/api/supplier/products?page=2&limit=2', s1.token);
  const s2List = await api('get', '/api/supplier/products?page=1&limit=20', s2.token);
  assert.equal(p1.status, 200);
  assert.equal(p1.body.total, 4);
  assert.equal(p1.body.pages, 2);
  assert.equal(p1.body.products.length, 2);
  assert.equal(p2.body.products.length, 2);
  const ids = [...p1.body.products, ...p2.body.products].map((x) => x.id);
  assert.equal(new Set(ids).size, 4);
  assert.deepEqual(ids, [...ids].sort((a, b) => b - a));
  assert.equal(s2List.body.total, 1);
  assert.equal((await api('get', '/api/supplier/products?limit=999', s1.token)).status, 400);
});

test('orders paginate with role/tenant scoping, status filter and matching counts', async () => {
  const p1 = await api('get', '/api/orders?page=1&limit=2', h1.token);
  const p2 = await api('get', '/api/orders?page=2&limit=2', h1.token);
  const filtered = await api('get', '/api/orders?status=completed&page=1&limit=2', h1.token);
  const h2List = await api('get', '/api/orders?page=1&limit=20', h2.token);
  const supList = await api('get', '/api/orders?page=1&limit=2', s1.token);
  assert.equal(p1.status, 200);
  assert.equal(p1.body.total, 3);
  assert.equal(p1.body.pages, 2);
  assert.equal(p2.body.orders.length, 1);
  assert.equal(new Set([...p1.body.orders, ...p2.body.orders].map((o) => o.id)).size, 3);
  assert.equal(filtered.body.total, 1);
  assert.equal(filtered.body.orders[0].status, 'completed');
  assert.equal(h2List.body.total, 1);
  assert.equal(supList.body.total, 3);
  assert.equal((await api('get', '/api/orders?page=0', h1.token)).status, 400);
});

test('rfqs, supplier rfqs, negotiations and service requests paginate cleanly', async () => {
  const hr = await api('get', '/api/rfqs?page=1&limit=1', h1.token);
  const sr = await api('get', '/api/supplier/rfqs?page=1&limit=1', s1.token);
  const neg = await api('get', '/api/negotiations?page=1&limit=1', h1.token);
  const srv = await api('get', '/api/service-requests?page=1&limit=1', h1.token);
  for (const res of [hr, sr, neg, srv]) {
    assert.equal(res.status, 200);
    assert.equal(res.body.total, 2);
    assert.equal(res.body.pages, 2);
    assert.equal(res.body.limit, 1);
  }
  assert.equal(hr.body.rfqs.length, 1);
  assert.equal(sr.body.rfqs.length, 1);
  assert.equal(neg.body.negotiations.length, 1);
  assert.equal(srv.body.requests.length, 1);
  assert.equal((await api('get', '/api/rfqs?limit=200', h1.token)).status, 400);
  assert.equal((await api('get', '/api/negotiations?page=-1', h1.token)).status, 400);
});

test('warranties preserve unpaginated lookup mode and support bounded pagination when requested', async () => {
  const lookup = await api('get', '/api/warranties', h1.token);
  const page1 = await api('get', '/api/warranties?page=1&limit=1', h1.token);
  const page9 = await api('get', '/api/warranties?page=9&limit=1', h1.token);
  assert.equal(lookup.status, 200);
  assert.equal(lookup.body.warranties.length, 2);
  assert.equal(lookup.body.total, 2);
  assert.equal(lookup.body.limit, 500);
  assert.equal(page1.body.warranties.length, 1);
  assert.equal(page1.body.pages, 2);
  assert.deepEqual(page9.body.warranties, []);
  assert.equal((await api('get', '/api/warranties?limit=101', h1.token)).status, 400);
});

test('admin queues, users and lookup endpoints enforce pagination, counts and auth', async () => {
  assert.equal((await api('get', '/api/admin/users?page=1&limit=1', verifier.token)).status, 403);
  assert.equal((await api('get', '/api/admin/suppliers?page=1&limit=1', h1.token)).status, 403);

  const users = await api('get', `/api/admin/users?q=${encodeURIComponent(`pg-h1-${run}`)}&page=1&limit=1`, admin.token);
  assert.equal(users.status, 200);
  assert.equal(users.body.total, 1);
  assert.equal(users.body.users.length, 1);
  assert.ok(users.body.counts.everyone >= 4);

  const sups = await api('get', '/api/admin/suppliers?status=verified&page=1&limit=1', verifier.token);
  const hosps = await api('get', '/api/admin/hospitals?status=verified&page=1&limit=1', verifier.token);
  const prods = await api('get', '/api/admin/products?status=pending_approval&page=1&limit=1', admin.token);
  const mreqs = await api('get', '/api/admin/manual-requests?status=new&page=1&limit=1', admin.token);
  const payouts = await api('get', '/api/admin/payouts?status=eligible&page=1&limit=1', admin.token);
  const disputes = await api('get', '/api/admin/disputes?status=open&page=1&limit=1', admin.token);
  for (const res of [sups, hosps, prods, mreqs, payouts, disputes]) {
    assert.equal(res.status, 200);
    assert.ok(res.body.total >= 1);
    assert.equal(res.body.limit, 1);
    assert.equal(res.body.pages, Math.max(1, Math.ceil(res.body.total / 1)));
  }

  // Lookups stay unpaginated complete choices.
  const lh = await api('get', '/api/admin/lookup/hospitals', admin.token);
  const ls = await api('get', '/api/admin/lookup/suppliers', admin.token);
  assert.equal(lh.status, 200);
  assert.equal(ls.status, 200);
  assert.ok(Array.isArray(lh.body.hospitals) && lh.body.hospitals.length >= 2);
  assert.ok(Array.isArray(ls.body.suppliers) && ls.body.suppliers.length >= 2);
  assert.equal(lh.body.pages, undefined);
  assert.equal(ls.body.pages, undefined);

  assert.equal((await api('get', '/api/admin/users?limit=500', admin.token)).status, 400);
  assert.equal((await api('get', '/api/admin/manual-requests?page=0', admin.token)).status, 400);
});

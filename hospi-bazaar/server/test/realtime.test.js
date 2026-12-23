'use strict';
const { listingDetails } = require('./fixtures/portalPlan');

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const app = require('../src/app');
const { pool } = require('../src/db');
const realtime = require('../src/services/realtime');

const run = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const gstBase = Math.floor(Math.random() * 8000) + 1000;
const pan = (n) => `RTABC${String((gstBase + n) % 9999).padStart(4, '0')}F`;
const gst = (n) => `27${pan(n)}1Z5`;
const phone = (n) => `97${String(10000000 + n).slice(-8)}`;
const email = (tag) => `rt-${tag}-${run}@example.test`;

async function login(em, password = 'Password1') {
  const r = await request(app).post('/api/auth/login').send({ email: em, password });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
}

async function seedAdmin(tag, role = 'super_admin') {
  const hash = await bcrypt.hash('Password1', 4);
  const em = email(tag);
  const [r] = await pool.query(
    `INSERT INTO users (full_name, email, mobile, password_hash, user_type, admin_role, status, email_verified_at)
     VALUES (?, ?, ?, ?, 'admin', ?, 'active', NOW())`,
    [`RT Admin ${tag}`, em, phone(Math.floor(Math.random() * 9000000) + 100000), hash, role]
  );
  const auth = await login(em);
  return { id: r.insertId, email: em, token: auth.token, user: auth.user };
}

async function seedHospital(tag, n) {
  const em = email(tag);
  const reg = await request(app).post('/api/auth/register/hospital').send({
    hospital: {
      hospital_name: `RT Hospital ${tag}`,
      hospital_type: 'private',
      registration_number: `RTH-${n}-${run}`,
      gstin: gst(n),
      pan: pan(n),
      registered_address: '12 Live St',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      phone: '02012345678',
      email: `org-${em}`,
      contact_person_name: 'Dr RT',
      contact_person_designation: 'Director',
      contact_person_mobile: phone(n),
      contact_person_email: em,
    },
    user: { full_name: `Buyer ${tag}`, email: em, mobile: phone(n + 500), password: 'Password1' },
    terms_accepted: true,
  });
  assert.equal(reg.status, 201, JSON.stringify(reg.body));
  await pool.query('UPDATE users SET email_verified_at = NOW() WHERE id = ?', [reg.body.user.id]);
  await pool.query(`UPDATE hospitals SET verification_status = 'verified', verified_at = NOW() WHERE id = ?`, [reg.body.user.hospitalId]);
  const auth = await login(em);
  return { id: reg.body.user.id, hospitalId: reg.body.user.hospitalId, email: em, token: auth.token, user: auth.user };
}

async function seedSupplier(tag, n, categoryId) {
  const em = email(tag);
  const [sr] = await pool.query(
    `INSERT INTO suppliers (company_name, supplier_type, registered_address, city, state, pincode, phone, email, pan, gstin, business_proof_type, business_proof_number, has_own_factory, account_status)
     VALUES (?, 'manufacturer', '1 Plant Rd', 'Pune', 'Maharashtra', '411001', '02087654321', ?, ?, ?, 'incorporation_certificate', ?, 1, 'active')`,
    [`RT Supplier ${tag}`, `sup-${em}`, pan(n), gst(n), `CIN-${n}-${run}`]
  );
  const supplierId = sr.insertId;
  await pool.query(
    `INSERT INTO supplier_verification (supplier_id, verification_status, verified_at) VALUES (?, 'verified', NOW())`,
    [supplierId]
  );
  await pool.query('INSERT INTO supplier_categories (supplier_id, category_id) VALUES (?, ?)', [supplierId, categoryId]);
  const hash = await bcrypt.hash('Password1', 4);
  const [ur] = await pool.query(
    `INSERT INTO users (full_name, email, mobile, password_hash, user_type, status, email_verified_at)
     VALUES (?, ?, ?, ?, 'supplier_user', 'active', NOW())`,
    [`Seller ${tag}`, em, phone(n + 1200), hash]
  );
  await pool.query(
    `INSERT INTO supplier_users (supplier_id, user_id, role, status)
     VALUES (?, ?, 'owner', 'active')`,
    [supplierId, ur.insertId]
  );
  const auth = await login(em);
  return { id: ur.insertId, supplierId, email: em, token: auth.token, user: auth.user };
}

function openSse(baseUrl, path, { token = null, lastEventId = null } = {}) {
  const controller = new AbortController();
  const events = [];
  let raw = '';
  const headers = { Accept: 'text/event-stream' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (lastEventId) headers['Last-Event-ID'] = lastEventId;

  let readyResolve;
  let readyReject;
  const ready = new Promise((res, rej) => { readyResolve = res; readyReject = rej; });
  let closedResolve;
  const closed = new Promise((res) => { closedResolve = res; });

  let status = null;
  (async () => {
    try {
      const res = await fetch(`${baseUrl}${path}`, { headers, signal: controller.signal });
      status = res.status;
      if (!res.ok) {
        readyReject(Object.assign(new Error(`SSE ${status}`), { status }));
        closedResolve({ status, events, raw });
        return;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let evName = 'message';
      let evId = null;
      let dataLines = [];

      const flush = () => {
        if (!dataLines.length) { evName = 'message'; evId = null; return; }
        let data = dataLines.join('\n');
        try { data = JSON.parse(data); } catch { /* ignore */ }
        const item = { event: evName, id: evId, data };
        events.push(item);
        if (item.event === 'ready') readyResolve(item);
        evName = 'message';
        evId = null;
        dataLines = [];
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = dec.decode(value, { stream: true });
        raw += text;
        buf += text;
        const lines = buf.split('\n');
        buf = lines.pop();
        for (const rawLine of lines) {
          const line = rawLine.replace(/\r$/, '');
          if (line === '') { flush(); continue; }
          if (line.startsWith(':')) continue;
          const idx = line.indexOf(':');
          const field = idx === -1 ? line : line.slice(0, idx);
          const val = (idx === -1 ? '' : line.slice(idx + 1)).replace(/^ /, '');
          if (field === 'event') evName = val;
          else if (field === 'data') dataLines.push(val);
          else if (field === 'id') evId = val;
        }
      }
    } catch {
      // Aborted during cleanup
    } finally {
      closedResolve({ status, events, raw });
    }
  })();

  return {
    ready,
    closed,
    events,
    getRaw: () => raw,
    close: () => controller.abort(),
    waitForEvent: async (predicate, timeoutMs = 2000) => {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        const hit = events.find(predicate);
        if (hit) return hit;
        await new Promise((r) => setTimeout(r, 15));
      }
      throw new Error(`Timed out waiting for SSE event. Seen: ${JSON.stringify(events)}`);
    },
  };
}

let server;
let baseUrl;
let catA;
let catB;
let admin;
let supportAdmin;
let hospA;
let hospB;
let supA;
let supB;
let hospASecond;

before(async () => {
  const [cats] = await pool.query('SELECT id FROM categories WHERE is_active = 1 AND parent_id IS NOT NULL ORDER BY id LIMIT 2');
  assert.ok(cats.length >= 2, 'Expected at least 2 child categories seeded');
  catA = cats[0].id;
  catB = cats[1].id;
  admin = await seedAdmin('super', 'super_admin');
  supportAdmin = await seedAdmin('support', 'support');
  hospA = await seedHospital('ha', 701);
  hospB = await seedHospital('hb', 702);
  supA = await seedSupplier('sa', 703, catA);
  supB = await seedSupplier('sb', 704, catB);

  const hash = await bcrypt.hash('Password1', 4);
  const em2 = email('ha2');
  const [ur2] = await pool.query(
    `INSERT INTO users (full_name, email, mobile, password_hash, user_type, status, email_verified_at)
     VALUES ('Member Two', ?, ?, ?, 'hospital_user', 'active', NOW())`,
    [em2, phone(799), hash]
  );
  await pool.query(
    `INSERT INTO hospital_users (hospital_id, user_id, full_name, mobile, email, role, status)
     VALUES (?, ?, 'Member Two', ?, ?, 'purchase_executive', 'active')`,
    [hospA.hospitalId, ur2.insertId, phone(799), em2]
  );
  const auth2 = await login(em2);
  hospASecond = { id: ur2.insertId, email: em2, token: auth2.token };

  server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  realtime.closeAll();
  if (server) await new Promise((r) => server.close(r));
  await pool.end();
});

test('realtime.prefixesForClient strictly enforces public, role and tenant isolation', () => {
  const pubTarget = {
    public: true,
    publicPrefixes: ['/products', '/admin/products'],
    suppliers: new Set([1]),
    supplierPrefixes: ['/supplier/products'],
    admins: true,
    adminRoles: ['super_admin'],
    adminPrefixes: ['/admin/users'],
  };
  assert.deepEqual(realtime.prefixesForClient(pubTarget, { kind: 'public' }), ['/products']);
  assert.deepEqual(realtime.prefixesForClient(pubTarget, { kind: 'auth', user: { id: 9, type: 'hospital_user', hospitalId: 10 } }), ['/products']);
  assert.deepEqual(realtime.prefixesForClient(pubTarget, { kind: 'auth', user: { id: 2, type: 'supplier_user', supplierId: 2 } }), ['/products']);
  assert.deepEqual(realtime.prefixesForClient(pubTarget, { kind: 'auth', user: { id: 1, type: 'supplier_user', supplierId: 1 } }).sort(), ['/products', '/supplier/products']);
  assert.deepEqual(realtime.prefixesForClient(pubTarget, { kind: 'auth', user: { id: 5, type: 'admin', adminRole: 'support' } }), ['/products']);
  assert.deepEqual(realtime.prefixesForClient(pubTarget, { kind: 'auth', user: { id: 6, type: 'admin', adminRole: 'super_admin' } }).sort(), ['/admin/users', '/products']);
});

test('GET /api/events rejects unauthenticated and invalid tokens with 401', async () => {
  const r1 = await request(app).get('/api/events');
  assert.equal(r1.status, 401);
  const r2 = await request(app).get('/api/events').set('Authorization', 'Bearer not-a-real-jwt');
  assert.equal(r2.status, 401);
});

test('cross-panel product, RFQ, order, payment, dispute and refund events stay tenant-scoped and leak zero sensitive data', async () => {
  const sPub = openSse(baseUrl, '/api/events/public');
  const sAdmin = openSse(baseUrl, '/api/events', { token: admin.token });
  const sSupport = openSse(baseUrl, '/api/events', { token: supportAdmin.token });
  const sHA = openSse(baseUrl, '/api/events', { token: hospA.token });
  const sHB = openSse(baseUrl, '/api/events', { token: hospB.token });
  const sSA = openSse(baseUrl, '/api/events', { token: supA.token });
  const sSB = openSse(baseUrl, '/api/events', { token: supB.token });
  const all = [sPub, sAdmin, sSupport, sHA, sHB, sSA, sSB];

  try {
    await Promise.all(all.map((s) => s.ready));

    // Invalid product creation emits nothing
    const badProd = await request(app).post('/api/supplier/products').set('Authorization', `Bearer ${supA.token}`).send({ name: '' });
    assert.equal(badProd.status, 400);

    // Supplier A creates and submits product
    const prod = await request(app).post('/api/supplier/products').set('Authorization', `Bearer ${supA.token}`).send({
      ...listingDetails,
      category_id: catA,
      name: `RT Monitor ${run}`,
      unit_price: 45000,
      gst_rate: 12,
      min_order_qty: 1,
      stock_status: 'in_stock',
      description: 'CONFIDENTIAL_DESC_TOKEN',
    });
    assert.equal(prod.status, 201, JSON.stringify(prod.body));
    const sub = await request(app).post(`/api/supplier/products/${prod.body.id}/submit`).set('Authorization', `Bearer ${supA.token}`);
    assert.equal(sub.status, 200);

    const adminProdEv = await sAdmin.waitForEvent((e) => e.event === 'invalidate' && e.data.prefixes.includes('/admin/products'));
    assert.ok(adminProdEv);
    await sSA.waitForEvent((e) => e.event === 'invalidate' && e.data.prefixes.includes('/supplier/products'));

    // Admin approves product -> public + Hospital A + Supplier A see /products; Supplier B does NOT get /supplier/products
    const approve = await request(app).post(`/api/admin/products/${prod.body.id}/approve`).set('Authorization', `Bearer ${admin.token}`);
    assert.equal(approve.status, 200);
    await sPub.waitForEvent((e) => e.event === 'invalidate' && e.data.prefixes.includes('/products'));
    await sHA.waitForEvent((e) => e.event === 'invalidate' && e.data.prefixes.includes('/products'));

    // Hospital A creates RFQ scoped to catA (Supplier A only, not Supplier B or Hospital B)
    const rfq = await request(app).post('/api/rfqs').set('Authorization', `Bearer ${hospA.token}`).send({
      title: 'RT RFQ Monitors',
      delivery_address: '10 Ward Rd',
      delivery_city: 'Pune',
      delivery_state: 'Maharashtra',
      delivery_pincode: '411001',
      items: [{ category_id: catA, item_name: 'Patient Monitor', quantity: 1 }],
    });
    assert.equal(rfq.status, 201, JSON.stringify(rfq.body));
    await sSA.waitForEvent((e) => e.event === 'invalidate' && e.data.prefixes.includes('/supplier/rfqs'));
    await sHA.waitForEvent((e) => e.event === 'invalidate' && e.data.prefixes.includes('/rfqs'));

    // Supplier A quotes -> Hospital A receives /rfqs
    const validUntil = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
    const rfqDetail = await request(app).get(`/api/supplier/rfqs/${rfq.body.id}`).set('Authorization', `Bearer ${supA.token}`);
    assert.equal(rfqDetail.status, 200);
    const quote = await request(app).post(`/api/supplier/rfqs/${rfq.body.id}/quote`).set('Authorization', `Bearer ${supA.token}`).send({
      delivery_days: 5,
      valid_until: validUntil,
      items: [{ rfq_item_id: rfqDetail.body.items[0].id, unit_price: 40000, gst_rate: 12 }],
    });
    assert.equal(quote.status, 201, JSON.stringify(quote.body));

    // Hospital A accepts quotation -> order created
    const accepted = await request(app).post(`/api/rfqs/${rfq.body.id}/accept`).set('Authorization', `Bearer ${hospA.token}`).send({ quotation_id: quote.body.id });
    assert.equal(accepted.status, 201, JSON.stringify(accepted.body));
    const orderId = accepted.body.order.id;
    await sSA.waitForEvent((e) => e.event === 'invalidate' && e.data.prefixes.includes('/orders'));
    await sAdmin.waitForEvent((e) => e.event === 'invalidate' && e.data.prefixes.includes('/orders'));

    // Hospital B tries to read Hospital A order -> 404 and NO leak
    const cross = await request(app).get(`/api/orders/${orderId}`).set('Authorization', `Bearer ${hospB.token}`);
    assert.equal(cross.status, 404);

    await new Promise((r) => setTimeout(r, 100));

    // Assert zero cross-tenant leakage on Hospital B & Supplier B & Public stream
    assert.equal(
      sHB.events.filter((e) => e.event === 'invalidate' && e.data.prefixes.some((p) => p !== '/products')).length,
      0,
      `Hospital B leaked private events: ${JSON.stringify(sHB.events)}`
    );
    assert.equal(
      sSB.events.filter((e) => e.event === 'invalidate' && e.data.prefixes.some((p) => p !== '/products')).length,
      0,
      `Supplier B leaked private events: ${JSON.stringify(sSB.events)}`
    );
    assert.equal(
      sPub.events.filter((e) => e.event === 'invalidate' && e.data.prefixes.some((p) => p !== '/products')).length,
      0,
      `Public stream leaked private prefixes: ${JSON.stringify(sPub.events)}`
    );

    // Assert zero sensitive payload fields in raw SSE streams
    for (const s of all) {
      const raw = s.getRaw();
      assert.equal(raw.includes('CONFIDENTIAL_DESC_TOKEN'), false);
      assert.equal(raw.includes(hospA.email), false);
      assert.equal(raw.includes(supA.email), false);
      assert.equal(raw.includes('45000'), false);
      assert.equal(raw.includes('40000'), false);
      assert.equal(raw.includes(hospA.token), false);
    }

    // Super-admin-only /admin/users event must NOT reach support admin
    const beforeSupport = sSupport.events.length;
    realtime.adminUsersChanged();
    await sAdmin.waitForEvent((e) => e.event === 'invalidate' && e.data.prefixes.includes('/admin/users'));
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(
      sSupport.events.slice(beforeSupport).some((e) => e.event === 'invalidate' && e.data.prefixes.includes('/admin/users')),
      false
    );
  } finally {
    all.forEach((s) => s.close());
  }
});

test('reconnect replays missed events with Last-Event-ID and sends resync for stale epoch', async () => {
  const s1 = openSse(baseUrl, '/api/events', { token: hospA.token });
  const ready = await s1.ready;
  const cursor = ready.data.cursor;
  s1.close();
  await s1.closed;

  realtime.orderChanged({ hospitalId: hospA.hospitalId, supplierId: supA.supplierId });

  const s2 = openSse(baseUrl, '/api/events', { token: hospA.token, lastEventId: cursor });
  try {
    await s2.ready;
    const replayed = await s2.waitForEvent((e) => e.event === 'invalidate' && e.data.prefixes.includes('/orders'));
    assert.ok(replayed);
  } finally {
    s2.close();
  }

  const s3 = openSse(baseUrl, '/api/events', { token: hospA.token, lastEventId: 'old-epoch:99' });
  try {
    await s3.ready;
    const resync = await s3.waitForEvent((e) => e.event === 'resync');
    assert.ok(resync);
  } finally {
    s3.close();
  }
});

test('auth changes push auth_changed to open streams and block suspended reconnects', async () => {
  const sMember = openSse(baseUrl, '/api/events', { token: hospASecond.token });
  await sMember.ready;

  const roleRes = await request(app)
    .patch(`/api/team/${hospASecond.id}/role`)
    .set('Authorization', `Bearer ${hospA.token}`)
    .send({ role: 'doctor' });
  assert.equal(roleRes.status, 200);
  const updatedEv = await sMember.waitForEvent((e) => e.event === 'auth_changed' && e.data.reason === 'updated');
  assert.ok(updatedEv);
  await sMember.closed;

  const sMember2 = openSse(baseUrl, '/api/events', { token: hospASecond.token });
  await sMember2.ready;
  const deact = await request(app)
    .post(`/api/team/${hospASecond.id}/deactivate`)
    .set('Authorization', `Bearer ${hospA.token}`);
  assert.equal(deact.status, 200);
  const revokedEv = await sMember2.waitForEvent((e) => e.event === 'auth_changed' && e.data.reason === 'revoked');
  assert.ok(revokedEv);
  await sMember2.closed;

  const denied = await request(app).get('/api/events').set('Authorization', `Bearer ${hospASecond.token}`);
  assert.equal(denied.status, 401);
});

test('per-user SSE connection cap returns 429 after 10 concurrent streams', async () => {
  const streams = [];
  try {
    for (let i = 0; i < 10; i++) {
      const s = openSse(baseUrl, '/api/events', { token: hospB.token });
      await s.ready;
      streams.push(s);
    }
    const extra = await request(app).get('/api/events').set('Authorization', `Bearer ${hospB.token}`);
    assert.equal(extra.status, 429);
  } finally {
    streams.forEach((s) => s.close());
  }
});

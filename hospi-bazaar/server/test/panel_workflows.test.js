'use strict';
const { listingDetails, serviceEvidence } = require('./fixtures/portalPlan');

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const ExcelJS = require('exceljs');

process.env.NODE_ENV = 'test';
const app = require('../src/app');
const { pool } = require('../src/db');
const { reportPeriod } = require('../src/services/reporting');
const { normalizeSpecs } = require('../src/utils/specs');

const run = Date.now().toString().slice(-8);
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

before(async () => {
  const [[c]] = await pool.query(`SELECT id FROM categories WHERE slug = 'ot-tables'`);
  catId = c.id;

  const hash = await bcrypt.hash('Pass1234', 4);
  const mkAdmin = async (role) => {
    const email = `pw.${role}.${run}@hb.test`;
    await pool.query(
      `INSERT INTO users (full_name, email, mobile, password_hash, user_type, admin_role) VALUES (?, ?, '9000000010', ?, 'admin', ?)`,
      [role, email, hash, role]
    );
    return (await api('post', '/api/auth/login').send({ email, password: 'Pass1234' })).body.token;
  };
  adminToken = await mkAdmin('super_admin');

  const regHosp = async (tag, gstin) => {
    const email = `pw.h.${tag}.${run}@hosp.in`;
    const r = await api('post', '/api/auth/register/hospital').send({
      hospital: {
        hospital_name: `Panel Hosp ${tag}`, hospital_type: 'private', registration_number: `PWH-${tag}-${run}`,
        registered_address: '10 Main Road', city: 'Bhopal', state: 'Madhya Pradesh', pincode: '462001',
        phone: '0755222333', email, contact_person_name: 'Dr P', contact_person_designation: 'MD',
        contact_person_mobile: '9876500001', contact_person_email: email, gstin, pan: gstin.slice(2, 12),
      },
      user: { full_name: `Dr ${tag}`, email, mobile: '9876500001', password: 'Secret123' },
      terms_accepted: true,
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    await pool.query(`UPDATE users SET email_verified_at = NOW() WHERE id = ?`, [r.body.user.id]);
    return { token: r.body.token, hospitalId: r.body.user.hospitalId };
  };

  const regSup = async (tag, gstin) => {
    const email = `pw.s.${tag}.${run}@sup.in`;
    const r = await api('post', '/api/auth/register/supplier').send({
      supplier: {
        company_name: `Panel Sup ${tag}`, supplier_type: 'manufacturer', registered_address: 'Plot 8',
        city: 'Pune', state: 'Maharashtra', pincode: '411001', phone: '0202223334', email,
        pan: gstin.slice(2, 12), gstin, business_proof_type: 'udyam', business_proof_number: `UDY-${tag}`,
        has_own_factory: true, factory_address: 'Plot 8 Pune', trademark_number: 'TM99',
      },
      user: { full_name: `Sup ${tag}`, email, mobile: '9123400001', password: 'Secret123' },
      categories: [catId], brands: ['PanelMed'], service_locations: [{ state: 'Madhya Pradesh', city: 'Bhopal' }],
      bank: { account_holder_name: 'Panel Sup', account_number: '123456789012', ifsc: 'HDFC0001234', cancelled_cheque_url: 'https://files.example.com/c.pdf' },
      documents: [{ document_type: 'factory_license', file_url: 'https://files.example.com/f.pdf' }],
      terms_accepted: true,
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    await pool.query(`UPDATE supplier_verification SET verification_status = 'verified' WHERE supplier_id = ?`, [r.body.user.supplierId]);
    await pool.query(`UPDATE suppliers SET account_status = 'active' WHERE id = ?`, [r.body.user.supplierId]);
    return { token: r.body.token, supplierId: r.body.user.supplierId };
  };

  const d4 = run.slice(-4);
  h1 = await regHosp('a', `23PWHAA${d4}F1Z5`);
  h2 = await regHosp('b', `23PWHBB${d4}F1Z6`);
  s1 = await regSup('one', `27PWSAA${d4}B1Z5`);
  s2 = await regSup('two', `27PWSBB${d4}B1Z6`);
});

after(async () => {
  await pool.end();
});

async function approvedProduct(supplier, tag, fields = {}) {
  const created = await api('post', '/api/supplier/products', supplier.token).send({
    ...listingDetails,
    category_id: catId, brand: 'PanelMed', name: `QA ${tag} ${run}`, model_number: `QA-${tag}`,
    unit_price: 80000, gst_rate: 12, stock_status: 'in_stock', min_order_qty: 1, warranty_months: 12, ...fields,
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.id;
  assert.equal((await api('post', `/api/supplier/products/${id}/submit`, supplier.token)).status, 200);
  assert.equal((await api('post', `/api/admin/products/${id}/approve`, adminToken)).status, 200);
  return id;
}

test('HB-QA-001: parallel negotiation starts produce one thread, offer and notification', async () => {
  const productId = await approvedProduct(s1, 'negotiation');
  const start = (id = productId, hospital = h1) => api('post', '/api/negotiations', hospital.token)
    .send({ product_id: id, quantity: 1, offer_amount: 75000 });
  const responses = await Promise.all(Array.from({ length: 4 }, () => start()));
  assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409, 409, 409]);
  const id = responses.find((r) => r.status === 201).body.id;
  for (const conflict of responses.filter((r) => r.status === 409)) {
    assert.equal(conflict.body.details.negotiation_id, id);
  }
  const [threads] = await pool.query('SELECT negotiation_id FROM negotiations WHERE buyer_id = ? AND product_id = ?', [h1.hospitalId, productId]);
  assert.deepEqual(threads, [{ negotiation_id: id }]);
  const [[counts]] = await pool.query(
    `SELECT (SELECT COUNT(*) FROM negotiation_messages WHERE negotiation_id = ?) AS offers,
            (SELECT COUNT(*) FROM notifications WHERE entity_type = 'negotiation' AND entity_id = ?
               AND event_type = 'negotiation_offer' AND channel = 'in_app') AS notifications`,
    [id, id]
  );
  assert.deepEqual(counts, { offers: 1, notifications: 1 });
  const otherProduct = await approvedProduct(s1, 'negotiation-other');
  assert.equal((await start(otherProduct)).status, 201);
  assert.equal((await start(productId, h2)).status, 201);
  assert.equal((await api('post', `/api/negotiations/${id}/close`, h1.token)).status, 200);
  const afterClose = await start();
  assert.equal(afterClose.status, 201);
  await pool.query('UPDATE negotiations SET expires_at = NOW() - INTERVAL 1 MINUTE WHERE negotiation_id = ?', [afterClose.body.id]);
  assert.equal((await start()).status, 201);
  const [[expired]] = await pool.query('SELECT close_reason FROM negotiations WHERE negotiation_id = ?', [afterClose.body.id]);
  assert.equal(expired.close_reason, 'expired');
});

test('HB-QA-002: invitations and both kinds of reactivation share the 25-seat limit', async () => {
  const hash = await bcrypt.hash('Pass1234', 4);
  const add = async (i, status, joined) => {
    const email = `qa.member.${i}.${run}@hb.test`;
    const [row] = await pool.query(
      `INSERT INTO users (full_name,email,mobile,password_hash,user_type,status,email_verified_at)
        VALUES ('QA Seat',?,'9000000011',?,'hospital_user',?,IF(?,NOW(),NULL))`,
      [email, hash, status, joined]
    );
    await pool.query(
      `INSERT INTO hospital_users (hospital_id,user_id,full_name,email,mobile,role,status)
        VALUES (?,?,'QA Seat',?,'9000000011','doctor',?)`,
      [h1.hospitalId, row.insertId, email, status]
    );
    return row.insertId;
  };
  for (let index = 0; index < 23; index++) await add(index, 'invited', false);
  const returning = await add('return', 'suspended', true);
  const pending = await add('pending', 'suspended', false);
  const invite = (i) => api('post', '/api/team/invite', h1.token)
    .send({ full_name: 'QA Invite', email: `qa.invite.${i}.${run}@hb.test`, mobile: '9000000011', role: 'doctor' });
  const reactivate = (id) => api('post', `/api/team/${id}/reactivate`, h1.token);
  const cases = [
    [() => invite(1), () => invite(2)],
    [() => reactivate(returning), () => reactivate(pending), returning, pending],
    [() => invite(3), () => reactivate(returning), null, returning],
  ];
  for (const [first, second, firstId, secondId] of cases) {
    const [a, b] = await Promise.all([first(), second()]);
    const results = [a, b];
    const conflict = results.find((r) => r.status === 409);
    assert.match(conflict?.body?.error || '', /25/);
    const winner = results.find((r) => [200, 201].includes(r.status));
    assert.ok(winner, JSON.stringify(results.map((r) => r.body)));
    const [[{ count }]] = await pool.query(
      "SELECT COUNT(*) AS count FROM hospital_users WHERE hospital_id = ? AND status <> 'suspended'", [h1.hospitalId]
    );
    assert.equal(count, 25);
    assert.equal((await invite(4)).status, 409);
    const id = winner.body.id ?? (winner === a ? firstId : secondId);
    assert.equal((await api('post', `/api/team/${id}/deactivate`, h1.token)).status, 200);
  }
  for (const [id, status] of [[returning, 'active'], [pending, 'invited']]) {
    assert.equal((await reactivate(id)).status, 200);
    const [[member]] = await pool.query(
      'SELECT u.status AS account_status, hu.status FROM hospital_users hu JOIN users u ON u.id = hu.user_id WHERE hu.user_id = ?', [id]
    );
    assert.deepEqual(member, { account_status: status, status });
    assert.equal((await api('post', `/api/team/${id}/deactivate`, h1.token)).status, 200);
  }
});

test('HB-QA-003/004/006: RFQ references, quote revisions and both award paths preserve ownership and atomicity', async () => {
  await pool.query("UPDATE hospitals SET verification_status = 'verified' WHERE id = ?", [h1.hospitalId]);
  const ownId = await approvedProduct(s1, 'own');
  const referenceId = await approvedProduct(s2, 'reference');
  const absentId = Number.MAX_SAFE_INTEGER;
  const title = `QA Catalogue ${run}`;
  const draft = {
    title, delivery_address: '10 Road', delivery_city: 'Bhopal', delivery_state: 'Madhya Pradesh', delivery_pincode: '462001',
    items: [{ category_id: catId, item_name: 'Table', quantity: 1, product_id: referenceId }, { category_id: catId, item_name: 'Stand', quantity: 1 }],
  };
  const create = (body = draft) => api('post', '/api/rfqs', h1.token).send(body);
  const invalidRfq = await create({ ...draft, items: [draft.items[0], { ...draft.items[1], product_id: absentId }] });
  assert.equal(invalidRfq.status, 400);
  const [[{ count }]] = await pool.query('SELECT COUNT(*) AS count FROM rfqs WHERE hospital_id = ? AND title = ?', [h1.hospitalId, title]);
  assert.equal(count, 0);

  const created = await create();
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const rfqId = created.body.id;
  const detail = await api('get', `/api/supplier/rfqs/${rfqId}`, s1.token);
  assert.equal(detail.body.items[0].product_id, referenceId);
  const [first, second] = detail.body.items.map((item) => ({ rfq_item_id: item.id, unit_price: 1200, gst_rate: 0 }));
  const quote = (items) => api('post', `/api/supplier/rfqs/${rfqId}/quote`, s1.token).send({
    delivery_days: 5, valid_until: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10), items,
  });
  for (const badId of [absentId, referenceId]) {
    assert.equal((await quote([{ ...first, product_id: ownId }, { ...second, product_id: badId }])).status, 400);
  }
  const [[initial]] = await pool.query(
    'SELECT r.status, rr.status AS recipient, (SELECT COUNT(*) FROM quotations q WHERE q.rfq_id = r.id) AS quotes FROM rfqs r JOIN rfq_recipients rr ON rr.rfq_id = r.id WHERE r.id = ? AND rr.supplier_id = ?',
    [rfqId, s1.supplierId]
  );
  assert.deepEqual(initial, { status: 'open', recipient: 'viewed', quotes: 0 });

  const submitted = await quote([{ ...first, product_id: ownId }, second]);
  assert.equal(submitted.status, 201);
  const quoteId = submitted.body.id;
  const snapshot = async () => ({
    quote: (await pool.query('SELECT * FROM quotations WHERE id = ?', [quoteId]))[0],
    items: (await pool.query('SELECT * FROM quotation_items WHERE quotation_id = ? ORDER BY id', [quoteId]))[0],
    notices: (await pool.query("SELECT id FROM notifications WHERE event_type = 'quotation_received' AND entity_id = ? ORDER BY id", [rfqId]))[0],
  });
  const before = await snapshot();
  for (const badId of [absentId, referenceId]) {
    assert.equal((await quote([{ ...first, unit_price: 2200 }, { ...second, product_id: badId }])).status, 400);
    assert.deepEqual(await snapshot(), before);
  }
  assert.equal((await quote([second, { ...first, unit_price: 2200 }])).status, 201);
  const revised = await snapshot();
  assert.equal(revised.items.find((item) => item.rfq_item_id === first.rfq_item_id).product_id, ownId);
  const accept = () => api('post', `/api/rfqs/${rfqId}/accept`, h1.token).send({ quotation_id: quoteId });
  const validItems = (productId, price) => [{ ...first, product_id: productId, unit_price: price }, second];
  const simulateLegacyLink = () => pool.query(
    'UPDATE quotation_items SET product_id = ? WHERE quotation_id = ? AND rfq_item_id = ?', [referenceId, quoteId, first.rfq_item_id]
  );
  await simulateLegacyLink();
  assert.equal((await accept()).status, 409);
  assert.equal((await quote(validItems(ownId, 550000))).status, 201);
  const manual = await accept();
  assert.equal(manual.status, 202);
  await simulateLegacyLink();
  const convert = () => api('post', '/api/admin/orders', adminToken).send({ manual_request_id: manual.body.manual_request_id });
  assert.equal((await convert()).status, 409);
  const [[pendingOrder]] = await pool.query(
    'SELECT status, (SELECT COUNT(*) FROM orders WHERE quotation_id = ?) AS orders FROM manual_order_requests WHERE id = ?',
    [quoteId, manual.body.manual_request_id]
  );
  assert.deepEqual(pendingOrder, { status: 'new', orders: 0 });
  assert.equal((await quote(validItems(ownId, 550000))).status, 201);
  const order = await convert();
  assert.equal(order.status, 201, JSON.stringify(order.body));
  const [[line]] = await pool.query(
    'SELECT oi.product_id, o.supplier_id FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.id = ? AND oi.product_id IS NOT NULL',
    [order.body.orders[0].id]
  );
  assert.deepEqual(line, { product_id: ownId, supplier_id: s1.supplierId });
});

test('HB-05: normalizeSpecs handles objects, JSON strings, empty, and malformed values across all product detail endpoints', async () => {
  assert.deepEqual(normalizeSpecs({ Motors: 5, Frame: 'Mild steel' }), { Motors: '5', Frame: 'Mild steel' });
  assert.deepEqual(normalizeSpecs('{"Motors":"5","Height":"Adjustable"}'), { Motors: '5', Height: 'Adjustable' });
  assert.deepEqual(normalizeSpecs(''), {});
  assert.deepEqual(normalizeSpecs(null), {});
  assert.deepEqual(normalizeSpecs('{broken-json'), {});
  assert.deepEqual(normalizeSpecs(['a', 'b']), {});

  const created = await api('post', '/api/supplier/products', s1.token).send({
    ...listingDetails,
    category_id: catId, brand: 'PanelMed', name: `Spec Bed ${run}`, model_number: 'SB-1',
    specifications: { Motors: '5', Capacity: '250 kg' }, unit_price: 80000, gst_rate: 12,
    stock_status: 'in_stock', min_order_qty: 1, warranty_months: 12,
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const pid = created.body.id;

  assert.equal((await api('post', `/api/supplier/products/${pid}/submit`, s1.token)).status, 200);
  assert.equal((await api('post', `/api/admin/products/${pid}/approve`, adminToken)).status, 200);

  const supGet = await api('get', `/api/supplier/products/${pid}`, s1.token);
  assert.equal(supGet.status, 200);
  assert.equal(typeof supGet.body.product.specifications, 'object');
  assert.deepEqual(supGet.body.product.specifications, { Motors: '5', Capacity: '250 kg' });

  const admGet = await api('get', `/api/admin/products/${pid}`, adminToken);
  assert.equal(admGet.status, 200);
  assert.deepEqual(admGet.body.product.specifications, { Motors: '5', Capacity: '250 kg' });

  const pubGet = await api('get', `/api/products/${supGet.body.product.slug}`);
  assert.equal(pubGet.status, 200);
  assert.deepEqual(pubGet.body.product.specifications, { Motors: '5', Capacity: '250 kg' });

  const compare = await api('get', `/api/products/compare?ids=${pid}`, h1.token);
  assert.equal(compare.status, 200);
  assert.deepEqual(compare.body.products.map((product) => Number(product.id)), [Number(pid)]);
  assert.deepEqual(compare.body.products[0].specifications, { Motors: '5', Capacity: '250 kg' });
  assert.equal((await api('get', `/api/products/compare?ids=${pid},${pid}`, h1.token)).status, 400);
  assert.equal((await api('get', `/api/products/compare?ids=${pid},2,3,4`, h1.token)).status, 400);
  assert.equal((await api('get', `/api/products/compare?ids=${pid}`, s1.token)).status, 403);

  // Simulate non-object valid JSON (array) and NULL in DB
  await pool.query(`UPDATE products SET specifications = '["bad","array"]' WHERE id = ?`, [pid]);
  const arrPub = await api('get', `/api/products/${supGet.body.product.slug}`);
  assert.equal(arrPub.status, 200);
  assert.deepEqual(arrPub.body.product.specifications, {});

  await pool.query(`UPDATE products SET specifications = NULL WHERE id = ?`, [pid]);
  const nullPub = await api('get', `/api/products/${supGet.body.product.slug}`);
  assert.equal(nullPub.status, 200);
  assert.deepEqual(nullPub.body.product.specifications, {});
});

test('External equipment reaches admin, with private evidence and no duplicate ticket on replay', async () => {
  const hash = await bcrypt.hash('Pass1234', 4);
  const email = `pw.engineer.${run}@hb.test`;
  const [engineer] = await pool.query(
    `INSERT INTO users (full_name, email, mobile, password_hash, user_type, email_verified_at)
     VALUES ('Test engineer', ?, '9000000012', ?, 'hospital_user', NOW())`, [email, hash]);
  await pool.query(
    `INSERT INTO hospital_users (hospital_id, user_id, full_name, mobile, email, role, status)
     VALUES (?, ?, 'Test engineer', '9000000012', ?, 'biomedical_engineer', 'active')`,
    [h1.hospitalId, engineer.insertId, email]);
  const login = await api('post', '/api/auth/login').send({ email, password: 'Pass1234' });
  assert.equal(login.status, 200);
  const evidence = await serviceEvidence(api, login.body.token);
  const name = evidence.media[0].split('/').at(-1);
  const body = { ...evidence, external_equipment_name: 'External monitor', issue_summary: 'Display fault',
    purchased_month: 1, purchased_year: 2020, visit_fee_acknowledged: true };
  assert.equal((await api('post', '/api/service-requests', h1.token).send(body)).status, 400);
  assert.equal((await api('post', '/api/service-requests', h1.token).send({
    ...body, ...(await serviceEvidence(api, h1.token)),
  })).status, 201);
  const created = await api('post', '/api/service-requests', login.body.token).send(body);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.routed_to, 'admin');
  const replay = await api('post', '/api/service-requests', login.body.token).send(body);
  assert.equal(replay.body.id, created.body.id);
  const path = `/api/service-requests/${created.body.id}`;
  assert.equal((await api('get', path, s1.token)).status, 404);
  assert.equal((await api('get', path, adminToken)).body.request.item_name, 'External monitor');
  assert.equal((await api('get', `/api/uploads/link/${name}`, s1.token)).status, 403);
  assert.equal((await api('post', `${path}/updates`, adminToken).send({ message: 'Assigned to support', status: 'acknowledged' })).status, 201);
  assert.equal((await api('get', path, h1.token)).body.request.status, 'acknowledged');
});

test('Service media enforces exact photo and video limits and keeps attachments private', async () => {
  const mb = 1024 * 1024;
  const photoHeader = Buffer.from([0xff, 0xd8, 0xff, 0xdb]);
  const videoHeader = Buffer.from('00000014667479706d7034320000000069736f6d', 'hex');
  const upload = (size, type, header, token = h1.token) => {
    const buffer = Buffer.alloc(size);
    header.copy(buffer);
    return api('post', '/api/uploads/service-media', token)
      .attach('file', buffer, { filename: type === 'video/mp4' ? 'equipment.mp4' : 'equipment.jpg', contentType: type });
  };
  assert.equal((await upload(10 * mb + 1, 'image/jpeg', photoHeader)).status, 413);
  assert.equal((await upload(25 * mb + 1, 'video/mp4', videoHeader)).status, 413);
  assert.equal((await upload(20, 'video/mp4', photoHeader)).status, 415);
  assert.equal((await upload(20, 'video/mp4', videoHeader, s1.token)).status, 403);

  const photo = await upload(10 * mb, 'image/jpeg', photoHeader);
  assert.equal(photo.status, 201, JSON.stringify(photo.body));
  const video = await upload(25 * mb, 'video/mp4', videoHeader);
  assert.equal(video.status, 201, JSON.stringify(video.body));

  const submission = {
    submission_key: require('node:crypto').randomUUID(), issue_summary: 'Inspect equipment', description: 'The motor makes a noise.',
    external_equipment_name: 'Outside equipment', purchased_month: 1, purchased_year: 2020, visit_fee_acknowledged: true,
  };
  const create = (media, changes = {}) => api('post', '/api/service-requests', h1.token).send({ ...submission, media, ...changes });
  assert.equal((await create([video.body.url])).status, 400);
  assert.equal((await create([photo.body.url], { visit_fee_acknowledged: false })).status, 400);
  const created = await create([photo.body.url, video.body.url]);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const videoName = video.body.url.split('/').at(-1);
  const link = '/api/uploads/link/' + videoName;
  assert.equal((await api('get', link, h2.token)).status, 403);
  assert.equal((await api('get', link, s1.token)).status, 403);
  assert.equal((await request(app).get(video.body.url)).status, 403);
  assert.equal((await request(app).get('/uploads/' + videoName)).status, 404);
  const signed = await api('get', link, adminToken);
  assert.equal(signed.status, 200);
  const range = await request(app).get(signed.body.url).set('Range', 'bytes=0-19');
  assert.equal(range.status, 206);
  assert.equal(range.headers['content-type'], 'video/mp4');
  assert.equal(range.headers['content-range'], 'bytes 0-19/' + (25 * mb));
});

test('Transport quotes persist, enforce party access, and charge only the selected supplier cart', async () => {
  const created = [];
  for (const supplier of [s1, s2]) {
    const product = await api('post', '/api/supplier/products', supplier.token).send({
      ...listingDetails,
      category_id: catId, brand: 'PanelMed', name: `Transport Table ${supplier.supplierId} ${run}`,
      unit_price: 1000, gst_rate: 12, stock_status: 'in_stock', min_order_qty: 1,
    });
    assert.equal(product.status, 201, JSON.stringify(product.body));
    const id = product.body.id;
    assert.equal((await api('post', `/api/supplier/products/${id}/submit`, supplier.token)).status, 200);
    assert.equal((await api('post', `/api/admin/products/${id}/approve`, adminToken)).status, 200);
    assert.equal((await api('post', '/api/cart/items', h1.token).send({ product_id: id, quantity: 2 })).status, 201);
    created.push(id);
  }
  await pool.query("UPDATE hospitals SET verification_status = 'verified' WHERE id = ?", [h1.hospitalId]);
  try {
    const destination = { address: '20 Test Road', city: 'Bhopal', state: 'Madhya Pradesh', pincode: '462001' };
    const thread = await api('post', '/api/transport', h1.token).send({
      destination, items: [{ product_id: created[0], quantity: 1 }, { product_id: created[0], quantity: 1 }],
    });
    assert.equal(thread.status, 201, JSON.stringify(thread.body));
    const path = `/api/transport/${thread.body.id}`;
    assert.equal((await api('get', path, s2.token)).status, 404);
    const message = { message: 'Can you deliver two tables?', client_id: 'test-message' };
    const first = await api('post', `${path}/messages`, h1.token).send(message);
    assert.equal(first.status, 201, JSON.stringify(first.body));
    assert.equal((await api('post', `${path}/messages`, h1.token).send(message)).body.id, first.body.id);
    assert.equal((await api('get', path, s1.token)).body.messages.length, 1);
    const offer = async (amount) => {
      const quote = await api('post', `${path}/quotes`, s1.token).send({ amount });
      assert.equal(quote.status, 201, JSON.stringify(quote.body));
      return quote.body.id;
    };
    const accept = (id) => api('post', `${path}/quotes/${id}/accept`, h1.token);
    const firstQuote = await offer('0');
    assert.equal((await accept(firstQuote)).status, 200);
    const latest = await offer('175.50');
    assert.equal((await accept(firstQuote)).status, 409);
    assert.equal((await accept(latest)).status, 200);
    const comparison = new URLSearchParams({ ids: String(created[0]), quantity: '2', ...destination });
    const comparable = await api('get', `/api/products/compare?${comparison}`, h1.token);
    assert.equal(comparable.status, 200, JSON.stringify(comparable.body));
    assert.equal(comparable.body.products[0].delivered_total, 2415.5);
    comparison.set('address', 'Different address');
    const unmatched = await api('get', `/api/products/compare?${comparison}`, h1.token);
    assert.equal(unmatched.body.products[0].delivered_total, null);
    const delivery = Object.fromEntries(Object.entries(destination).map(([key, value]) => [`delivery_${key}`, value]));
    assert.equal((await api('post', '/api/cart/checkout', h1.token).send(delivery)).status, 409);
    const checkout = {
      ...delivery, supplier_id: s1.supplierId, transport_quote_id: latest, expected_total: 2415.50,
    };
    const results = await Promise.all([
      api('post', '/api/cart/checkout', h1.token).send(checkout),
      api('post', '/api/cart/checkout', h1.token).send(checkout),
    ]);
    assert.deepEqual(results.map((result) => result.status).sort(), [201, 400]);
    const order = results.find((result) => result.status === 201);
    assert.equal(order.body.orders.length, 1);
    assert.equal(order.body.orders[0].total_amount, 2415.5);
    const cart = await api('get', '/api/cart', h1.token);
    assert.deepEqual(cart.body.items.map((item) => Number(item.product_id)), [Number(created[1])]);
    await api('delete', `/api/cart/items/${cart.body.items[0].id}`, h1.token);

    assert.equal((await api('post', '/api/cart/items', h1.token).send({ product_id: created[0], quantity: 500 })).status, 201);
    const largeThread = await api('post', '/api/transport', h1.token).send({ destination, items: [{ product_id: created[0], quantity: 500 }] });
    const largeQuote = await api('post', `/api/transport/${largeThread.body.id}/quotes`, s1.token).send({ amount: '0' });
    assert.equal((await api('post', `/api/transport/${largeThread.body.id}/quotes/${largeQuote.body.id}/accept`, h1.token)).status, 200);
    const manual = await api('post', '/api/cart/checkout', h1.token).send({
      ...delivery, supplier_id: s1.supplierId, transport_quote_id: largeQuote.body.id, expected_total: 560000,
    });
    assert.equal(manual.status, 202, JSON.stringify(manual.body));
    const converted = await api('post', '/api/admin/orders', adminToken).send({ manual_request_id: manual.body.manual_request_id, freight: 999 });
    assert.equal(converted.status, 201, JSON.stringify(converted.body));
    assert.equal(converted.body.orders[0].total_amount, 560000);
  } finally {
    await pool.query("UPDATE hospitals SET verification_status = 'unverified' WHERE id = ?", [h1.hospitalId]);
  }
});

test('Dispatch settlement freezes bank credit on an India working-day calendar and holds the unpaid instalment for a quality claim', async () => {
  const { fiveWorkingDaysAfter } = require('../src/services/payouts');
  const settings = require('../src/services/settings');
  assert.equal(fiveWorkingDaysAfter(new Date('2026-12-18T10:00:00Z')), '2026-12-25');
  assert.equal(fiveWorkingDaysAfter(new Date('2026-12-18T10:00:00Z'), ['2026-12-25']), '2026-12-28');
  assert.equal(fiveWorkingDaysAfter(new Date('2026-12-18T20:00:00Z')), '2026-12-25');
  await pool.query("UPDATE platform_settings SET setting_value = 'true' WHERE setting_key = 'dispatch_payout_policy'");
  await pool.query("UPDATE hospitals SET verification_status = 'verified' WHERE id = ?", [h1.hospitalId]);
  settings.clear();
  async function proof(token, filename) {
    const upload = await api('post', '/api/uploads', token)
      .attach('file', Buffer.from('%PDF-1.4\nTest evidence'), { filename, contentType: 'application/pdf' });
    assert.equal(upload.status, 201, JSON.stringify(upload.body));
    return upload.body.url;
  }
  try {
    const product = await api('post', '/api/supplier/products', s1.token).send({
      ...listingDetails,
      category_id: catId, brand: 'PanelMed', name: `Dispatch Table ${run}`, specifications: { Capacity: '250 kg' },
      unit_price: 1001, gst_rate: 12, stock_status: 'in_stock', min_order_qty: 1,
    });
    assert.equal(product.status, 201);
    await pool.query('UPDATE products SET gst_rate = 0 WHERE id = ?', [product.body.id]);
    const pid = product.body.id;
    await api('post', `/api/supplier/products/${pid}/submit`, s1.token);
    await api('post', `/api/admin/products/${pid}/approve`, adminToken);
    assert.equal((await api('post', '/api/cart/items', h1.token).send({ product_id: pid, quantity: 1 })).status, 201);
    const order = await api('post', '/api/cart/checkout', h1.token).send({
      delivery_address: '10 Road', delivery_city: 'Bhopal', delivery_state: 'Madhya Pradesh', delivery_pincode: '462001',
    });
    assert.equal(order.status, 201, JSON.stringify(order.body));
    const path = `/api/orders/${order.body.orders[0].id}`;
    assert.equal((await api('post', `${path}/confirm`, s1.token).send({})).status, 200);
    const pay = await api('post', `${path}/pay`, h1.token);
    assert.equal(pay.status, 200, JSON.stringify(pay.body));
    const capture = await api('post', '/api/payments/mock-capture', h1.token).send({ razorpay_order_id: pay.body.razorpay_order_id });
    assert.equal(capture.status, 200, JSON.stringify(capture.body));
    const paid = (await api('get', path, s1.token)).body;
    assert.equal(Number(paid.payout.platform_fee_rate), 5);
    assert.deepEqual(paid.payout.instalments.map((line) => Number(line.amount_paise)), [47547, 47548]);
    const payout = `/api/admin/payouts/${paid.payout.id}`;
    const dispatch = { carrier_name: 'Test carrier', tracking_reference: 'ABC-001', supplier_invoice_number: 'T-001' };
    assert.equal((await api('post', `${path}/dispatch`, s1.token).send(dispatch)).status, 400);
    dispatch.dispatch_evidence_url = await proof(s1.token, 'dispatch.pdf');
    assert.equal((await api('post', `${path}/dispatch`, s1.token).send(dispatch)).status, 200);
    assert.equal((await api('post', `${path}/dispatch`, s1.token).send(dispatch)).status, 409);
    const record = (number, reference, credited = false) => api('post', `${payout}/instalments/${number}/record`, adminToken)
      .send({ bank_reference: reference, credited });
    assert.equal((await record(2, `bank-b-${run}`)).status, 409);
    assert.equal((await record(1, `bank-a-${run}`)).status, 200);
    const orderView = (await api('get', path, h1.token)).body;
    const evidence = await proof(h1.token, 'quality.pdf');
    const dispute = await api('post', `${path}/dispute`, h1.token).send({
      order_item_id: orderView.items[0].id, specification: 'Capacity of 250 kg', evidence_url: evidence,
      reason: 'The load label states a capacity of only 100 kg.',
    });
    assert.equal(dispute.status, 201, JSON.stringify(dispute.body));
    assert.equal((await api('post', `${payout}/verify-dispatch`, adminToken).send({ note: 'Matched the consignment evidence' })).status, 200);
    assert.equal((await record(2, `bank-b-${run}`)).status, 409);
    const casePath = `/api/admin/disputes/${dispute.body.id}`;
    const caseData = await api('get', `${casePath}/evidence`, adminToken);
    assert.equal(caseData.status, 200, JSON.stringify(caseData.body));
    assert.deepEqual(normalizeSpecs(caseData.body.dispute.purchased_specifications), { Capacity: '250 kg' });
    assert.equal((await api('post', `${casePath}/resolve`, adminToken).send({
      resolution: 'refund', note: 'Mismatch reviewed', quality_reviewed: true,
    })).status, 409);
    assert.equal((await api('post', `${casePath}/resolve`, adminToken).send({
      resolution: 'close', note: 'The capacity shown was for a different model',
    })).status, 200);
    assert.equal((await record(1, `bank-a-${run}`, true)).status, 200);
    assert.equal((await record(2, `bank-a-${run}`)).status, 409);
    assert.equal((await record(2, `bank-b-${run}`)).status, 200);
    assert.equal((await record(2, `bank-b-${run}`, true)).status, 200);
    assert.equal((await api('get', path, s1.token)).body.payout.status, 'released');
  } finally {
    await pool.query("UPDATE platform_settings SET setting_value = 'false' WHERE setting_key = 'dispatch_payout_policy'");
    await pool.query("UPDATE hospitals SET verification_status = 'unverified' WHERE id = ?", [h1.hospitalId]);
    settings.clear();
  }
});

test('HB-08: admin stats hospitals_pending matches under_review queue before and after verify/reject', async () => {
  const { review, uploadEvidence, submitEvidence } = require('./fixtures/hospitalReview');
  assert.equal((await submitEvidence(app, h1.token, await uploadEvidence(app, h1.token))).status, 200);
  const beforeStats = await api('get', '/api/admin/stats', adminToken);
  const beforeQueue = await api('get', '/api/admin/hospitals?status=under_review', adminToken);
  assert.equal(beforeStats.body.hospitals_pending, beforeQueue.body.hospitals.length);

  // h1 requests verification -> moves to under_review
  assert.equal((await api('post', '/api/hospitals/me/request-verification', h1.token)).status, 200);
  const midStats = await api('get', '/api/admin/stats', adminToken);
  const midQueue = await api('get', '/api/admin/hospitals?status=under_review', adminToken);
  assert.equal(midStats.body.hospitals_pending, beforeStats.body.hospitals_pending + 1);
  assert.equal(midStats.body.hospitals_pending, midQueue.body.hospitals.length);
  assert.ok(midQueue.body.hospitals.some((x) => x.id === h1.hospitalId));

  // Reject h1 -> drops out of under_review
  assert.equal((await api('post', `/api/admin/hospitals/${h1.hospitalId}/reject`, adminToken).send({ reason: 'Need clearer GST copy' })).status, 200);
  const rejStats = await api('get', '/api/admin/stats', adminToken);
  const rejQueue = await api('get', '/api/admin/hospitals?status=under_review', adminToken);
  assert.equal(rejStats.body.hospitals_pending, beforeStats.body.hospitals_pending);
  assert.equal(rejStats.body.hospitals_pending, rejQueue.body.hospitals.length);

  // Re-request and verify h1
  assert.equal((await api('post', '/api/hospitals/me/request-verification', h1.token)).status, 200);
  assert.equal((await api('get', '/api/admin/stats', adminToken)).body.hospitals_pending, beforeStats.body.hospitals_pending + 1);
  assert.equal((await api('post', `/api/admin/hospitals/${h1.hospitalId}/verify`, adminToken).send(review)).status, 200);
  const verStats = await api('get', '/api/admin/stats', adminToken);
  const verQueue = await api('get', '/api/admin/hospitals?status=under_review', adminToken);
  assert.equal(verStats.body.hospitals_pending, beforeStats.body.hospitals_pending);
  assert.equal(verStats.body.hospitals_pending, verQueue.body.hospitals.length);
});

test('HB-07: dashboard RFQ and quotation counts follow actionable status and quote eligibility', async () => {
  const s1Before = (await api('get', '/api/summary', s1.token)).body.rfqs_to_quote;
  const s2Before = (await api('get', '/api/summary', s2.token)).body.rfqs_to_quote;
  const hBefore = (await api('get', '/api/summary', h1.token)).body;

  const rfqRes = await api('post', '/api/rfqs', h1.token).send({
    title: `Count Test RFQ ${run}`, delivery_address: '10 Road', delivery_city: 'Bhopal',
    delivery_state: 'Madhya Pradesh', delivery_pincode: '462001',
    items: [{ category_id: catId, item_name: 'ICU Bed', quantity: 1 }],
  });
  assert.equal(rfqRes.status, 201);
  const rfqId = rfqRes.body.id;

  let hSum = (await api('get', '/api/summary', h1.token)).body;
  assert.equal(hSum.open_rfqs, hBefore.open_rfqs + 1);
  assert.equal(hSum.new_quotations, hBefore.new_quotations);
  assert.equal((await api('get', '/api/summary', s1.token)).body.rfqs_to_quote, s1Before + 1);
  assert.equal((await api('get', '/api/summary', s2.token)).body.rfqs_to_quote, s2Before + 1);

  const detail = await api('get', `/api/supplier/rfqs/${rfqId}`, s1.token);
  const itemId = detail.body.items[0].id;
  const futureDate = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
  const qBody = (price) => ({
    delivery_days: 7, valid_until: futureDate, freight_charge: 0, installation_charge: 0, service_charge: 0,
    items: [{ rfq_item_id: itemId, unit_price: price, gst_rate: 12 }],
  });

  // First quote moves RFQ to quotes_received; s2 MUST still see rfqs_to_quote incremented, hospital MUST see open_rfqs + new_quotations
  assert.equal((await api('post', `/api/supplier/rfqs/${rfqId}/quote`, s1.token).send(qBody(40000))).status, 201);
  hSum = (await api('get', '/api/summary', h1.token)).body;
  assert.equal(hSum.open_rfqs, hBefore.open_rfqs + 1);
  assert.equal(hSum.new_quotations, hBefore.new_quotations + 1);
  assert.equal((await api('get', '/api/summary', s1.token)).body.rfqs_to_quote, s1Before);
  assert.equal((await api('get', '/api/summary', s2.token)).body.rfqs_to_quote, s2Before + 1);

  // Second quote arrives
  const q2Res = await api('post', `/api/supplier/rfqs/${rfqId}/quote`, s2.token).send(qBody(42000));
  assert.equal(q2Res.status, 201);
  hSum = (await api('get', '/api/summary', h1.token)).body;
  assert.equal(hSum.new_quotations, hBefore.new_quotations + 2);
  assert.equal((await api('get', '/api/summary', s2.token)).body.rfqs_to_quote, s2Before);

  // Expired quotation should not count as actionable quotation
  await pool.query(`UPDATE quotations SET valid_until = DATE_SUB(CURDATE(), INTERVAL 1 DAY) WHERE id = ?`, [q2Res.body.id]);
  hSum = (await api('get', '/api/summary', h1.token)).body;
  assert.equal(hSum.new_quotations, hBefore.new_quotations + 1);

  // Accept s1 quotation -> RFQ becomes awarded -> open_rfqs & new_quotations return to baseline
  const rfqData = (await api('get', `/api/rfqs/${rfqId}`, h1.token)).body;
  const q1 = rfqData.quotations.find((q) => q.supplier_id === s1.supplierId);
  assert.equal((await api('post', `/api/rfqs/${rfqId}/accept`, h1.token).send({ quotation_id: q1.id })).status, 201);
  hSum = (await api('get', '/api/summary', h1.token)).body;
  assert.equal(hSum.open_rfqs, hBefore.open_rfqs);
  assert.equal(hSum.new_quotations, hBefore.new_quotations);

  // Controlled RFQ deadline cutoff: summary, supplier list/detail quote_open, and quote submit must agree before & after cutoff
  const rfq2 = await api('post', '/api/rfqs', h1.token).send({
    title: `Deadline RFQ ${run}`, delivery_address: '10 Road', delivery_city: 'Bhopal',
    delivery_state: 'Madhya Pradesh', delivery_pincode: '462001',
    items: [{ category_id: catId, item_name: 'Ward Bed', quantity: 1 }],
  });
  await pool.query(`UPDATE rfqs SET quotes_due_by = DATE_ADD(NOW(), INTERVAL 30 SECOND) WHERE id = ?`, [rfq2.body.id]);
  assert.equal((await api('get', '/api/summary', s1.token)).body.rfqs_to_quote, s1Before + 1);
  const listBefore = await api('get', '/api/supplier/rfqs', s1.token);
  const detBefore = await api('get', `/api/supplier/rfqs/${rfq2.body.id}`, s1.token);
  assert.equal(listBefore.body.rfqs.find((x) => x.id === rfq2.body.id).quote_open, true);
  assert.equal(detBefore.body.rfq.quote_open, true);

  // Immediately after cutoff (including midnight date-only SQL DATETIME value in past): all 4 surfaces close in lockstep
  await pool.query(`UPDATE rfqs SET quotes_due_by = CURDATE() WHERE id = ?`, [rfq2.body.id]);
  assert.equal((await api('get', '/api/summary', s1.token)).body.rfqs_to_quote, s1Before);
  const listAfter = await api('get', '/api/supplier/rfqs', s1.token);
  const detAfter = await api('get', `/api/supplier/rfqs/${rfq2.body.id}`, s1.token);
  assert.equal(listAfter.body.rfqs.find((x) => x.id === rfq2.body.id).quote_open, false);
  assert.equal(detAfter.body.rfq.quote_open, false);
  assert.equal((await api('post', `/api/supplier/rfqs/${rfq2.body.id}/quote`, s1.token).send({
    delivery_days: 5, valid_until: futureDate, items: [{ rfq_item_id: detAfter.body.items[0].id, unit_price: 25000, gst_rate: 12 }],
  })).status, 409);

  assert.equal((await api('post', `/api/rfqs/${rfq2.body.id}/cancel`, h1.token)).status, 200);
  assert.equal((await api('get', '/api/summary', h1.token)).body.open_rfqs, hBefore.open_rfqs);
});

test('HB-09: platform_fee earned excludes held/disputed and reversed/refunded orders and reconciles UI/API/Excel', async () => {
  // Isolate a clean hospital for this reconciliation test or snapshot existing report totals first
  const today = reportPeriod({ preset: 'today' }).range.to;
  const baseSummary = (await api('get', `/api/reports/summary?from=${today}&to=${today}`, adminToken)).body;
  const baseEarned = baseSummary.money.platform_fee;
  const basePending = baseSummary.money.platform_fee_pending;

  // Create a product priced so 3% fee on subtotal 500,000 = 15,000 and 500,001 = 15,000.03
  const createProd = async (unitPrice, tag) => {
    const p = await api('post', '/api/supplier/products', s1.token).send({
      ...listingDetails,
      category_id: catId, brand: 'PanelMed', name: `FeeProd ${tag} ${run}`,
      unit_price: unitPrice, gst_rate: 12, stock_status: 'in_stock', min_order_qty: 1, warranty_months: 12,
    });
    assert.equal(p.status, 201);
    await pool.query('UPDATE products SET gst_rate = 0 WHERE id = ?', [p.body.id]);
    await api('post', `/api/supplier/products/${p.body.id}/submit`, s1.token);
    await api('post', `/api/admin/products/${p.body.id}/approve`, adminToken);
    return p.body.id;
  };

  const pCompleted = await createProd(500000, 'comp');
  const pHeld = await createProd(500001, 'held');
  const pRefund = await createProd(100000, 'rfnd');

  const placeAndPay = async (pid) => {
    assert.equal((await api('post', '/api/cart/items', h1.token).send({ product_id: pid, quantity: 1 })).status, 201);
    const co = await api('post', '/api/cart/checkout', h1.token).send({
      delivery_address: '10 Road', delivery_city: 'Bhopal', delivery_state: 'Madhya Pradesh', delivery_pincode: '462001',
    });
    assert.equal(co.status, 201, JSON.stringify(co.body));
    const oid = co.body.orders[0].id;
    assert.equal((await api('post', `/api/orders/${oid}/confirm`, s1.token).send({})).status, 200);
    const pay = await api('post', `/api/orders/${oid}/pay`, h1.token);
    await api('post', '/api/payments/mock-capture', h1.token).send({ razorpay_order_id: pay.body.razorpay_order_id });
    await api('post', `/api/orders/${oid}/dispatch`, s1.token).send({ carrier_name: 'VRL', supplier_invoice_number: `INV-${oid}` });
    return oid;
  };

  // 1) Completed online order (₹5,00,000 -> 3% fee = ₹15,000 earned)
  const oComp = await placeAndPay(pCompleted);
  await api('post', `/api/orders/${oComp}/mark-delivered`, s1.token);
  await api('post', `/api/orders/${oComp}/confirm-delivery`, h1.token);

  // 2) Disputed / held manual order (₹5,00,001 -> 3% fee = ₹15,000.03 pending/held, NOT earned)
  assert.equal((await api('post', '/api/cart/items', h1.token).send({ product_id: pHeld, quantity: 1 })).status, 201);
  const mor = await api('post', '/api/cart/checkout', h1.token).send({
    delivery_address: '10 Road', delivery_city: 'Bhopal', delivery_state: 'Madhya Pradesh', delivery_pincode: '462001',
  });
  assert.equal(mor.status, 202);
  const mo = await api('post', '/api/admin/orders', adminToken).send({ manual_request_id: mor.body.manual_request_id });
  assert.equal(mo.status, 201);
  const oHeld = mo.body.orders[0].id;
  assert.equal((await api('post', `/api/orders/${oHeld}/confirm`, s1.token).send({})).status, 200);
  assert.equal((await api('post', `/api/admin/orders/${oHeld}/payments`, adminToken).send({ amount: 500001, reference: `UTR-${run}` })).status, 201);
  await api('post', `/api/orders/${oHeld}/dispatch`, s1.token).send({ carrier_name: 'VRL', supplier_invoice_number: `INV-${oHeld}` });
  await api('post', `/api/orders/${oHeld}/mark-delivered`, s1.token);
  await api('post', `/api/orders/${oHeld}/dispute`, h1.token).send({ reason: 'Packaging damaged during transit' });

  // 3) Refunded / reversed order -> fee = 3,000 reversed -> 0 earned, 0 pending
  const oRefund = await placeAndPay(pRefund);
  const dis = await api('post', `/api/orders/${oRefund}/dispute`, h1.token).send({ reason: 'Wrong item delivered' });
  assert.equal((await api('post', `/api/admin/disputes/${dis.body.id}/resolve`, adminToken).send({ resolution: 'refund', note: 'Refunding buyer' })).status, 200);

  const summary = (await api('get', `/api/reports/summary?from=${today}&to=${today}`, adminToken)).body;
  assert.equal(Math.round((summary.money.platform_fee - baseEarned) * 100) / 100, 15000);
  assert.equal(Math.round((summary.money.platform_fee_pending - basePending) * 100) / 100, 15000.03);

  // Verify Excel export parses cleanly and Summary sheet results match API totals
  const xlsxRes = await api('get', `/api/reports/orders.xlsx?from=${today}&to=${today}`, adminToken).buffer(true).parse((res, cb) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => cb(null, Buffer.concat(chunks)));
  });
  assert.equal(xlsxRes.status, 200);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(xlsxRes.body);
  const wsum = wb.getWorksheet('Summary');
  const rows = {};
  wsum.eachRow((r) => { rows[r.getCell(1).value] = r.getCell(2).value; });
  assert.equal(rows['Platform fee earned (completed)'].result, summary.money.platform_fee);
  assert.equal(rows['Platform fee pending (held)'].result, summary.money.platform_fee_pending);
});

test('New order policy connects stock, GST freight, cancellation refund, commission and wallet across all portals', async () => {
  const settings = require('../src/services/settings');
  const jobs = require('../src/jobs');
  const assertStatus = (response, status) => {
    assert.equal(response.status, status, JSON.stringify(response.body));
    return response.body;
  };
  const flag = async (value) => {
    await pool.query("UPDATE platform_settings SET setting_value = ? WHERE setting_key = 'new_order_policy'", [value]);
    settings.clear();
  };
  await flag('true');
  await pool.query("UPDATE hospitals SET verification_status = 'verified' WHERE id IN (?)", [[h1.hospitalId, h2.hospitalId]]);
  const delivery = { delivery_address: '25 QA Road', delivery_city: 'Bhopal', delivery_state: 'Madhya Pradesh', delivery_pincode: '462001' };
  const add = (hospital, productId) => api('post', '/api/cart/items', hospital.token).send({ product_id: productId, quantity: 1 });
  const place = async (hospital, expectedTotal) => {
    const order = assertStatus(await api('post', '/api/cart/checkout', hospital.token).send({
      ...delivery, supplier_id: s1.supplierId, expected_total: expectedTotal,
    }), 201).orders[0];
    return order.id;
  };
  const pay = (hospital, orderId) => api('post', `/api/orders/${orderId}/pay`, hospital.token);
  const capture = (hospital, payResponse) => api('post', '/api/payments/mock-capture', hospital.token).send({
    razorpay_order_id: payResponse.razorpay_order_id,
  });
  async function dispatchEvidence() {
    return assertStatus(await api('post', '/api/uploads', s1.token)
      .attach('file', Buffer.from('%PDF-1.4\nDispatch evidence\n%%EOF'), { filename: 'proof.pdf', contentType: 'application/pdf' }), 201).url;
  }

  try {
    const missing = await api('post', '/api/supplier/products', s1.token).send({
      ...listingDetails, category_id: catId, name: 'Invalid catalog item', brand: ' ', gst_rate: 5, unit_price: 1000, stock_status: 'in_stock',
    });
    assertStatus(missing, 400);
    assert.ok(missing.body.fields.brand && missing.body.fields.gst_rate);

    const bed = await approvedProduct(s1, 'Order policy bed', { unit_price: 7000, default_transport_percent: 3, stock_quantity: 1, lead_time_days: 3 });
    const trolley = await approvedProduct(s1, 'Order policy trolley', { unit_price: 3000, default_transport_percent: 5, stock_quantity: 1, lead_time_days: 9 });
    assertStatus(await add(h1, bed), 201);
    assertStatus(await add(h1, trolley), 201);
    assertStatus(await add(h2, bed), 201);
    const cart = assertStatus(await api('get', '/api/cart', h1.token), 200);
    assert.deepEqual(cart.default_freight_by_supplier[s1.supplierId], { rate: 5, amount: 560 });
    const [[beforeReview]] = await pool.query('SELECT COUNT(*) AS n FROM orders WHERE hospital_id = ?', [h1.hospitalId]);
    await pool.query('UPDATE products SET lead_time_days = 10 WHERE id = ?', [trolley]);
    const changed = await api('post', '/api/cart/checkout', h1.token).send({
      ...delivery, supplier_id: s1.supplierId, expected_total: 11760, expected_dispatch_days: 9,
    });
    assertStatus(changed, 409);
    assert.equal(changed.body.details.code, 'CART_DISPATCH_CHANGED');
    assert.equal(changed.body.details.dispatch_days, 10);
    const [[afterReview]] = await pool.query('SELECT COUNT(*) AS n FROM orders WHERE hospital_id = ?', [h1.hospitalId]);
    assert.equal(afterReview.n, beforeReview.n);
    const first = assertStatus(await api('post', '/api/cart/checkout', h1.token).send({
      ...delivery, supplier_id: s1.supplierId, expected_total: 11760, expected_dispatch_days: 10,
    }), 201).orders[0].id;
    await pool.query('UPDATE products SET lead_time_days = 9 WHERE id = ?', [trolley]);
    const rival = await place(h2, 8075.20);
    const firstOrder = assertStatus(await api('get', `/api/orders/${first}`, h1.token), 200).order;
    assert.equal(firstOrder.status, 'payment_pending');
    assert.equal(firstOrder.promised_dispatch_days, 10);

    // Start payment together. Only one checkout can reserve the last bed.
    const outcomes = await Promise.all([pay(h1, first), pay(h2, rival)]);
    assert.deepEqual(outcomes.map(r => r.status).sort(), [200, 409]);
    const winner = outcomes[0].status === 200 ? h1 : h2;
    const winningOrder = winner === h1 ? first : rival;
    const winningPay = outcomes[winner === h1 ? 0 : 1].body;
    const comparison = assertStatus(await api('get', `/api/products/compare?ids=${bed}`, h2.token), 200);
    assert.equal(comparison.products[0].stock_status, 'out_of_stock');
    assert.equal(comparison.products[0].available_units, 0);
    assertStatus(await capture(winner, winningPay), 200);
    const paid = assertStatus(await api('get', `/api/orders/${winningOrder}`, s1.token), 200);
    assert.deepEqual(paid.actions, ['cancel']);
    assert.equal(+new Date(paid.order.cancellation_closes_at) - +new Date(paid.order.fully_paid_at), 86400000);
    const proof = await dispatchEvidence();
    const dispatch = { carrier_name: 'Test carrier', supplier_invoice_number: 'INV-ORDER-POLICY',
      tracking_reference: 'TEST-TRACK', dispatch_evidence_url: proof };
    assertStatus(await api('post', `/api/orders/${winningOrder}/dispatch`, s1.token).send(dispatch), 409);
    assertStatus(await api('post', `/api/orders/${winningOrder}/cancel`, winner.token).send({}), 200);
    await jobs.runAll();

    const refunded = assertStatus(await api('get', `/api/orders/${winningOrder}`, winner.token), 200);
    assert.equal(refunded.refunds[0].status, 'processed');
    assert.equal(refunded.refunds[0].amount, paid.order.total_amount);
    const [[restored]] = await pool.query('SELECT stock_quantity FROM products WHERE id = ?', [bed]);
    assert.equal(restored.stock_quantity, 1);

    async function paidOrder() {
      assertStatus(await add(h1, bed), 201);
      assertStatus(await add(h1, trolley), 201);
      const id = await place(h1, 11760);
      const payment = assertStatus(await pay(h1, id), 200);
      assertStatus(await capture(h1, payment), 200);
      await pool.query('UPDATE orders SET cancellation_closes_at = NOW(3) - INTERVAL 1 SECOND WHERE id = ?', [id]);
      return id;
    }

    const late = await paidOrder();
    assertStatus(await api('post', `/api/orders/${late}/cancel`, h1.token).send({}), 409);
    assertStatus(await api('post', `/api/orders/${late}/cancel`, s1.token).send({}), 409);
    for (let i = 0; i < 2; i++) assertStatus(await api('post', `/api/orders/${late}/cancel`, s1.token).send({ accepted_fee_paise: 56000 }), 200);
    const payments = require('../src/services/payments');
    const orders = require('../src/services/orders');
    const { withTransaction } = require('../src/db');
    const originalRefund = payments.refundPayment;
    let refundCalls = 0;
    payments.refundPayment = async ({ razorpayPaymentId, amount, receipt, notes }) => {
      refundCalls++;
      const [[intent]] = await pool.query('SELECT id, idempotency_key FROM refunds WHERE cancellation_order_id = ?', [late]);
      assert.deepEqual(notes, { local_refund_id: String(intent.id), idempotency_key: intent.idempotency_key });
      assert.equal(receipt, intent.idempotency_key);
      // A processed webhook may arrive before the submit request returns. Exercise receipt correlation even without notes.
      const event = { event: 'refund.processed', refundEntity: {
        id: 'rfnd_early_cancellation', payment_id: razorpayPaymentId, amount: Math.round(amount * 100), status: 'processed', receipt,
      } };
      const accept = () => withTransaction((conn) => orders.recordRefundWebhook(conn, event));
      assert.equal((await accept()).refundId, intent.id);
      assert.equal((await accept()).refundId, intent.id);
      throw Object.assign(new Error('Synthetic lost refund response'), { ambiguous: true });
    };
    try {
      await jobs.runAll();
      await jobs.runAll();
    } finally {
      payments.refundPayment = originalRefund;
    }
    assert.equal(refundCalls, 1);
    const debt = assertStatus(await api('get', '/api/supplier/wallet', s1.token), 200);
    assert.equal(Number(debt.balance_paise), -56000);
    assert.equal(debt.withdrawable_paise, 0);
    const fullRefund = assertStatus(await api('get', `/api/orders/${late}`, h1.token), 200);
    assert.equal(fullRefund.refunds.length, 1);
    assert.equal(fullRefund.refunds[0].amount, 11760);
    assert.equal(fullRefund.refunds[0].status, 'processed');

    const dispatched = await paidOrder();
    assertStatus(await api('post', `/api/orders/${dispatched}/dispatch`, s1.token).send(dispatch), 200);
    const grossNet = assertStatus(await api('get', `/api/orders/${dispatched}`, s1.token), 200).payout;
    assert.equal(grossNet.platform_fee, 560);
    assert.equal(grossNet.net_amount, 11200);
    const available = assertStatus(await api('get', '/api/supplier/wallet', s1.token), 200);
    assert.equal(available.withdrawable_paise, 1064000);
    const req = { request_key: require('node:crypto').randomUUID(), amount_paise: 1000000 };
    const withdrawal = assertStatus(await api('post', '/api/supplier/wallet/withdrawals', s1.token).send(req), 201);
    assert.equal(assertStatus(await api('post', '/api/supplier/wallet/withdrawals', s1.token).send(req), 201).id, withdrawal.id);
    const resolve = (body) => api('post', `/api/admin/wallet/withdrawals/${withdrawal.id}`, adminToken).send(body);
    assertStatus(await resolve({ action: 'approve' }), 200);
    assertStatus(await api('get', `/api/admin/wallet/withdrawals/${withdrawal.id}/bank-details`, s1.token), 403);
    const transfer = assertStatus(await api('get', `/api/admin/wallet/withdrawals/${withdrawal.id}/bank-details`, adminToken), 200);
    assert.equal(transfer.ifsc, 'HDFC0001234');
    assertStatus(await resolve({ action: 'record_paid', bank_reference: 'QA-FIRST-WITHDRAWAL' }), 200);
    assert.equal(assertStatus(await api('get', '/api/supplier/wallet', s1.token), 200).withdrawable_paise, 64000);
    assert.equal(assertStatus(await api('get', '/api/supplier/wallet', s2.token), 200).withdrawable_paise, 0);

    const custom = await approvedProduct(s1, 'Made to order', {
      stock_status: 'made_to_order', stock_quantity: 0, production_capacity: 1,
      default_transport_percent: 0, unit_price: 1000, lead_time_days: 7, gst_rate: 18, warranty_months: 60,
    });
    assertStatus(await add(h1, custom), 201);
    const abandoned = await place(h1, 1180);
    assertStatus(await pay(h1, abandoned), 200);
    assertStatus(await add(h2, custom), 409);
    const [[initialAlert]] = await pool.query(
      "SELECT COUNT(*) AS n FROM notifications WHERE entity_id = ? AND event_type = 'product_out_of_stock' AND channel = 'in_app'", [custom]);
    assert.equal(initialAlert.n, 1);
    await pool.query('UPDATE products SET stock_last_reminded_on = CURDATE() - INTERVAL 1 DAY WHERE id = ?', [custom]);
    await jobs.runAll();
    await jobs.runAll();
    const [[reminders]] = await pool.query(
      "SELECT COUNT(*) AS n FROM notifications WHERE entity_id = ? AND event_type = 'product_out_of_stock' AND channel = 'in_app'", [custom]);
    assert.equal(reminders.n, 2);
    await pool.query('UPDATE orders SET stock_hold_until = NOW(3) - INTERVAL 1 SECOND WHERE id = ?', [abandoned]);
    await jobs.runAll();
    const [[expired]] = await pool.query('SELECT status FROM orders WHERE id = ?', [abandoned]);
    assert.equal(expired.status, 'cancelled');
    assertStatus(await add(h2, custom), 201);
    const overdue = await place(h2, 1180);
    const customPay = assertStatus(await pay(h2, overdue), 200);
    assertStatus(await capture(h2, customPay), 200);
    await pool.query('UPDATE orders SET cancellation_closes_at = NOW(3) - INTERVAL 8 DAY, dispatch_due_at = NOW(3) - INTERVAL 1 DAY WHERE id = ?', [overdue]);
    await jobs.runAll();
    const [[openReview]] = await pool.query('SELECT status FROM overdue_order_reviews WHERE order_id = ?', [overdue]);
    assert.equal(openReview.status, 'open');
    const [[stillPaid]] = await pool.query('SELECT status FROM orders WHERE id = ?', [overdue]);
    assert.equal(stillPaid.status, 'paid');
    assertStatus(await api('post', `/api/admin/wallet/overdue-orders/${overdue}`, adminToken).send({
      action: 'cancel', supplier_at_fault: false, note: 'Order cancelled after admin review.',
    }), 200);
    await jobs.runAll();
    assert.equal(assertStatus(await api('get', `/api/orders/${overdue}`, h2.token), 200).refunds[0].amount, 1180);
    const [[penalty]] = await pool.query('SELECT COUNT(*) AS n FROM supplier_penalties WHERE order_id = ?', [overdue]);
    assert.equal(penalty.n, 0);

    const manual = assertStatus(await api('post', '/api/admin/orders', adminToken).send({
      ...delivery, hospital_id: h1.hospitalId, supplier_id: s1.supplierId,
      items: [{ item_name: 'Custom retrofit', dispatch_days: 7, warranty_months: 12, quantity: 1, unit_price: 1000, gst_rate: 12 }],
    }), 201).orders[0].id;
    const record = (amount, reference) => api('post', `/api/admin/orders/${manual}/payments`, adminToken).send({ amount, reference });
    const part = assertStatus(await record(400, 'QA-PART-1'), 201);
    assert.equal(part.paid, false);
    assert.equal(part.balance, 720);
    assert.equal(assertStatus(await record(400, 'QA-PART-1'), 201).balance, 720);
    assert.equal(assertStatus(await api('get', `/api/orders/${manual}`, h1.token), 200).order.cancellation_closes_at, null);
    assert.equal(assertStatus(await record(720, 'QA-PART-2'), 201).paid, true);
    assertStatus(await record(719, 'QA-PART-2'), 409);
    assertStatus(await api('post', `/api/orders/${manual}/cancel`, h1.token).send({}), 200);
    const refunds = assertStatus(await api('get', `/api/orders/${manual}`, adminToken), 200).refunds;
    assert.equal(refunds.length, 2);
    assert.ok(refunds.every(r => r.refund_channel === 'offline' && r.status === 'requested'));
    for (const r of refunds) assertStatus(await api('post', `/api/admin/wallet/cancellation-refunds/${r.id}`, adminToken)
      .send({ action: 'record_offline', reference: `QA-OFFLINE-REFUND-${r.id}` }), 200);
    const completed = assertStatus(await api('get', `/api/orders/${manual}`, h1.token), 200).refunds;
    assert.equal(completed.reduce((sum,r) => sum + (r.status === 'processed' ? r.amount : 0), 0), 1120);
  } finally {
    await flag('false');
    await pool.query("UPDATE hospitals SET verification_status = 'unverified' WHERE id IN (?)", [[h1.hospitalId, h2.hospitalId]]);
  }
});

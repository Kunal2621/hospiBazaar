'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const jwt = require('jsonwebtoken');
const request = require('supertest');

process.env.NODE_ENV = 'test';
const tmpUploads = fs.mkdtempSync(path.join(os.tmpdir(), 'hb09-auth-uploads-'));
process.env.UPLOADS_DIR = tmpUploads;

const config = require('../src/config');
const app = require('../src/app');
const { pool } = require('../src/db');
const passwordSvc = require('../src/services/password');
const mailer = require('../src/services/mailer');
const storage = require('../src/services/storage');
const { signToken, isTokenRevokedByPasswordChange } = require('../src/middleware/auth');

const run = `${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 900 + 100)}`;
const PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

const prodBase = () => ({
  NODE_ENV: 'production',
  JWT_SECRET: 't09-prod-jwt-secret-placeholder-0001',
  FILE_LINK_SECRET: 't09-prod-file-secret-placeholder-002',
  RAZORPAY_KEY_ID: 'rzp_live_placeholder',
  RAZORPAY_KEY_SECRET: 'rzp_secret_placeholder',
  RAZORPAY_WEBHOOK_SECRET: 'rzp_webhook_placeholder',
  CLIENT_ORIGIN: 'https://hospibazaar.example',
});

const stagingBase = () => ({
  NODE_ENV: 'staging',
  JWT_SECRET: 't09-stag-jwt-secret-placeholder-0001',
  FILE_LINK_SECRET: 't09-stag-file-secret-placeholder-002',
  DB_HOST: '127.0.0.1',
  DB_USER: 'hb_app',
  DB_PASSWORD: 'placeholder-db-password',
  DB_NAME: 'hb_staging',
  CLIENT_ORIGIN: 'https://staging.hospibazaar.example',
  S3_ENDPOINT: 'https://s3.example',
  S3_BUCKET: 'hb-staging-files',
  S3_REGION: 'ap-south-1',
  S3_ACCESS_KEY_ID: 'placeholder-key',
  S3_SECRET_ACCESS_KEY: 'placeholder-secret',
  PAYMENT_MODE: 'razorpay',
  RAZORPAY_KEY_ID: 'rzp_test_placeholder',
  RAZORPAY_KEY_SECRET: 'rzp_test_secret_placeholder',
  RAZORPAY_WEBHOOK_SECRET: 'rzp_test_webhook_placeholder',
});

let fx = {};
let passHash;

async function insertUser(tag, userType, adminRole = null, verified = true) {
  const idx = (fx._seq = (fx._seq || 0) + 1);
  const mobile = `97${String(10000000 + idx).slice(-8)}`;
  const email = `t09-${tag}-${idx}-${run}@example.test`;
  const [r] = await pool.query(
    `INSERT INTO users (full_name, email, mobile, password_hash, user_type, admin_role, status, email_verified_at)
     VALUES (?, ?, ?, ?, ?, ?, 'active', ${verified ? 'NOW()' : 'NULL'})`,
    [`T09 ${tag}`, email, mobile, passHash, userType, adminRole]
  );
  return { id: r.insertId, email, mobile, token: signToken(r.insertId) };
}

async function insertHospital(tag, ownerUser) {
  const idx = (fx._hseq = (fx._hseq || 0) + 1);
  const pan = `T9HSP${String(idx).padStart(4, '0')}A`;
  const gst = `27${pan}1Z5`;
  const [hr] = await pool.query(
    `INSERT INTO hospitals (hospital_name, hospital_type, registration_number, registered_address, city, state, pincode,
       phone, email, contact_person_name, contact_person_designation, contact_person_mobile, contact_person_email,
       gstin, pan, account_status, verification_status, verified_at)
     VALUES (?, 'private', ?, '10 Health Rd', 'Pune', 'Maharashtra', '411001', ?, ?, 'Dr T09', 'Admin', ?, ?, ?, ?, 'active', 'verified', NOW())`,
    [`T09 Hospital ${tag}`, `T09-H-${idx}-${run}`, ownerUser.mobile, `org-${ownerUser.email}`, ownerUser.mobile, ownerUser.email, gst, pan]
  );
  await pool.query(
    `INSERT INTO hospital_users (hospital_id, user_id, full_name, mobile, email, role, status)
     VALUES (?, ?, ?, ?, ?, 'hospital_admin', 'active')`,
    [hr.insertId, ownerUser.id, `T09 ${tag}`, ownerUser.mobile, ownerUser.email]
  );
  return hr.insertId;
}

async function insertSupplier(tag, ownerUser) {
  const idx = (fx._sseq = (fx._sseq || 0) + 1);
  const pan = `T9SUP${String(idx).padStart(4, '0')}B`;
  const gst = `27${pan}1Z5`;
  const [sr] = await pool.query(
    `INSERT INTO suppliers (company_name, supplier_type, registered_address, city, state, pincode, phone, email, pan, gstin,
       business_proof_type, business_proof_number, has_own_factory, account_status)
     VALUES (?, 'manufacturer', '20 Med Park', 'Pune', 'Maharashtra', '411002', ?, ?, ?, ?, 'incorporation_certificate', ?, 1, 'active')`,
    [`T09 Supplier ${tag}`, ownerUser.mobile, `org-${ownerUser.email}`, pan, gst, `CIN-${idx}-${run}`]
  );
  await pool.query(`INSERT INTO supplier_users (supplier_id, user_id, role, status) VALUES (?, ?, 'owner', 'active')`, [sr.insertId, ownerUser.id]);
  await pool.query(`INSERT INTO supplier_verification (supplier_id, verification_status, verified_at) VALUES (?, 'verified', NOW())`, [sr.insertId]);
  return sr.insertId;
}

before(async () => {
  passHash = await passwordSvc.hashPassword('SafePass!2026');
  const [[cat]] = await pool.query('SELECT id FROM categories WHERE parent_id IS NOT NULL ORDER BY id LIMIT 1');
  assert.ok(cat);

  fx.superAdmin = await insertUser('super', 'admin', 'super_admin');
  fx.verifier = await insertUser('verifier', 'admin', 'verifier');
  fx.catalogMgr = await insertUser('catalog', 'admin', 'catalog_manager');
  fx.support = await insertUser('support', 'admin', 'support');

  fx.hAUser = await insertUser('hA', 'hospital_user');
  fx.hAId = await insertHospital('A', fx.hAUser);
  fx.hADoctor = await insertUser('hADoc', 'hospital_user');
  await pool.query(
    `INSERT INTO hospital_users (hospital_id, user_id, full_name, mobile, email, role, status)
     VALUES (?, ?, 'T09 Doctor', ?, ?, 'doctor', 'active')`,
    [fx.hAId, fx.hADoctor.id, fx.hADoctor.mobile, fx.hADoctor.email]
  );

  fx.hBUser = await insertUser('hB', 'hospital_user');
  fx.hBId = await insertHospital('B', fx.hBUser);

  fx.sAUser = await insertUser('sA', 'supplier_user');
  fx.sAId = await insertSupplier('A', fx.sAUser);
  await pool.query('INSERT INTO supplier_categories (supplier_id, category_id) VALUES (?, ?)', [fx.sAId, cat.id]);

  fx.sBUser = await insertUser('sB', 'supplier_user');
  fx.sBId = await insertSupplier('B', fx.sBUser);
  await pool.query('INSERT INTO supplier_categories (supplier_id, category_id) VALUES (?, ?)', [fx.sBId, cat.id]);

  // Seed a paid order belonging to Hospital A / Supplier A with an unsafe invoice number for header test.
  const [pr] = await pool.query(
    `INSERT INTO products (supplier_id, slug, category_id, name, model_number, unit_price, gst_rate, min_order_qty, stock_status, warranty_months, status, approved_at)
     VALUES (?, ?, ?, 'T09 Monitor', 'M-09', 12000, 12, 1, 'in_stock', 12, 'approved', NOW())`,
    [fx.sAId, `t09-monitor-${run}`, cat.id]
  );
  fx.productAId = pr.insertId;

  const [ord] = await pool.query(
    `INSERT INTO orders (order_number, po_number, hospital_id, supplier_id, placed_by, source, status,
       subtotal, gst_total, gst_type, cgst_total, sgst_total, igst_total, total_amount,
       delivery_address, delivery_city, delivery_state, delivery_pincode, supplier_invoice_number)
     VALUES (?, ?, ?, ?, ?, 'cart', 'paid', 12000, 1440, 'intra_state', 720, 720, 0, 13440,
       '10 Health Rd', 'Pune', 'Maharashtra', '411001', 'INV-09";X-Bad:1')`,
    [`HB-ORD-T09-${run}`, `HB-PO-T09-${run}`, fx.hAId, fx.sAId, fx.hAUser.id]
  );
  fx.orderAId = ord.insertId;
  const [oi] = await pool.query(
    `INSERT INTO order_items (order_id, product_id, item_name, model_number, quantity, unit_price, gst_rate, line_subtotal, line_gst, warranty_months)
     VALUES (?, ?, 'T09 Monitor', 'M-09', 1, 12000, 12, 12000, 1440, 12)`,
    [fx.orderAId, fx.productAId]
  );
  await pool.query(
    `INSERT INTO payments (order_id, razorpay_order_id, razorpay_payment_id, amount, currency, method, status, captured_at)
     VALUES (?, ?, ?, 13440, 'INR', 'mock', 'captured', NOW())`,
    [fx.orderAId, `order_t09_${run}`, `pay_t09_${run}`]
  );
  const [wr] = await pool.query(
    `INSERT INTO warranties (order_item_id, hospital_id, supplier_id, product_id, model_number, purchase_date, warranty_months, expires_on)
     VALUES (?, ?, ?, ?, 'M-09', CURDATE(), 12, DATE_ADD(CURDATE(), INTERVAL 12 MONTH))`,
    [oi.insertId, fx.hAId, fx.sAId, fx.productAId]
  );
  fx.warrantyAId = wr.insertId;
  const [sr] = await pool.query(
    `INSERT INTO service_requests (ticket_number, hospital_id, supplier_id, warranty_id, raised_by, issue_summary, priority, status)
     VALUES (?, ?, ?, ?, ?, 'Screen flicker check', 'normal', 'open')`,
    [`HB-SR-T09-${run}`, fx.hAId, fx.sAId, fx.warrantyAId, fx.hAUser.id]
  );
  fx.serviceReqAId = sr.insertId;

  // Private upload belonging to Supplier A
  const saved = await storage.save(PDF_BYTES, 'application/pdf', 'private');
  fx.privName = saved.storedName;
  await pool.query(
    `INSERT INTO uploaded_files (uploaded_by, original_name, stored_name, mime_type, size_bytes, visibility)
     VALUES (?, 'cert.pdf', ?, 'application/pdf', ?, 'private')`,
    [fx.sAUser.id, fx.privName, PDF_BYTES.length]
  );
});

after(async () => {
  try { fs.rmSync(tmpUploads, { recursive: true, force: true }); } catch { /* ignore */ }
  await pool.end();
});

test('Task 09 config: enforces strong distinct secrets, non-wildcard CORS, S3 completeness, and optional DB SSL', () => {
  // Bad paths: production
  assert.throws(() => config.buildConfig({ ...prodBase(), JWT_SECRET: 'dev-only-secret-change-me' }), /JWT_SECRET/);
  assert.throws(() => config.buildConfig({ ...prodBase(), JWT_SECRET: 'short-secret' }), /at least 32/);
  assert.throws(() => config.buildConfig({ ...prodBase(), FILE_LINK_SECRET: 'dev-only-file-link-secret-change-me' }), /FILE_LINK_SECRET/);
  assert.throws(() => config.buildConfig({ ...prodBase(), FILE_LINK_SECRET: 'short-file-secret' }), /at least 32/);
  assert.throws(() => config.buildConfig({ ...prodBase(), CLIENT_ORIGIN: '*' }), /wildcard/);
  assert.throws(() => config.buildConfig({ ...prodBase(), S3_BUCKET: 'only-bucket-set' }), /Missing production storage variable/);

  // Bad paths: staging
  assert.throws(() => config.buildConfig({ ...stagingBase(), JWT_SECRET: 'short' }), /at least 32/);
  assert.throws(() => config.buildConfig({ ...stagingBase(), CLIENT_ORIGIN: '*' }), /wildcard/);

  // Positive path: production with S3 + DB_SSL
  const validProd = config.buildConfig({
    ...prodBase(),
    S3_ENDPOINT: 'https://s3.example',
    S3_BUCKET: 'hb-prod',
    S3_REGION: 'ap-south-1',
    S3_ACCESS_KEY_ID: 'key-placeholder',
    S3_SECRET_ACCESS_KEY: 'secret-placeholder',
    DB_SSL: 'true',
  });
  assert.equal(validProd.bucket.name, 'hb-prod');
  assert.deepEqual(validProd.db.ssl, { rejectUnauthorized: true });
});

test('Task 09 JWT auth: pins HS256, rejects non-integer sub, and accepts valid token', async () => {
  const ok = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${fx.hAUser.token}`);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.user.id, fx.hAUser.id);

  // Wrong algorithm (HS384)
  const hs384 = jwt.sign({ sub: fx.hAUser.id }, config.jwt.secret, { algorithm: 'HS384', expiresIn: '1h' });
  const r384 = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${hs384}`);
  assert.equal(r384.status, 401);

  // Non-integer subject
  const badSub = jwt.sign({ sub: 'not-an-id' }, config.jwt.secret, { algorithm: 'HS256', expiresIn: '1h' });
  const rSub = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${badSub}`);
  assert.equal(rSub.status, 401);

  // Missing header
  const rNone = await request(app).get('/api/auth/me');
  assert.equal(rNone.status, 401);
});

test('Task 09 tenant & role guards: positive owner access and negative cross-tenant/role denial', async () => {
  // Positive: Hospital A & Supplier A can read their own order/invoice/ticket
  assert.equal((await request(app).get(`/api/orders/${fx.orderAId}`).set('Authorization', `Bearer ${fx.hAUser.token}`)).status, 200);
  assert.equal((await request(app).get(`/api/orders/${fx.orderAId}`).set('Authorization', `Bearer ${fx.sAUser.token}`)).status, 200);
  assert.equal((await request(app).get(`/api/service-requests/${fx.serviceReqAId}`).set('Authorization', `Bearer ${fx.hAUser.token}`)).status, 200);
  assert.equal((await request(app).get(`/api/uploads/link/${fx.privName}`).set('Authorization', `Bearer ${fx.sAUser.token}`)).status, 200);

  // Negative: Hospital B cannot access Hospital A's order, invoice, warranty, or service request
  assert.equal((await request(app).get(`/api/orders/${fx.orderAId}`).set('Authorization', `Bearer ${fx.hBUser.token}`)).status, 404);
  assert.equal((await request(app).get(`/api/orders/${fx.orderAId}/invoice`).set('Authorization', `Bearer ${fx.hBUser.token}`)).status, 404);
  assert.equal((await request(app).patch(`/api/warranties/${fx.warrantyAId}`).set('Authorization', `Bearer ${fx.hBUser.token}`).send({ serial_number: 'SN-BAD' })).status, 404);
  assert.equal((await request(app).get(`/api/service-requests/${fx.serviceReqAId}`).set('Authorization', `Bearer ${fx.hBUser.token}`)).status, 404);

  // Negative: Supplier B cannot access Supplier A's order, product, or private file link
  assert.equal((await request(app).get(`/api/orders/${fx.orderAId}`).set('Authorization', `Bearer ${fx.sBUser.token}`)).status, 404);
  assert.equal((await request(app).get(`/api/supplier/products/${fx.productAId}`).set('Authorization', `Bearer ${fx.sBUser.token}`)).status, 404);
  assert.equal((await request(app).get(`/api/uploads/link/${fx.privName}`).set('Authorization', `Bearer ${fx.sBUser.token}`)).status, 403);
  assert.equal((await request(app).get(`/api/uploads/link/${fx.privName}`).set('Authorization', `Bearer ${fx.hAUser.token}`)).status, 403);

  // Negative: Hospital doctor (non-buyer) cannot add to cart or start negotiation
  assert.equal((await request(app).post('/api/cart/items').set('Authorization', `Bearer ${fx.hADoctor.token}`).send({ product_id: fx.productAId, quantity: 1 })).status, 403);
  assert.equal((await request(app).post('/api/negotiations').set('Authorization', `Bearer ${fx.hADoctor.token}`).send({ product_id: fx.productAId, quantity: 1, offer_amount: 10000 })).status, 403);

  // Negative: Hospital user cannot upload public file or hit admin endpoints
  const pubUp = await request(app).post('/api/uploads?visibility=public').set('Authorization', `Bearer ${fx.hAUser.token}`).attach('file', PDF_BYTES, 'doc.pdf');
  assert.equal(pubUp.status, 403);
  assert.equal((await request(app).get('/api/admin/users').set('Authorization', `Bearer ${fx.hAUser.token}`)).status, 403);

  // Negative: Admin sub-role least privilege
  assert.equal((await request(app).get('/api/admin/audit-logs').set('Authorization', `Bearer ${fx.verifier.token}`)).status, 403);
  assert.equal((await request(app).get('/api/admin/audit-logs').set('Authorization', `Bearer ${fx.support.token}`)).status, 403);
  assert.equal((await request(app).get('/api/admin/audit-logs').set('Authorization', `Bearer ${fx.catalogMgr.token}`)).status, 403);
  assert.equal((await request(app).get('/api/admin/users').set('Authorization', `Bearer ${fx.verifier.token}`)).status, 403);
  assert.equal((await request(app).get('/api/admin/payouts').set('Authorization', `Bearer ${fx.verifier.token}`)).status, 403);
  assert.equal((await request(app).get('/api/admin/suppliers').set('Authorization', `Bearer ${fx.catalogMgr.token}`)).status, 403);
  assert.equal((await request(app).put('/api/admin/settings/online_order_cap').set('Authorization', `Bearer ${fx.support.token}`).send({ value: '500000' })).status, 403);

  // Positive: super_admin can read audit logs and settings
  assert.equal((await request(app).get('/api/admin/audit-logs').set('Authorization', `Bearer ${fx.superAdmin.token}`)).status, 200);
  assert.equal((await request(app).get('/api/admin/settings').set('Authorization', `Bearer ${fx.superAdmin.token}`)).status, 200);
});

test('Task 09 file, header, settings & mailer hardening', async () => {
  // Disguised payload claiming application/pdf rejected with 415
  const badPdf = await request(app)
    .post('/api/uploads?visibility=private')
    .set('Authorization', `Bearer ${fx.sAUser.token}`)
    .attach('file', Buffer.from('MZ-not-a-pdf-content'), { filename: 'fake.pdf', contentType: 'application/pdf' });
  assert.equal(badPdf.status, 415);

  // Invalid filename rejected on /files and /uploads
  assert.equal((await request(app).get('/files/not-valid-name.pdf')).status, 403);
  assert.equal((await request(app).get('/uploads/not-valid-name.pdf')).status, 404);

  // Valid signed private file serves with nosniff + private, no-store
  const signed = storage.signedPath(fx.privName, 60);
  const fOk = await request(app).get(signed);
  assert.equal(fOk.status, 200);
  assert.equal(fOk.headers['x-content-type-options'], 'nosniff');
  assert.equal(fOk.headers['cache-control'], 'private, no-store');

  // Invoice sanitizes supplier_invoice_number in Content-Disposition and sets nosniff.
  // Safe contract: quotes/semicolons/colons/CRLF are neutralized into a single [A-Za-z0-9._-]+\.pdf token,
  // no extra header or parameter is injected. Benign ASCII letters remaining inside the quoted filename are safe.
  const inv = await request(app).get(`/api/orders/${fx.orderAId}/invoice`).set('Authorization', `Bearer ${fx.hAUser.token}`);
  assert.equal(inv.status, 200);
  assert.equal(inv.headers['x-content-type-options'], 'nosniff');
  assert.equal(inv.headers['cache-control'], 'private, no-store');
  assert.match(inv.headers['content-disposition'], /^inline; filename="[A-Za-z0-9._-]+\.pdf"$/);
  assert.equal((inv.headers['content-disposition'].match(/"/g) || []).length, 2);
  assert.equal(inv.headers['x-bad'], undefined);
  assert.ok(!/[;\r\n:]/.test(inv.headers['content-disposition'].replace(/^inline; /, '')));

  // Punctuation-only and CRLF-containing supplier_invoice_number stay safe without header injection.
  const [[origInv]] = await pool.query('SELECT supplier_invoice_number FROM orders WHERE id = ?', [fx.orderAId]);
  try {
    await pool.query('UPDATE orders SET supplier_invoice_number = ? WHERE id = ?', ['INV-09\r\nX-Injected: yes', fx.orderAId]);
    const invCrlf = await request(app).get(`/api/orders/${fx.orderAId}/invoice`).set('Authorization', `Bearer ${fx.hAUser.token}`);
    assert.equal(invCrlf.status, 200);
    assert.match(invCrlf.headers['content-disposition'], /^inline; filename="[A-Za-z0-9._-]+\.pdf"$/);
    assert.equal(invCrlf.headers['x-injected'], undefined);

    await pool.query('UPDATE orders SET supplier_invoice_number = ? WHERE id = ?', ['";:/\\..', fx.orderAId]);
    const invFallback = await request(app).get(`/api/orders/${fx.orderAId}/invoice`).set('Authorization', `Bearer ${fx.hAUser.token}`);
    assert.equal(invFallback.status, 200);
    assert.equal(invFallback.headers['content-disposition'], 'inline; filename="invoice.pdf"');
  } finally {
    await pool.query('UPDATE orders SET supplier_invoice_number = ? WHERE id = ?', [origInv.supplier_invoice_number, fx.orderAId]);
  }

  // Reports xlsx sets nosniff
  const xl = await request(app).get('/api/reports/orders.xlsx').set('Authorization', `Bearer ${fx.hAUser.token}`);
  assert.equal(xl.status, 200);
  assert.equal(xl.headers['x-content-type-options'], 'nosniff');

  // Settings rejects non-finite / negative values
  assert.equal((await request(app).put('/api/admin/settings/online_order_cap').set('Authorization', `Bearer ${fx.superAdmin.token}`).send({ value: 'Infinity' })).status, 400);
  assert.equal((await request(app).put('/api/admin/settings/online_order_cap').set('Authorization', `Bearer ${fx.superAdmin.token}`).send({ value: 'NaN' })).status, 400);
  assert.equal((await request(app).put('/api/admin/settings/online_order_cap').set('Authorization', `Bearer ${fx.superAdmin.token}`).send({ value: '-5' })).status, 400);

  // Mailer does not log body / tokens in staging or production when SMTP_HOST is empty
  const prevEnv = config.env;
  const prevHost = config.smtp.host;
  const origLog = console.log;
  const origWarn = console.warn;
  const logged = [];
  console.log = (...a) => logged.push(a.join(' '));
  console.warn = (...a) => logged.push(a.join(' '));
  try {
    config.env = 'staging';
    config.smtp.host = '';
    const secretToken = crypto.randomBytes(16).toString('hex');
    const out = await mailer.sendMail({
      to: 'recipient@example.test',
      subject: 'Reset password',
      text: `https://staging.example/reset-password?token=${secretToken}`,
    });
    assert.equal(out.sent, false);
    const joined = logged.join('\n');
    assert.ok(!joined.includes(secretToken), 'reset token must never be logged outside development');
    assert.ok(!joined.includes('recipient@example.test'), 'recipient email must not be logged');
  } finally {
    console.log = origLog;
    console.warn = origWarn;
    config.env = prevEnv;
    config.smtp.host = prevHost;
  }
});

test('Task 09 session revocation: same-second password change revokes old tokens and keeps fresh tokens valid', async () => {
  // Pure helper boundary cases (bad paths + positive paths)
  assert.equal(isTokenRevokedByPasswordChange(100, null, null), false);
  assert.equal(isTokenRevokedByPasswordChange(0, undefined, 0), true);
  assert.equal(isTokenRevokedByPasswordChange(1, undefined, 0), false);
  assert.equal(isTokenRevokedByPasswordChange(null, 100, 100), true);
  assert.equal(isTokenRevokedByPasswordChange(99, 99, 100), true);
  assert.equal(isTokenRevokedByPasswordChange(100, null, 100), true);
  assert.equal(isTokenRevokedByPasswordChange(100, 99, 100), true);
  assert.equal(isTokenRevokedByPasswordChange(100, 100, 100), false);
  assert.equal(isTokenRevokedByPasswordChange(101, 100, 100), false);
  assert.equal(isTokenRevokedByPasswordChange(100, 'bad', 100), true);

  // End-to-end API: change-password in same second revokes pre-change token while returning a usable fresh token
  const u = await insertUser('sameSec', 'hospital_user');
  await pool.query(
    `INSERT INTO hospital_users (hospital_id, user_id, full_name, mobile, email, role, status)
     VALUES (?, ?, 'T09 SameSec', ?, ?, 'hospital_admin', 'active')`,
    [fx.hAId, u.id, u.mobile, u.email]
  );

  const login1 = await request(app).post('/api/auth/login').send({ email: u.email, password: 'SafePass!2026' });
  assert.equal(login1.status, 200);
  const oldTok = login1.body.token;
  const legacyNoPcaTok = signToken(u.id);
  assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${oldTok}`)).status, 200);

  const chg = await request(app)
    .post('/api/auth/change-password')
    .set('Authorization', `Bearer ${oldTok}`)
    .send({ current_password: 'SafePass!2026', new_password: 'NewSafePass!2027' });
  assert.equal(chg.status, 200);
  assert.ok(chg.body.token);

  // Both pre-change tokens must be revoked even within the same second.
  assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${oldTok}`)).status, 401);
  assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${legacyNoPcaTok}`)).status, 401);

  // Fresh token from /change-password and a fresh /login in the same second must succeed.
  assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${chg.body.token}`)).status, 200);
  const login2 = await request(app).post('/api/auth/login').send({ email: u.email, password: 'NewSafePass!2027' });
  assert.equal(login2.status, 200);
  assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${login2.body.token}`)).status, 200);
});

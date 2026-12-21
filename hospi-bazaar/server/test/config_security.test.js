'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const bcrypt = require('bcryptjs');

process.env.NODE_ENV = 'test';
const config = require('../src/config');
const storage = require('../src/services/storage');
const paymentsService = require('../src/services/payments');
const app = require('../src/app');
const { pool } = require('../src/db');

const prodBase = () => ({
  NODE_ENV: 'production',
  JWT_SECRET: 'test-only-jwt-placeholder-alpha-32chars',
  FILE_LINK_SECRET: 'test-only-file-placeholder-beta-32chars',
  RAZORPAY_KEY_ID: 'rzp_live_placeholder',
  RAZORPAY_KEY_SECRET: 'rzp_secret_placeholder',
  RAZORPAY_WEBHOOK_SECRET: 'rzp_webhook_placeholder',
});

test('HB-02 & HB-03: production config rejects mock mode, incomplete Razorpay keys, test keys, and missing/coupled FILE_LINK_SECRET', () => {
  assert.throws(() => config.buildConfig({ ...prodBase(), PAYMENT_MODE: 'mock' }), /Mock payments are disabled/);
  assert.throws(() => config.buildConfig({ ...prodBase(), RAZORPAY_KEY_ID: '' }), /Mock payments are disabled/);
  assert.throws(() => config.buildConfig({ ...prodBase(), PAYMENT_MODE: 'razorpay', RAZORPAY_KEY_ID: '' }), /RAZORPAY_KEY_ID/);
  assert.throws(() => config.buildConfig({ ...prodBase(), RAZORPAY_KEY_ID: 'rzp_test_12345' }), /test keys/);
  assert.throws(() => config.buildConfig({ ...prodBase(), RAZORPAY_KEY_SECRET: '' }), /RAZORPAY_KEY_SECRET/);
  assert.throws(() => config.buildConfig({ ...prodBase(), RAZORPAY_WEBHOOK_SECRET: '' }), /RAZORPAY_WEBHOOK_SECRET/);

  assert.throws(() => config.buildConfig({ ...prodBase(), FILE_LINK_SECRET: '' }), /FILE_LINK_SECRET must be set/);
  assert.throws(
    () => config.buildConfig({ ...prodBase(), FILE_LINK_SECRET: prodBase().JWT_SECRET }),
    /FILE_LINK_SECRET must be distinct/
  );

  const validProd = config.buildConfig(prodBase());
  assert.equal(validProd.env, 'production');
  assert.equal(validProd.payments.mode, 'razorpay');
  assert.equal(validProd.fileLinkSecret, prodBase().FILE_LINK_SECRET);

  const localMock = config.buildConfig({ NODE_ENV: 'test', PAYMENT_MODE: 'mock' });
  assert.equal(localMock.payments.mode, 'mock');
});

test('HB-02: /api/payments/mock-capture is blocked in production even if mode were mock', async () => {
  const run = Date.now().toString().slice(-8);
  const hash = await bcrypt.hash('Secret123', 4);
  const [[cat]] = await pool.query(`SELECT id FROM categories WHERE slug = 'hospital-beds'`);
  assert.ok(cat);

  const [ur] = await pool.query(
    `INSERT INTO users (full_name, email, mobile, password_hash, user_type, email_verified_at) VALUES ('MockCheck', ?, '9876543210', ?, 'hospital_user', NOW())`,
    [`mockcheck.${run}@test.in`, hash]
  );
  const [hr] = await pool.query(
    `INSERT INTO hospitals (hospital_name, hospital_type, registration_number, registered_address, city, state, pincode, phone, email,
       contact_person_name, contact_person_designation, contact_person_mobile, contact_person_email, gstin, pan, account_status, verification_status)
     VALUES ('MockCheck Hosp', 'private', ?, '1 Road', 'Bhopal', 'Madhya Pradesh', '462001', '0755123456', ?, 'Dr X', 'Admin', '9876543210', ?, ?, ?, 'active', 'verified')`,
    [`MC-${run}`, `h.${run}@test.in`, `h.${run}@test.in`, `23MCK${run.slice(0, 4)}1F1Z5`, `MCK${run.slice(0, 4)}1F`]
  );
  await pool.query(
    `INSERT INTO hospital_users (hospital_id, user_id, full_name, mobile, email, role) VALUES (?, ?, 'MockCheck', '9876543210', ?, 'hospital_admin')`,
    [hr.insertId, ur.insertId, `mockcheck.${run}@test.in`]
  );
  const login = await request(app).post('/api/auth/login').send({ email: `mockcheck.${run}@test.in`, password: 'Secret123' });
  const tok = login.body.token;

  const prevEnv = config.env;
  try {
    config.env = 'production';
    assert.equal(paymentsService.isMock(), false);
    const res = await request(app)
      .post('/api/payments/mock-capture')
      .set('Authorization', `Bearer ${tok}`)
      .send({ razorpay_order_id: 'order_mock_12345' });
    assert.equal(res.status, 404);
  } finally {
    config.env = prevEnv;
  }
});

test('HB-03: FILE_LINK_SECRET is independent of JWT_SECRET and rotation invalidates active links', () => {
  const prevJwt = config.jwt.secret;
  const prevFileSecret = config.fileLinkSecret;
  const name = '0123456789abcdef0123456789abcdef.pdf';
  try {
    const link = storage.signedPath(name, 300);
    const q = new URLSearchParams(link.split('?')[1]);
    const exp = q.get('exp');
    const sig = q.get('sig');

    assert.equal(storage.linkIsValid(name, exp, sig), true);
    const expiredLink = storage.signedPath(name, -10);
    const expQ = new URLSearchParams(expiredLink.split('?')[1]);
    assert.equal(storage.linkIsValid(name, expQ.get('exp'), expQ.get('sig')), false);
    assert.equal(storage.linkIsValid(name, exp, '0'.repeat(sig.length)), false);

    // Rotating JWT_SECRET does not break active file links
    config.jwt.secret = 'rotated-jwt-secret-only';
    assert.equal(storage.linkIsValid(name, exp, sig), true);

    // Rotating FILE_LINK_SECRET invalidates active links immediately
    config.fileLinkSecret = 'rotated-file-link-secret';
    assert.equal(storage.linkIsValid(name, exp, sig), false);
  } finally {
    config.jwt.secret = prevJwt;
    config.fileLinkSecret = prevFileSecret;
  }
});

after(async () => {
  await pool.end();
});

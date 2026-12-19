'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';
const config = require('../src/config');
const app = require('../src/app');
const { pool } = require('../src/db');
const passwordSvc = require('../src/services/password');
const { loadContextWithMeta, signToken } = require('../src/middleware/auth');
const realtime = require('../src/services/realtime');

const run = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const email = (tag) => `t08-${tag}-${run}@example.test`;
let nextSeedIdx = 1;

async function seedHospitalUser(tag, _unusedIdx, passwordHash) {
  const idx = nextSeedIdx++;
  const em = email(tag);
  const pan = `T8PAN${String(idx).padStart(4, '0')}F`;
  const gst = `27${pan}1Z5`;
  const mobile = `96${String(10000000 + idx).slice(-8)}`;
  const [ur] = await pool.query(
    `INSERT INTO users (full_name, email, mobile, password_hash, user_type, status, email_verified_at)
     VALUES (?, ?, ?, ?, 'hospital_user', 'active', NOW())`,
    [`T08 Buyer ${tag}`, em, mobile, passwordHash]
  );
  const [hr] = await pool.query(
    `INSERT INTO hospitals (hospital_name, hospital_type, registration_number, registered_address, city, state, pincode,
       phone, email, contact_person_name, contact_person_designation, contact_person_mobile, contact_person_email,
       gstin, pan, account_status, verification_status, verified_at)
     VALUES (?, 'private', ?, '1 Perf St', 'Pune', 'Maharashtra', '411001', ?, ?, 'Dr T08', 'Admin', ?, ?, ?, ?, 'active', 'verified', NOW())`,
    [`T08 Hospital ${tag}`, `T08-H-${idx}-${run}`, mobile, `org-${em}`, mobile, em, gst, pan]
  );
  await pool.query(
    `INSERT INTO hospital_users (hospital_id, user_id, full_name, mobile, email, role, status)
     VALUES (?, ?, ?, ?, ?, 'hospital_admin', 'active')`,
    [hr.insertId, ur.insertId, `T08 Buyer ${tag}`, mobile, em]
  );
  return { userId: ur.insertId, hospitalId: hr.insertId, email: em };
}

test('Task 08: password service uses scrypt and rejects malformed/wrong/excessive-memory hashes', async () => {
  const hash = await passwordSvc.hashPassword('StrongPass!123');
  assert.ok(hash.startsWith('scrypt$'));
  assert.equal(passwordSvc.needsRehash(hash), false);
  assert.equal(await passwordSvc.verifyPassword('StrongPass!123', hash), true);

  // Bad paths
  assert.equal(await passwordSvc.verifyPassword('WrongPass!123', hash), false);
  assert.equal(await passwordSvc.verifyPassword('', hash), false);
  assert.equal(await passwordSvc.verifyPassword(null, hash), false);
  assert.equal(await passwordSvc.verifyPassword('StrongPass!123', ''), false);
  assert.equal(await passwordSvc.verifyPassword('StrongPass!123', 'not-a-hash'), false);
  assert.equal(await passwordSvc.verifyPassword('StrongPass!123', 'scrypt$bad$8$1$0011$2233'), false);
  assert.equal(await passwordSvc.verifyPassword('StrongPass!123', 'scrypt$1048576$32$1$0011223344556677$00112233445566778899aabbccddeeff'), false);
  assert.equal(passwordSvc.needsRehash('scrypt$bad$8$1$0011$2233'), false);
});

test('Task 08: legacy bcrypt hash verifies on login and transparently upgrades to scrypt', async () => {
  const legacyHash = await bcrypt.hash('LegacyPass!1', 4);
  assert.equal(passwordSvc.needsRehash(legacyHash), true);
  assert.equal(await passwordSvc.verifyPassword('LegacyPass!1', legacyHash), true);
  assert.equal(await passwordSvc.verifyPassword('WrongLegacy!', legacyHash), false);

  const u = await seedHospitalUser('legacy', Math.floor(Math.random() * 8000) + 1000, legacyHash);
  const bad = await request(app).post('/api/auth/login').send({ email: u.email, password: 'WrongPassword' });
  assert.equal(bad.status, 401);

  const ok = await request(app).post('/api/auth/login').send({ email: u.email, password: 'LegacyPass!1' });
  assert.equal(ok.status, 200);
  assert.ok(ok.body.token);

  const [[row]] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [u.userId]);
  assert.ok(row.password_hash.startsWith('scrypt$'), `expected scrypt upgrade, got ${row.password_hash.slice(0, 12)}`);
  assert.equal(passwordSvc.needsRehash(row.password_hash), false);

  // Subsequent login with upgraded scrypt hash succeeds.
  const ok2 = await request(app).post('/api/auth/login').send({ email: u.email, password: 'LegacyPass!1' });
  assert.equal(ok2.status, 200);
});

test('Task 08: config defaults raise pool/queue limits while still validating bad inputs', () => {
  const defaults = config.buildConfig({ NODE_ENV: 'test' });
  assert.equal(defaults.db.poolLimit, 30);
  assert.equal(defaults.db.queueLimit, 500);
  assert.throws(() => config.buildConfig({ NODE_ENV: 'test', DB_POOL_LIMIT: '0' }), /DB_POOL_LIMIT/);
  assert.throws(() => config.buildConfig({ NODE_ENV: 'test', DB_QUEUE_LIMIT: '-1' }), /DB_QUEUE_LIMIT/);
});

test('Task 08: app maps DB pool queue exhaustion and lost connections to 503 Retry-After', async () => {
  const errorLayer = app._router.stack[app._router.stack.length - 1].handle;
  const probe = express();
  probe.get('/queue', (_req, _res, next) => next(new Error('Queue limit reached.')));
  probe.get('/connlimit', (_req, _res, next) => next(Object.assign(new Error('limit'), { code: 'POOL_CONNLIMIT' })));
  probe.get('/lost', (_req, _res, next) => next(Object.assign(new Error('lost'), { code: 'PROTOCOL_CONNECTION_LOST' })));
  probe.use(errorLayer);

  for (const p of ['/queue', '/connlimit', '/lost']) {
    const res = await request(probe).get(p);
    assert.equal(res.status, 503, `expected 503 for ${p}, got ${res.status}`);
    assert.equal(res.headers['retry-after'], '2');
  }
});

test('Task 08: GET /api/cart does not write a carts row when empty', async () => {
  const hash = await passwordSvc.hashPassword('CartPass!123');
  const u = await seedHospitalUser('emptycart', Math.floor(Math.random() * 8000) + 1000, hash);
  const tok = signToken(u.userId);

  const [[before]] = await pool.query('SELECT COUNT(*) AS n FROM carts WHERE user_id = ?', [u.userId]);
  assert.equal(Number(before.n), 0);

  const res = await request(app).get('/api/cart').set('Authorization', `Bearer ${tok}`);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.items, []);
  assert.equal(res.body.total, 0);

  const [[afterCnt]] = await pool.query('SELECT COUNT(*) AS n FROM carts WHERE user_id = ?', [u.userId]);
  assert.equal(Number(afterCnt.n), 0);
});

test('Task 08: loadContextWithMeta does not leak password_changed_at and still rejects pre-change tokens', async () => {
  const hash = await passwordSvc.hashPassword('MetaPass!123');
  const u = await seedHospitalUser('meta', Math.floor(Math.random() * 8000) + 1000, hash);

  const loaded = await loadContextWithMeta(u.userId);
  assert.ok(loaded);
  assert.equal('password_changed_at' in loaded.ctx, false);

  const tok = signToken(u.userId);
  const meOk = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${tok}`);
  assert.equal(meOk.status, 200);
  assert.equal('password_changed_at' in meOk.body.user, false);

  // Set password_changed_at to future relative to token iat.
  const staleTok = jwt.sign({ sub: u.userId, iat: Math.floor(Date.now() / 1000) - 600 }, config.jwt.secret, { expiresIn: '1h' });
  await pool.query('UPDATE users SET password_changed_at = NOW() WHERE id = ?', [u.userId]);
  const meStale = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${staleTok}`);
  assert.equal(meStale.status, 401);
});

test('Task 08: shared NAT IP supports >50 public SSE streams while keeping per-user auth cap', () => {
  const fakeReq = () => ({ socket: { setTimeout() {} }, on() {}, get() { return null; }, query: {} });
  const fakeRes = () => ({
    statusCode: 200,
    writableEnded: false,
    destroyed: false,
    headers: {},
    setTimeout() {},
    setHeader(k, v) { this.headers[k] = v; },
    flushHeaders() {},
    write() { return true; },
    end() { this.writableEnded = true; },
    status(c) { this.statusCode = c; return this; },
    json() { return this; },
    on() {},
  });

  realtime._resetForTest();
  const opened = [];
  for (let i = 0; i < 65; i += 1) {
    const c = realtime.attachClient({ req: fakeReq(), res: fakeRes(), kind: 'public', ip: '203.0.113.99' });
    assert.ok(c, `expected public SSE #${i + 1} behind shared NAT to attach`);
    opened.push(c);
  }
  // Exceeding MAX_PUBLIC_CONNS_PER_IP (250) still rejects
  for (let i = 65; i < 250; i += 1) {
    const c = realtime.attachClient({ req: fakeReq(), res: fakeRes(), kind: 'public', ip: '203.0.113.99' });
    if (c) opened.push(c);
  }
  const blockedRes = fakeRes();
  const blocked = realtime.attachClient({ req: fakeReq(), res: blockedRes, kind: 'public', ip: '203.0.113.99' });
  assert.equal(blocked, null);
  assert.equal(blockedRes.statusCode, 429);

  for (const c of opened) c.close();
  realtime._resetForTest();
});

test('Task 08: 25 concurrent POST /api/cart/items across distinct users never deadlock (0x 500)', async () => {
  const hash = await passwordSvc.hashPassword('ConcCart!123');
  const [[cat]] = await pool.query(`SELECT id FROM categories WHERE parent_id IS NOT NULL AND is_active = 1 LIMIT 1`);
  const supPan = `T8SUP${String(Math.floor(Math.random() * 8000) + 1000).padStart(4, '0')}F`;
  const [sr] = await pool.query(
    `INSERT INTO suppliers (company_name, supplier_type, registered_address, city, state, pincode, phone, email, pan, gstin, business_proof_type, business_proof_number, has_own_factory, account_status)
     VALUES ('T08 Sup', 'manufacturer', '1 Rd', 'Pune', 'Maharashtra', '411001', '9800000001', ?, ?, ?, 'incorporation_certificate', ?, 1, 'active')`,
    [`sup-${run}@example.test`, supPan, `27${supPan}1Z5`, `CIN-T08-${run}`]
  );
  await pool.query(`INSERT INTO supplier_verification (supplier_id, verification_status, verified_at) VALUES (?, 'verified', NOW())`, [sr.insertId]);
  const [pr] = await pool.query(
    `INSERT INTO products (supplier_id, category_id, name, slug, unit_price, gst_rate, min_order_qty, stock_status, status)
     VALUES (?, ?, 'T08 Item', ?, 12000, 12, 1, 'in_stock', 'approved')`,
    [sr.insertId, cat.id, `t08-item-${run}`]
  );

  const buyers = [];
  for (let i = 0; i < 25; i += 1) {
    const u = await seedHospitalUser(`conc${i}`, 2000 + i + Math.floor(Math.random() * 100), hash);
    buyers.push({ ...u, token: signToken(u.userId) });
  }
  const results = await Promise.all(
    buyers.map((b) =>
      request(app)
        .post('/api/cart/items')
        .set('Authorization', `Bearer ${b.token}`)
        .send({ product_id: pr.insertId, quantity: 1 })
    )
  );
  const statuses = results.map((r) => r.status);
  assert.equal(statuses.filter((s) => s === 201).length, 25, `expected 25x 201, got ${JSON.stringify(statuses)}`);
});

function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}

test('Task 08: legacy upgrade race never overwrites concurrent reset/change/suspension or issues stale session', { timeout: 30000 }, async () => {
  const origHash = passwordSvc.hashPassword;
  const origVerify = passwordSvc.verifyPassword;
  const oldPass = 'OldRacePass!1';
  const newPass = 'NewRacePass!2';
  const randBase = 3000;
  // Calling .then(r => r) starts supertest immediately before awaiting the barrier promise.
  const startPost = (path, body, tok = null) => {
    const req = request(app).post(path);
    if (tok) req.set('Authorization', `Bearer ${tok}`);
    return req.send(body).then((r) => r);
  };

  try {
    // 1) Concurrent password reset during legacy upgrade -> 401, no token, reset hash preserved.
    const legacy1 = await bcrypt.hash(oldPass, 4);
    const u1 = await seedHospitalUser('racereset', randBase + 1, legacy1);
    const preResetTok = signToken(u1.userId);
    const hashEntered1 = deferred();
    const releaseHash1 = deferred();
    passwordSvc.hashPassword = async (plain) => {
      hashEntered1.resolve();
      await releaseHash1.promise;
      return origHash(plain);
    };
    const loginPromise1 = startPost('/api/auth/login', { email: u1.email, password: oldPass });
    await hashEntered1.promise;
    const resetHash1 = await origHash(newPass);
    await pool.query('UPDATE users SET password_hash = ?, password_changed_at = NOW() WHERE id = ?', [resetHash1, u1.userId]);
    releaseHash1.resolve();
    const r1 = await loginPromise1;
    assert.equal(r1.status, 401);
    assert.equal(r1.body.token, undefined);
    const [[row1]] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [u1.userId]);
    assert.equal(row1.password_hash, resetHash1, 'concurrent reset hash must not be overwritten');
    assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${preResetTok}`)).status, 401);
    passwordSvc.hashPassword = origHash;
    assert.equal((await request(app).post('/api/auth/login').send({ email: u1.email, password: oldPass })).status, 401);
    assert.equal((await request(app).post('/api/auth/login').send({ email: u1.email, password: newPass })).status, 200);

    // 2) Concurrent password change during legacy upgrade (via API) -> 401, no token, new hash preserved.
    const legacy2 = await bcrypt.hash(oldPass, 4);
    const u2 = await seedHospitalUser('racechange', randBase + 2, legacy2);
    const tok2 = signToken(u2.userId);
    const hashEntered2 = deferred();
    const releaseHash2 = deferred();
    passwordSvc.hashPassword = async (plain) => {
      hashEntered2.resolve();
      await releaseHash2.promise;
      return origHash(plain);
    };
    const loginPromise2 = startPost('/api/auth/login', { email: u2.email, password: oldPass });
    await hashEntered2.promise;
    passwordSvc.hashPassword = origHash;
    const chg = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${tok2}`)
      .send({ current_password: oldPass, new_password: newPass });
    assert.equal(chg.status, 200);
    const [[afterChg]] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [u2.userId]);
    releaseHash2.resolve();
    const r2 = await loginPromise2;
    assert.equal(r2.status, 401);
    assert.equal(r2.body.token, undefined);
    const [[row2]] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [u2.userId]);
    assert.equal(row2.password_hash, afterChg.password_hash, 'concurrent change-password hash must not be overwritten');

    // 3) Concurrent account suspension during legacy upgrade -> 403, no token, hash untouched.
    const legacy3 = await bcrypt.hash(oldPass, 4);
    const u3 = await seedHospitalUser('racesuspend', randBase + 3, legacy3);
    const hashEntered3 = deferred();
    const releaseHash3 = deferred();
    passwordSvc.hashPassword = async (plain) => {
      hashEntered3.resolve();
      await releaseHash3.promise;
      return origHash(plain);
    };
    const loginPromise3 = startPost('/api/auth/login', { email: u3.email, password: oldPass });
    await hashEntered3.promise;
    await pool.query(`UPDATE users SET status = 'suspended' WHERE id = ?`, [u3.userId]);
    releaseHash3.resolve();
    const r3 = await loginPromise3;
    assert.equal(r3.status, 403);
    assert.equal(r3.body.token, undefined);
    const [[row3]] = await pool.query('SELECT status, password_hash FROM users WHERE id = ?', [u3.userId]);
    assert.equal(row3.status, 'suspended');
    assert.equal(row3.password_hash, legacy3, 'suspended user hash must not be overwritten');
    passwordSvc.hashPassword = origHash;

    // 4) Same-second password change to different scrypt hash (same password_changed_at) -> 401, no overwrite.
    const legacy4 = await bcrypt.hash(oldPass, 4);
    const u4 = await seedHospitalUser('racesamesec', randBase + 4, legacy4);
    const hashEntered4 = deferred();
    const releaseHash4 = deferred();
    passwordSvc.hashPassword = async (plain) => {
      hashEntered4.resolve();
      await releaseHash4.promise;
      return origHash(plain);
    };
    const loginPromise4 = startPost('/api/auth/login', { email: u4.email, password: oldPass });
    await hashEntered4.promise;
    const altHash4 = await origHash(newPass);
    await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [altHash4, u4.userId]);
    releaseHash4.resolve();
    const r4 = await loginPromise4;
    assert.equal(r4.status, 401);
    assert.equal(r4.body.token, undefined);
    const [[row4]] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [u4.userId]);
    assert.equal(row4.password_hash, altHash4, 'same-second updated hash must not be overwritten');
    passwordSvc.hashPassword = origHash;

    // 5) Concurrent password change during non-upgrade scrypt login -> 401, no stale token issued.
    const scrypt5 = await origHash(oldPass);
    const u5 = await seedHospitalUser('racenonup', randBase + 5, scrypt5);
    const verEntered5 = deferred();
    const releaseVer5 = deferred();
    passwordSvc.verifyPassword = async (plain, stored) => {
      const ok = await origVerify(plain, stored);
      verEntered5.resolve();
      await releaseVer5.promise;
      return ok;
    };
    const loginPromise5 = startPost('/api/auth/login', { email: u5.email, password: oldPass });
    await verEntered5.promise;
    const altHash5 = await origHash(newPass);
    await pool.query('UPDATE users SET password_hash = ?, password_changed_at = NOW() WHERE id = ?', [altHash5, u5.userId]);
    releaseVer5.resolve();
    const r5 = await loginPromise5;
    assert.equal(r5.status, 401);
    assert.equal(r5.body.token, undefined);
    passwordSvc.verifyPassword = origVerify;

    // 6) Legitimate concurrent legacy upgrades -> both succeed (200), scrypt saved, password_changed_at unchanged, prior session still valid.
    const legacy6 = await bcrypt.hash(oldPass, 4);
    const u6 = await seedHospitalUser('racelegit', randBase + 6, legacy6);
    const existingTok6 = signToken(u6.userId);
    const [[before6]] = await pool.query('SELECT UNIX_TIMESTAMP(password_changed_at) AS changed_at FROM users WHERE id = ?', [u6.userId]);
    let enteredCount = 0;
    const bothEntered = deferred();
    const releaseBoth = deferred();
    passwordSvc.hashPassword = async (plain) => {
      enteredCount += 1;
      if (enteredCount === 2) bothEntered.resolve();
      await releaseBoth.promise;
      return origHash(plain);
    };
    const p6a = startPost('/api/auth/login', { email: u6.email, password: oldPass });
    const p6b = startPost('/api/auth/login', { email: u6.email, password: oldPass });
    await bothEntered.promise;
    releaseBoth.resolve();
    const [r6a, r6b] = await Promise.all([p6a, p6b]);
    passwordSvc.hashPassword = origHash;
    assert.equal(r6a.status, 200);
    assert.equal(r6b.status, 200);
    assert.ok(r6a.body.token && r6b.body.token);
    const [[after6]] = await pool.query('SELECT password_hash, UNIX_TIMESTAMP(password_changed_at) AS changed_at FROM users WHERE id = ?', [u6.userId]);
    assert.ok(after6.password_hash.startsWith('scrypt$'));
    assert.equal(after6.changed_at, before6.changed_at, 'upgrade must not bump password_changed_at');
    assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${existingTok6}`)).status, 200);
    assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${r6a.body.token}`)).status, 200);
    assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${r6b.body.token}`)).status, 200);

    // 7) Concurrent hospital team membership suspension during legacy upgrade -> 403, no token.
    const legacy7 = await bcrypt.hash(oldPass, 4);
    const u7 = await seedHospitalUser('racemember', randBase + 7, legacy7);
    const hashEntered7 = deferred();
    const releaseHash7 = deferred();
    passwordSvc.hashPassword = async (plain) => {
      hashEntered7.resolve();
      await releaseHash7.promise;
      return origHash(plain);
    };
    const loginPromise7 = startPost('/api/auth/login', { email: u7.email, password: oldPass });
    await hashEntered7.promise;
    await pool.query(`UPDATE hospital_users SET status = 'suspended' WHERE user_id = ?`, [u7.userId]);
    releaseHash7.resolve();
    const r7 = await loginPromise7;
    assert.equal(r7.status, 403);
    assert.equal(r7.body.token, undefined);
  } finally {
    passwordSvc.hashPassword = origHash;
    passwordSvc.verifyPassword = origVerify;
  }
});

after(async () => {
  await pool.end();
});

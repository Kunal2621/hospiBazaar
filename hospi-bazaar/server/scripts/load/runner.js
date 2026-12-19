'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { fork } = require('node:child_process');
const { performance } = require('node:perf_hooks');
const jwt = require('jsonwebtoken');
const mysql = require('mysql2/promise');
const { assertSafeTarget } = require('./guard');
const {
  summarizeLatencies,
  StatCollector,
  readMysqlStatus,
  diffMysqlStatus,
  summarizeProcessSamples,
  runInvariants,
} = require('./metrics');

const MOCK_WEBHOOK_SECRET = 'mock-secret-not-for-production';
const DEFAULT_MANIFEST = path.join(os.tmpdir(), 'hb08-seed-manifest.json');
const DEFAULT_OUT = path.join(os.tmpdir(), 'hb08-results.json');

function parseArgs(argv) {
  const out = {};
  for (const arg of argv.slice(2)) {
    const m = arg.match(/^--([^=]+)=(.*)$/);
    if (m) out[m[1]] = m[2];
    else if (arg.startsWith('--')) out[arg.slice(2)] = '1';
  }
  return out;
}

const args = parseArgs(process.argv);
const PORT = Number(args.port || 4088);
const BASE_URL = args.baseUrl || `http://127.0.0.1:${PORT}`;
const DB_HOST = process.env.DB_HOST || '127.0.0.1';
const DB_PORT = Number(process.env.DB_PORT || 3388);
const DB_USER = process.env.DB_USER || 'root';
const DB_PASSWORD = process.env.DB_PASSWORD || '';
const DB_NAME = process.env.DB_NAME || 'hb08_load_test';
const MANIFEST_PATH = args.manifest || DEFAULT_MANIFEST;
const OUT_PATH = args.out || DEFAULT_OUT;
const PHASE_ARG = args.phase || 'all';
const TAG = args.tag || 'run';
const POOL_LIMIT = Number(args.poolLimit || process.env.DB_POOL_LIMIT || 10);
const QUEUE_LIMIT = Number(args.queueLimit || process.env.DB_QUEUE_LIMIT || 100);
const RUN_JOBS = args.runJobs === 'false' ? 'false' : 'true';
const NAT_MODE = args.nat || 'both';
const ACTIVE_MS = Number(args.activeMs || 35000);
const STRESS_ACTIVE_MS = Number(args.stressActiveMs || 20000);
const SESSIONS_COUNT = Number(args.sessionsCount || 200);
const SESSIONS_RATE_PER_MIN = Number(args.sessionsRatePerMin || 240);
const SESSIONS_WARMUP_MS = Number(args.sessionsWarmupMs || 15000);
const SESSIONS_STEADY_MS = Number(args.sessionsSteadyMs || 60000);
const FAST_SETUP = args.fastSetup !== '0';
const RATE_LIMIT_MODE = args.rateLimits || 'enabled'; // 'enabled' (NODE_ENV=development)
const EPHEMERAL_JWT_SECRET = crypto.randomBytes(24).toString('hex');

assertSafeTarget({
  baseUrl: BASE_URL,
  dbHost: DB_HOST,
  dbPort: DB_PORT,
  dbName: DB_NAME,
  nodeEnv: RATE_LIMIT_MODE === 'disabled' ? 'test' : 'development',
  paymentMode: 'mock',
  smtpHost: '',
});

const httpAgent = new http.Agent({
  keepAlive: true,
  maxSockets: 512,
  maxFreeSockets: 256,
  timeout: 30000,
});

function synthIp(index) {
  // RFC 5737 TEST-NET ranges (never routed to real internet)
  const blocks = ['192.0.2', '198.51.100', '203.0.113'];
  const block = blocks[Math.floor(index / 250) % blocks.length];
  const last = (index % 250) + 1;
  return `${block}.${last}`;
}

function httpJson({ method = 'GET', path: reqPath, token = null, body = null, headers = {}, timeoutMs = 15000, collector = null, label = null, expectedStatuses = null }) {
  const payload = body !== null ? (typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)) : null;
  const reqHeaders = { ...headers };
  if (token) reqHeaders.Authorization = `Bearer ${token}`;
  if (payload !== null && !reqHeaders['Content-Type']) reqHeaders['Content-Type'] = 'application/json';
  if (payload !== null) reqHeaders['Content-Length'] = Buffer.byteLength(payload);

  if (collector) collector.enterRequest();
  const start = performance.now();

  return new Promise((resolve) => {
    let settled = false;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      const durationMs = performance.now() - start;
      if (collector) {
        collector.record({
          label: label || `${method} ${reqPath.split('?')[0]}`,
          status: res.status,
          durationMs,
          error: res.error || null,
          expectedStatuses,
        });
      }
      resolve({ ...res, durationMs });
    };

    const req = http.request({
      hostname: '127.0.0.1',
      port: PORT,
      path: reqPath,
      method,
      headers: reqHeaders,
      agent: httpAgent,
      timeout: timeoutMs,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = raw ? JSON.parse(raw) : null; } catch { /* non-json */ }
        finish({ status: res.statusCode || 0, raw, json, headers: res.headers });
      });
      res.on('error', (err) => finish({ status: 0, raw: '', json: null, error: err.code || err.message }));
    });

    req.on('timeout', () => {
      req.destroy(new Error('ETIMEDOUT'));
      finish({ status: 0, raw: '', json: null, error: 'ETIMEDOUT' });
    });
    req.on('error', (err) => {
      finish({ status: 0, raw: '', json: null, error: err.code || err.message || 'NET_ERR' });
    });

    if (payload !== null) req.write(payload);
    req.end();
  });
}

function openSse({ path: reqPath, token = null, headers = {}, onEvent = null, onReady = null }) {
  const reqHeaders = { Accept: 'text/event-stream', ...headers };
  if (token) reqHeaders.Authorization = `Bearer ${token}`;

  let closed = false;
  let lastEventId = null;
  let buffer = '';
  let statusCode = 0;

  const req = http.request({
    hostname: '127.0.0.1',
    port: PORT,
    path: reqPath,
    method: 'GET',
    headers: reqHeaders,
    agent: false, // dedicated socket for long-lived SSE stream
  }, (res) => {
    statusCode = res.statusCode || 0;
    if (statusCode !== 200) {
      let body = '';
      res.on('data', (c) => { body += c.toString('utf8'); });
      res.on('end', () => {
        closed = true;
        if (onReady) onReady({ ok: false, status: statusCode, body });
      });
      return;
    }
    res.setEncoding('utf8');
    res.on('data', (chunk) => {
      buffer += chunk;
      let idx;
      while ((idx = buffer.indexOf('\n\n')) !== -1) {
        const block = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        if (!block.trim() || block.startsWith(':')) continue;
        let event = 'message';
        let id = null;
        const dataLines = [];
        for (const line of block.split('\n')) {
          if (line.startsWith('event:')) event = line.slice(6).trim();
          else if (line.startsWith('id:')) id = line.slice(3).trim();
          else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
        }
        if (id) lastEventId = id;
        let data = null;
        const rawData = dataLines.join('\n');
        try { data = rawData ? JSON.parse(rawData) : null; } catch { data = rawData; }
        if (event === 'ready' && onReady) onReady({ ok: true, status: 200, data });
        if (onEvent) onEvent({ event, id, data, ts: performance.now() });
      }
    });
    res.on('end', () => { closed = true; });
    res.on('error', () => { closed = true; });
  });

  req.on('error', () => {
    if (!closed && onReady && statusCode === 0) onReady({ ok: false, status: 0, body: 'ERR' });
    closed = true;
  });
  req.end();

  return {
    get closed() { return closed; },
    get status() { return statusCode; },
    get lastEventId() { return lastEventId; },
    close() {
      closed = true;
      try { req.destroy(); } catch { /* ignore */ }
    },
  };
}

class ManagedServer {
  constructor() {
    this.child = null;
    this.samples = [];
    this.readyInfo = null;
    this.stderrBuf = '';
    this.reqSeq = 0;
    this.pending = new Map();
    this.collecting = false;
  }

  async start() {
    this.samples = [];
    this.stderrBuf = '';
    const wrapperPath = path.join(__dirname, 'server-wrapper.js');
    this.child = fork(wrapperPath, [], {
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
      env: {
        ...process.env,
        TZ: 'UTC',
        NODE_ENV: RATE_LIMIT_MODE === 'disabled' ? 'test' : 'development',
        PORT: String(PORT),
        DB_HOST,
        DB_PORT: String(DB_PORT),
        DB_USER,
        DB_PASSWORD,
        DB_NAME,
        DB_POOL_LIMIT: String(POOL_LIMIT),
        DB_QUEUE_LIMIT: String(QUEUE_LIMIT),
        JWT_SECRET: EPHEMERAL_JWT_SECRET,
        PAYMENT_MODE: 'mock',
        SMTP_HOST: '',
        RUN_JOBS,
      },
    });
    this.child.stdout.on('data', () => { /* suppress no-op mail logs */ });
    this.child.stderr.on('data', (d) => {
      if (this.stderrBuf.length < 4000) this.stderrBuf += d.toString('utf8');
    });

    const ready = await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Server wrapper startup timeout')), 15000);
      this.child.on('message', (msg) => {
        if (msg?.type === 'ready') {
          clearTimeout(t);
          resolve(msg);
        } else if (msg?.type === 'sample') {
          if (this.collecting) this.samples.push(msg);
        } else if ((msg?.type === 'ack' || msg?.type === 'sample_reply') && this.pending.has(msg.reqId)) {
          const fn = this.pending.get(msg.reqId);
          this.pending.delete(msg.reqId);
          fn(msg);
        }
      });
      this.child.once('exit', (code) => {
        clearTimeout(t);
        reject(new Error(`Server wrapper exited early with code ${code}: ${this.stderrBuf}`));
      });
    });
    this.readyInfo = ready;
    return ready;
  }

  async sendCmd(cmd) {
    const reqId = ++this.reqSeq;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        this.pending.delete(reqId);
        reject(new Error(`IPC command ${cmd} timed out`));
      }, 5000);
      this.pending.set(reqId, (msg) => {
        clearTimeout(t);
        resolve(msg);
      });
      this.child.send({ cmd, reqId });
    });
  }

  async startWindow() {
    this.samples = [];
    this.collecting = true;
    await this.sendCmd('reset_peak');
    const first = await this.sendCmd('sample');
    this.samples.push(first.data);
  }

  async endWindow() {
    const last = await this.sendCmd('sample');
    this.samples.push(last.data);
    this.collecting = false;
    return summarizeProcessSamples(this.samples);
  }

  async stop() {
    if (!this.child) return { exitCode: null };
    const child = this.child;
    this.child = null;
    if (child.exitCode !== null) return { exitCode: child.exitCode };
    const exitPromise = new Promise((resolve) => {
      const t = setTimeout(() => {
        try { child.kill('SIGKILL'); } catch { /* ignore */ }
        resolve({ exitCode: -1, forced: true });
      }, 9000);
      child.once('exit', (code) => {
        clearTimeout(t);
        resolve({ exitCode: code, forced: false });
      });
    });
    try { child.send({ cmd: 'shutdown' }); } catch { try { child.kill('SIGTERM'); } catch { /* ignore */ } }
    return exitPromise;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function withMetrics(server, dbPool, fn) {
  const mysqlBefore = await readMysqlStatus(dbPool);
  await server.startWindow();
  const t0 = Date.now();
  const result = await fn();
  const durationMs = Date.now() - t0;
  const proc = await server.endWindow();
  const mysqlAfter = await readMysqlStatus(dbPool);
  const mysql = diffMysqlStatus(mysqlBefore, mysqlAfter, durationMs);
  return { ...result, process: proc, mysql };
}

function makeWaiter(list, matchFn) {
  return new Promise((resolve) => {
    const entry = {
      matchFn,
      resolve: (ev) => {
        clearTimeout(timer);
        const i = list.indexOf(entry);
        if (i !== -1) list.splice(i, 1);
        resolve(ev);
      },
    };
    const timer = setTimeout(() => entry.resolve(null), 5000);
    list.push(entry);
  });
}

async function openReadySse(opts) {
  const waiters = [];
  let readyRes = null;
  const readyPromise = new Promise((resolve) => {
    readyRes = resolve;
    setTimeout(() => resolve({ ok: false, status: 0, body: 'READY_TIMEOUT' }), 5000);
  });
  const stream = openSse({
    ...opts,
    onReady: (info) => readyRes(info),
    onEvent: (ev) => {
      for (const w of [...waiters]) {
        if (w.matchFn(ev)) w.resolve(ev);
      }
    },
  });
  const ready = await readyPromise;
  return { stream, ready, waiters };
}

async function mintTokens(users) {
  return users.map((u) => ({
    ...u,
    token: jwt.sign({ sub: u.userId || u.id }, EPHEMERAL_JWT_SECRET, { expiresIn: '2h' }),
  }));
}

async function loginBatch(users, password, ipOffset = 0) {
  if (FAST_SETUP) return mintTokens(users);
  const out = [];
  // Login 12 at a time to keep startup crisp without flooding bcrypt CPU
  for (let i = 0; i < users.length; i += 12) {
    const chunk = users.slice(i, i + 12);
    const res = await Promise.all(
      chunk.map((u, j) =>
        httpJson({
          method: 'POST',
          path: '/api/auth/login',
          body: { email: u.email, password },
          headers: { 'X-Forwarded-For': synthIp(ipOffset + i + j) },
        }).then((r) => {
          if (r.status !== 200 || !r.json?.token) {
            throw new Error(`Setup login failed for ${u.email}: ${r.status} ${r.raw}`);
          }
          return { ...u, token: r.json.token, user: r.json.user };
        })
      )
    );
    out.push(...res);
  }
  return out;
}

async function createAndApproveProduct({ supplier, admin, catId, tag, ip }) {
  const prodBody = {
    category_id: catId,
    brand: 'HB08 Med',
    name: `HB08 LiveItem ${tag}`,
    model_number: `LV-${tag.slice(-6)}`,
    short_description: 'Synthetic load test product',
    description: 'Created during repeatable Task 08 local load test.',
    specifications: { Power: '230V', Material: 'SS304' },
    unit_price: 15000,
    gst_rate: 12,
    min_order_qty: 1,
    stock_status: 'in_stock',
    warranty_months: 12,
    installation_available: false,
    logistics_type: 'small_parcel',
  };
  const h = ip ? { 'X-Forwarded-For': ip } : {};
  const create = await httpJson({ method: 'POST', path: '/api/supplier/products', token: supplier.token, body: prodBody, headers: h });
  if (create.status !== 201) return { ok: false, step: 'create', status: create.status };
  const pid = create.json.id;
  const sub = await httpJson({ method: 'POST', path: `/api/supplier/products/${pid}/submit`, token: supplier.token, headers: h });
  if (sub.status !== 200) return { ok: false, step: 'submit', status: sub.status };
  const app = await httpJson({ method: 'POST', path: `/api/admin/products/${pid}/approve`, token: admin.token, headers: h });
  if (app.status !== 200) return { ok: false, step: 'approve', status: app.status };
  return { ok: true, id: pid };
}

async function runPropagationProbe({ listeners, supplier, admin, hospital, catId, products, tag, ip }) {
  const out = { productApprove: {}, orderStatus: {}, negotiationOffer: {} };

  // 1) Supplier create+submit -> Admin approve -> public + supplier + admin SSE
  const prodBody = {
    category_id: catId,
    brand: 'HB08 Med',
    name: `HB08 PropTest ${tag}`,
    model_number: `PR-${tag.slice(-6)}`,
    short_description: 'Propagation probe item',
    description: 'Measures 2s cross-panel propagation under load.',
    specifications: { Probe: 'yes' },
    unit_price: 12500,
    gst_rate: 12,
    min_order_qty: 1,
    stock_status: 'in_stock',
    warranty_months: 12,
    installation_available: false,
    logistics_type: 'small_parcel',
  };
  const h = { 'X-Forwarded-For': ip };
  const cr = await httpJson({ method: 'POST', path: '/api/supplier/products', token: supplier.token, body: prodBody, headers: h });
  if (cr.status === 201) {
    const pid = cr.json.id;
    await httpJson({ method: 'POST', path: `/api/supplier/products/${pid}/submit`, token: supplier.token, headers: h });
    // Let submit's SSE invalidation drain so approve waiters strictly measure approve -> SSE delivery.
    await sleep(150);

    const wPub = makeWaiter(listeners.pub.waiters, (e) => e.event === 'invalidate' && e.data?.prefixes?.includes('/products'));
    const wSup = makeWaiter(listeners.sup.waiters, (e) => e.event === 'invalidate' && e.data?.prefixes?.includes('/supplier/products'));
    const wAdm = makeWaiter(listeners.adm.waiters, (e) => e.event === 'invalidate' && e.data?.prefixes?.includes('/admin/products'));
    const tStart = performance.now();
    const ap = await httpJson({ method: 'POST', path: `/api/admin/products/${pid}/approve`, token: admin.token, headers: h });
    if (ap.status === 200) {
      const [ePub, eSup, eAdm] = await Promise.all([wPub, wSup, wAdm]);
      out.productApprove = {
        publicMs: ePub ? Number((ePub.ts - tStart).toFixed(2)) : null,
        supplierMs: eSup ? Number((eSup.ts - tStart).toFixed(2)) : null,
        adminMs: eAdm ? Number((eAdm.ts - tStart).toFixed(2)) : null,
      };
    }
  }

  // 2) Hospital checkout -> Supplier confirm -> hospital + supplier + admin SSE
  const p = products.find((x) => x.supplierId === supplier.id && x.unitPrice < 100000) || products[0];
  if (p) {
    await httpJson({ method: 'POST', path: '/api/cart/items', token: hospital.token, body: { product_id: p.id, quantity: 1 }, headers: h });
    const co = await httpJson({
      method: 'POST',
      path: '/api/cart/checkout',
      token: hospital.token,
      body: { delivery_address: '10 Probe Rd', delivery_city: 'Pune', delivery_state: 'Maharashtra', delivery_pincode: '411001', installation_required: false },
      headers: h,
    });
    if (co.status === 201 && co.json?.orders?.[0]?.id) {
      const oid = co.json.orders[0].id;
      await sleep(150);
      const wHosp = makeWaiter(listeners.hosp.waiters, (e) => e.event === 'invalidate' && e.data?.prefixes?.includes('/orders'));
      const wSup = makeWaiter(listeners.sup.waiters, (e) => e.event === 'invalidate' && e.data?.prefixes?.includes('/orders'));
      const wAdm = makeWaiter(listeners.adm.waiters, (e) => e.event === 'invalidate' && e.data?.prefixes?.includes('/orders'));
      const tStart = performance.now();
      const cf = await httpJson({ method: 'POST', path: `/api/orders/${oid}/confirm`, token: supplier.token, body: {}, headers: h });
      if (cf.status === 200) {
        const [eHosp, eSup, eAdm] = await Promise.all([wHosp, wSup, wAdm]);
        out.orderStatus = {
          hospitalMs: eHosp ? Number((eHosp.ts - tStart).toFixed(2)) : null,
          supplierMs: eSup ? Number((eSup.ts - tStart).toFixed(2)) : null,
          adminMs: eAdm ? Number((eAdm.ts - tStart).toFixed(2)) : null,
        };
      }
    }
  }

  // 3) Negotiation offer/message -> supplier SSE (use a negotiable product > 5000)
  const negProd = products.find((x) => x.supplierId === supplier.id && x.unitPrice > 5000);
  if (negProd) {
    const wSup = makeWaiter(listeners.sup.waiters, (e) => e.event === 'invalidate' && e.data?.prefixes?.includes('/negotiations'));
    const tStart = performance.now();
    const startNeg = await httpJson({
      method: 'POST',
      path: '/api/negotiations',
      token: hospital.token,
      body: { product_id: negProd.id, quantity: 1, offer_amount: Math.floor(negProd.unitPrice * 0.9), note: 'Synthetic offer propagation probe' },
      headers: h,
    });
    if (startNeg.status === 201) {
      const eSup = await wSup;
      out.negotiationOffer = {
        supplierMs: eSup ? Number((eSup.ts - tStart).toFixed(2)) : null,
      };
      // Close immediately so next probe can open on same product cleanly
      await httpJson({ method: 'POST', path: `/api/negotiations/${startNeg.json.id}/close`, token: hospital.token, headers: h });
    }
  }

  return out;
}

function summarizeProbes(probes) {
  const flat = {
    productApprove_publicMs: [],
    productApprove_supplierMs: [],
    productApprove_adminMs: [],
    orderStatus_hospitalMs: [],
    orderStatus_supplierMs: [],
    orderStatus_adminMs: [],
    negotiationOffer_supplierMs: [],
  };
  let misses = 0;
  let attempts = 0;
  for (const pr of probes) {
    for (const [group, keys] of [
      ['productApprove', ['publicMs', 'supplierMs', 'adminMs']],
      ['orderStatus', ['hospitalMs', 'supplierMs', 'adminMs']],
      ['negotiationOffer', ['supplierMs']],
    ]) {
      if (!pr[group] || !Object.keys(pr[group]).length) continue;
      for (const k of keys) {
        attempts += 1;
        const val = pr[group][k];
        if (val === null || val === undefined) misses += 1;
        else flat[`${group}_${k}`].push(val);
      }
    }
  }
  const all = Object.values(flat).flat();
  const within2s = all.filter((v) => v <= 2000).length;
  return {
    probeCount: probes.length,
    totalDeliveriesExpected: attempts,
    deliveredCount: all.length,
    missedCount: misses,
    within2000msCount: within2s,
    within2000msPct: attempts ? Number(((within2s / attempts) * 100).toFixed(2)) : 0,
    overallLatencyMs: summarizeLatencies(all),
    byChannel: Object.fromEntries(Object.entries(flat).map(([k, v]) => [k, summarizeLatencies(v)])),
  };
}

async function runCheckoutFlow({ hospital, supplier, product, collector, ip, doPay = true }) {
  const h = ip ? { 'X-Forwarded-For': ip } : {};
  const add = await httpJson({
    method: 'POST',
    path: '/api/cart/items',
    token: hospital.token,
    body: { product_id: product.id, quantity: 1 },
    headers: h,
    collector,
    label: 'POST /api/cart/items',
  });
  if (add.status !== 201) return { ok: false, step: 'add_cart', status: add.status };

  const co = await httpJson({
    method: 'POST',
    path: '/api/cart/checkout',
    token: hospital.token,
    body: {
      delivery_address: '42 Load Test Avenue',
      delivery_city: 'Pune',
      delivery_state: 'Maharashtra',
      delivery_pincode: '411001',
      installation_required: false,
    },
    headers: h,
    collector,
    label: 'POST /api/cart/checkout',
  });
  if (co.status !== 201 || !co.json?.orders?.[0]?.id) return { ok: false, step: 'checkout', status: co.status };
  const orderId = co.json.orders[0].id;

  const cf = await httpJson({
    method: 'POST',
    path: `/api/orders/${orderId}/confirm`,
    token: supplier.token,
    body: {},
    headers: h,
    collector,
    label: 'POST /api/orders/:id/confirm',
  });
  if (cf.status !== 200) return { ok: false, step: 'confirm', status: cf.status };

  if (!doPay) return { ok: true, orderId };

  const pay = await httpJson({
    method: 'POST',
    path: `/api/orders/${orderId}/pay`,
    token: hospital.token,
    headers: h,
    collector,
    label: 'POST /api/orders/:id/pay',
  });
  if (pay.status !== 200 || !pay.json?.razorpay_order_id) return { ok: false, step: 'pay', status: pay.status };

  const cap = await httpJson({
    method: 'POST',
    path: '/api/payments/mock-capture',
    token: hospital.token,
    body: { razorpay_order_id: pay.json.razorpay_order_id, method: 'mock' },
    headers: h,
    collector,
    label: 'POST /api/payments/mock-capture',
  });
  if (cap.status !== 200) return { ok: false, step: 'mock_capture', status: cap.status };
  return { ok: true, orderId, razorpayOrderId: pay.json.razorpay_order_id };
}

async function runIdempotencySuite({ hospital, supplier, admin, catId, product }) {
  const results = [];
  const ip = synthIp(700);
  const h = { 'X-Forwarded-For': ip };

  // 1) Checkout -> pay -> duplicate mock-capture + duplicate webhook + conflicting webhook payment_id
  const flow = await runCheckoutFlow({ hospital, supplier, product, collector: null, ip, doPay: true });
  results.push({ case: 'checkout_pay_capture', ok: flow.ok, detail: flow });
  if (flow.ok) {
    const dupCap = await httpJson({
      method: 'POST',
      path: '/api/payments/mock-capture',
      token: hospital.token,
      body: { razorpay_order_id: flow.razorpayOrderId, method: 'mock' },
      headers: h,
    });
    results.push({
      case: 'duplicate_mock_capture_no_double_charge',
      ok: dupCap.status === 200 || dupCap.status === 409,
      status: dupCap.status,
      note: dupCap.status === 409 ? 'safely rejected conflicting mock payment_id' : 'idempotent replay',
    });

    const whBody = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: `pay_conflict_${Date.now()}`, order_id: flow.razorpayOrderId, method: 'upi', status: 'captured' } } },
    });
    const sig = crypto.createHmac('sha256', MOCK_WEBHOOK_SECRET).update(whBody).digest('hex');
    const conflictWh = await httpJson({
      method: 'POST',
      path: '/api/payments/webhook',
      body: whBody,
      headers: { ...h, 'Content-Type': 'application/json', 'x-razorpay-signature': sig },
    });
    results.push({ case: 'conflicting_webhook_payment_id_409', ok: conflictWh.status === 409, status: conflictWh.status });
  }

  // 2) Duplicate checkout on now-empty cart -> 400
  const emptyCo = await httpJson({
    method: 'POST',
    path: '/api/cart/checkout',
    token: hospital.token,
    body: { delivery_address: '42 Load Test Avenue', delivery_city: 'Pune', delivery_state: 'Maharashtra', delivery_pincode: '411001', installation_required: false },
    headers: h,
  });
  results.push({ case: 'duplicate_empty_cart_checkout_400', ok: emptyCo.status === 400, status: emptyCo.status });

  // 3) Webhook replay on payment.captured before mock-capture (idempotent twice)
  const flow2 = await runCheckoutFlow({ hospital, supplier, product, collector: null, ip, doPay: false });
  if (flow2.ok) {
    const pay2 = await httpJson({ method: 'POST', path: `/api/orders/${flow2.orderId}/pay`, token: hospital.token, headers: h });
    const payId = `pay_idem_${Date.now()}`;
    const whBody = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: payId, order_id: pay2.json.razorpay_order_id, amount: pay2.json.amount_paise, currency: 'INR', method: 'upi', status: 'captured' } } },
    });
    const sig = crypto.createHmac('sha256', MOCK_WEBHOOK_SECRET).update(whBody).digest('hex');
    const wh1 = await httpJson({ method: 'POST', path: '/api/payments/webhook', body: whBody, headers: { ...h, 'Content-Type': 'application/json', 'x-razorpay-signature': sig } });
    const wh2 = await httpJson({ method: 'POST', path: '/api/payments/webhook', body: whBody, headers: { ...h, 'Content-Type': 'application/json', 'x-razorpay-signature': sig } });
    results.push({ case: 'duplicate_same_webhook_idempotent_200', ok: wh1.status === 200 && wh2.status === 200, statuses: [wh1.status, wh2.status] });
  }

  // 4) Duplicate product approve -> 409
  const created = await createAndApproveProduct({ supplier, admin, catId, tag: `idem-${Date.now()}`, ip });
  if (created.ok) {
    const dupApp = await httpJson({ method: 'POST', path: `/api/admin/products/${created.id}/approve`, token: admin.token, headers: h });
    results.push({ case: 'duplicate_product_approve_409', ok: dupApp.status === 409, status: dupApp.status });
  }

  // 5) Bad webhook signature -> 400
  const badSig = await httpJson({
    method: 'POST',
    path: '/api/payments/webhook',
    body: JSON.stringify({ event: 'payment.captured' }),
    headers: { ...h, 'Content-Type': 'application/json', 'x-razorpay-signature': 'deadbeef' },
  });
  results.push({ case: 'bad_webhook_signature_400', ok: badSig.status === 400, status: badSig.status });

  return { passed: results.every((r) => r.ok), cases: results };
}

async function runExplainSnapshots(dbPool) {
  const queries = [
    {
      name: 'public_products_list_default',
      sql: `EXPLAIN SELECT p.id, p.slug, p.name, p.unit_price, b.name AS brand_name, c.name AS category_name, s.company_name,
              (SELECT image_url FROM product_images WHERE product_id = p.id ORDER BY sort_order, id LIMIT 1) AS image_url
            FROM products p JOIN suppliers s ON s.id = p.supplier_id JOIN supplier_verification sv ON sv.supplier_id = s.id
            JOIN categories c ON c.id = p.category_id LEFT JOIN brands b ON b.id = p.brand_id
            WHERE p.status = 'approved' AND s.account_status = 'active' AND sv.verification_status = 'verified'
            ORDER BY p.id DESC LIMIT 12 OFFSET 0`,
    },
    {
      name: 'orders_list_admin',
      sql: `EXPLAIN SELECT o.id, o.order_number, o.status, o.total_amount, h.hospital_name, s.company_name
            FROM orders o JOIN hospitals h ON h.id = o.hospital_id JOIN suppliers s ON s.id = o.supplier_id
            ORDER BY o.id DESC LIMIT 20 OFFSET 0`,
    },
    {
      name: 'auth_load_context_users',
      sql: `EXPLAIN SELECT id, full_name, email, user_type, admin_role, status, UNIX_TIMESTAMP(password_changed_at) FROM users WHERE id = 1`,
    },
    {
      name: 'negotiations_list_hospital',
      sql: `EXPLAIN SELECT n.negotiation_id, n.status, p.name FROM negotiations n JOIN products p ON p.id = n.product_id WHERE n.buyer_id = 1 ORDER BY n.last_activity_at DESC LIMIT 20`,
    },
  ];
  const out = {};
  for (const q of queries) {
    const [rows] = await dbPool.query(q.sql);
    out[q.name] = rows.map((r) => ({ table: r.table, type: r.type, key: r.key, rows: r.rows, Extra: r.Extra }));
  }
  return out;
}

async function runSessionsPerMinute({
  server, dbPool, hospitals, password, products,
  targetPerMin = 240, count = null, warmupMs = 0, steadyMs = 60000,
  sharedNat = false, label = 'target_sessions_per_min',
}) {
  return withMetrics(server, dbPool, async () => {
    const collector = new StatCollector();
    const intervalMs = 60000 / targetPerMin;
    const totalLaunchMs = warmupMs + steadyMs;
    const plannedCount = count !== null ? count : Math.round((totalLaunchMs / 60000) * targetPerMin);
    const t0 = performance.now();
    const steadyStartAt = t0 + warmupMs;
    const steadyEndAt = steadyStartAt + steadyMs;

    const sessionLatencies = [];
    const steadyLatencies = [];
    const sseStreams = [];
    let sessionsCompleted = 0;
    let sessionsFailed = 0;
    const buckets = {
      warmup: { launched: 0, completedByLaunch: 0, failedByLaunch: 0, completedInWindow: 0, failedInWindow: 0 },
      steady: { launched: 0, completedByLaunch: 0, failedByLaunch: 0, completedInWindow: 0, failedInWindow: 0 },
      drain: { launched: 0, completedByLaunch: 0, failedByLaunch: 0, completedInWindow: 0, failedInWindow: 0 },
    };
    const bucketFor = (ts) => (ts < steadyStartAt ? 'warmup' : ts < steadyEndAt ? 'steady' : 'drain');
    const tasks = [];

    for (let i = 0; i < plannedCount; i += 1) {
      const targetOffset = i * intervalMs;
      const wait = targetOffset - (performance.now() - t0);
      if (wait > 0) await sleep(wait);

      const launchTs = performance.now();
      const launchBucket = bucketFor(launchTs);
      buckets[launchBucket].launched += 1;

      const h = hospitals[i % hospitals.length];
      const ipHeader = sharedNat ? {} : { 'X-Forwarded-For': synthIp(100 + (i % 240)) };
      const prod = products[i % products.length];

      const task = (async () => {
        collector.enterWorker();
        const sStart = performance.now();
        let ok = false;
        try {
          const login = await httpJson({
            method: 'POST',
            path: '/api/auth/login',
            body: { email: h.email, password },
            headers: ipHeader,
            collector,
            label: 'POST /api/auth/login',
          });
          if (login.status !== 200 || !login.json?.token) return;
          const token = login.json.token;
          const sse = await openReadySse({ path: '/api/events', token, headers: ipHeader });
          if (sse.ready.ok) sseStreams.push(sse.stream);
          else sse.stream.close();

          const [me, list, cats, detail] = await Promise.all([
            httpJson({ method: 'GET', path: '/api/auth/me', token, headers: ipHeader, collector, label: 'GET /api/auth/me' }),
            httpJson({ method: 'GET', path: '/api/products?page=1&limit=12', headers: ipHeader, collector, label: 'GET /api/products' }),
            httpJson({ method: 'GET', path: '/api/categories', headers: ipHeader, collector, label: 'GET /api/categories' }),
            httpJson({ method: 'GET', path: `/api/products/${prod.slug}`, headers: ipHeader, collector, label: 'GET /api/products/:slug' }),
          ]);
          ok = Boolean(sse.ready.ok && me.status === 200 && list.status === 200 && cats.status === 200 && detail.status === 200);
          // Hold session SSE briefly (2s) like a newly opened tab
          setTimeout(() => sse.stream.close(), 2000).unref();
        } finally {
          const doneTs = performance.now();
          const dur = doneTs - sStart;
          const doneBucket = bucketFor(doneTs);
          sessionLatencies.push(dur);
          if (doneBucket === 'steady') steadyLatencies.push(dur);
          if (ok) {
            sessionsCompleted += 1;
            buckets[launchBucket].completedByLaunch += 1;
            buckets[doneBucket].completedInWindow += 1;
          } else {
            sessionsFailed += 1;
            buckets[launchBucket].failedByLaunch += 1;
            buckets[doneBucket].failedInWindow += 1;
          }
          collector.leaveWorker();
        }
      })();
      tasks.push(task);
    }

    await Promise.all(tasks);
    for (const s of sseStreams) s.close();
    const finishedTs = performance.now();
    const totalElapsedSec = (finishedTs - t0) / 1000;
    const drainElapsedSec = Math.max(0, finishedTs - steadyEndAt) / 1000;
    const steadyMinutes = steadyMs / 60000;
    const stats = collector.snapshot();
    return {
      label,
      sharedNat,
      offeredRatePerMin: targetPerMin,
      warmupMs,
      steadyMs,
      drainElapsedSec: Number(drainElapsedSec.toFixed(2)),
      attemptedSessions: plannedCount,
      sessionsCompleted,
      sessionsFailed,
      elapsedSec: Number(totalElapsedSec.toFixed(2)),
      // Separate steady-state completions per actual measured minute from warmup/drain (no rounding up).
      steadyWindowCompletedPerMin: Number((buckets.steady.completedInWindow / steadyMinutes).toFixed(2)),
      steadyOfferedPerMin: Number((buckets.steady.launched / steadyMinutes).toFixed(2)),
      overallCompletedPerMin: Number(((sessionsCompleted / Math.max(0.1, totalElapsedSec)) * 60).toFixed(2)),
      buckets,
      sessionDurationMs: summarizeLatencies(sessionLatencies),
      steadySessionDurationMs: summarizeLatencies(steadyLatencies),
      stats,
    };
  });
}

async function runActiveUsers({ server, dbPool, authHospitals, authSuppliers, admin, products, catId, activeCount = 200, durationMs = 35000, label = 'target_active_users', sharedNat = false, runProbes = true }) {
  // Dedicated SSE listeners for propagation probe (separate from user load)
  const propSupplier = authSuppliers[0];
  const propHospital = authHospitals[authHospitals.length - 1];
  const listeners = runProbes
    ? {
        pub: await openReadySse({ path: '/api/events/public', headers: { 'X-Forwarded-For': synthIp(801) } }),
        sup: await openReadySse({ path: '/api/events', token: propSupplier.token, headers: { 'X-Forwarded-For': synthIp(802) } }),
        adm: await openReadySse({ path: '/api/events', token: admin.token, headers: { 'X-Forwarded-For': synthIp(803) } }),
        hosp: await openReadySse({ path: '/api/events', token: propHospital.token, headers: { 'X-Forwarded-For': synthIp(804) } }),
      }
    : null;

  // Assign user roles across activeCount loops
  // e.g. 200 -> 150 hospital buyers, 25 suppliers, 5 admin viewers, 20 public browsers
  const pubCount = Math.max(2, Math.round(activeCount * 0.1));
  const admCount = Math.max(1, Math.min(5, Math.round(activeCount * 0.025)));
  const supCount = Math.max(2, Math.min(authSuppliers.length - 1, Math.round(activeCount * 0.125)));
  const hospCount = Math.max(1, activeCount - pubCount - admCount - supCount);

  const userSse = [];
  const sseOkCount = { auth: 0, public: 0, failed: 0 };

  const out = await withMetrics(server, dbPool, async () => {
    const collector = new StatCollector();
    const probes = [];
    const checkouts = { attempted: 0, succeeded: 0 };
    const stopAt = Date.now() + durationMs;

    // Open SSE streams for active users (up to 1 per user, spaced safely in small chunks)
    const openWorkerSse = async (spec) => {
      const ipH = sharedNat ? {} : { 'X-Forwarded-For': spec.ip };
      const r = await openReadySse({ path: spec.ssePath, token: spec.token, headers: ipH });
      if (r.ready.ok) {
        if (spec.kind === 'public') sseOkCount.public += 1;
        else sseOkCount.auth += 1;
      } else {
        sseOkCount.failed += 1;
      }
      userSse.push(r.stream);
    };

    const workers = [];
    const workerSpecs = [];
    for (let i = 0; i < hospCount; i += 1) {
      const h = authHospitals[i % (authHospitals.length - 1)]; // reserve last for probe
      workerSpecs.push({ kind: 'hospital', user: h, token: h.token, ip: synthIp(300 + i), ssePath: '/api/events', idx: i });
    }
    for (let i = 0; i < supCount; i += 1) {
      const s = authSuppliers[(i % (authSuppliers.length - 1)) + 1]; // reserve [0] for probe
      workerSpecs.push({ kind: 'supplier', user: s, token: s.token, ip: synthIp(550 + i), ssePath: '/api/events', idx: i });
    }
    for (let i = 0; i < admCount; i += 1) {
      workerSpecs.push({ kind: 'admin', user: admin, token: admin.token, ip: synthIp(600 + i), ssePath: '/api/events', idx: i });
    }
    for (let i = 0; i < pubCount; i += 1) {
      workerSpecs.push({ kind: 'public', user: null, token: null, ip: synthIp(620 + i), ssePath: '/api/events/public', idx: i });
    }

    // Attach SSE streams first in batches so all 200 are genuinely active concurrently during the measurement window
    for (let i = 0; i < workerSpecs.length; i += 25) {
      await Promise.all(workerSpecs.slice(i, i + 25).map(openWorkerSse));
    }

    const startLoops = Date.now() + 200;
    for (const spec of workerSpecs) {
      const w = (async () => {
        collector.enterWorker();
        await sleep(Math.max(0, startLoops - Date.now()) + Math.floor(Math.random() * 400));
        let tick = 0;
        try {
          while (Date.now() < stopAt) {
            const ipH = sharedNat ? {} : { 'X-Forwarded-For': spec.ip };
            const prod = products[(spec.idx + tick) % products.length];
            tick += 1;

            if (spec.kind === 'public') {
              if (tick % 3 === 0) await httpJson({ method: 'GET', path: `/api/products/${prod.slug}`, headers: ipH, collector, label: 'GET /api/products/:slug' });
              else if (tick % 3 === 1) await httpJson({ method: 'GET', path: '/api/products?page=1&limit=12', headers: ipH, collector, label: 'GET /api/products' });
              else await httpJson({ method: 'GET', path: '/api/categories', headers: ipH, collector, label: 'GET /api/categories' });
            } else if (spec.kind === 'hospital') {
              if (tick % 6 === 0 && spec.idx < 40) {
                const candidate = products.find((p) => p.unitPrice < 100000 && authSuppliers.some((s) => s.id === p.supplierId)) || prod;
                const sup = authSuppliers.find((s) => s.id === candidate.supplierId) || authSuppliers[(spec.idx % (authSuppliers.length - 1)) + 1];
                const supProd = products.find((p) => p.supplierId === sup.id && p.unitPrice < 100000) || candidate;
                checkouts.attempted += 1;
                const r = await runCheckoutFlow({ hospital: spec.user, supplier: sup, product: supProd, collector, ip: sharedNat ? null : spec.ip, doPay: true });
                if (r.ok) checkouts.succeeded += 1;
              } else if (tick % 4 === 0) {
                await httpJson({ method: 'GET', path: '/api/orders?page=1&limit=12', token: spec.token, headers: ipH, collector, label: 'GET /api/orders' });
              } else if (tick % 4 === 1) {
                await httpJson({ method: 'GET', path: '/api/cart', token: spec.token, headers: ipH, collector, label: 'GET /api/cart' });
              } else if (tick % 4 === 2) {
                await httpJson({ method: 'GET', path: '/api/products?page=1&limit=12', headers: ipH, collector, label: 'GET /api/products' });
              } else {
                await httpJson({ method: 'GET', path: '/api/auth/me', token: spec.token, headers: ipH, collector, label: 'GET /api/auth/me' });
              }
            } else if (spec.kind === 'supplier') {
              if (tick % 3 === 0) await httpJson({ method: 'GET', path: '/api/supplier/products?page=1&limit=12', token: spec.token, headers: ipH, collector, label: 'GET /api/supplier/products' });
              else if (tick % 3 === 1) await httpJson({ method: 'GET', path: '/api/orders?page=1&limit=12', token: spec.token, headers: ipH, collector, label: 'GET /api/orders' });
              else await httpJson({ method: 'GET', path: '/api/negotiations?page=1&limit=12', token: spec.token, headers: ipH, collector, label: 'GET /api/negotiations' });
            } else if (spec.kind === 'admin') {
              if (tick % 2 === 0) await httpJson({ method: 'GET', path: '/api/admin/products?status=pending_approval&page=1&limit=12', token: spec.token, headers: ipH, collector, label: 'GET /api/admin/products' });
              else await httpJson({ method: 'GET', path: '/api/orders?page=1&limit=12', token: spec.token, headers: ipH, collector, label: 'GET /api/orders' });
            }
            // Realistic human think time (~1.0s - 1.6s)
            await sleep(1000 + Math.floor(Math.random() * 600));
          }
        } finally {
          collector.leaveWorker();
        }
      })();
      workers.push(w);
    }

    // Run continuous cross-panel propagation probes DURING active 200-user load
    const probeLoop = runProbes
      ? (async () => {
          let seq = 0;
          await sleep(1500);
          while (Date.now() + 2500 < stopAt) {
            seq += 1;
            const pr = await runPropagationProbe({
              listeners,
              supplier: propSupplier,
              admin,
              hospital: propHospital,
              catId,
              products,
              tag: `${label}-${seq}-${Date.now()}`,
              ip: synthIp(850 + (seq % 20)),
            });
            probes.push(pr);
            await sleep(2500);
          }
        })()
      : Promise.resolve();

    await Promise.all([...workers, probeLoop]);
    return {
      label,
      sharedNat,
      configuredActiveUsers: workerSpecs.length,
      roleMix: { hospitals: hospCount, suppliers: supCount, admins: admCount, public: pubCount },
      sseAttached: sseOkCount,
      checkouts,
      propagation: runProbes ? summarizeProbes(probes) : null,
      stats: collector.snapshot(),
    };
  });

  for (const s of userSse) s.close();
  if (listeners) for (const l of Object.values(listeners)) l.stream.close();
  return out;
}

async function runBurst({ server, dbPool, authHospitals, authSuppliers, admin, products, catId, burstSize = 200, mode = 'read', sharedNat = false, label = null }) {
  return withMetrics(server, dbPool, async () => {
    const collector = new StatCollector();
    let release;
    const gate = new Promise((r) => { release = r; });

    const reqs = [];
    for (let i = 0; i < burstSize; i += 1) {
      const h = authHospitals[i % authHospitals.length];
      const s = authSuppliers[i % authSuppliers.length];
      const p = products[i % products.length];
      const ipH = sharedNat ? {} : { 'X-Forwarded-For': synthIp(900 + (i % 240)) };

      let fn;
      if (mode === 'read') {
        const mod = i % 20;
        if (mod < 8) fn = () => httpJson({ method: 'GET', path: '/api/products?page=1&limit=12', headers: ipH, collector, label: 'GET /api/products' });
        else if (mod < 12) fn = () => httpJson({ method: 'GET', path: '/api/categories', headers: ipH, collector, label: 'GET /api/categories' });
        else if (mod < 15) fn = () => httpJson({ method: 'GET', path: '/api/auth/me', token: h.token, headers: ipH, collector, label: 'GET /api/auth/me' });
        else if (mod < 17) fn = () => httpJson({ method: 'GET', path: '/api/orders?page=1&limit=12', token: h.token, headers: ipH, collector, label: 'GET /api/orders' });
        else fn = () => httpJson({ method: 'GET', path: '/api/health', headers: ipH, collector, label: 'GET /api/health' });
      } else {
        const mod = i % 20;
        if (mod < 8) fn = () => httpJson({ method: 'GET', path: '/api/products?page=1&limit=12', headers: ipH, collector, label: 'GET /api/products' });
        else if (mod < 12) fn = () => httpJson({ method: 'GET', path: '/api/orders?page=1&limit=12', token: h.token, headers: ipH, collector, label: 'GET /api/orders' });
        else if (mod < 15) fn = () => httpJson({ method: 'POST', path: '/api/cart/items', token: h.token, body: { product_id: p.id, quantity: 1 }, headers: ipH, collector, label: 'POST /api/cart/items' });
        else if (mod < 17) fn = () => httpJson({ method: 'GET', path: '/api/cart', token: h.token, headers: ipH, collector, label: 'GET /api/cart' });
        else if (mod < 19) fn = () => httpJson({
          method: 'POST', path: '/api/supplier/products', token: s.token,
          body: { category_id: catId, name: `HB08 Burst ${i}-${Date.now()}`, unit_price: 9000, gst_rate: 12, min_order_qty: 1, stock_status: 'in_stock' },
          headers: ipH, collector, label: 'POST /api/supplier/products',
        });
        else fn = () => httpJson({ method: 'GET', path: '/api/admin/products?status=pending_approval&page=1&limit=12', token: admin.token, headers: ipH, collector, label: 'GET /api/admin/products' });
      }

      reqs.push((async () => {
        collector.enterWorker();
        await gate;
        try { return await fn(); } finally { collector.leaveWorker(); }
      })());
    }

    // Release all burst requests together on the next tick
    await sleep(50);
    const t0 = performance.now();
    release();
    await Promise.all(reqs);
    const waveMs = Number((performance.now() - t0).toFixed(2));
    return {
      label: label || `burst_${mode}_${burstSize}`,
      burstSize,
      mode,
      sharedNat,
      waveMs,
      stats: collector.snapshot(),
    };
  });
}

async function runNatRealismTest({ server, authHospitals, authSuppliers, products, password }) {
  const ip = '203.0.113.77'; // single shared hospital NAT egress IP
  const h = { 'X-Forwarded-For': ip };

  // 1) 80 authenticated hospital buyers doing checkout from the SAME NAT IP
  const checkoutCounts = {};
  for (let i = 0; i < 75; i += 1) {
    const buyer = authHospitals[i % authHospitals.length];
    const prod = products[i % 20];
    await httpJson({ method: 'POST', path: '/api/cart/items', token: buyer.token, body: { product_id: prod.id, quantity: 1 }, headers: h });
    const r = await httpJson({
      method: 'POST',
      path: '/api/cart/checkout',
      token: buyer.token,
      body: { delivery_address: '1 NAT Rd', delivery_city: 'Pune', delivery_state: 'Maharashtra', delivery_pincode: '411001', installation_required: false },
      headers: h,
    });
    checkoutCounts[r.status] = (checkoutCounts[r.status] || 0) + 1;
  }

  // 2) 65 public SSE connections from the SAME NAT IP
  const pubStreams = [];
  const sseCounts = {};
  for (let i = 0; i < 65; i += 1) {
    const s = await openReadySse({ path: '/api/events/public', headers: h });
    const k = s.ready.status;
    sseCounts[k] = (sseCounts[k] || 0) + 1;
    if (s.ready.ok) pubStreams.push(s.stream);
    else s.stream.close();
  }
  for (const s of pubStreams) s.close();

  // 3) 135 negotiation message posts (invalid id -> checked by limiter BEFORE handler? check!)
  // Better: run against real negotiation or check /api/negotiations POST limit!
  const negoCounts = {};
  for (let i = 0; i < 135; i += 1) {
    const buyer = authHospitals[i % authHospitals.length];
    const r = await httpJson({
      method: 'POST',
      path: '/api/negotiations',
      token: buyer.token,
      body: { product_id: 1, quantity: 1, offer_amount: 10 }, // returns 400/404/409, still counts against IP write limiter
      headers: h,
    });
    negoCounts[r.status] = (negoCounts[r.status] || 0) + 1;
  }

  // 4) 320 logins across distinct hospital accounts from the SAME NAT IP (use dummy wrong password on extra to avoid slow cost? No, test real fast status!)
  const loginCounts = {};
  for (let i = 0; i < 315; i += 1) {
    const buyer = authHospitals[i % authHospitals.length];
    // Unknown email keeps bcrypt skipped (fast), still hits the exact 300/15m IP limiter!
    const r = await httpJson({
      method: 'POST',
      path: '/api/auth/login',
      body: { email: `natcheck-${i}@hb08.test`, password },
      headers: h,
    });
    loginCounts[r.status] = (loginCounts[r.status] || 0) + 1;
  }

  return {
    natIp: ip,
    checkoutFromSameNat_75: checkoutCounts,
    publicSseFromSameNat_65: sseCounts,
    negotiationWritesFromSameNat_135: negoCounts,
    loginsFromSameNat_315: loginCounts,
  };
}

async function runRecoveryTest({ server, dbPool, authHospitals, authSuppliers, admin, products, catId }) {
  // 1) Cooldown
  await sleep(5000);
  const healthBefore = await httpJson({ method: 'GET', path: '/api/health' });
  const sampleAfterCooldown = (await server.sendCmd('sample')).data;

  // 2) Re-run lightweight baseline (10 active users for 10s)
  const postStressBaseline = await runActiveUsers({
    server, dbPool, authHospitals, authSuppliers, admin, products, catId,
    activeCount: 10, durationMs: 10000, label: 'recovery_baseline_10', runProbes: false,
  });

  // 3) Graceful restart + stale SSE cursor resync test
  const sseBefore = await openReadySse({ path: '/api/events', token: authHospitals[0].token, headers: { 'X-Forwarded-For': synthIp(950) } });
  const staleCursor = sseBefore.ready?.data?.cursor || null;
  sseBefore.stream.close();

  const stopInfo = await server.stop();
  const restartedInfo = await server.start();
  const healthAfterRestart = await httpJson({ method: 'GET', path: '/api/health' });

  let gotResync = false;
  let newEpoch = null;
  if (staleCursor) {
    const resyncPromise = new Promise((resolve) => {
      const t = setTimeout(() => resolve(null), 4000);
      const s = openSse({
        path: '/api/events',
        token: authHospitals[0].token,
        headers: { 'X-Forwarded-For': synthIp(951), 'Last-Event-ID': staleCursor },
        onEvent: (ev) => {
          if (ev.event === 'resync') {
            clearTimeout(t);
            resolve({ ev, stream: s });
          }
        },
        onReady: () => { /* keep listening for resync */ },
      });
      setTimeout(() => s.close(), 4200).unref();
    });
    const rr = await resyncPromise;
    if (rr?.ev) {
      gotResync = true;
      newEpoch = rr.ev.data?.epoch || null;
      rr.stream.close();
    }
  }

  return {
    healthAfterStress: { status: healthBefore.status, body: healthBefore.json },
    cooldownProcessSample: sampleAfterCooldown,
    postStressBaseline,
    restart: {
      stopInfo,
      restartedPid: restartedInfo.pid,
      healthAfterRestart: { status: healthAfterRestart.status, body: healthAfterRestart.json },
      staleCursor,
      gotResync,
      newEpoch,
    },
  };
}

async function main() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    throw new Error(`Seed manifest not found at ${MANIFEST_PATH}; run seed.js first`);
  }
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const dbPool = mysql.createPool({
    host: DB_HOST,
    port: DB_PORT,
    user: DB_USER,
    password: DB_PASSWORD,
    database: DB_NAME,
    waitForConnections: true,
    connectionLimit: 5,
    decimalNumbers: true,
    timezone: 'Z',
  });

  const server = new ManagedServer();
  const report = {
    tag: TAG,
    startedAt: new Date().toISOString(),
    config: {
      baseUrl: BASE_URL,
      dbName: DB_NAME,
      dbPort: DB_PORT,
      poolLimit: POOL_LIMIT,
      queueLimit: QUEUE_LIMIT,
      rateLimitMode: RATE_LIMIT_MODE,
      runJobs: RUN_JOBS,
      natMode: NAT_MODE,
    },
    nodeVersion: process.version,
    machine: {
      cpus: os.cpus().length,
      cpuModel: os.cpus()[0]?.model || 'unknown',
      totalMemGb: Number((os.totalmem() / (1024 ** 3)).toFixed(2)),
    },
    results: {},
  };

  const want = (p) => PHASE_ARG === 'all' || PHASE_ARG.split(',').includes(p);

  try {
    console.log(`[${TAG}] Starting disposable app server on ${BASE_URL} (poolLimit=${POOL_LIMIT}, rateLimits=${RATE_LIMIT_MODE})...`);
    report.serverInfo = await server.start();

    // Authenticate synthetic pool using distinct synthetic TEST-NET IPs
    console.log(`[${TAG}] Authenticating ${manifest.hospitals.length} hospitals, ${manifest.suppliers.length} suppliers, 1 admin...`);
    const [admin] = await loginBatch([manifest.admins[0]], manifest.password, 1);
    const authSuppliers = await loginBatch(manifest.suppliers, manifest.password, 10);
    const authHospitals = await loginBatch(manifest.hospitals, manifest.password, 50);

    // Ensure clean empty carts before running tests
    await dbPool.query('DELETE FROM cart_items');

    if (want('baseline')) {
      console.log(`[${TAG}] Phase: baseline (10 active users, 15s + EXPLAIN)...`);
      report.results.explain = await runExplainSnapshots(dbPool);
      report.results.baseline = await runActiveUsers({
        server, dbPool, authHospitals, authSuppliers, admin,
        products: manifest.products, catId: manifest.categoryIds[0],
        activeCount: 10, durationMs: 15000, label: 'baseline_10_active', runProbes: true,
      });
    }

    if (want('idempotency')) {
      console.log(`[${TAG}] Phase: idempotency...`);
      report.results.idempotency = await runIdempotencySuite({
        hospital: authHospitals[210],
        supplier: authSuppliers[25],
        admin,
        catId: manifest.categoryIds[0],
        product: manifest.products.find((p) => p.supplierId === authSuppliers[25].id) || manifest.products[0],
      });
    }

    if (want('nat_test')) {
      console.log(`[${TAG}] Phase: shared NAT realism test (fresh rate-limit window)...`);
      await server.stop();
      await server.start();
      report.results.natRealism = await runNatRealismTest({
        server, authHospitals, authSuppliers, products: manifest.products, password: manifest.password,
      });
    }

    if (want('target_sessions')) {
      if (NAT_MODE === 'both' || NAT_MODE === 'shared') {
        console.log(`[${TAG}] Phase: Target 1 (offered ${SESSIONS_RATE_PER_MIN}/min, warmup=${SESSIONS_WARMUP_MS}ms, steady=${SESSIONS_STEADY_MS}ms) — SHARED NAT...`);
        await server.stop();
        await server.start();
        report.results.target1_sessions_sharedNat = await runSessionsPerMinute({
          server, dbPool, hospitals: authHospitals, password: manifest.password,
          products: manifest.products, targetPerMin: SESSIONS_RATE_PER_MIN, count: null,
          warmupMs: SESSIONS_WARMUP_MS, steadyMs: SESSIONS_STEADY_MS, sharedNat: true,
          label: 'target1_steady_sessions_shared_nat',
        });
      }
      if (NAT_MODE === 'both' || NAT_MODE === 'distinct') {
        console.log(`[${TAG}] Phase: Target 1 (offered ${SESSIONS_RATE_PER_MIN}/min, warmup=${SESSIONS_WARMUP_MS}ms, steady=${SESSIONS_STEADY_MS}ms) — DISTINCT IPs...`);
        await server.stop();
        await server.start();
        report.results.target1_sessions_distinctIp = await runSessionsPerMinute({
          server, dbPool, hospitals: authHospitals, password: manifest.password,
          products: manifest.products, targetPerMin: SESSIONS_RATE_PER_MIN, count: null,
          warmupMs: SESSIONS_WARMUP_MS, steadyMs: SESSIONS_STEADY_MS, sharedNat: false,
          label: 'target1_steady_sessions_distinct_ip',
        });
      }
    }

    if (want('target_active')) {
      console.log(`[${TAG}] Phase: Target 2 (200 simultaneously active users, ${ACTIVE_MS}ms)...`);
      await server.stop();
      await server.start();
      report.results.target2_active_200 = await runActiveUsers({
        server, dbPool, authHospitals, authSuppliers, admin,
        products: manifest.products, catId: manifest.categoryIds[0],
        activeCount: 200, durationMs: ACTIVE_MS, label: 'target2_200_active_users',
        sharedNat: false, runProbes: true,
      });
    }

    if (want('target_burst')) {
      console.log(`[${TAG}] Phase: Target 3 (200 simultaneous request bursts — read & mixed)...`);
      await server.stop();
      await server.start();
      report.results.target3_burst_200_read = await runBurst({
        server, dbPool, authHospitals, authSuppliers, admin,
        products: manifest.products, catId: manifest.categoryIds[0],
        burstSize: 200, mode: 'read', sharedNat: false, label: 'target3_burst_200_read',
      });
      await sleep(2000);
      report.results.target3_burst_200_mixed = await runBurst({
        server, dbPool, authHospitals, authSuppliers, admin,
        products: manifest.products, catId: manifest.categoryIds[0],
        burstSize: 200, mode: 'mixed', sharedNat: false, label: 'target3_burst_200_mixed',
      });
    }

    if (want('stress')) {
      console.log(`[${TAG}] Phase: bounded stress (250/300 burst, 250 active, 300 sessions/min)...`);
      await server.stop();
      await server.start();
      const stress = {};
      stress.burst_250_mixed = await runBurst({
        server, dbPool, authHospitals, authSuppliers, admin,
        products: manifest.products, catId: manifest.categoryIds[0],
        burstSize: 250, mode: 'mixed', sharedNat: false, label: 'stress_burst_250_mixed',
      });
      await sleep(2000);
      if (stress.burst_250_mixed.stats.errorRatePct < 20 && stress.burst_250_mixed.stats.latencyMs.p95 < 10000) {
        stress.burst_300_mixed = await runBurst({
          server, dbPool, authHospitals, authSuppliers, admin,
          products: manifest.products, catId: manifest.categoryIds[0],
          burstSize: 300, mode: 'mixed', sharedNat: false, label: 'stress_burst_300_mixed',
        });
      }
      await sleep(3000);
      stress.active_250 = await runActiveUsers({
        server, dbPool, authHospitals, authSuppliers, admin,
        products: manifest.products, catId: manifest.categoryIds[0],
        activeCount: 250, durationMs: STRESS_ACTIVE_MS, label: 'stress_active_250',
        sharedNat: false, runProbes: true,
      });
      await sleep(3000);
      stress.sessions_300_per_min = await runSessionsPerMinute({
        server, dbPool, hospitals: authHospitals, password: manifest.password,
        products: manifest.products, targetPerMin: 300, count: Math.min(100, SESSIONS_COUNT), sharedNat: false,
        label: 'stress_sessions_300_per_min',
      });
      report.results.stress = stress;
    }

    if (want('recovery')) {
      console.log(`[${TAG}] Phase: recovery (cooldown, baseline re-check, graceful restart, SSE resync)...`);
      report.results.recovery = await runRecoveryTest({
        server, dbPool, authHospitals, authSuppliers, admin,
        products: manifest.products, catId: manifest.categoryIds[0],
      });
    }

    if (want('invariants')) {
      console.log(`[${TAG}] Phase: persisted business invariants...`);
      report.results.invariants = await runInvariants(dbPool);
    }

    report.finishedAt = new Date().toISOString();
    fs.writeFileSync(OUT_PATH, JSON.stringify(report, null, 2));
    console.log(`[${TAG}] DONE. Report written to ${OUT_PATH}`);
  } finally {
    await server.stop();
    httpAgent.destroy();
    await dbPool.end();
  }
}

main().catch((err) => {
  console.error('HARNESS_ERROR:', err);
  process.exit(1);
});

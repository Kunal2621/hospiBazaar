'use strict';

const http = require('node:http');
const { monitorEventLoopDelay } = require('node:perf_hooks');
const { assertSafeTarget } = require('./guard');

const port = Number(process.env.PORT || 4088);
const baseUrl = `http://127.0.0.1:${port}`;
assertSafeTarget({
  baseUrl,
  dbHost: process.env.DB_HOST,
  dbPort: process.env.DB_PORT,
  dbName: process.env.DB_NAME,
  nodeEnv: process.env.NODE_ENV || 'development',
  paymentMode: process.env.PAYMENT_MODE || 'mock',
  smtpHost: process.env.SMTP_HOST || '',
});

const app = require('../../src/app');
const { pool } = require('../../src/db');
const jobs = require('../../src/jobs');
const realtime = require('../../src/services/realtime');
const config = require('../../src/config');

const eld = monitorEventLoopDelay({ resolution: 20 });
eld.enable();

let inFlight = 0;
let peakInFlight = 0;
let totalRequests = 0;
let inFlightSse = 0;
let peakSseHttp = 0;
let lastCpu = process.cpuUsage();
let cumUserMs = 0;
let cumSysMs = 0;

function poolMetrics() {
  const internal = pool && pool.pool;
  if (!internal) return { poolTotal: 0, poolFree: 0, poolQueued: 0 };
  return {
    poolTotal: internal._allConnections ? internal._allConnections.length : 0,
    poolFree: internal._freeConnections ? internal._freeConnections.length : 0,
    poolQueued: internal._connectionQueue ? internal._connectionQueue.length : 0,
  };
}

function collectSample() {
  const mem = process.memoryUsage();
  const delta = process.cpuUsage(lastCpu);
  lastCpu = process.cpuUsage();
  cumUserMs += delta.user / 1000;
  cumSysMs += delta.system / 1000;
  const rt = realtime.stats();
  const pm = poolMetrics();
  const sample = {
    type: 'sample',
    ts: Date.now(),
    rssMb: mem.rss / (1024 * 1024),
    heapUsedMb: mem.heapUsed / (1024 * 1024),
    heapTotalMb: mem.heapTotal / (1024 * 1024),
    cpuUserMs: cumUserMs,
    cpuSysMs: cumSysMs,
    inFlight,
    peakInFlight,
    inFlightSse,
    peakSseHttp,
    totalRequests,
    sseTotal: rt.totalConnections,
    sseAuthUsers: rt.authenticatedUsers,
    ssePublic: rt.publicConnections,
    ...pm,
    elP95Ms: Number((eld.percentile(95) / 1e6).toFixed(2)),
    elP99Ms: Number((eld.percentile(99) / 1e6).toFixed(2)),
  };
  eld.reset();
  return sample;
}

const server = http.createServer((req, res) => {
  const isSse = req.url && (req.url.startsWith('/api/events?') || req.url === '/api/events' || req.url.startsWith('/api/events/public'));
  totalRequests += 1;
  if (isSse) {
    inFlightSse += 1;
    if (inFlightSse > peakSseHttp) peakSseHttp = inFlightSse;
  } else {
    inFlight += 1;
    if (inFlight > peakInFlight) peakInFlight = inFlight;
  }
  let done = false;
  const onDone = () => {
    if (done) return;
    done = true;
    if (isSse) inFlightSse = Math.max(0, inFlightSse - 1);
    else inFlight = Math.max(0, inFlight - 1);
  };
  res.on('finish', onDone);
  res.on('close', onDone);
  app(req, res);
});

server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;
server.maxConnections = 2000;

const jobsHandle = config.runJobs && config.env !== 'test' ? jobs.start() : null;
const sampler = setInterval(() => {
  if (process.send) process.send(collectSample());
}, 500);
sampler.unref();

let shuttingDown = false;
async function shutdown(reason = 'ipc') {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(sampler);
  const timer = setTimeout(() => process.exit(1), 8000);
  timer.unref();
  try {
    realtime.closeAll();
    await new Promise((resolve) => server.close(() => resolve()));
    if (jobsHandle) await jobsHandle.drain();
    await pool.end();
    eld.disable();
    clearTimeout(timer);
    if (process.send) process.send({ type: 'stopped', reason });
    process.exit(0);
  } catch (err) {
    console.error('shutdown error:', err.message);
    process.exit(1);
  }
}

process.on('message', (msg) => {
  if (!msg || typeof msg !== 'object') return;
  if (msg.cmd === 'reset_peak') {
    peakInFlight = inFlight;
    peakSseHttp = inFlightSse;
    eld.reset();
    if (process.send) process.send({ type: 'ack', reqId: msg.reqId, ok: true });
  } else if (msg.cmd === 'sample') {
    if (process.send) process.send({ type: 'sample_reply', reqId: msg.reqId, data: collectSample() });
  } else if (msg.cmd === 'shutdown') {
    shutdown('ipc');
  }
});

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

server.listen(port, '127.0.0.1', () => {
  const info = {
    type: 'ready',
    pid: process.pid,
    port,
    host: '127.0.0.1',
    env: config.env,
    poolLimit: config.db.poolLimit,
    queueLimit: config.db.queueLimit,
    paymentMode: config.payments.mode,
    smtpConfigured: Boolean(config.smtp.host),
    runJobs: config.runJobs,
    tz: process.env.TZ || 'unset',
  };
  if (process.send) process.send(info);
  else console.log(JSON.stringify(info));
});

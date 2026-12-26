'use strict';

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { ZodError } = require('zod');
const config = require('./config');
const { ping } = require('./db');
const { ApiError } = require('./utils/errors');

const app = express();
app.set('trust proxy', 1);
app.use(helmet(config.env === 'staging' || config.env === 'production' ? {
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  contentSecurityPolicy: { directives: {
    scriptSrc: ["'self'", 'https://checkout.razorpay.com'],
    frameSrc: ["'self'", 'https://*.razorpay.com'],
    connectSrc: ["'self'", 'https://*.razorpay.com'],
    imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
  } },
} : {}));
app.use(cors({ origin: config.clientOrigin }));
// The raw body is kept so the Razorpay webhook signature can be checked.
app.use(express.json({ limit: '1mb', verify: (req, _res, buf) => { req.rawBody = buf; } }));
app.use(require('./routes/files'));

const normIp = (req) => {
  const ip = String(req.ip || '').replace(/^::ffff:/, '').toLowerCase();
  if (!ip.includes(':')) return ip;
  // Bucket IPv6 addresses by /64 prefix to prevent trivial per-address rotation bypasses.
  const parts = ip.split(':');
  return parts.slice(0, 4).join(':') + '::/64';
};
const normEmail = (req) => String(req.body?.email || '').trim().toLowerCase();
const makeLimiter = (opts) => {
  const customSkip = opts.skip;
  return rateLimit({
    standardHeaders: true,
    legacyHeaders: false,
    ...opts,
    skip: (req, res) => (config.env === 'test' && process.env.ENABLE_RATE_LIMITS !== '1') || Boolean(customSkip?.(req, res)),
  });
};

// Separate targeted auth and write limiters so shared hospital NAT IPs do not exhaust login quota via /auth/me.
app.use('/api/auth/login', makeLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  keyGenerator: (req) => `${normIp(req)}:${normEmail(req) || 'anon'}`,
  message: { error: 'Too many login attempts for this account. Try again in a few minutes.' },
}));
app.use('/api/auth/login', makeLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 1000,
  keyGenerator: (req) => normIp(req),
  message: { error: 'Too many login attempts from this network. Try again in a few minutes.' },
}));
app.use('/api/auth/register', makeLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  keyGenerator: (req) => normIp(req),
  message: { error: 'Too many registration requests. Try again later.' },
}));
app.use('/api/auth/forgot-password', makeLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  keyGenerator: (req) => normIp(req),
  message: { error: 'Too many requests. Try again in a few minutes.' },
}));
app.use('/api/auth/forgot-password', makeLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 3,
  keyGenerator: (req) => normEmail(req) || normIp(req),
  message: { error: 'A reset link was already sent recently. Try again in a few minutes.' },
}));
app.use('/api/auth/reset-password', makeLimiter({ windowMs: 15 * 60 * 1000, limit: 15, keyGenerator: (req) => normIp(req), message: { error: 'Too many reset attempts. Try again in a few minutes.' } }));
app.use('/api/auth/verify-email', makeLimiter({ windowMs: 15 * 60 * 1000, limit: 30, keyGenerator: (req) => normIp(req), message: { error: 'Too many verification attempts. Try again in a few minutes.' } }));
app.use('/api/auth/resend-verification', makeLimiter({ windowMs: 15 * 60 * 1000, limit: 10, keyGenerator: (req) => normIp(req), message: { error: 'Too many verification requests. Try again in a few minutes.' } }));
app.use('/api/auth/change-password', makeLimiter({ windowMs: 15 * 60 * 1000, limit: 10, keyGenerator: (req) => normIp(req), message: { error: 'Too many attempts. Try again in a few minutes.' } }));
app.use('/api/uploads/registration', makeLimiter({ windowMs: 60 * 60 * 1000, limit: 30, keyGenerator: (req) => normIp(req), message: { error: 'Too many uploads. Try again in an hour.' } }));

const makeWriteLimiter = (limit = 60) => makeLimiter({
  windowMs: 15 * 60 * 1000,
  limit,
  keyGenerator: (req) => normIp(req),
  skip: (req) => req.method === 'GET',
  message: { error: 'Too many requests. Wait a moment and try again.' },
});
// High per-IP backstops accommodate shared hospital NAT IPs; per-user write caps are enforced post-auth in routes.
const checkoutPayLimit = makeWriteLimiter(600);
const rfqNegoLimit = makeWriteLimiter(1000);
app.use('/api/cart/checkout', checkoutPayLimit);
app.use('/api/orders/:id/pay', checkoutPayLimit);
app.use('/api/payments/verify', checkoutPayLimit);
app.use('/api/payments/mock-capture', checkoutPayLimit);
app.use('/api/rfqs', rfqNegoLimit);
app.use('/api/negotiations', rfqNegoLimit);

app.get('/api/health', async (_req, res) => {
  try {
    await ping(2000);
    res.json({ ok: true, db: 'up' });
  } catch (_) {
    res.status(503).json({ ok: false, db: 'down' });
  }
});

app.use('/api/events', require('./routes/events'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api', require('./routes/catalog'));
app.use('/api/suppliers', require('./routes/suppliers'));
app.use('/api/hospitals', require('./routes/hospitals'));
app.use('/api/transport', require('./routes/transport'));
app.use('/api/team', require('./routes/team'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/favorites', require('./routes/favorites'));
app.use('/api/admin/users', require('./routes/adminUsers'));
app.use('/api/admin', require('./routes/adminAnalytics'));
app.use('/api/admin', require('./routes/adminOps'));
app.use('/api/admin', require('./routes/admin'));

const rfqs = require('./routes/rfqs');
const products = require('./routes/products');
app.use('/api/uploads', require('./routes/uploads'));
app.use('/api/supplier/products', products.supplier);
const walletRoutes = require('./routes/wallet');
app.use('/api/supplier/wallet', walletRoutes.supplier);
app.use('/api/admin/wallet', walletRoutes.admin);
app.use('/api/supplier/rfqs', rfqs.supplier);
app.use('/api/rfqs', rfqs.hospital);
app.use('/api/negotiations', require('./routes/negotiations').router);
app.use('/api/cart', require('./routes/cart'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/payments', require('./routes/payments'));
app.use('/api', products.market);
app.use('/api', require('./routes/postsale'));

app.use('/api', (_req, _res, next) => next(new ApiError(404, 'Not found')));

if (config.env === 'staging' || config.env === 'production') {
  const fs = require('node:fs');
  const path = require('node:path');
  const dist = path.resolve(__dirname, '../../client/dist');
  const indexHtml = path.join(dist, 'index.html');
  if (fs.existsSync(indexHtml)) {
    app.use(express.static(dist));
    app.get('*', (req, res, next) => {
      if (!req.accepts('html') || /^\/(assets|uploads|files)(\/|$)/.test(req.path)) return next();
      res.sendFile(indexHtml);
    });
  }
}

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err instanceof ZodError) {
    const fields = {};
    for (const issue of err.issues) fields[issue.path.join('.') || '_'] = issue.message;
    return res.status(400).json({ error: 'Please correct the highlighted fields', fields });
  }
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: err.message, ...(err.details ? { details: err.details } : {}) });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'The request body is too large' });
  if (err.code === 'ER_DUP_ENTRY') {
    const m = String(err.sqlMessage || '');
    let what = 'record';
    if (m.includes('uq_users_email')) what = 'email';
    else if (m.includes('gstin')) what = 'GSTIN';
    return res.status(409).json({ error: `This ${what} is already registered` });
  }
  const msg = String(err.message || '');
  if (
    msg === 'Queue limit reached.'
    || err.code === 'POOL_CONNLIMIT'
    || err.code === 'POOL_ENQUEUELIMIT'
    || err.code === 'PROTOCOL_CONNECTION_LOST'
    || err.code === 'ECONNRESET'
    || err.code === 'ETIMEDOUT'
  ) {
    res.set('Retry-After', '2');
    return res.status(503).json({ error: 'Service is busy. Please try again in a moment.' });
  }
  console.error({ name: err?.name, code: err?.code, message: err?.message || String(err), ...(config.env === 'development' && err?.stack ? { stack: err.stack } : {}) });
  res.status(500).json({ error: 'Something went wrong' });
});

module.exports = app;

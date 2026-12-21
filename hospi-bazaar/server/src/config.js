'use strict';

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

function buildConfig(rawEnv = process.env) {
  const env = rawEnv.NODE_ENV || 'development';

  const staging = env === 'staging';
  const strict = env === 'production' || staging;
  const isDevPlaceholder = (v) => v === 'dev-only-secret-change-me' || v === 'dev-only-file-link-secret-change-me';
  const s3Vars = ['S3_ENDPOINT', 'S3_BUCKET', 'S3_REGION', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'];
  const anyS3Set = s3Vars.some((name) => Boolean(rawEnv[name]));
  if (staging) {
    for (const name of ['JWT_SECRET', 'FILE_LINK_SECRET', 'DB_HOST', 'DB_PASSWORD', 'DB_USER', 'DB_NAME',
      'CLIENT_ORIGIN', ...s3Vars]) {
      if (!rawEnv[name]) throw new Error(`Missing staging variable: ${name}`);
    }
    if (rawEnv.JWT_SECRET === rawEnv.FILE_LINK_SECRET) throw new Error('Staging signing keys must be distinct');
    if (rawEnv.PAYMENT_MODE !== 'razorpay' || !rawEnv.RAZORPAY_KEY_ID?.startsWith('rzp_test_')
        || !rawEnv.RAZORPAY_KEY_SECRET || !rawEnv.RAZORPAY_WEBHOOK_SECRET) {
      throw new Error('Staging requires Razorpay test credentials and a webhook secret');
    }
  }
  const jwtSecret = rawEnv.JWT_SECRET || (env === 'production' ? '' : 'dev-only-secret-change-me');
  if (!jwtSecret) {
    throw new Error('JWT_SECRET must be set in production');
  }

  const fileLinkSecret = rawEnv.FILE_LINK_SECRET || (env === 'production' ? '' : 'dev-only-file-link-secret-change-me');
  if (!fileLinkSecret) {
    throw new Error('FILE_LINK_SECRET must be set in production');
  }
  if (env === 'production' && fileLinkSecret === jwtSecret) {
    throw new Error('FILE_LINK_SECRET must be distinct from JWT_SECRET in production');
  }
  if (strict) {
    if (isDevPlaceholder(jwtSecret) || jwtSecret.length < 32) {
      throw new Error(`JWT_SECRET must be a strong secret of at least 32 characters in ${env}`);
    }
    if (isDevPlaceholder(fileLinkSecret) || fileLinkSecret.length < 32) {
      throw new Error(`FILE_LINK_SECRET must be a strong secret of at least 32 characters in ${env}`);
    }
    if (String(rawEnv.CLIENT_ORIGIN || '').trim() === '*') {
      throw new Error(`CLIENT_ORIGIN cannot be a wildcard (*) in ${env}`);
    }
  }
  if (env === 'production' && anyS3Set) {
    for (const name of s3Vars) {
      if (!rawEnv[name]) throw new Error(`Missing production storage variable: ${name}`);
    }
  }

  const keyId = rawEnv.RAZORPAY_KEY_ID || '';
  const keySecret = rawEnv.RAZORPAY_KEY_SECRET || '';
  const webhookSecret = rawEnv.RAZORPAY_WEBHOOK_SECRET || '';
  const paymentMode = rawEnv.PAYMENT_MODE || (keyId ? 'razorpay' : 'mock');

  if (env === 'production') {
    if (paymentMode !== 'razorpay') {
      throw new Error('Mock payments are disabled in production; set PAYMENT_MODE=razorpay or omit PAYMENT_MODE with live Razorpay keys');
    }
    if (!keyId || !keySecret || !webhookSecret) {
      throw new Error('RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET must all be set in production');
    }
    if (keyId.startsWith('rzp_test_')) {
      throw new Error('Razorpay test keys (rzp_test_*) cannot be used in production');
    }
  }

  const intOpt = (val, def, min, name) => {
    if (val === undefined || val === '') return def;
    const n = Number(val);
    if (!Number.isInteger(n) || n < min) {
      throw new Error(`${name} must be an integer >= ${min}`);
    }
    return n;
  };
  const dbSsl = rawEnv.DB_SSL === 'true' || rawEnv.DB_SSL === '1';

  return {
    env,
    bucket: (staging || (env === 'production' && anyS3Set)) ? {
      name: rawEnv.S3_BUCKET, endpoint: rawEnv.S3_ENDPOINT, region: rawEnv.S3_REGION,
      credentials: { accessKeyId: rawEnv.S3_ACCESS_KEY_ID, secretAccessKey: rawEnv.S3_SECRET_ACCESS_KEY },
    } : null,
    port: Number(rawEnv.PORT || 4000),
    clientOrigin: rawEnv.CLIENT_ORIGIN || 'http://localhost:5173',
    db: {
      host: rawEnv.DB_HOST || '127.0.0.1',
      port: Number(rawEnv.DB_PORT || 3306),
      user: rawEnv.DB_USER || 'root',
      password: rawEnv.DB_PASSWORD || '',
      database: rawEnv.DB_NAME || 'hospi_bazaar',
      poolLimit: intOpt(rawEnv.DB_POOL_LIMIT, 30, 1, 'DB_POOL_LIMIT'),
      connectTimeoutMs: intOpt(rawEnv.DB_CONNECT_TIMEOUT_MS, 10000, 500, 'DB_CONNECT_TIMEOUT_MS'),
      queueLimit: intOpt(rawEnv.DB_QUEUE_LIMIT, 500, 0, 'DB_QUEUE_LIMIT'),
      ...(dbSsl ? { ssl: { rejectUnauthorized: true } } : {}),
    },
    jwt: { secret: jwtSecret, expiresIn: rawEnv.JWT_EXPIRES_IN || '8h' },
    fileLinkSecret,

    // Uploaded files (local disk). To move to S3 or similar, replace src/services/storage.js.
    uploadsDir: rawEnv.UPLOADS_DIR || path.join(__dirname, '..', 'uploads'),
    maxUploadMb: Number(rawEnv.MAX_UPLOAD_MB || 10),

    // Razorpay. In dev/test with no keys, runs in "mock" mode: payments are simulated locally.
    payments: {
      keyId,
      keySecret,
      webhookSecret,
      mode: paymentMode,
    },

    // Email notifications are sent only when SMTP_HOST is set. In-app notifications always work.
    smtp: {
      host: rawEnv.SMTP_HOST || '',
      port: Number(rawEnv.SMTP_PORT || 587),
      user: rawEnv.SMTP_USER || '',
      pass: rawEnv.SMTP_PASS || '',
      from: rawEnv.SMTP_FROM || 'Hospi Bazaar <no-reply@hospibazaar.example>',
    },
    runJobs: rawEnv.RUN_JOBS !== 'false',
  };
}

module.exports = { ...buildConfig(), buildConfig };

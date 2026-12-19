'use strict';

const ALLOWED_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const DB_NAME_RE = /^hb08_[a-z0-9_]+$/i;

function assertLoopbackHost(host, label) {
  const normalized = String(host || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!ALLOWED_HOSTS.has(normalized)) {
    throw new Error(`LOOPBACK_GUARD: ${label} must be loopback (127.0.0.1, localhost, ::1), got "${host}"`);
  }
  return normalized;
}

function assertSafeTarget({ baseUrl, dbHost, dbPort, dbName, nodeEnv, paymentMode, smtpHost }) {
  if (!baseUrl) throw new Error('LOOPBACK_GUARD: baseUrl is required');
  let parsed;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new Error(`LOOPBACK_GUARD: invalid baseUrl "${baseUrl}"`);
  }
  if (parsed.protocol !== 'http:') {
    throw new Error(`LOOPBACK_GUARD: only http:// loopback URLs allowed, got "${parsed.protocol}"`);
  }
  assertLoopbackHost(parsed.hostname, 'baseUrl hostname');
  if (/railway|prod|staging|render|fly\.io|herokuapp/i.test(baseUrl)) {
    throw new Error(`LOOPBACK_GUARD: refused remote-looking baseUrl "${baseUrl}"`);
  }

  assertLoopbackHost(dbHost, 'DB_HOST');
  const port = Number(dbPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`LOOPBACK_GUARD: invalid DB_PORT "${dbPort}"`);
  }
  if (!DB_NAME_RE.test(String(dbName || ''))) {
    throw new Error(`LOOPBACK_GUARD: DB_NAME must match /^hb08_/i for disposable isolation, got "${dbName}"`);
  }
  if (nodeEnv === 'production' || nodeEnv === 'staging') {
    throw new Error(`LOOPBACK_GUARD: refused NODE_ENV="${nodeEnv}"`);
  }
  if (paymentMode && paymentMode !== 'mock') {
    throw new Error(`LOOPBACK_GUARD: only PAYMENT_MODE=mock allowed, got "${paymentMode}"`);
  }
  if (smtpHost) {
    throw new Error(`LOOPBACK_GUARD: SMTP_HOST must be empty (no-op email), got "${smtpHost}"`);
  }
  return { baseUrl: parsed.origin, host: parsed.hostname, port: Number(parsed.port || 80) };
}

module.exports = { assertLoopbackHost, assertSafeTarget };

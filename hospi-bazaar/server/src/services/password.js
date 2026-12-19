'use strict';

// Native C++ scrypt (libuv threadpool) avoids blocking Node's main V8 thread like pure-JS bcryptjs,
// while transparently verifying existing bcrypt ($2a$/$2b$/$2y$) hashes for backward compatibility.
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');

const SCRYPT_N = 32768;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 32;
const SALT_BYTES = 16;
const MAX_MEM = 64 * 1024 * 1024;
const SCRYPT_PREFIX = 'scrypt$';
const BCRYPT_RE = /^\$2[aby]\$/;

function scryptAsync(password, salt, keyLen, opts) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keyLen, opts, (err, derived) => {
      if (err) reject(err);
      else resolve(derived);
    });
  });
}

async function hashPassword(plain) {
  const salt = crypto.randomBytes(SALT_BYTES);
  const derived = await scryptAsync(String(plain), salt, KEY_LEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: MAX_MEM,
  });
  return `${SCRYPT_PREFIX}${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('hex')}$${derived.toString('hex')}`;
}

function parseScryptHash(stored) {
  if (typeof stored !== 'string' || !stored.startsWith(SCRYPT_PREFIX)) return null;
  const parts = stored.split('$');
  if (parts.length !== 6) return null;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const saltHex = parts[4];
  const keyHex = parts[5];
  if (!Number.isInteger(N) || N < 1024 || N > 1048576 || (N & (N - 1)) !== 0) return null;
  if (!Number.isInteger(r) || r < 1 || r > 32) return null;
  if (!Number.isInteger(p) || p < 1 || p > 16) return null;
  if (!/^[a-f0-9]+$/i.test(saltHex) || saltHex.length < 16 || saltHex.length % 2 !== 0) return null;
  if (!/^[a-f0-9]+$/i.test(keyHex) || keyHex.length < 32 || keyHex.length % 2 !== 0) return null;
  // Bound required memory so a corrupted stored hash cannot trigger excessive allocation.
  if (128 * N * r > MAX_MEM) return null;
  return { N, r, p, salt: Buffer.from(saltHex, 'hex'), key: Buffer.from(keyHex, 'hex') };
}

async function verifyPassword(plain, stored) {
  if (typeof plain !== 'string' || typeof stored !== 'string' || !stored) return false;
  if (stored.startsWith(SCRYPT_PREFIX)) {
    const parsed = parseScryptHash(stored);
    if (!parsed) return false;
    try {
      const derived = await scryptAsync(plain, parsed.salt, parsed.key.length, {
        N: parsed.N,
        r: parsed.r,
        p: parsed.p,
        maxmem: MAX_MEM,
      });
      return derived.length === parsed.key.length && crypto.timingSafeEqual(derived, parsed.key);
    } catch {
      return false;
    }
  }
  if (BCRYPT_RE.test(stored)) {
    return bcrypt.compare(plain, stored);
  }
  return false;
}

function needsRehash(stored) {
  if (typeof stored !== 'string' || !stored) return false;
  if (BCRYPT_RE.test(stored)) return true;
  const parsed = parseScryptHash(stored);
  if (!parsed) return false;
  return parsed.N !== SCRYPT_N || parsed.r !== SCRYPT_R || parsed.p !== SCRYPT_P;
}

module.exports = { hashPassword, verifyPassword, needsRehash, SCRYPT_N, SCRYPT_R, SCRYPT_P };

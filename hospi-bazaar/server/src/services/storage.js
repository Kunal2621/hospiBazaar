'use strict';

// File storage. Default: local disk under server/uploads (public files) and server/uploads/private.
// To use S3 or another provider, keep these functions and change what they do; the rest of the app only calls these.
// Public files (product photos, brochures) are served to everyone at /uploads/<name>.
// Private files (verification documents, cancelled cheques, invoices) are served only through a short-lived signed link.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../config');

const ROOT = path.resolve(config.uploadsDir);
const DIRS = { public: ROOT, private: path.join(ROOT, 'private') };
if (!config.bucket) for (const dir of Object.values(DIRS)) fs.mkdirSync(dir, { recursive: true });
const s3 = config.bucket && require('@aws-sdk/client-s3');
const client = s3 && new s3.S3Client({
  endpoint: config.bucket.endpoint, region: config.bucket.region, credentials: config.bucket.credentials,
  requestChecksumCalculation: 'WHEN_REQUIRED',
});

const ALLOWED = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const NAME = /^[a-f0-9]{32}\.[a-z]+$/;
const isAllowed = (mime) => Object.prototype.hasOwnProperty.call(ALLOWED, mime);
const isValidName = (name) => NAME.test(name);

function detectMime(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return null;
  if (buffer.length >= 5 && buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46 && buffer[4] === 0x2d) {
    return 'application/pdf';
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47
      && buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a) {
    return 'image/png';
  }
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

const matchesMime = (buffer, mime) => isAllowed(mime) && detectMime(buffer) === mime;

/** Save a buffer. Returns { storedName, url }. Names are random, so links cannot be guessed. */
async function save(buffer, mime, visibility = 'private') {
  if (!matchesMime(buffer, mime)) throw new Error('File content does not match declared MIME type');
  const storedName = `${crypto.randomBytes(16).toString('hex')}${ALLOWED[mime]}`;
  if (client) {
    await client.send(new s3.PutObjectCommand({
      Bucket: config.bucket.name, Key: visibility + '/' + storedName, Body: buffer, ContentType: mime,
    }));
  } else {
    await fs.promises.writeFile(path.join(DIRS[visibility], storedName), buffer);
  }
  return { storedName, url: visibility === 'public' ? `/uploads/${storedName}` : `/files/${storedName}` };
}

const localPath = (storedName, visibility = 'private') => path.join(DIRS[visibility], path.basename(storedName));

async function sendFile(res, name, visibility, missing) {
  if (!client) return res.sendFile(localPath(name, visibility), err => { if (err && !res.headersSent) missing(); });
  try {
    const file = await client.send(new s3.GetObjectCommand({ Bucket: config.bucket.name, Key: visibility + '/' + name }));
    res.type(file.ContentType || 'application/octet-stream');
    await require('node:stream/promises').pipeline(file.Body, res);
  } catch (err) {
    if (err.$metadata?.httpStatusCode === 404) return missing();
    if (!res.headersSent) throw err;
    res.destroy();
  }
}

// Signed, short-lived links for private files. The signature covers the name and the expiry time,
// using a dedicated FILE_LINK_SECRET independent of JWT_SECRET. Rotating FILE_LINK_SECRET invalidates
// any active links; users simply request a fresh link from /api/uploads/link/:name.
let cachedSecret = null;
let cachedKey = null;
function signingKey() {
  if (cachedSecret !== config.fileLinkSecret || !cachedKey) {
    cachedSecret = config.fileLinkSecret;
    cachedKey = crypto.createHash('sha256').update(`file-links:${cachedSecret}`).digest();
  }
  return cachedKey;
}
const sign = (name, exp) => crypto.createHmac('sha256', signingKey()).update(`${name}.${exp}`).digest('hex');

function signedPath(storedName, seconds = 300) {
  const exp = Math.floor(Date.now() / 1000) + seconds;
  return `/files/${storedName}?exp=${exp}&sig=${sign(storedName, exp)}`;
}

function linkIsValid(storedName, exp, sig) {
  const e = Number(exp);
  if (!Number.isInteger(e) || e < Math.floor(Date.now() / 1000) || typeof sig !== 'string') return false;
  const want = Buffer.from(sign(storedName, e)); const got = Buffer.from(sig);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

module.exports = { save, sendFile, isAllowed, isValidName, detectMime, matchesMime, localPath, signedPath, linkIsValid, ALLOWED };

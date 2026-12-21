'use strict';

const crypto = require('node:crypto');
const EventEmitter = require('node:events');

const MAX_BUFFER = 500;
const MAX_CONNS_PER_USER = 10;
const MAX_PUBLIC_CONNS_PER_IP = 250;
const MAX_PUBLIC_CONNS_TOTAL = 500;
const HEARTBEAT_MS = 20_000;
const HEARTBEAT_JITTER_MS = 5_000;

const PUBLIC_ALLOWED_PREFIXES = new Set(['/products', '/categories', '/brands']);

const epoch = crypto.randomBytes(8).toString('hex');
let nextSeq = 0;

/** @type {Array<{ id: number, targets: object, authOnly?: boolean }>} */
const buffer = [];
const clients = new Set();
const authByUser = new Map(); // userId -> Set<client>
const publicByIp = new Map(); // ip -> Set<client>
let publicCount = 0;
const emitter = new EventEmitter();
emitter.setMaxListeners(0);

function uniqueStrings(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const item of list) {
    if (typeof item === 'string' && item.startsWith('/') && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

function toIdSet(list) {
  if (!list) return null;
  const arr = Array.isArray(list) ? list : [list];
  const ids = arr.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0);
  return ids.length ? new Set(ids) : null;
}

/**
 * Filter a published invalidation event for a specific subscriber and return ONLY
 * the safe cache path prefixes that subscriber is authorized to see (no entity data,
 * no emails, no amounts, no secrets, no tenant IDs).
 */
function prefixesForClient(targets, client) {
  if (!targets) return [];
  const matched = new Set();

  if (client.kind === 'public') {
    if (targets.public && Array.isArray(targets.publicPrefixes)) {
      for (const p of targets.publicPrefixes) {
        if (PUBLIC_ALLOWED_PREFIXES.has(p)) matched.add(p);
      }
    }
    return [...matched];
  }

  const u = client.user;
  if (!u) return [];

  if (targets.public && Array.isArray(targets.publicPrefixes)) {
    for (const p of targets.publicPrefixes) {
      if (PUBLIC_ALLOWED_PREFIXES.has(p)) matched.add(p);
    }
  }

  if (targets.allAuthenticated && Array.isArray(targets.allPrefixes)) {
    for (const p of targets.allPrefixes) matched.add(p);
  }

  if (targets.users && targets.users.has(u.id) && Array.isArray(targets.userPrefixes)) {
    for (const p of targets.userPrefixes) matched.add(p);
  }

  if (u.type === 'hospital_user' && u.hospitalId && targets.hospitals && targets.hospitals.has(u.hospitalId)) {
    if (Array.isArray(targets.hospitalPrefixes)) {
      for (const p of targets.hospitalPrefixes) matched.add(p);
    }
  }

  if (u.type === 'supplier_user' && u.supplierId && targets.suppliers && targets.suppliers.has(u.supplierId)) {
    if (Array.isArray(targets.supplierPrefixes)) {
      for (const p of targets.supplierPrefixes) matched.add(p);
    }
  }

  if (u.type === 'admin' && targets.admins) {
    const allowed = targets.adminRoles;
    if (!allowed || u.adminRole === 'super_admin' || allowed.includes(u.adminRole)) {
      if (Array.isArray(targets.adminPrefixes)) {
        for (const p of targets.adminPrefixes) matched.add(p);
      }
    }
  }

  return [...matched];
}

function writeSse(res, eventName, data, id) {
  if (res.writableEnded || res.destroyed) return false;
  try {
    let chunk = '';
    if (id !== undefined && id !== null) chunk += `id: ${epoch}:${id}\n`;
    if (eventName) chunk += `event: ${eventName}\n`;
    chunk += `data: ${JSON.stringify(data)}\n\n`;
    res.write(chunk);
    return true;
  } catch {
    return false;
  }
}

function writeComment(res, text = 'ping') {
  if (res.writableEnded || res.destroyed) return false;
  try {
    res.write(`: ${text}\n\n`);
    return true;
  } catch {
    return false;
  }
}

function parseCursor(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const idx = trimmed.indexOf(':');
  if (idx === -1) return null;
  const evEpoch = trimmed.slice(0, idx);
  const seqStr = trimmed.slice(idx + 1);
  if (!/^\d+$/.test(seqStr)) return null;
  return { epoch: evEpoch, seq: Number(seqStr) };
}

/**
 * Publish a post-commit invalidation signal.
 * Accepts ONLY routing scopes and safe cache prefixes — never record payloads.
 */
function publish(spec = {}) {
  const normalized = {
    public: Boolean(spec.public),
    publicPrefixes: uniqueStrings(spec.publicPrefixes || (spec.public ? spec.prefixes : [])).filter((p) => PUBLIC_ALLOWED_PREFIXES.has(p)),
    allAuthenticated: Boolean(spec.allAuthenticated),
    allPrefixes: uniqueStrings(spec.allPrefixes),
    users: toIdSet(spec.users),
    userPrefixes: uniqueStrings(spec.userPrefixes || spec.prefixes),
    hospitals: toIdSet(spec.hospitals),
    hospitalPrefixes: uniqueStrings(spec.hospitalPrefixes || spec.prefixes),
    suppliers: toIdSet(spec.suppliers),
    supplierPrefixes: uniqueStrings(spec.supplierPrefixes || spec.prefixes),
    admins: Boolean(spec.admins),
    adminRoles: Array.isArray(spec.adminRoles) && spec.adminRoles.length ? [...spec.adminRoles] : null,
    adminPrefixes: uniqueStrings(spec.adminPrefixes || spec.prefixes),
  };

  const hasTarget =
    (normalized.public && normalized.publicPrefixes.length > 0) ||
    (normalized.allAuthenticated && normalized.allPrefixes.length > 0) ||
    (normalized.users && normalized.userPrefixes.length > 0) ||
    (normalized.hospitals && normalized.hospitalPrefixes.length > 0) ||
    (normalized.suppliers && normalized.supplierPrefixes.length > 0) ||
    (normalized.admins && normalized.adminPrefixes.length > 0);
  if (!hasTarget) return null;

  const entry = { id: ++nextSeq, targets: normalized };
  buffer.push(entry);
  if (buffer.length > MAX_BUFFER) buffer.shift();

  for (const client of clients) {
    const prefixes = prefixesForClient(entry.targets, client);
    if (!prefixes.length) continue;
    if (client.kind === 'auth' && client.tokenExp && Date.now() >= client.tokenExp * 1000) {
      sendAuthAndClose(client, 'revoked');
      continue;
    }
    const ok = writeSse(client.res, 'invalidate', { prefixes }, entry.id);
    if (!ok) client.close();
  }
  emitter.emit('publish', entry);
  return entry.id;
}

/** Convenience: notify a user that their auth state changed (role/email/suspension/password). */
function notifyAuthChanged(userIds, reason = 'updated', { maxTokenIat = null } = {}) {
  const ids = toIdSet(userIds);
  if (!ids) return 0;
  let count = 0;
  for (const userId of ids) {
    const set = authByUser.get(userId);
    if (!set) continue;
    for (const client of [...set]) {
      if (maxTokenIat !== null && client.tokenIat !== null && client.tokenIat > maxTokenIat) continue;
      count += 1;
      sendAuthAndClose(client, reason === 'revoked' ? 'revoked' : 'updated');
    }
  }
  return count;
}

function sendAuthAndClose(client, reason) {
  if (client.closed) return;
  writeSse(client.res, 'auth_changed', { reason }, nextSeq);
  client.close();
}

function replayOrResync(client, rawCursor) {
  const cursor = parseCursor(rawCursor);
  if (!rawCursor) return;
  if (!cursor || cursor.epoch !== epoch) {
    writeSse(client.res, 'resync', { epoch, cursor: `${epoch}:${nextSeq}` });
    return;
  }
  if (cursor.seq > nextSeq) {
    writeSse(client.res, 'resync', { epoch, cursor: `${epoch}:${nextSeq}` });
    return;
  }
  const oldest = buffer.length ? buffer[0].id : nextSeq + 1;
  if (buffer.length > 0 && cursor.seq < oldest - 1) {
    writeSse(client.res, 'resync', { epoch, cursor: `${epoch}:${nextSeq}` });
    return;
  }
  const merged = new Set();
  let lastId = cursor.seq;
  for (const entry of buffer) {
    if (entry.id <= cursor.seq) continue;
    lastId = entry.id;
    for (const p of prefixesForClient(entry.targets, client)) merged.add(p);
  }
  if (merged.size > 0) {
    writeSse(client.res, 'invalidate', { prefixes: [...merged] }, lastId);
  }
}

function setupSseHeaders(req, res) {
  req.socket?.setTimeout?.(0);
  res.setTimeout?.(0);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
}

function attachClient({ req, res, kind, user = null, tokenIat = null, tokenExp = null, ip = '', verifyAuth = null }) {
  if (kind === 'auth') {
    const existing = authByUser.get(user.id);
    if (existing && existing.size >= MAX_CONNS_PER_USER) {
      res.status(429).json({ error: 'Too many active live connections for this account.' });
      return null;
    }
  } else {
    const existingIp = publicByIp.get(ip);
    if (publicCount >= MAX_PUBLIC_CONNS_TOTAL || (existingIp && existingIp.size >= MAX_PUBLIC_CONNS_PER_IP)) {
      res.status(429).json({ error: 'Too many active live connections.' });
      return null;
    }
  }

  setupSseHeaders(req, res);

  const client = {
    kind,
    user,
    tokenIat,
    tokenExp,
    ip,
    res,
    closed: false,
    heartbeat: null,
    close() {
      if (this.closed) return;
      this.closed = true;
      if (this.heartbeat) clearInterval(this.heartbeat);
      this.heartbeat = null;
      clients.delete(this);
      if (this.kind === 'auth') {
        const set = authByUser.get(this.user.id);
        if (set) {
          set.delete(this);
          if (set.size === 0) authByUser.delete(this.user.id);
        }
      } else {
        publicCount = Math.max(0, publicCount - 1);
        const set = publicByIp.get(this.ip);
        if (set) {
          set.delete(this);
          if (set.size === 0) publicByIp.delete(this.ip);
        }
      }
      if (!this.res.writableEnded && !this.res.destroyed) {
        try { this.res.end(); } catch { /* ignore */ }
      }
    },
  };

  clients.add(client);
  if (kind === 'auth') {
    if (!authByUser.has(user.id)) authByUser.set(user.id, new Set());
    authByUser.get(user.id).add(client);
  } else {
    publicCount += 1;
    if (!publicByIp.has(ip)) publicByIp.set(ip, new Set());
    publicByIp.get(ip).add(client);
  }

  writeComment(res, 'connected');
  writeSse(res, 'ready', { epoch, cursor: `${epoch}:${nextSeq}` });

  const lastEventId = req.get('last-event-id') || (typeof req.query.since === 'string' ? req.query.since : null);
  if (lastEventId) replayOrResync(client, lastEventId);

  client.heartbeat = setInterval(async () => {
    if (client.closed) return;
    if (kind === 'auth') {
      if (client.tokenExp && Date.now() >= client.tokenExp * 1000) {
        sendAuthAndClose(client, 'revoked');
        return;
      }
      if (verifyAuth) {
        try {
          const check = await verifyAuth(client.user.id, client.tokenIat);
          if (check === 'revoked') {
            sendAuthAndClose(client, 'revoked');
            return;
          }
          if (check && typeof check === 'object') {
            const changed =
              check.type !== client.user.type ||
              check.hospitalId !== client.user.hospitalId ||
              check.hospitalRole !== client.user.hospitalRole ||
              check.supplierId !== client.user.supplierId ||
              check.supplierRole !== client.user.supplierRole ||
              check.adminRole !== client.user.adminRole ||
              check.emailVerified !== client.user.emailVerified;
            if (changed) {
              client.user = check;
              sendAuthAndClose(client, 'updated');
              return;
            }
          }
        } catch {
          // Transient DB error during heartbeat should not falsely revoke a valid session.
        }
      }
    }
    if (!writeComment(res, 'ping')) client.close();
  }, HEARTBEAT_MS + Math.floor(Math.random() * HEARTBEAT_JITTER_MS));
  client.heartbeat.unref?.();

  req.on('close', () => client.close());
  req.on('error', () => client.close());
  res.on('close', () => client.close());
  res.on('error', () => client.close());

  return client;
}

function closeAll() {
  for (const client of [...clients]) client.close();
}

function stats() {
  return {
    epoch,
    seq: nextSeq,
    bufferSize: buffer.length,
    totalConnections: clients.size,
    authenticatedUsers: authByUser.size,
    publicConnections: publicCount,
  };
}

function _resetForTest() {
  closeAll();
  buffer.length = 0;
  nextSeq = 0;
}

// ------------------------------------------------------------------ Convenience publishers

const catalogChanged = () => publish({
  public: true,
  publicPrefixes: ['/products', '/categories'],
  admins: true,
  adminRoles: ['super_admin', 'catalog_manager'],
  adminPrefixes: ['/admin/categories'],
});

const notifyUnreadChanged = (userIds) => publish({
  users: userIds,
  userPrefixes: ['/notifications'],
});

const productChanged = (supplierId, { includePublic = false, notifySupplier = false, notifyAdmins = false } = {}) => publish({
  public: includePublic,
  publicPrefixes: includePublic ? ['/products'] : [],
  suppliers: supplierId ? [supplierId] : [],
  supplierPrefixes: notifySupplier ? ['/supplier/products', '/summary', '/notifications'] : ['/supplier/products', '/summary'],
  admins: true,
  adminRoles: ['super_admin', 'catalog_manager'],
  adminPrefixes: notifyAdmins ? ['/admin/products', '/admin/stats', '/admin/categories', '/notifications'] : ['/admin/products', '/admin/stats', '/admin/categories'],
});

const supplierVerificationChanged = (supplierId, { includePublic = false, notifySupplier = false, notifyAdmins = false } = {}) => publish({
  public: includePublic,
  publicPrefixes: includePublic ? ['/products'] : [],
  allAuthenticated: includePublic,
  allPrefixes: includePublic ? ['/cart', '/orders', '/rfqs', '/negotiations', '/warranties', '/service-requests', '/favorites'] : [],
  suppliers: supplierId ? [supplierId] : [],
  supplierPrefixes: notifySupplier ? ['/suppliers/me', '/suppliers/me/checklist', '/summary', '/notifications'] : ['/suppliers/me', '/suppliers/me/checklist', '/summary'],
  admins: true,
  adminRoles: ['super_admin', 'verifier', 'support'],
  adminPrefixes: notifyAdmins ? ['/admin/suppliers', '/admin/stats', '/admin/lookup/suppliers', '/notifications'] : ['/admin/suppliers', '/admin/stats', '/admin/lookup/suppliers'],
});

const hospitalVerificationChanged = (hospitalId, { notifyHospital = false, notifyAdmins = false } = {}) => publish({
  hospitals: hospitalId ? [hospitalId] : [],
  hospitalPrefixes: notifyHospital ? ['/hospitals/me', '/summary', '/notifications'] : ['/hospitals/me', '/summary'],
  admins: true,
  adminRoles: ['super_admin', 'verifier', 'support'],
  adminPrefixes: notifyAdmins ? ['/admin/hospitals', '/admin/stats', '/admin/lookup/hospitals', '/notifications'] : ['/admin/hospitals', '/admin/stats', '/admin/lookup/hospitals'],
});

const rfqChanged = ({ hospitalId = null, supplierIds = [], includeAdmin = false } = {}) => publish({
  hospitals: hospitalId ? [hospitalId] : [],
  hospitalPrefixes: ['/rfqs', '/summary', '/notifications'],
  suppliers: supplierIds,
  supplierPrefixes: ['/supplier/rfqs', '/summary', '/notifications'],
  admins: includeAdmin,
  adminRoles: ['super_admin', 'support'],
  adminPrefixes: ['/admin/manual-requests', '/admin/stats', '/notifications'],
});

const negotiationChanged = ({ hospitalId = null, supplierId = null } = {}) => publish({
  hospitals: hospitalId ? [hospitalId] : [],
  hospitalPrefixes: ['/negotiations', '/cart', '/summary', '/notifications'],
  suppliers: supplierId ? [supplierId] : [],
  supplierPrefixes: ['/negotiations', '/summary', '/notifications'],
});

const transportChanged = ({ hospitalId, supplierId }) => publish({
  hospitals: [hospitalId],
  hospitalPrefixes: ['/transport', '/notifications'],
  suppliers: [supplierId],
  supplierPrefixes: ['/transport', '/notifications'],
});

const orderChanged = ({ hospitalId = null, supplierId = null, includeReports = false, includeWarranties = false } = {}) => {
  const shared = ['/orders', '/summary', '/notifications'];
  if (includeReports) shared.push('/reports/summary');
  if (includeWarranties) shared.push('/warranties');
  const adminPrefixes = ['/orders', '/admin/stats', '/admin/payouts', '/admin/disputes', '/notifications'];
  if (includeReports) adminPrefixes.push('/reports/summary', '/admin/analytics', '/admin/suppliers/performance');
  if (includeWarranties) adminPrefixes.push('/warranties');
  return publish({
    hospitals: hospitalId ? [hospitalId] : [],
    hospitalPrefixes: shared,
    suppliers: supplierId ? [supplierId] : [],
    supplierPrefixes: shared,
    admins: true,
    adminPrefixes,
  });
};

const manualRequestChanged = ({ hospitalId = null } = {}) => publish({
  hospitals: hospitalId ? [hospitalId] : [],
  hospitalPrefixes: ['/rfqs', '/summary', '/notifications'],
  admins: true,
  adminRoles: ['super_admin', 'support'],
  adminPrefixes: ['/admin/manual-requests', '/admin/stats', '/notifications'],
});

const serviceChanged = ({ hospitalId = null, supplierId = null } = {}) => publish({
  hospitals: hospitalId ? [hospitalId] : [],
  hospitalPrefixes: ['/service-requests', '/warranties', '/summary', '/notifications'],
  suppliers: supplierId ? [supplierId] : [],
  supplierPrefixes: ['/service-requests', '/warranties', '/summary', '/notifications'],
  admins: true,
  adminPrefixes: ['/service-requests', '/warranties'],
});

const adminUsersChanged = () => publish({
  admins: true,
  adminRoles: ['super_admin'],
  adminPrefixes: ['/admin/users'],
});

const teamChanged = (hospitalId) => publish({
  hospitals: hospitalId ? [hospitalId] : [],
  hospitalPrefixes: ['/team'],
});

const settingsChanged = () => publish({
  public: true,
  publicPrefixes: ['/products'],
  admins: true,
  adminRoles: ['super_admin'],
  adminPrefixes: ['/admin/settings'],
});

const cartChanged = (userId) => publish({
  users: userId ? [userId] : [],
  userPrefixes: ['/cart', '/summary'],
});

module.exports = {
  epoch,
  publish,
  notifyAuthChanged,
  attachClient,
  closeAll,
  stats,
  prefixesForClient,
  parseCursor,
  _resetForTest,
  catalogChanged,
  notifyUnreadChanged,
  productChanged,
  supplierVerificationChanged,
  hospitalVerificationChanged,
  rfqChanged,
  negotiationChanged,
  transportChanged,
  orderChanged,
  manualRequestChanged,
  serviceChanged,
  adminUsersChanged,
  teamChanged,
  settingsChanged,
  cartChanged,
};

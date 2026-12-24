'use strict';

// Admin user management. Super admin only.
const crypto = require('crypto');
const express = require('express');
const { hashPassword } = require('../services/password');
const { pool, withTransaction } = require('../db');
const { z, str, userSchema } = require('../utils/validation');
const { ApiError, asyncHandler } = require('../utils/errors');
const { parsePagination, pageMeta } = require('../utils/pagination');
const { audit } = require('../utils/audit');
const { authenticate, requireType, requireAdminRole } = require('../middleware/auth');
const { sendResetLink } = require('../services/passwordReset');
const { sendMail } = require('../services/mailer');
const realtime = require('../services/realtime');

const router = express.Router();
router.use(authenticate, requireType('admin'), requireAdminRole());

const ADMIN_ROLES = ['super_admin', 'verifier', 'catalog_manager', 'support'];
const TYPES = ['hospital_user', 'supplier_user', 'admin'];
const STATUSES = ['active', 'suspended', 'invited'];

const idParam = (req) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ApiError(400, 'Invalid id');
  return id;
};

async function getUser(conn, id) {
  const [[u]] = await conn.query(`SELECT id, full_name, email, user_type, admin_role, status FROM users WHERE id = ? FOR UPDATE`, [id]);
  if (!u) throw new ApiError(404, 'User not found');
  return u;
}

async function lockAdminChange(conn, actorId, targetId) {
  // Both routes reject self changes. Holding the active actor's row through commit
  // guarantees a surviving super admin, even if another request targets the actor.
  // Acquire both primary-key locks in the same order, including for reciprocal changes.
  const first = await getUser(conn, Math.min(actorId, targetId));
  const second = await getUser(conn, Math.max(actorId, targetId));
  const [actor, target] = actorId < targetId ? [first, second] : [second, first];
  if (actor.status !== 'active' || actor.user_type !== 'admin' || actor.admin_role !== 'super_admin') {
    throw new ApiError(403, 'Your admin role cannot do this');
  }
  return target;
}

// GET /api/admin/users?type=&status=&q=
router.get('/', asyncHandler(async (req, res) => {
  const { type, status } = req.query;
  const { page, limit, offset } = parsePagination(req.query);
  const q = String(req.query.q || '').trim().slice(0, 100);
  if (type && !TYPES.includes(type)) throw new ApiError(400, 'Invalid type');
  if (status && !STATUSES.includes(status)) throw new ApiError(400, 'Invalid status');

  const where = []; const args = [];
  if (type) { where.push('u.user_type = ?'); args.push(type); }
  if (status) { where.push('u.status = ?'); args.push(status); }
  if (q) {
    where.push('(u.full_name LIKE ? OR u.email LIKE ? OR u.mobile LIKE ? OR h.hospital_name LIKE ? OR s.company_name LIKE ?)');
    const like = `%${q}%`; args.push(like, like, like, like, like);
  }
  const from = `FROM users u
       LEFT JOIN hospital_users hu ON hu.user_id = u.id
       LEFT JOIN hospitals h ON h.id = hu.hospital_id
       LEFT JOIN supplier_users su ON su.user_id = u.id
       LEFT JOIN suppliers s ON s.id = su.supplier_id`;
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${from} ${clause}`, args);
  const [users] = await pool.query(
    `SELECT u.id, u.full_name, u.email, u.mobile, u.user_type, u.admin_role, u.status,
            (u.email_verified_at IS NOT NULL) AS email_verified, u.last_login_at, u.created_at,
            COALESCE(h.hospital_name, s.company_name) AS organisation, COALESCE(hu.role, su.role) AS org_role
       ${from}
      ${clause}
      ORDER BY u.created_at DESC, u.id DESC
      LIMIT ? OFFSET ?`, [...args, limit, offset]);
  const [[c]] = await pool.query(
    `SELECT COUNT(*) AS everyone, SUM(user_type = 'hospital_user') AS hospitals, SUM(user_type = 'supplier_user') AS suppliers,
            SUM(user_type = 'admin') AS admins, SUM(status = 'suspended') AS suspended FROM users`);
  const counts = Object.fromEntries(Object.entries(c).map(([k, v]) => [k, Number(v) || 0]));
  res.json({ users: users.map((u) => ({ ...u, email_verified: Boolean(u.email_verified) })), counts, ...pageMeta(total, page, limit) });
}));

// POST /api/admin/users  { full_name, email, mobile, admin_role }  -> a new admin who sets their own password
const createSchema = z.object({
  full_name: userSchema.shape.full_name,
  email: userSchema.shape.email,
  mobile: userSchema.shape.mobile,
  admin_role: z.enum(ADMIN_ROLES),
});
router.post('/', asyncHandler(async (req, res) => {
  const d = createSchema.parse(req.body);
  // Nobody knows this password; the person chooses theirs from the emailed link.
  const hash = await hashPassword(crypto.randomBytes(24).toString('hex'));
  const user = await withTransaction(async (conn) => {
    const [r] = await conn.query(
      `INSERT INTO users (full_name, email, mobile, password_hash, user_type, admin_role, email_verified_at)
       VALUES (?, ?, ?, ?, 'admin', ?, NOW())`, [d.full_name, d.email, d.mobile, hash, d.admin_role]);
    await audit(conn, { actorId: req.user.id, action: 'admin_user.created', entityType: 'user', entityId: r.insertId, newValues: { email: d.email, admin_role: d.admin_role }, ip: req.ip });
    return { id: r.insertId, email: d.email, full_name: d.full_name };
  });
  const out = await sendResetLink(pool, user, {
    ip: req.ip, subject: 'Your Hospi Bazaar admin account',
    intro: `${req.user.fullName} created an admin account for you (role: ${d.admin_role.replace(/_/g, ' ')}). Use this link to choose your password.`,
  });
  realtime.adminUsersChanged();
  res.status(201).json({ id: user.id, emailed: out.emailed });
}));

// POST /api/admin/users/:id/suspend  { reason }
router.post('/:id/suspend', asyncHandler(async (req, res) => {
  const id = idParam(req);
  const { reason } = z.object({ reason: str(500) }).parse(req.body);
  if (id === req.user.id) throw new ApiError(409, 'You cannot suspend your own account');
  const target = await withTransaction(async (conn) => {
    const u = await lockAdminChange(conn, req.user.id, id);
    if (u.status === 'suspended') throw new ApiError(409, 'This account is already suspended');
    await conn.query(`UPDATE users SET status = 'suspended' WHERE id = ?`, [id]);
    await audit(conn, { actorId: req.user.id, action: 'admin_user.suspended', entityType: 'user', entityId: id, oldValues: { status: u.status }, newValues: { status: 'suspended', reason }, ip: req.ip });
    return u;
  });
  // Signed-in sessions stop working at once: every request re-checks the account status.
  realtime.notifyAuthChanged(id, 'revoked');
  realtime.adminUsersChanged();
  try {
    await sendMail({ to: target.email, subject: 'Your Hospi Bazaar account is suspended', text: `Hello ${target.full_name},\n\nYour account has been suspended.\nReason: ${reason}\n\nIf you think this is a mistake, reply to this email or contact support.` });
  } catch (e) { console.error('Suspension email failed:', e.message); }
  res.json({ ok: true });
}));

// POST /api/admin/users/:id/activate
router.post('/:id/activate', asyncHandler(async (req, res) => {
  const id = idParam(req);
  const target = await withTransaction(async (conn) => {
    const u = await getUser(conn, id);
    if (u.status !== 'suspended') throw new ApiError(409, 'Only suspended accounts can be reactivated');
    await conn.query(`UPDATE users SET status = 'active' WHERE id = ?`, [id]);
    await audit(conn, { actorId: req.user.id, action: 'admin_user.activated', entityType: 'user', entityId: id, oldValues: { status: 'suspended' }, newValues: { status: 'active' }, ip: req.ip });
    return u;
  });
  realtime.adminUsersChanged();
  try {
    await sendMail({ to: target.email, subject: 'Your Hospi Bazaar account is active again', text: `Hello ${target.full_name},\n\nYour account is active again. You can sign in as before.` });
  } catch (e) { console.error('Reactivation email failed:', e.message); }
  res.json({ ok: true });
}));

// POST /api/admin/users/:id/send-reset  -> emails the person a link to choose a new password
router.post('/:id/send-reset', asyncHandler(async (req, res) => {
  const id = idParam(req);
  if (id === req.user.id) throw new ApiError(409, 'Use Account to change your own password');
  const u = await getUser(pool, id);
  if (u.status !== 'active') throw new ApiError(409, 'Only active accounts can get a reset link');
  const out = await sendResetLink(pool, u, { ip: req.ip, intro: 'Our team sent you a link to choose a new password.' });
  const conn = await pool.getConnection();
  try { await audit(conn, { actorId: req.user.id, action: 'admin_user.reset_sent', entityType: 'user', entityId: id, ip: req.ip }); } finally { conn.release(); }
  res.json({ ok: true, emailed: out.emailed });
}));

// PATCH /api/admin/users/:id/role  { admin_role }  (admin accounts only)
router.patch('/:id/role', asyncHandler(async (req, res) => {
  const id = idParam(req);
  const { admin_role: role } = z.object({ admin_role: z.enum(ADMIN_ROLES) }).parse(req.body);
  if (id === req.user.id) throw new ApiError(409, 'You cannot change your own role');
  await withTransaction(async (conn) => {
    const u = await lockAdminChange(conn, req.user.id, id);
    if (u.user_type !== 'admin') throw new ApiError(409, 'Only admin accounts have an admin role');
    if (u.admin_role === role) return;
    await conn.query(`UPDATE users SET admin_role = ? WHERE id = ?`, [role, id]);
    await audit(conn, { actorId: req.user.id, action: 'admin_user.role_changed', entityType: 'user', entityId: id, oldValues: { admin_role: u.admin_role }, newValues: { admin_role: role }, ip: req.ip });
  });
  realtime.notifyAuthChanged(id, 'updated');
  realtime.adminUsersChanged();
  res.json({ ok: true });
}));

module.exports = router;

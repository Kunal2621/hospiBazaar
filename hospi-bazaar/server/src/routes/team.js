'use strict';

// A hospital's own team. Only the hospital admin manages it.
const crypto = require('crypto');
const express = require('express');
const { hashPassword } = require('../services/password');
const { pool, withTransaction } = require('../db');
const { z, userSchema } = require('../utils/validation');
const { ApiError, asyncHandler } = require('../utils/errors');
const { audit } = require('../utils/audit');
const { authenticate, requireHospitalRole } = require('../middleware/auth');
const { idParam } = require('../middleware/guards');
const { sendResetLink } = require('../services/passwordReset');
const { sendMail } = require('../services/mailer');
const realtime = require('../services/realtime');

const router = express.Router();
router.use(authenticate, requireHospitalRole('hospital_admin'));

const ROLES = ['hospital_admin', 'purchase_manager', 'purchase_executive', 'doctor', 'biomedical_engineer'];
const MAX_MEMBERS = 25;
const INVITE_MINUTES = 3 * 24 * 60;
const roleText = (r) => r.replace(/_/g, ' ');

async function lockTeam(conn, hospitalId) {
  await conn.query('SELECT id FROM hospitals WHERE id = ? FOR UPDATE', [hospitalId]);
}

async function requireTeamSeat(conn, hospitalId) {
  const [[{ count }]] = await conn.query(
    "SELECT COUNT(*) AS count FROM hospital_users WHERE hospital_id = ? AND status <> 'suspended'",
    [hospitalId]
  );
  if (count >= MAX_MEMBERS) throw new ApiError(409, `A team can have up to ${MAX_MEMBERS} people`);
}

async function member(conn, req, lock = true) {
  const userId = idParam(req, 'userId');
  const [[m]] = await conn.query(
    `SELECT hu.user_id, hu.role, hu.status AS member_status, u.full_name, u.email, u.status AS user_status, u.email_verified_at
       FROM hospital_users hu JOIN users u ON u.id = hu.user_id
      WHERE hu.hospital_id = ? AND hu.user_id = ? ${lock ? 'FOR UPDATE' : ''}`, [req.user.hospitalId, userId]);
  if (!m) throw new ApiError(404, 'Team member not found');
  return m;
}

const hospitalName = async (conn, id) => (await conn.query('SELECT hospital_name FROM hospitals WHERE id = ?', [id]))[0][0].hospital_name;

async function sendInvite(req, who, role) {
  const name = await hospitalName(pool, req.user.hospitalId);
  return sendResetLink(pool, { id: who.id, email: who.email, full_name: who.full_name }, {
    ip: req.ip, minutes: INVITE_MINUTES, subject: `${name} invited you to Hospi Bazaar`,
    intro: `${req.user.fullName} added you to the ${name} team on Hospi Bazaar as ${roleText(role)}. Use this link to choose your password and sign in.`,
  });
}

// GET /api/team
router.get('/', asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT u.id, u.full_name, u.email, u.mobile, hu.role, hu.status AS member_status, u.status AS user_status,
            (u.email_verified_at IS NOT NULL) AS email_verified, u.last_login_at, hu.created_at
       FROM hospital_users hu JOIN users u ON u.id = hu.user_id
      WHERE hu.hospital_id = ?
      ORDER BY FIELD(hu.status, 'active', 'invited', 'suspended'), hu.created_at, u.id`, [req.user.hospitalId]);
  res.json({
    members: rows.map((r) => ({
      id: r.id, full_name: r.full_name, email: r.email, mobile: r.mobile, role: r.role, last_login_at: r.last_login_at, joined_at: r.created_at,
      // 'suspended' also covers a member whom the platform team has suspended
      status: r.member_status === 'active' && r.user_status === 'suspended' ? 'suspended' : r.member_status,
      email_verified: Boolean(r.email_verified), is_me: r.id === req.user.id,
    })),
    limit: MAX_MEMBERS,
  });
}));

// POST /api/team/invite
const inviteSchema = z.object({ full_name: userSchema.shape.full_name, email: userSchema.shape.email, mobile: userSchema.shape.mobile, role: z.enum(ROLES) });
router.post('/invite', asyncHandler(async (req, res) => {
  const d = inviteSchema.parse(req.body);
  const hash = await hashPassword(crypto.randomBytes(24).toString('hex')); // unknown to everyone; they choose their own
  const who = await withTransaction(async (conn) => {
    await lockTeam(conn, req.user.hospitalId);
    await requireTeamSeat(conn, req.user.hospitalId);
    const [[dup]] = await conn.query('SELECT id FROM users WHERE email = ?', [d.email]);
    if (dup) throw new ApiError(409, 'Someone with this email already has an account');
    const [r] = await conn.query(
      `INSERT INTO users (full_name, email, mobile, password_hash, user_type, status) VALUES (?, ?, ?, ?, 'hospital_user', 'invited')`,
      [d.full_name, d.email, d.mobile, hash]);
    await conn.query(
      `INSERT INTO hospital_users (hospital_id, user_id, full_name, mobile, email, role, status) VALUES (?, ?, ?, ?, ?, ?, 'invited')`,
      [req.user.hospitalId, r.insertId, d.full_name, d.mobile, d.email, d.role]);
    await audit(conn, { actorId: req.user.id, action: 'team.invited', entityType: 'user', entityId: r.insertId, newValues: { email: d.email, role: d.role, hospital_id: req.user.hospitalId }, ip: req.ip });
    return { id: r.insertId, email: d.email, full_name: d.full_name };
  });
  const out = await sendInvite(req, who, d.role);
  realtime.teamChanged(req.user.hospitalId);
  res.status(201).json({ id: who.id, emailed: out.emailed });
}));

// POST /api/team/:userId/resend  (a fresh invitation link)
router.post('/:userId/resend', asyncHandler(async (req, res) => {
  const m = await member(pool, req, false);
  if (m.member_status !== 'invited') throw new ApiError(409, 'This person has already joined');
  const out = await sendInvite(req, { id: m.user_id, email: m.email, full_name: m.full_name }, m.role);
  res.json({ ok: true, emailed: out.emailed });
}));

// PATCH /api/team/:userId/role
router.patch('/:userId/role', asyncHandler(async (req, res) => {
  const { role } = z.object({ role: z.enum(ROLES) }).parse(req.body);
  if (idParam(req, 'userId') === req.user.id) throw new ApiError(409, 'You cannot change your own role');
  await withTransaction(async (conn) => {
    const m = await member(conn, req);
    if (m.role === role) return;
    await conn.query('UPDATE hospital_users SET role = ? WHERE hospital_id = ? AND user_id = ?', [role, req.user.hospitalId, m.user_id]);
    await audit(conn, { actorId: req.user.id, action: 'team.role_changed', entityType: 'user', entityId: m.user_id, oldValues: { role: m.role }, newValues: { role }, ip: req.ip });
  });
  realtime.notifyAuthChanged(idParam(req, 'userId'), 'updated');
  realtime.teamChanged(req.user.hospitalId);
  res.json({ ok: true });
}));

// POST /api/team/:userId/deactivate  (also cancels an invitation that was not used)
router.post('/:userId/deactivate', asyncHandler(async (req, res) => {
  if (idParam(req, 'userId') === req.user.id) throw new ApiError(409, 'You cannot remove yourself');
  const m = await withTransaction(async (conn) => {
    const m2 = await member(conn, req);
    if (m2.member_status === 'suspended') throw new ApiError(409, 'This person is already removed');
    await conn.query(`UPDATE hospital_users SET status = 'suspended' WHERE hospital_id = ? AND user_id = ?`, [req.user.hospitalId, m2.user_id]);
    await conn.query(`UPDATE users SET status = 'suspended' WHERE id = ?`, [m2.user_id]);
    await conn.query(`UPDATE password_resets SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL`, [m2.user_id]);
    await audit(conn, { actorId: req.user.id, action: 'team.deactivated', entityType: 'user', entityId: m2.user_id, ip: req.ip });
    return m2;
  });
  // Their sessions stop working at once: every request re-checks the account and the membership.
  realtime.notifyAuthChanged(m.user_id, 'revoked');
  realtime.teamChanged(req.user.hospitalId);
  if (m.member_status === 'active') {
    try { await sendMail({ to: m.email, subject: 'Your Hospi Bazaar access was removed', text: `Hello ${m.full_name},\n\nYour access to your hospital's team on Hospi Bazaar was removed by your hospital admin.` }); }
    catch (e) { console.error('Team removal email failed:', e.message); }
  }
  res.json({ ok: true });
}));

// POST /api/team/:userId/reactivate
router.post('/:userId/reactivate', asyncHandler(async (req, res) => {
  const m = await withTransaction(async (conn) => {
    await lockTeam(conn, req.user.hospitalId);
    const m2 = await member(conn, req);
    if (m2.member_status !== 'suspended') throw new ApiError(409, 'This person is not removed');
    await requireTeamSeat(conn, req.user.hospitalId);
    // Someone who never joined goes back to "invited" and gets a new link; everyone else is active again.
    const never = !m2.email_verified_at;
    await conn.query(`UPDATE hospital_users SET status = ? WHERE hospital_id = ? AND user_id = ?`, [never ? 'invited' : 'active', req.user.hospitalId, m2.user_id]);
    await conn.query(`UPDATE users SET status = ? WHERE id = ?`, [never ? 'invited' : 'active', m2.user_id]);
    await audit(conn, { actorId: req.user.id, action: 'team.reactivated', entityType: 'user', entityId: m2.user_id, ip: req.ip });
    return { ...m2, never };
  });
  let emailed = null;
  if (m.never) emailed = (await sendInvite(req, { id: m.user_id, email: m.email, full_name: m.full_name }, m.role)).emailed;
  realtime.teamChanged(req.user.hospitalId);
  res.json({ ok: true, emailed });
}));

module.exports = router;

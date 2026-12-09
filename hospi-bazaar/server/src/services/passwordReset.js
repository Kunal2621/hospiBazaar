'use strict';

// Creates a one-time password link and emails it. Used by "Forgot password", by admins
// (reset for a user, or inviting a new admin) and by hospital team invitations.
// Any older unused link stops working.
const crypto = require('crypto');
const config = require('../config');
const { sendMail } = require('./mailer');

const RESET_MINUTES = 60;
const hashToken = (t) => crypto.createHash('sha256').update(t).digest('hex');
const lifetime = (m) => (m >= 1440 ? `${Math.round(m / 1440)} days` : `${m} minutes`);

/**
 * user: { id, email, full_name }. intro: first paragraph of the email.
 * Returns { emailed } (false when SMTP is not set up; the link is then printed in the server console).
 */
async function sendResetLink(db, user, { ip = null, subject = 'Reset your Hospi Bazaar password', intro = 'Use this link to choose a new password.', minutes = RESET_MINUTES } = {}) {
  const token = crypto.randomBytes(32).toString('hex');
  await db.query(`UPDATE password_resets SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL`, [user.id]);
  await db.query(
    `INSERT INTO password_resets (user_id, token_hash, expires_at, requested_ip) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE), ?)`,
    [user.id, hashToken(token), minutes, ip]
  );
  const link = `${config.clientOrigin}/reset-password?token=${token}`;
  try {
    const out = await sendMail({
      to: user.email, subject,
      text: `Hello ${user.full_name},\n\n${intro}\n\nThe link works once and expires in ${lifetime(minutes)}:\n\n${link}\n\nIf you did not expect this, ignore this email. If the link has expired, use "Forgot password" on the sign-in page.`,
    });
    return { emailed: out.sent };
  } catch (e) {
    console.error('Password link email failed:', e.message);
    return { emailed: false };
  }
}

module.exports = { sendResetLink, hashToken, RESET_MINUTES };
#!/usr/bin/env node
// Sets a new password for an existing account, straight in the database. For your own computer and testing:
// whoever can run this already controls the database. It also marks the email as verified.
//   node scripts/set-password.js --email supplier@example.com --password "Demo@1234"
'use strict';

const bcrypt = require('bcryptjs');
const { pool } = require('../src/db');

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > -1 ? process.argv[i + 1] : undefined; };

(async () => {
  const email = (arg('email') || '').trim().toLowerCase();
  const password = arg('password') || '';
  if (!email || !password) { console.log('Usage: node scripts/set-password.js --email <email> --password "<new password>"'); process.exit(1); }
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    console.log('The password needs at least 8 characters, with a letter and a number.'); process.exit(1);
  }
  const [[u]] = await pool.query('SELECT id, full_name, user_type FROM users WHERE email = ?', [email]);
  if (!u) { console.log(`No account with the email ${email}. Try: node scripts/find-user.js <name>`); process.exit(1); }
  await pool.query(
    `UPDATE users SET password_hash = ?, password_changed_at = NOW(), email_verified_at = COALESCE(email_verified_at, NOW()) WHERE id = ?`,
    [await bcrypt.hash(password, 12), u.id]);
  console.log(`Password changed for ${u.full_name} (${u.user_type}, ${email}). Sign in with the new password.`);
  await pool.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
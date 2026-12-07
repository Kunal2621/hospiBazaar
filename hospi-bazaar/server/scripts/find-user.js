#!/usr/bin/env node
// Finds login emails by company, hospital, person or email text.
//   node scripts/find-user.js apex
'use strict';

const { pool } = require('../src/db');

(async () => {
  const term = process.argv.slice(2).join(' ').trim();
  if (!term) { console.log('Usage: node scripts/find-user.js <part of a name or email>'); process.exit(1); }
  const like = `%${term}%`;
  const [rows] = await pool.query(
    `SELECT u.id, u.full_name, u.email, u.email_verified_at, u.status, u.user_type,
            COALESCE(s.company_name, h.hospital_name, '') AS organisation
       FROM users u
       LEFT JOIN supplier_users su ON su.user_id = u.id LEFT JOIN suppliers s ON s.id = su.supplier_id
       LEFT JOIN hospital_users hu ON hu.user_id = u.id LEFT JOIN hospitals h ON h.id = hu.hospital_id
      WHERE u.email LIKE ? OR u.full_name LIKE ? OR s.company_name LIKE ? OR h.hospital_name LIKE ?
      ORDER BY u.id DESC LIMIT 20`, [like, like, like, like]);
  if (!rows.length) console.log(`No account found for "${term}".`);
  for (const r of rows) {
    console.log(`#${r.id}  ${r.user_type.padEnd(14)} ${r.email}`);
    console.log(`      ${r.full_name}${r.organisation ? ` · ${r.organisation}` : ''} · ${r.status} · email ${r.email_verified_at ? 'verified' : 'not verified'}`);
  }
  console.log('\nPasswords are stored scrambled and cannot be shown. Use "Forgot your password?" on the login page to set a new one.');
  await pool.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
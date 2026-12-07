'use strict';

const mysql = require('mysql2/promise');
const config = require('./config');

// Times must mean the same thing to the database and to Node. The database writes NOW() in its session
// time zone and Node reads DATETIME values in its own, so the session is pinned to Node's offset below.
// (Reading as UTC while the database wrote local time made every time show hours off.)
const offsetMinutes = -new Date().getTimezoneOffset();
const abs = Math.abs(offsetMinutes);
const SESSION_OFFSET = `${offsetMinutes < 0 ? '-' : '+'}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;

const pool = mysql.createPool({
  ...config.db,
  waitForConnections: true,
  connectionLimit: 10,
  decimalNumbers: true, // DECIMAL columns come back as numbers, not strings
  dateStrings: false,
  timezone: 'local',
});
pool.on('connection', (conn) => { conn.query(`SET time_zone = '${SESSION_OFFSET}'`); });

/** Run fn(conn) inside a transaction; commits on success, rolls back on any error. */
async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try { await conn.rollback(); } catch (_) { /* connection already gone */ }
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { pool, withTransaction };

'use strict';

const { ApiError } = require('../utils/errors');
const { toPaise } = require('./money');

/** Advance from the dispatch date in India, excluding weekends and configured bank holidays. */
function fiveWorkingDaysAfter(dispatch, holidays = []) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(dispatch);
  const get = (part) => Number(parts.find(({ type }) => type === part).value);
  const day = new Date(Date.UTC(get('year'), get('month') - 1, get('day')));
  const closed = new Set(holidays);
  let workingDays = 0;
  while (workingDays < 5) {
    day.setUTCDate(day.getUTCDate() + 1);
    const weekday = day.getUTCDay();
    if (weekday !== 0 && weekday !== 6 && !closed.has(day.toISOString().slice(0, 10))) workingDays++;
  }
  return day.toISOString().slice(0, 10);
}

async function createInstalments(conn, payoutId, netAmount) {
  const net = toPaise(netAmount);
  const first = Math.floor(net / 2);
  await conn.query(
    'INSERT INTO payout_instalments (payout_id, instalment_no, amount_paise) VALUES (?, 1, ?), (?, 2, ?)',
    [payoutId, first, payoutId, net - first]);
}

async function getInstalments(conn, payoutIds) {
  if (!payoutIds.length) return [];
  const [rows] = await conn.query(
    'SELECT * FROM payout_instalments WHERE payout_id IN (?) ORDER BY payout_id, instalment_no', [payoutIds]);
  return rows.map((row) => ({ ...row, amount: Number(row.amount_paise) / 100 }));
}

async function assertNoRefundHold(conn, orderId) {
  const [[hold]] = await conn.query(
    `SELECT
       EXISTS(SELECT 1 FROM order_disputes WHERE order_id = ? AND status = 'open')
       OR EXISTS(SELECT 1 FROM refunds r JOIN payments p ON p.id = r.payment_id
                 WHERE p.order_id = ? AND r.status IN ('requested','processed')) AS active`,
    [orderId, orderId]);
  if (hold.active) throw new ApiError(409, 'This order has an open claim or refund. Reconcile it before paying the supplier.');
}

module.exports = { assertNoRefundHold, createInstalments, fiveWorkingDaysAfter, getInstalments };

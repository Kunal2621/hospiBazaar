'use strict';

const { ApiError } = require('../utils/errors');
const { toPaise } = require('./money');

async function lockWallet(conn, supplierId) {
  // Acquire the exclusive lock directly when the wallet already exists.
  await conn.query(
    'INSERT INTO supplier_wallets (supplier_id) VALUES (?) ON DUPLICATE KEY UPDATE supplier_id = supplier_wallets.supplier_id',
    [supplierId]);
  const [[account]] = await conn.query('SELECT * FROM supplier_wallets WHERE supplier_id = ? FOR UPDATE', [supplierId]);
  return account;
}

function available(account) {
  return Math.max(0, Number(account.balance_paise) - Number(account.reserved_paise));
}

async function addEntry(conn, { supplierId, type, amount, key, orderId = null, actor = null, note = null }) {
  const [[existing]] = await conn.query('SELECT id FROM supplier_wallet_entries WHERE event_key = ?', [key]);
  if (existing) return false;
  await conn.query(
    'INSERT INTO supplier_wallet_entries (supplier_id, entry_type, amount_paise, event_key, order_id, actor_user_id, note) VALUES (?,?,?,?,?,?,?)',
    [supplierId, type, amount, key, orderId, actor, note]);
  await conn.query('UPDATE supplier_wallets SET balance_paise = balance_paise + ? WHERE supplier_id = ?', [amount, supplierId]);
  return true;
}

async function collectDebt(conn, supplierId, limit) {
  if (limit <= 0) return;
  const [penalties] = await conn.query(
    'SELECT * FROM supplier_penalties WHERE supplier_id = ? AND collected_paise < amount_paise ORDER BY created_at, order_id FOR UPDATE', [supplierId]);
  for (const penalty of penalties) {
    const applied = Math.min(limit, Number(penalty.amount_paise) - Number(penalty.collected_paise));
    await conn.query('UPDATE supplier_penalties SET collected_paise = collected_paise + ? WHERE order_id = ?', [applied, penalty.order_id]);
    limit -= applied;
    if (!limit) break;
  }
}

async function chargePenalty(conn, order, fee, actor) {
  const amount = toPaise(fee);
  if (amount <= 0) return null;
  const account = await lockWallet(conn, order.supplier_id);
  const posted = await addEntry(conn, {
    supplierId: order.supplier_id, type: 'cancellation_penalty', amount: -amount, key: `cancel-${order.id}`, orderId: order.id, actor,
  });
  if (!posted) return null;
  const collected = Math.min(amount, available(account));
  await conn.query('INSERT INTO supplier_penalties (order_id,supplier_id,amount_paise,collected_paise) VALUES (?,?,?,?)',
    [order.id, order.supplier_id, amount, collected]);
  return { amount, outstanding: amount - collected };
}

async function creditDispatch(conn, order, actor) {
  const [[payout]] = await conn.query('SELECT net_amount, status FROM supplier_payouts WHERE order_id = ? FOR UPDATE', [order.id]);
  if (!payout || payout.status !== 'held') throw new ApiError(409, 'This dispatch has no pending supplier earnings');
  await lockWallet(conn, order.supplier_id);
  const amount = toPaise(payout.net_amount);
  const posted = await addEntry(conn, { supplierId: order.supplier_id, type: 'dispatch_credit', amount,
    key: `dispatch-${order.id}`, orderId: order.id, actor });
  if (!posted) return;
  await collectDebt(conn, order.supplier_id, amount);
  await conn.query("UPDATE supplier_payouts SET status = 'released', eligible_at = NOW(), released_at = NOW() WHERE order_id = ?", [order.id]);
}

module.exports = { lockWallet, available, addEntry, collectDebt, chargePenalty, creditDispatch };

'use strict';

const express = require('express');
const { randomUUID } = require('node:crypto');
const { pool, withTransaction } = require('../db');
const { z, str, optionalStr } = require('../utils/validation');
const { toPaise } = require('../services/money');
const { ApiError, asyncHandler } = require('../utils/errors');
const { parsePagination, pageMeta } = require('../utils/pagination');
const { audit } = require('../utils/audit');
const { authenticate, requireAdminRole } = require('../middleware/auth');
const { supplierMember, verifiedSupplier, idParam } = require('../middleware/guards');
const notify = require('../services/notify');
const wallet = require('../services/wallet');
const { feeAmount } = require('../services/orderPolicy');
const cancellation = require('../services/cancellation');
const orders = require('../services/orders');
const payments = require('../services/payments');

const supplier = express.Router();
supplier.use(authenticate, supplierMember, verifiedSupplier);
const admin = express.Router();
admin.use(authenticate, requireAdminRole('support'));

supplier.get('/', asyncHandler(async (req, res) => {
  const id = req.user.supplierId;
  const [[account]] = await pool.query('SELECT balance_paise, reserved_paise FROM supplier_wallets WHERE supplier_id = ?', [id]);
  const [[pending]] = await pool.query(
    `SELECT COALESCE(SUM(p.net_amount), 0) AS amount FROM supplier_payouts p JOIN orders o ON o.id = p.order_id
      WHERE p.supplier_id = ? AND o.order_policy_version = 2 AND p.status = 'held'`, [id]);
  const [[debt]] = await pool.query(
    'SELECT COALESCE(SUM(amount_paise - collected_paise), 0) AS outstanding FROM supplier_penalties WHERE supplier_id = ?', [id]);
  const totals = account || { balance_paise: 0, reserved_paise: 0 };
  res.json({ ...totals, outstanding_paise: Number(debt.outstanding), withdrawable_paise: wallet.available(totals), pending_paise: Math.round(pending.amount * 100) });
}));

async function page(db, table, where, args, req, select = '*') {
  const { page, limit, offset } = parsePagination(req.query);
  const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total FROM ${table} ${where}`, args);
  const [rows] = await db.query(`SELECT ${select} FROM ${table} ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, [...args, limit, offset]);
  return { rows, ...pageMeta(total, page, limit) };
}

supplier.get('/entries', asyncHandler(async (req, res) => {
  const orderId = req.query.order_id ? z.coerce.number().int().positive().parse(req.query.order_id) : null;
  const args = orderId ? [req.user.supplierId, orderId] : [req.user.supplierId];
  res.json(await page(pool, 'supplier_wallet_entries', 'WHERE supplier_id = ?' + (orderId ? ' AND order_id = ?' : ''), args, req));
}));

supplier.get('/withdrawals', asyncHandler(async (req, res) => {
  res.json(await page(pool, 'supplier_withdrawals', 'WHERE supplier_id = ?', [req.user.supplierId], req));
}));

supplier.post('/withdrawals', asyncHandler(async (req, res) => {
  const d = z.object({ amount_paise: z.number().int().positive().max(1e12), request_key: z.string().uuid() }).parse(req.body);
  const supplierId = req.user.supplierId;
  const result = await withTransaction(async (conn) => {
    const account = await wallet.lockWallet(conn, supplierId);
    const [[existing]] = await conn.query('SELECT id, amount_paise, status FROM supplier_withdrawals WHERE supplier_id = ? AND request_key = ?', [supplierId, d.request_key]);
    if (existing) {
      if (Number(existing.amount_paise) !== d.amount_paise) throw new ApiError(409, 'Review the existing withdrawal request');
      return existing;
    }
    const [[bank]] = await conn.query('SELECT supplier_id FROM supplier_bank_accounts WHERE supplier_id = ?', [supplierId]);
    if (!bank) throw new ApiError(409, 'Add verified supplier bank details before requesting a withdrawal');
    if (d.amount_paise > wallet.available(account)) throw new ApiError(409, 'This amount exceeds your available wallet balance');
    const [saved] = await conn.query(
      'INSERT INTO supplier_withdrawals (supplier_id,requested_by,request_key,amount_paise) VALUES (?,?,?,?)',
      [supplierId, req.user.id, d.request_key, d.amount_paise]);
    await conn.query('UPDATE supplier_wallets SET reserved_paise = reserved_paise + ? WHERE supplier_id = ?', [d.amount_paise, supplierId]);
    await notify.toAdmins(conn, { event: 'supplier_withdrawal_requested', title: 'Supplier withdrawal awaiting review',
      entityType: 'supplier', entityId: supplierId }, ['super_admin', 'support']);
    await audit(conn, { actorId: req.user.id, action: 'wallet.withdrawal_requested', entityType: 'supplier', entityId: supplierId,
      newValues: { withdrawal_id: saved.insertId, amount_paise: d.amount_paise } });
    return { id: saved.insertId, amount_paise: d.amount_paise, status: 'requested' };
  });
  res.status(201).json(result);
}));

admin.get('/withdrawals', asyncHandler(async (req, res) => {
  const status = req.query.status ? z.enum(['requested','approved','paid','rejected','uncertain']).parse(req.query.status) : null;
  res.json(await page(pool, 'supplier_withdrawals w JOIN suppliers s ON s.id = w.supplier_id',
    status ? 'WHERE w.status = ?' : '', status ? [status] : [], req, 'w.id AS id,w.supplier_id,w.amount_paise,w.status,w.bank_reference,w.note,w.created_at,s.company_name'));
}));

admin.get('/withdrawals/:id/bank-details', asyncHandler(async (req, res) => {
  const [[row]] = await pool.query(
    `SELECT w.status, sw.balance_paise, sw.reserved_paise, b.account_holder_name, b.account_number, b.ifsc
       FROM supplier_withdrawals w JOIN supplier_wallets sw ON sw.supplier_id = w.supplier_id
       LEFT JOIN supplier_bank_accounts b ON b.supplier_id = w.supplier_id AND b.is_primary = 1
      WHERE w.id = ?`, [idParam(req)]);
  if (!row) throw new ApiError(404, 'Withdrawal not found');
  if (row.status !== 'approved' || Number(row.balance_paise) < Number(row.reserved_paise) || !row.account_number) {
    throw new ApiError(409, 'This request is not ready for transfer. Confirm the balance and bank account.');
  }
  res.set('Cache-Control', 'no-store').json({ account_holder_name: row.account_holder_name, account_number: row.account_number, ifsc: row.ifsc });
}));

admin.post('/withdrawals/:id', asyncHandler(async (req, res) => {
  const d = z.object({ action: z.enum(['approve','record_paid','reject','mark_uncertain']), bank_reference: optionalStr(100), note: optionalStr(500) }).parse(req.body);
  const id = idParam(req);
  const result = await withTransaction(async (conn) => {
    const [[ref]] = await conn.query('SELECT supplier_id FROM supplier_withdrawals WHERE id = ?', [id]);
    if (!ref) throw new ApiError(404, 'Withdrawal not found');
    const account = await wallet.lockWallet(conn, ref.supplier_id);
    const [[w]] = await conn.query('SELECT * FROM supplier_withdrawals WHERE id = ? FOR UPDATE', [id]);
    const amount = Number(w.amount_paise);
    let status;
    if (d.action === 'approve') {
      if (w.status !== 'requested') throw new ApiError(409, 'Only a requested withdrawal can be approved');
      if (Number(account.balance_paise) < Number(account.reserved_paise)) {
        throw new ApiError(409, 'Cancel or reduce outstanding requests before transferring. The supplier balance has changed.');
      }
      status = 'approved';
    } else if (d.action === 'record_paid') {
      if (w.status === 'paid' && w.bank_reference === d.bank_reference) return { id, status: 'paid' };
      if (!['approved', 'uncertain'].includes(w.status) || !d.bank_reference) throw new ApiError(409, 'Verify the transfer and enter its bank reference');
      status = 'paid';
    } else if (d.action === 'mark_uncertain') {
      if (w.status !== 'approved' || !d.note) throw new ApiError(409, 'Enter the reason the approved transfer needs reconciliation');
      status = 'uncertain';
    } else {
      if (!['requested', 'approved', 'uncertain'].includes(w.status) || !d.note) throw new ApiError(409, 'Confirm no funds were transferred and enter a reason');
      status = 'rejected';
    }
    if (status === 'paid') {
      await wallet.addEntry(conn, { supplierId: w.supplier_id, type: 'withdrawal', amount: -amount,
        key: `withdrawal-${id}`, actor: req.user.id, note: d.bank_reference });
    }
    if (status === 'paid' || status === 'rejected') {
      await conn.query('UPDATE supplier_wallets SET reserved_paise = reserved_paise - ? WHERE supplier_id = ?', [amount, w.supplier_id]);
      if (status === 'rejected') await wallet.collectDebt(conn, w.supplier_id, amount);
    }
    await conn.query('UPDATE supplier_withdrawals SET status = ?, bank_reference = ?, reviewed_by = ?, note = ? WHERE id = ?',
      [status, status === 'paid' ? d.bank_reference : null, req.user.id, d.note ?? null, id]);
    await audit(conn, { actorId: req.user.id, action: `wallet.withdrawal_${status}`, entityType: 'supplier', entityId: w.supplier_id,
      newValues: { withdrawal_id: id, amount_paise: amount } });
    await notify.toSupplier(conn, w.supplier_id, { event: 'supplier_withdrawal_updated', title: `Withdrawal ${status}`,
      body: d.note, entityType: 'supplier', entityId: w.supplier_id });
    return { id, status };
  });
  res.json(result);
}));

admin.get('/debts', asyncHandler(async (_req, res) => {
  const [rows] = await pool.query(
    `SELECT w.supplier_id, s.company_name, w.balance_paise, SUM(p.amount_paise) AS assessed_paise,
       SUM(p.collected_paise) AS collected_paise, SUM(p.amount_paise - p.collected_paise) AS outstanding_paise,
       MIN(CASE WHEN p.amount_paise > p.collected_paise THEN p.created_at END) AS oldest_outstanding
       FROM supplier_wallets w JOIN suppliers s ON s.id = w.supplier_id JOIN supplier_penalties p ON p.supplier_id = w.supplier_id
      GROUP BY w.supplier_id,s.company_name,w.balance_paise ORDER BY oldest_outstanding IS NULL, oldest_outstanding`);
  res.json({ rows });
}));

admin.post('/debts/:id/repayment', asyncHandler(async (req, res) => {
  const d = z.object({ amount_paise: z.number().int().positive().max(1e12), reference: str(64) }).parse(req.body);
  const supplierId = idParam(req);
  await withTransaction(async (conn) => {
    await wallet.lockWallet(conn, supplierId);
    const [[debt]] = await conn.query(
      'SELECT COALESCE(SUM(amount_paise - collected_paise),0) AS total FROM supplier_penalties WHERE supplier_id = ?', [supplierId]);
    if (d.amount_paise > Number(debt.total)) throw new ApiError(409, 'Repayment exceeds the outstanding balance');
    const posted = await wallet.addEntry(conn, { supplierId, type: 'repayment', amount: d.amount_paise,
      key: `repayment-${d.reference}`, actor: req.user.id, note: d.reference });
    if (!posted) throw new ApiError(409, 'This repayment reference was already recorded');
    await wallet.collectDebt(conn, supplierId, d.amount_paise);
    await audit(conn, { actorId: req.user.id, action: 'wallet.repayment', entityType: 'supplier', entityId: supplierId,
      newValues: { amount_paise: d.amount_paise, reference: d.reference } });
  });
  res.json({ recorded: true });
}));

admin.get('/overdue-orders', asyncHandler(async (req, res) => {
  res.json(await page(pool, 'overdue_order_reviews r JOIN orders o ON o.id = r.order_id JOIN suppliers s ON s.id = o.supplier_id JOIN hospitals h ON h.id = o.hospital_id',
    "WHERE r.status = 'open' AND o.status = 'paid'", [], req,
    'o.id AS id,o.order_number,o.dispatch_due_at,o.total_amount,o.freight_charge,r.note,s.company_name,h.hospital_name'));
}));

admin.post('/overdue-orders/:id', asyncHandler(async (req, res) => {
  const d = z.object({ action: z.enum(['record_contact','cancel']), supplier_at_fault: z.boolean().optional(), note: str(500) }).parse(req.body);
  const id = idParam(req);
  await withTransaction(async (conn) => {
    const [[o]] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [id]);
    const [[review]] = await conn.query('SELECT * FROM overdue_order_reviews WHERE order_id = ? FOR UPDATE', [id]);
    if (!o || o.status !== 'paid' || review?.status !== 'open') throw new ApiError(409, 'The review is no longer open');
    if (d.action === 'cancel') {
      if (d.supplier_at_fault === undefined) throw new ApiError(400, 'Record whether the supplier is at fault');
      await cancellation.cancel(conn, o, { actor: req.user.id, side: 'admin', reason: d.note, fee: d.supplier_at_fault ? feeAmount(o) : 0 });
    } else {
      await conn.query('UPDATE overdue_order_reviews SET note = ?, reviewed_by = ? WHERE order_id = ?', [d.note, req.user.id, id]);
      await audit(conn, { actorId: req.user.id, action: 'order.overdue_contacted', entityType: 'order', entityId: id, newValues: { note: d.note } });
    }
  });
  res.json({ ok: true });
}));

admin.get('/cancellation-refunds', asyncHandler(async (req, res) => {
  res.json(await page(pool, 'refunds r JOIN orders o ON o.id = r.cancellation_order_id',
    'WHERE r.cancellation_order_id IS NOT NULL', [], req,
    'r.id AS id,r.payment_id,r.amount,r.status,r.refund_channel,r.gateway_status,r.cancellation_submission,r.processed_at,o.id AS order_id,o.order_number'));
}));

admin.post('/cancellation-refunds/:id', asyncHandler(async (req, res) => {
  const d = z.object({ action: z.enum(['reconcile','record_offline','retry_failed']), reference: optionalStr(100) }).parse(req.body);
  const [[task]] = await pool.query(
    `SELECT r.*, p.razorpay_payment_id FROM refunds r JOIN payments p ON p.id = r.payment_id WHERE r.id = ? AND r.cancellation_order_id IS NOT NULL`, [idParam(req)]);
  if (!task) throw new ApiError(404, 'Cancellation refund not found');
  if (d.action === 'reconcile') {
    if (task.refund_channel !== 'razorpay' || task.cancellation_submission !== 'attempted') throw new ApiError(409, 'No submitted gateway refund to reconcile');
    let result;
    if (task.razorpay_refund_id) result = await payments.fetchRefund(task.razorpay_refund_id);
    else {
      const list = await payments.fetchPaymentRefunds(task.razorpay_payment_id);
      result = list.items.find((r) => r.receipt === task.idempotency_key);
    }
    if (!result?.id) throw new ApiError(409, 'The provider has not confirmed a matching refund');
    await cancellation.saveProviderOutcome(task, result);
  } else if (d.action === 'retry_failed') {
    if (task.refund_channel !== 'razorpay' || task.status !== 'failed' || task.gateway_status !== 'failed') {
      throw new ApiError(409, 'Only a confirmed failed refund can be submitted again');
    }
    if (task.razorpay_refund_id) {
      const previous = await payments.fetchRefund(task.razorpay_refund_id);
      if (previous?.status !== 'failed') throw new ApiError(409, 'The provider has not confirmed this refund failed');
    } else {
      const history = await payments.fetchPaymentRefunds(task.razorpay_payment_id);
      if (!history?.items || history.items.some((refund) => refund.receipt === task.idempotency_key && refund.status !== 'failed')) {
        throw new ApiError(409, 'Reconcile the previous refund with the provider first');
      }
    }
    await withTransaction(async (conn) => {
      await conn.query('SELECT id FROM orders WHERE id = ? FOR UPDATE', [task.cancellation_order_id]);
      const [[p]] = await conn.query('SELECT * FROM payments WHERE id = ? FOR UPDATE', [task.payment_id]);
      const { rows, remaining } = await orders.refundBalance(conn, p);
      if (!rows.some((r) => r.id === task.id && r.status === 'failed') || rows.some((r) => r.status === 'requested') || remaining <= 0) {
        throw new ApiError(409, 'There is already a pending refund or the payment has been refunded');
      }
      const amount = Math.min(toPaise(task.amount), toPaise(remaining)) / 100;
      await conn.query(
        `INSERT INTO refunds (payment_id,cancellation_order_id,cancellation_submission,refund_channel,idempotency_key,amount,reason,status,requested_by)
         VALUES (?,?,'queued','razorpay',?,?,?,'requested',?)`,
        [p.id, task.cancellation_order_id, randomUUID(), amount, task.reason, req.user.id]);
      await audit(conn, { actorId: req.user.id, action: 'cancellation.refund_reviewed_retry', entityType: 'order', entityId: task.cancellation_order_id,
        newValues: { failed_refund_id: task.id, amount } });
    });
  } else {
    if (task.refund_channel !== 'offline' || !d.reference) throw new ApiError(400, 'Enter evidence of a completed offline refund');
    await withTransaction(async (conn) => {
      const [[current]] = await conn.query('SELECT status FROM refunds WHERE id = ? FOR UPDATE', [task.id]);
      if (current.status === 'processed') throw new ApiError(409, 'This refund is already recorded');
      await orders.applyRefundOutcome(conn, task.id, { status: 'processed', refundChannel: 'offline', payload: { bank_reference: d.reference } });
      await audit(conn, { actorId: req.user.id, action: 'cancellation.offline_refund_recorded', entityType: 'order', entityId: task.cancellation_order_id,
        newValues: { refund_id: task.id, reference: d.reference } });
    });
  }
  res.json({ ok: true });
}));

module.exports = { supplier, admin };

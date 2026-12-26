'use strict';

const router = require('express').Router();
const { pool, withTransaction } = require('../db');
const { z, str } = require('../utils/validation');
const { ApiError, asyncHandler } = require('../utils/errors');
const { parsePagination, pageMeta } = require('../utils/pagination');
const { authenticate } = require('../middleware/auth');
const { BUYER_ROLES, hospitalBuyer, guardSupplierBusiness, idParam } = require('../middleware/guards');
const { marketplaceEligibility } = require('./products');
const { currentQuote, destinationSchema, itemsSchema, parseJson } = require('../services/transport');
const { toPaise } = require('../services/money');
const notify = require('../services/notify');
const realtime = require('../services/realtime');
const { assertNoContact } = require('../utils/contactGuard');

function changed(thread) {
  realtime.transportChanged({ hospitalId: thread.hospital_id, supplierId: thread.supplier_id });
}

router.use(authenticate, guardSupplierBusiness);

function scope(user) {
  if (user.type === 'hospital_user' && user.hospitalId && BUYER_ROLES.includes(user.hospitalRole)) {
    return { column: 'hospital_id', id: user.hospitalId, supplier: false };
  }
  if (user.type === 'supplier_user' && user.supplierId) {
    return { column: 'supplier_id', id: user.supplierId, supplier: true };
  }
  throw new ApiError(403, 'Not allowed');
}

async function loadThread(conn, req, lock = false) {
  const party = scope(req.user);
  const [[thread]] = await conn.query(
    `SELECT * FROM transport_threads WHERE id = ? AND ${party.column} = ?${lock ? ' FOR UPDATE' : ''}`,
    [idParam(req), party.id]);
  if (!thread) throw new ApiError(404, 'Transport conversation not found');
  return { thread, party };
}

router.get('/', asyncHandler(async (req, res) => {
  const party = scope(req.user);
  const { page, limit, offset } = parsePagination(req.query);
  const where = `WHERE t.${party.column} = ?`;
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM transport_threads t ${where}`, [party.id]);
  const [threads] = await pool.query(
    `SELECT t.id, t.items, t.destination, t.created_at, h.hospital_name, s.company_name
     FROM transport_threads t JOIN hospitals h ON h.id = t.hospital_id JOIN suppliers s ON s.id = t.supplier_id
     ${where} ORDER BY t.id DESC LIMIT ? OFFSET ?`, [party.id, limit, offset]);
  res.json({ threads: threads.map((t) => ({ ...t, items: parseJson(t.items), destination: parseJson(t.destination) })), ...pageMeta(total, page, limit) });
}));

router.post('/', hospitalBuyer, asyncHandler(async (req, res) => {
  const body = z.object({
    items: itemsSchema,
    destination: destinationSchema,
  }).parse(req.body);
  const out = await withTransaction(async (conn) => {
    const [products] = await conn.query(
      `SELECT p.id, p.name, p.min_order_qty, p.supplier_id FROM products p
       JOIN suppliers s ON s.id = p.supplier_id JOIN supplier_verification sv ON sv.supplier_id = s.id
       WHERE p.id IN (?) AND ${marketplaceEligibility}`, [body.items.map((item) => item.product_id)]);
    const supplierIds = new Set(products.map((product) => product.supplier_id));
    if (products.length !== body.items.length || supplierIds.size !== 1) throw new ApiError(400, 'Choose available products from one supplier');
    const byId = new Map(products.map((product) => [Number(product.id), product]));
    const items = body.items.map((item) => {
      const product = byId.get(item.product_id);
      if (item.quantity < product.min_order_qty) throw new ApiError(400, `The minimum quantity for ${product.name} is ${product.min_order_qty}`);
      return { ...item, name: product.name };
    });
    const [created] = await conn.query(
      `INSERT INTO transport_threads (hospital_id, supplier_id, created_by, items, destination) VALUES (?, ?, ?, ?, ?)`,
      [req.user.hospitalId, products[0].supplier_id, req.user.id, JSON.stringify(items), JSON.stringify(body.destination)]);
    await notify.toSupplier(conn, products[0].supplier_id, {
      event: 'transport_request', title: 'New transport request', entityType: 'transport', entityId: created.insertId,
    });
    return { id: created.insertId, thread: { hospital_id: req.user.hospitalId, supplier_id: products[0].supplier_id } };
  });
  changed(out.thread);
  res.status(201).json({ id: out.id });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const { thread, party } = await loadThread(pool, req);
  const before = z.coerce.number().int().positive().optional().parse(req.query.before);
  const [messages] = await pool.query(
    `SELECT m.id, m.body, m.created_at, u.full_name FROM transport_messages m JOIN users u ON u.id = m.author_id
     WHERE m.thread_id = ? ${before ? 'AND m.id < ?' : ''} ORDER BY m.id DESC LIMIT 51`,
    before ? [thread.id, before] : [thread.id]);
  const hasMore = messages.length > 50;
  const page = messages.slice(0, 50).reverse();
  res.json({
    thread: { ...thread, items: parseJson(thread.items), destination: parseJson(thread.destination) },
    messages: page, before: hasMore ? page[0].id : null, quote: await currentQuote(pool, thread.id),
    side: party.supplier ? 'supplier' : 'hospital',
  });
}));

router.post('/:id/messages', asyncHandler(async (req, res) => {
  const body = z.object({ message: str(3000), client_id: z.string().regex(/^[\w-]{8,64}$/) }).parse(req.body);
  assertNoContact(body.message);
  const out = await withTransaction(async (conn) => {
    const { thread, party } = await loadThread(conn, req, true);
    const [[existing]] = await conn.query(
      'SELECT id, body FROM transport_messages WHERE thread_id = ? AND author_id = ? AND client_id = ?',
      [thread.id, req.user.id, body.client_id]);
    if (existing) {
      if (existing.body !== body.message) throw new ApiError(409, 'This message identifier was already used');
      return { id: existing.id };
    }
    const [result] = await conn.query(
      'INSERT INTO transport_messages (thread_id, author_id, client_id, body) VALUES (?, ?, ?, ?)',
      [thread.id, req.user.id, body.client_id, body.message]);
    const payload = { event: 'transport_message', title: 'New transport message', entityType: 'transport', entityId: thread.id };
    if (party.supplier) await notify.toHospital(conn, thread.hospital_id, payload);
    else await notify.toSupplier(conn, thread.supplier_id, payload);
    return { id: result.insertId, thread };
  });
  if (out.thread) changed(out.thread);
  res.status(201).json({ id: out.id });
}));

router.post('/:id/quotes', asyncHandler(async (req, res) => {
  const { amount } = z.object({ amount: z.string().regex(/^\d{1,8}(\.\d{1,2})?$/) }).parse(req.body);
  const out = await withTransaction(async (conn) => {
    const { thread, party } = await loadThread(conn, req, true);
    if (!party.supplier) throw new ApiError(403, 'Only the supplier can quote freight');
    // The thread lock serializes version creation before this transaction's first consistent read.
    const latest = await currentQuote(conn, thread.id);
    const amountPaise = toPaise(amount);
    if (latest && Number(latest.amount_paise) === amountPaise) return { id: latest.id };
    const [result] = await conn.query(
      `INSERT INTO transport_quotes (thread_id, version, amount_paise, proposed_by) VALUES (?, ?, ?, ?)`,
      [thread.id, (latest?.version || 0) + 1, amountPaise, req.user.id]);
    await notify.toHospital(conn, thread.hospital_id, {
      event: 'transport_quote', title: 'Transport quote available', entityType: 'transport', entityId: thread.id,
    });
    return { id: result.insertId, thread };
  });
  if (out.thread) changed(out.thread);
  res.status(201).json({ id: out.id });
}));

router.post('/:id/quotes/:quoteId/accept', hospitalBuyer, asyncHandler(async (req, res) => {
  const updated = await withTransaction(async (conn) => {
    const { thread } = await loadThread(conn, req, true);
    const quote = await currentQuote(conn, thread.id, { lock: true });
    if (Number(quote?.id) !== idParam(req, 'quoteId')) throw new ApiError(409, 'Review the latest transport quote');
    if (quote.accepted_at) return;
    await conn.query('UPDATE transport_quotes SET accepted_by = ?, accepted_at = NOW() WHERE id = ?', [req.user.id, quote.id]);
    await notify.toSupplier(conn, thread.supplier_id, {
      event: 'transport_accepted', title: 'Transport quote accepted', entityType: 'transport', entityId: thread.id,
    });
    return thread;
  });
  if (updated) changed(updated);
  res.json({ accepted: true });
}));

module.exports = router;

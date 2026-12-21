'use strict';

const { z, str, pincode } = require('../utils/validation');
const { ApiError } = require('../utils/errors');

const parseJson = (value) => typeof value === 'string' ? JSON.parse(value) : value;
const destinationSchema = z.object({ address: str(500), city: str(100), state: str(100), pincode });
const itemsSchema = z.array(z.object({
  product_id: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  quantity: z.coerce.number().int().min(1).max(100000),
})).min(1).max(200).transform(summarizeItems);

function summarizeItems(items) {
  const totals = new Map();
  for (const item of items) {
    const id = Number(item.product_id);
    totals.set(id, (totals.get(id) || 0) + Number(item.quantity));
  }
  return [...totals]
    .sort(([a], [b]) => a - b)
    .map(([product_id, quantity]) => ({ product_id, quantity }));
}

function sameDestination(left, right) {
  const normalize = (value) => String(value).trim().replace(/\s+/g, ' ').toLowerCase();
  return ['address', 'city', 'state', 'pincode'].every((field) => normalize(left[field]) === normalize(right[field]));
}

async function currentQuote(conn, threadId, { lock = false } = {}) {
  const [[latest]] = await conn.query(
    `SELECT * FROM transport_quotes WHERE thread_id = ? ORDER BY version DESC LIMIT 1${lock ? ' FOR UPDATE' : ''}`, [threadId]);
  return latest;
}

async function acceptedFreight(conn, { quoteId, hospitalId, supplierId, items, destination }) {
  const [[quote]] = await conn.query(
    'SELECT thread_id FROM transport_quotes WHERE id = ?', [quoteId]);
  if (!quote) throw new ApiError(409, 'This transport quote is unavailable');
  const [[thread]] = await conn.query(
    'SELECT * FROM transport_threads WHERE id = ? AND hospital_id = ? AND supplier_id = ? FOR UPDATE',
    [quote.thread_id, hospitalId, supplierId]);
  if (!thread) throw new ApiError(409, 'This transport quote is unavailable');
  const latest = await currentQuote(conn, thread.id, { lock: true });
  if (String(latest?.id) !== String(quoteId) || !latest.accepted_at) throw new ApiError(409, 'Accept the latest transport quote before checkout');
  if (JSON.stringify(summarizeItems(parseJson(thread.items))) !== JSON.stringify(summarizeItems(items))
    || !sameDestination(parseJson(thread.destination), destination)) {
    throw new ApiError(409, 'The transport quote is for a different delivery address, product or quantity');
  }
  return Number(latest.amount_paise) / 100;
}

async function comparableFreight(conn, { hospitalId, productId, supplierId, quantity, destination }) {
  const [rows] = await conn.query(
    `SELECT q.amount_paise, t.destination, t.items FROM transport_threads t
     JOIN transport_quotes q ON q.thread_id = t.id
     WHERE t.hospital_id = ? AND t.supplier_id = ?
       AND JSON_LENGTH(t.items) = 1
       AND q.accepted_at IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM transport_quotes later WHERE later.thread_id = t.id AND later.version > q.version)
     ORDER BY q.accepted_at DESC, q.id DESC`,
    [hospitalId, supplierId]);
  const match = rows.find((row) => {
    const [item] = parseJson(row.items);
    return Number(item.product_id) === Number(productId) && Number(item.quantity) === quantity
      && sameDestination(parseJson(row.destination), destination);
  });
  return match ? Number(match.amount_paise) / 100 : null;
}

module.exports = { acceptedFreight, comparableFreight, currentQuote, destinationSchema, itemsSchema, parseJson };

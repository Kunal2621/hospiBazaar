'use strict';

const { z, str, pincode } = require('../utils/validation');
const { ApiError } = require('../utils/errors');

const parseJson = (value) => typeof value === 'string' ? JSON.parse(value) : value;
const destinationSchema = z.object({ address: str(500), city: str(100), state: str(100), pincode });
const itemsSchema = z.array(z.object({
  product_id: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  quantity: z.coerce.number().int().min(1).max(100000),
})).min(1).max(200).refine((items) => new Set(items.map((item) => item.product_id)).size === items.length, 'Choose each product once');

function itemQuantities(items) {
  return items.map(({ product_id, quantity }) => [String(product_id), Number(quantity)])
    .sort(([a], [b]) => a.localeCompare(b));
}

function sameDestination(left, right) {
  const normalize = (value) => String(value).trim().replace(/\s+/g, ' ').toLowerCase();
  return ['address', 'city', 'state', 'pincode'].every((field) => normalize(left[field]) === normalize(right[field]));
}

async function currentQuote(conn, threadId) {
  const [[latest]] = await conn.query(
    'SELECT * FROM transport_quotes WHERE thread_id = ? ORDER BY version DESC LIMIT 1', [threadId]);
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
  const latest = await currentQuote(conn, thread.id);
  if (String(latest?.id) !== String(quoteId) || !latest.accepted_at) throw new ApiError(409, 'Accept the latest transport quote before checkout');
  if (JSON.stringify(itemQuantities(parseJson(thread.items))) !== JSON.stringify(itemQuantities(items))
    || !sameDestination(parseJson(thread.destination), destination)) {
    throw new ApiError(409, 'The transport quote is for a different delivery address, product or quantity');
  }
  return Number(latest.amount_paise) / 100;
}

module.exports = { acceptedFreight, currentQuote, destinationSchema, itemsSchema, parseJson };

'use strict';

// Cart and checkout (spec sections 17 and 18).
//  - A negotiated item enters the cart at its agreed price, held for price_lock_hours (decision 5).
//    After that it reverts to the current listed price.
//  - A cart above online_order_cap cannot be paid online. It becomes a manual-order request (decision 2).
const express = require('express');
const { supplierVerified } = require('../utils/supplierVerification');
const rateLimit = require('express-rate-limit');
const config = require('../config');
const { pool, withTransaction } = require('../db');
const { z, str, pincode } = require('../utils/validation');
const { ApiError, asyncHandler } = require('../utils/errors');
const { audit } = require('../utils/audit');
const { priceLines, round2, toPaise } = require('../services/money');
const settings = require('../services/settings');
const notify = require('../services/notify');
const realtime = require('../services/realtime');
const orders = require('../services/orders');
const inventory = require('../services/inventory');
const { acceptedFreight, defaultFreight, matchingTransportOffers, sameDestination } = require('../services/transport');
const { authenticate } = require('../middleware/auth');
const { hospitalMember, hospitalBuyer, verifiedHospital, idParam } = require('../middleware/guards');

const router = express.Router();
router.use(authenticate, hospitalMember);

const LIVE = `p.status = 'approved' AND s.account_status = 'active' AND sv.verification_status = 'verified'`;

async function lockCart(conn, req, { create = true } = {}) {
  const key = [req.user.hospitalId, req.user.id];
  if (create) {
    await conn.query('INSERT INTO carts (hospital_id, user_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE id = id', key);
  }
  const [[cart]] = await conn.query('SELECT id FROM carts WHERE hospital_id = ? AND user_id = ? FOR UPDATE', key);
  return cart?.id;
}

/** Lines in the cart, with expired price locks and changed listed prices synchronized. */
async function loadLines(conn, cid, { lock = false, supplierId = null } = {}) {
  const [rows] = await conn.query(
    `SELECT ci.id, ci.product_id, ci.quantity, ci.unit_price, ci.negotiation_id, ci.price_locked_until,
            p.name, p.slug, p.model_number, p.unit_price AS listed_price, p.gst_rate, p.min_order_qty, p.warranty_months,
            p.stock_status, p.stock_quantity, p.production_capacity, p.default_transport_percent, p.lead_time_days, p.supplier_id, s.company_name AS supplier_name, ${supplierVerified} AS supplier_verified, (${LIVE}) AS available,
            (SELECT image_url FROM product_images WHERE product_id = p.id ORDER BY sort_order, id LIMIT 1) AS image_url
       FROM cart_items ci JOIN products p ON p.id = ci.product_id JOIN suppliers s ON s.id = p.supplier_id
       JOIN supplier_verification sv ON sv.supplier_id = s.id
      WHERE ci.cart_id = ? ${supplierId ? 'AND p.supplier_id = ?' : ''} ORDER BY ci.id ${lock ? 'FOR UPDATE' : ''}`,
    supplierId ? [cid, supplierId] : [cid]
  );
  const reverted = [];
  const priceChanged = [];
  for (const r of rows) {
    if (r.negotiation_id && r.price_locked_until && new Date(r.price_locked_until) < new Date()) {
      const oldPrice = Number(r.unit_price);
      await conn.query('UPDATE cart_items SET unit_price = ?, price_locked_until = NULL WHERE id = ?', [r.listed_price, r.id]);
      reverted.push({ id: r.id, oldPrice, newPrice: Number(r.listed_price) });
      r.unit_price = r.listed_price; r.price_locked_until = null;
    } else if (!r.negotiation_id && Math.abs(Number(r.unit_price) - Number(r.listed_price)) > 0.005) {
      const oldPrice = Number(r.unit_price);
      await conn.query('UPDATE cart_items SET unit_price = ? WHERE id = ?', [r.listed_price, r.id]);
      priceChanged.push({ id: r.id, oldPrice, newPrice: Number(r.listed_price) });
      r.unit_price = r.listed_price;
    }
  }
  return { rows, reverted, priceChanged };
}

function totals(rows) {
  const { lines, subtotal, gst_total } = priceLines(rows.map((r) => ({ ...r, quantity: r.quantity, unit_price: r.unit_price, gst_rate: r.gst_rate })));
  return { lines, subtotal, gst_total, total: round2(subtotal + gst_total) };
}

router.get('/', asyncHandler(async (req, res) => {
  const cart = await withTransaction(async (conn) => {
    const id = await lockCart(conn, req, { create: false });
    return id ? loadLines(conn, id) : null;
  });
  if (!cart) {
    const cap = await settings.num('online_order_cap', 500000);
    return res.json({
      items: [], subtotal: 0, gst_total: 0, total: 0,
      online_order_cap: cap, over_cap: false, cap_message: await settings.get('online_cap_message'),
    });
  }
  const { rows, reverted, priceChanged } = cart;
  const t = totals(rows);
  const cap = await settings.num('online_order_cap', 500000);
  const supplierGroups = Map.groupBy(t.lines, (line) => String(line.supplier_id));
  const defaultFreightBySupplier = Object.fromEntries([...supplierGroups].map(([supplierId, items]) => [
    supplierId, defaultFreight(items, totals(items).total),
  ]));
  const revertedIds = new Set(reverted.map((x) => x.id));
  const changedIds = new Set(priceChanged.map((x) => x.id));
  res.json({
    items: rows.map((r, i) => ({
      ...r, available: Boolean(r.available), out_of_stock: inventory.availableUnits(r) === 0, available_units: inventory.availableUnits(r),
      line_subtotal: t.lines[i].line_subtotal, line_gst: t.lines[i].line_gst,
      price_reverted: revertedIds.has(r.id), price_changed: changedIds.has(r.id),
    })),
    default_freight_by_supplier: defaultFreightBySupplier,
    transport_offers: await matchingTransportOffers(pool, req.user.hospitalId, supplierGroups),
    subtotal: t.subtotal, gst_total: t.gst_total, total: t.total,
    online_order_cap: cap, over_cap: t.total > cap, cap_message: await settings.get('online_cap_message'),
  });
}));

router.post('/items', hospitalBuyer, asyncHandler(async (req, res) => {
  const d = z.object({ product_id: z.coerce.number().int().positive(), quantity: z.coerce.number().int().min(1).max(100000) }).parse(req.body);
  await withTransaction(async (conn) => {
    const cid = await lockCart(conn, req);
    const [[p]] = await conn.query(
      `SELECT p.* FROM products p JOIN suppliers s ON s.id = p.supplier_id JOIN supplier_verification sv ON sv.supplier_id = s.id WHERE p.id = ? AND ${LIVE}`, [d.product_id]);
    if (!p) throw new ApiError(404, 'Product not found');
    if (p.stock_status === 'out_of_stock') throw new ApiError(409, 'This item is out of stock');
    const [[line]] = await conn.query('SELECT id, quantity FROM cart_items WHERE cart_id = ? AND product_id = ? AND negotiation_id IS NULL', [cid, p.id]);
    const qty = (line?.quantity || 0) + d.quantity;
    const [[other]] = await conn.query('SELECT COALESCE(SUM(quantity), 0) AS units FROM cart_items WHERE cart_id = ? AND product_id = ? AND negotiation_id IS NOT NULL', [cid, p.id]);
    inventory.assertAvailable(p, qty + Number(other.units));
    if (qty < p.min_order_qty) throw new ApiError(400, `The minimum order quantity is ${p.min_order_qty}`);
    if (qty > 100000) throw new ApiError(400, 'The maximum quantity on a cart line is 100,000');
    if (line) await conn.query('UPDATE cart_items SET quantity = ?, unit_price = ? WHERE id = ?', [qty, p.unit_price, line.id]);
    else await conn.query('INSERT INTO cart_items (cart_id, product_id, quantity, unit_price) VALUES (?, ?, ?, ?)', [cid, p.id, qty, p.unit_price]);
  });
  realtime.cartChanged(req.user.id);
  res.status(201).json({ ok: true });
}));

// Put a negotiated item in the cart at its agreed price.
router.post('/items/negotiated', hospitalBuyer, asyncHandler(async (req, res) => {
  const { negotiation_id } = z.object({ negotiation_id: z.coerce.number().int().positive() }).parse(req.body);
  const lockHours = await settings.num('price_lock_hours', 72);
  await withTransaction(async (conn) => {
    const cid = await lockCart(conn, req);
    const [[n]] = await conn.query('SELECT * FROM negotiations WHERE negotiation_id = ? AND buyer_id = ? FOR UPDATE', [negotiation_id, req.user.hospitalId]);
    if (!n) throw new ApiError(404, 'Negotiation not found');
    if (n.status !== 'agreed') throw new ApiError(409, 'This negotiation has no agreed price');
    const lockEnds = new Date(new Date(n.closed_at).getTime() + lockHours * 3600e3);
    if (lockEnds < new Date()) throw new ApiError(409, 'The agreed price has expired. Start a new negotiation.');
    const [[used]] = await conn.query('SELECT (SELECT COUNT(*) FROM order_items WHERE negotiation_id = ?) + (SELECT COUNT(*) FROM cart_items WHERE negotiation_id = ?) AS n', [negotiation_id, negotiation_id]);
    if (used.n > 0) throw new ApiError(409, 'This agreed price is already in a cart or order');
    const [[p]] = await conn.query(
      `SELECT p.* FROM products p JOIN suppliers s ON s.id = p.supplier_id JOIN supplier_verification sv ON sv.supplier_id = s.id WHERE p.id = ? AND ${LIVE}`, [n.product_id]);
    if (!p) throw new ApiError(409, 'This product is no longer available');
    if (p.stock_status === 'out_of_stock') throw new ApiError(409, 'This item is out of stock');
    const [[already]] = await conn.query('SELECT COALESCE(SUM(quantity), 0) AS units FROM cart_items WHERE cart_id = ? AND product_id = ?', [cid, p.id]);
    inventory.assertAvailable(p, n.quantity + Number(already.units));
    // If the listed price has dropped below the agreed price, the buyer gets the lower one.
    await conn.query(
      'INSERT INTO cart_items (cart_id, product_id, quantity, unit_price, negotiation_id, price_locked_until) VALUES (?, ?, ?, ?, ?, ?)',
      [cid, p.id, n.quantity, Math.min(n.agreed_price, p.unit_price), n.negotiation_id, lockEnds]
    );
    return n.supplier_id;
  }).then((supplierId) => {
    realtime.cartChanged(req.user.id);
    realtime.negotiationChanged({ hospitalId: req.user.hospitalId, supplierId });
    res.status(201).json({ ok: true });
  });
}));

router.patch('/items/:id', hospitalBuyer, asyncHandler(async (req, res) => {
  const { quantity } = z.object({ quantity: z.coerce.number().int().min(1).max(100000) }).parse(req.body);
  await withTransaction(async (conn) => {
    const cid = await lockCart(conn, req, { create: false });
    if (!cid) throw new ApiError(404, 'Item not found');
    const [[line]] = await conn.query('SELECT ci.id, ci.negotiation_id, p.id AS product_id, p.name, p.stock_status, p.stock_quantity, p.production_capacity, p.min_order_qty FROM cart_items ci JOIN products p ON p.id = ci.product_id WHERE ci.id = ? AND ci.cart_id = ?', [idParam(req), cid]);
    if (!line) throw new ApiError(404, 'Item not found');
    if (line.negotiation_id) throw new ApiError(409, 'The quantity is fixed for a negotiated price. Remove the item and negotiate again to change it.');
    if (quantity < line.min_order_qty) throw new ApiError(400, `The minimum order quantity is ${line.min_order_qty}`);
    const [[other]] = await conn.query('SELECT COALESCE(SUM(quantity), 0) AS units FROM cart_items WHERE cart_id = ? AND product_id = ? AND id <> ?', [cid, line.product_id, line.id]);
    inventory.assertAvailable(line, quantity + Number(other.units));
    await conn.query('UPDATE cart_items SET quantity = ? WHERE id = ?', [quantity, line.id]);
  });
  realtime.cartChanged(req.user.id);
  res.json({ ok: true });
}));

router.delete('/items/:id', hospitalBuyer, asyncHandler(async (req, res) => {
  const id = idParam(req);
  await withTransaction(async (conn) => {
    const cid = await lockCart(conn, req, { create: false });
    if (cid) await conn.query('DELETE FROM cart_items WHERE id = ? AND cart_id = ?', [id, cid]);
  });
  realtime.cartChanged(req.user.id);
  res.json({ ok: true });
}));

const checkoutSchema = z.object({
  delivery_address: str(500), delivery_city: str(100), delivery_state: str(100), delivery_pincode: pincode,
  installation_required: z.boolean().default(false),
  expected_total: z.coerce.number().min(0).optional(),
  expected_dispatch_days: z.number().int().min(3).max(15).optional(),
  supplier_id: z.coerce.number().int().positive().optional(),
  transport_quote_id: z.coerce.number().int().positive().optional(),
});

const checkoutUserLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `user:${req.user.id}`,
  skip: () => config.env === 'test' && process.env.ENABLE_RATE_LIMITS !== '1',
  message: { error: 'Too many checkout requests. Wait a moment and try again.' },
});

router.post('/checkout', hospitalBuyer, verifiedHospital, checkoutUserLimit, asyncHandler(async (req, res) => {
  const d = checkoutSchema.parse(req.body);
  const cap = await settings.num('online_order_cap', 500000);
  const requireFreight = await settings.get('checkout_freight_required') === 'true';
  const delivery = { address: d.delivery_address, city: d.delivery_city, state: d.delivery_state, pincode: d.delivery_pincode };

  const out = await withTransaction(async (conn) => {
    const cid = await lockCart(conn, req, { create: false });
    if (!cid) throw new ApiError(400, 'There are no items for this checkout');
    // Parent cart row lock serializes this user's cart without X-locking shared supplier/product rows.
    const { rows, reverted, priceChanged } = await loadLines(conn, cid, { supplierId: d.supplier_id });
    if (!rows.length) throw new ApiError(400, 'There are no items for this checkout');
    const supplierId = rows[0].supplier_id;
    if (rows.some((row) => row.supplier_id !== supplierId)) throw new ApiError(409, 'Choose one supplier to check out');
    for (const group of Map.groupBy(rows, (line) => line.product_id).values()) {
      inventory.assertAvailable(group[0], group.reduce((sum, line) => sum + Number(line.quantity), 0));
    }
    for (const r of rows) {
      if (!r.available) throw new ApiError(409, `${r.name} is no longer available. Remove it to continue.`);
      if (r.stock_status === 'out_of_stock') throw new ApiError(409, `${r.name} is out of stock. Remove it to continue.`);
      if (r.quantity < r.min_order_qty) throw new ApiError(409, `${r.name}: the minimum order quantity is ${r.min_order_qty}`);
      if (r.negotiation_id) {
        const [[used]] = await conn.query('SELECT COUNT(*) AS n FROM order_items WHERE negotiation_id = ?', [r.negotiation_id]);
        if (used.n > 0) throw new ApiError(409, `The agreed price for ${r.name} was already used. Remove it to continue.`);
      }
    }
    const promisedDispatchDays = Math.max(...rows.map((row) => Number(row.lead_time_days || 0)));
    if (d.expected_dispatch_days !== undefined && promisedDispatchDays !== d.expected_dispatch_days) {
      return { dispatchChanged: true, promisedDispatchDays };
    }
    const t = totals(rows);
    const automaticOffer = d.transport_quote_id ? null
      : (await matchingTransportOffers(conn, req.user.hospitalId, new Map([[String(supplierId), rows]])))
        .find((offer) => sameDestination(offer.destination, delivery));
    const transportQuoteId = d.transport_quote_id || automaticOffer?.id;
    const defaultQuote = transportQuoteId ? null : defaultFreight(rows, t.total);
    if (requireFreight && !transportQuoteId && !defaultQuote) {
      throw new ApiError(409, 'Accept a transport quote before checkout');
    }
    const freight = transportQuoteId ? await acceptedFreight(conn, {
      quoteId: transportQuoteId, hospitalId: req.user.hospitalId, supplierId, items: rows, destination: delivery,
    }) : defaultQuote?.amount ?? 0;
    t.total = round2(t.total + freight);
    const increased = reverted.some((x) => x.newPrice > x.oldPrice) || priceChanged.some((x) => x.newPrice > x.oldPrice);
    const lockExpired = reverted.length > 0;
    const totalMismatch = d.expected_total !== undefined && toPaise(t.total) !== toPaise(d.expected_total);
    if (lockExpired || increased || totalMismatch) {
      return { stale: true, reason: lockExpired ? 'price_lock_expired' : 'total_changed', current_total: t.total };
    }

    if (t.total > cap) {
      const snapshot = {
        delivery, installation_required: d.installation_required, supplier_id: supplierId,
        transport_quote_id: transportQuoteId || null, freight, default_transport_percent: defaultQuote?.rate ?? null,
        items: rows.map((r) => ({ product_id: r.product_id, name: r.name, model_number: r.model_number, supplier_id: r.supplier_id, supplier_name: r.supplier_name,
          quantity: r.quantity, unit_price: r.unit_price, gst_rate: r.gst_rate, warranty_months: r.warranty_months, dispatch_days: r.lead_time_days, negotiation_id: r.negotiation_id })),
      };
      const [r] = await conn.query(
        `INSERT INTO manual_order_requests (hospital_id, requested_by, source, cart_snapshot, total_amount) VALUES (?, ?, 'cart', ?, ?)`,
        [req.user.hospitalId, req.user.id, JSON.stringify(snapshot), t.total]
      );
      await conn.query('DELETE FROM cart_items WHERE cart_id = ? AND id IN (?)', [cid, rows.map((row) => row.id)]);
      await notify.toAdmins(conn, { event: 'manual_order_request', title: 'Manual order request from a cart', body: `Total ₹${t.total.toLocaleString('en-IN')} is above the online limit.`, entityType: 'manual_order_request', entityId: r.insertId }, ['super_admin', 'support']);
      await audit(conn, { actorId: req.user.id, action: 'manual_order.requested', entityType: 'manual_order_request', entityId: r.insertId, ip: req.ip });
      return { manual: true, manual_request_id: r.insertId, message: await settings.get('online_cap_message') };
    }

    const created = await orders.createOrder(conn, {
      hospitalId: req.user.hospitalId, supplierId, placedBy: req.user.id, source: 'cart', delivery,
      installationRequired: d.installation_required, freight, transportQuoteId,
      defaultTransportPercent: defaultQuote?.rate,
      items: rows.map((r) => ({ product_id: r.product_id, negotiation_id: r.negotiation_id, item_name: r.name, model_number: r.model_number,
        quantity: r.quantity, unit_price: r.unit_price, gst_rate: r.gst_rate, warranty_months: r.warranty_months, dispatch_days: r.lead_time_days })),
    });
    await conn.query('DELETE FROM cart_items WHERE cart_id = ? AND id IN (?)', [cid, rows.map((row) => row.id)]);
    return { manual: false, orders: [created], supplierIds: [supplierId] };
  });
  if (out.dispatchChanged) {
    throw new ApiError(409, 'The dispatch time changed. Review the updated cart before placing the order.',
      { code: 'CART_DISPATCH_CHANGED', dispatch_days: out.promisedDispatchDays || null });
  }
  if (out.stale) {
    throw new ApiError(
      409,
      out.reason === 'price_lock_expired'
        ? 'An agreed price in your cart has expired and returned to the listed price. Review the updated cart total and submit again.'
        : 'Your cart total changed since you last reviewed it. Review the updated total and submit again.',
      { code: 'CART_PRICE_CHANGED', reason: out.reason, current_total: out.current_total }
    );
  }
  realtime.cartChanged(req.user.id);
  if (out.manual) {
    realtime.manualRequestChanged({ hospitalId: req.user.hospitalId });
  } else {
    for (const supplierId of out.supplierIds || []) {
      realtime.orderChanged({ hospitalId: req.user.hospitalId, supplierId });
    }
  }
  const { supplierIds: _supplierIds, ...response } = out;
  res.status(response.manual ? 202 : 201).json(response);
}));

module.exports = router;

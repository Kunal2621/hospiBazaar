'use strict';

const { ApiError } = require('../utils/errors');
const notify = require('./notify');

const HOLD_MINUTES = 30;

function availableUnits(product) {
  if (product.stock_status === 'out_of_stock') return 0;
  const units = product.stock_status === 'made_to_order' ? product.production_capacity : product.stock_quantity;
  return units == null ? null : Math.max(0, Number(units));
}

function assertAvailable(product, requested) {
  const available = availableUnits(product);
  if (available !== null && requested > available) {
    throw new ApiError(409, available === 0 ? `${product.name} is out of stock` : `Only ${available} units of ${product.name} are available`,
      { code: 'PRODUCT_STOCK_CHANGED', available });
  }
}

async function sendRestockNotice(conn, product) {
  await notify.toSupplier(conn, product.supplier_id, {
    event: 'product_out_of_stock',
    title: `${product.name} is out of stock`,
    body: product.stock_status === 'made_to_order'
      ? 'Update the production capacity to accept more orders.'
      : 'Update the available stock when more units are ready. Reserved units are already committed to another checkout or order.',
    entityType: 'product',
    entityId: product.id,
  });
  await conn.query('UPDATE products SET stock_last_reminded_on = DATE(UTC_TIMESTAMP() + INTERVAL 330 MINUTE) WHERE id = ?', [product.id]);
}

/** Reserve all catalog items together. The caller holds the order row lock. */
async function reserve(conn, order) {
  const [[existing]] = await conn.query("SELECT COUNT(*) AS n FROM order_stock_reservations WHERE order_id = ? AND state IN ('held','allocated')", [order.id]);
  if (existing.n) return;
  const [lines] = await conn.query(
    'SELECT product_id, SUM(quantity) AS quantity FROM order_items WHERE order_id = ? AND product_id IS NOT NULL GROUP BY product_id ORDER BY product_id',
    [order.id]);
  for (const line of lines) {
    const [[p]] = await conn.query("SELECT * FROM products WHERE id = ? AND supplier_id = ? AND status = 'approved' FOR UPDATE", [line.product_id, order.supplier_id]);
    if (!p || availableUnits(p) == null) throw new ApiError(409, 'Ask the supplier to confirm stock before paying for this product');
    assertAvailable(p, Number(line.quantity));
    const production = p.stock_status === 'made_to_order';
    const field = production ? 'production_capacity' : 'stock_quantity';
    const remaining = availableUnits(p) - Number(line.quantity);
    await conn.query(`UPDATE products SET ${field} = ? WHERE id = ?`, [remaining, p.id]);
    await conn.query(
      `INSERT INTO order_stock_reservations (order_id, product_id, units, capacity_type, state) VALUES (?, ?, ?, ?, 'held')
       ON DUPLICATE KEY UPDATE units = VALUES(units), capacity_type = VALUES(capacity_type), state = 'held'`,
      [order.id, p.id, line.quantity, production ? 'production' : 'stock']);
    if (remaining === 0) await sendRestockNotice(conn, p);
  }
  if (lines.length) await conn.query('UPDATE orders SET stock_hold_until = DATE_ADD(NOW(3), INTERVAL ? MINUTE) WHERE id = ?', [HOLD_MINUTES, order.id]);
}

async function allocate(conn, orderId) {
  await conn.query("UPDATE order_stock_reservations SET state = 'allocated' WHERE order_id = ? AND state = 'held'", [orderId]);
  await conn.query('UPDATE orders SET stock_hold_until = NULL WHERE id = ?', [orderId]);
}

/** Release exactly once, with product writes in the same order as reserve. */
async function release(conn, orderId) {
  const [rows] = await conn.query(
    "SELECT product_id, units, capacity_type FROM order_stock_reservations WHERE order_id = ? AND state IN ('held','allocated') ORDER BY product_id FOR UPDATE", [orderId]);
  for (const row of rows) {
    const field = row.capacity_type === 'production' ? 'production_capacity' : 'stock_quantity';
    await conn.query(`UPDATE products SET ${field} = COALESCE(${field}, 0) + ? WHERE id = ?`, [row.units, row.product_id]);
  }
  await conn.query("UPDATE order_stock_reservations SET state = 'released' WHERE order_id = ? AND state IN ('held','allocated')", [orderId]);
  await conn.query('UPDATE orders SET stock_hold_until = NULL WHERE id = ?', [orderId]);
}

async function markDispatched(conn, orderId) {
  await conn.query("UPDATE order_stock_reservations SET state = 'dispatched' WHERE order_id = ? AND state = 'allocated'", [orderId]);
}

module.exports = { availableUnits, assertAvailable, sendRestockNotice, reserve, allocate, release, markDispatched };

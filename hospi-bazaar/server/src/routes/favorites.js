'use strict';

const express = require('express');
const { pool } = require('../db');
const { authenticate } = require('../middleware/auth');
const { hospitalMember, idParam } = require('../middleware/guards');
const { asyncHandler, ApiError } = require('../utils/errors');
const { parsePagination, pageMeta } = require('../utils/pagination');
const { marketplaceEligibility } = require('./products');

const router = express.Router();
router.use(authenticate, hospitalMember);

router.get('/', asyncHandler(async (req, res) => {
  const { page, limit, offset } = parsePagination(req.query);
  const userId = req.user.id;
  const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM hospital_favorites WHERE user_id = ?', [userId]);
  const [rows] = await pool.query(
    `SELECT f.product_id AS id,
       CASE WHEN ${marketplaceEligibility} AND p.stock_status <> 'out_of_stock' THEN p.slug END AS slug,
       CASE WHEN ${marketplaceEligibility} THEN p.name END AS name
       FROM hospital_favorites f
       LEFT JOIN products p ON p.id = f.product_id
       LEFT JOIN suppliers s ON s.id = p.supplier_id
       LEFT JOIN supplier_verification sv ON sv.supplier_id = s.id
       WHERE f.user_id = ? ORDER BY f.saved_at DESC, f.product_id DESC LIMIT ? OFFSET ?`,
    [userId, limit, offset]
  );
  res.json({ favorites: rows, ...pageMeta(total, page, limit) });
}));

router.get('/membership', asyncHandler(async (req, res) => {
  const raw = req.query.ids;
  if (typeof raw !== 'string' || !/^\d+(,\d+){0,49}$/.test(raw)) throw new ApiError(400, 'Invalid product list');
  const ids = raw.split(',').map(Number);
  if (ids.some(id => !Number.isSafeInteger(id) || id < 1)) throw new ApiError(400, 'Invalid product list');
  const [rows] = await pool.query('SELECT product_id FROM hospital_favorites WHERE user_id = ? AND product_id IN (?)', [req.user.id, ids]);
  res.json({ ids: rows.map(row => row.product_id) });
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = idParam(req);
  await pool.query(
    `INSERT INTO hospital_favorites (user_id, product_id)
      SELECT ?, p.id FROM products p JOIN suppliers s ON s.id = p.supplier_id
      JOIN supplier_verification sv ON sv.supplier_id = s.id
      WHERE p.id = ? AND ${marketplaceEligibility}
      ON DUPLICATE KEY UPDATE saved_at = hospital_favorites.saved_at`, [req.user.id, id]
  );
  const [[saved]] = await pool.query('SELECT 1 FROM hospital_favorites WHERE user_id = ? AND product_id = ?', [req.user.id, id]);
  if (!saved) throw new ApiError(404, 'Product is unavailable');
  res.json({ saved: true });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  await pool.query('DELETE FROM hospital_favorites WHERE user_id = ? AND product_id = ?', [req.user.id, idParam(req)]);
  res.json({ saved: false });
}));

module.exports = router;

'use strict';

// Reports and Excel export. Hospitals see their own purchases, suppliers their own sales,
// admins the whole platform. Money columns skip cancelled orders.
const express = require('express');
const ExcelJS = require('exceljs');
const { pool } = require('../db');
const { z } = require('../utils/validation');
const { ApiError, asyncHandler } = require('../utils/errors');
const { authenticate } = require('../middleware/auth');
const { guardSupplierBusiness } = require('../middleware/guards');

const router = express.Router();
router.use(authenticate, guardSupplierBusiness);

const HOSPITAL_ROLES = ['hospital_admin', 'purchase_manager'];
const SUPPLIER_ROLES = ['owner', 'operations'];
const MAX_ROWS = 5000;

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const text = (s) => String(s || '').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** Who is asking, and which orders may they see. */
function scopeFor(req) {
  const u = req.user;
  if (u.type === 'hospital_user' && u.hospitalId && HOSPITAL_ROLES.includes(u.hospitalRole)) return { party: 'hospital', sql: 'o.hospital_id = ?', args: [u.hospitalId] };
  if (u.type === 'supplier_user' && u.supplierId && SUPPLIER_ROLES.includes(u.supplierRole)) return { party: 'supplier', sql: 'o.supplier_id = ?', args: [u.supplierId] };
  if (u.type === 'admin' && (u.adminRole === 'super_admin' || u.adminRole === 'support')) return { party: 'admin', sql: '1 = 1', args: [] };
  throw new ApiError(403, 'Your role cannot see reports');
}

const dateRe = /^\d{4}-\d{2}-\d{2}$/;
const rangeSchema = z.object({ from: z.string().regex(dateRe).optional(), to: z.string().regex(dateRe).optional() });

function rangeFor(req) {
  const q = rangeSchema.parse(req.query);
  const now = new Date();
  const from = q.from || ymd(new Date(now.getFullYear(), now.getMonth() - 11, 1));
  const to = q.to || ymd(now);
  if (Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to))) throw new ApiError(400, 'Invalid date');
  if (from > to) throw new ApiError(400, 'The start date must be before the end date');
  if (Date.parse(to) - Date.parse(from) > 3 * 366 * 864e5) throw new ApiError(400, 'Choose a period of up to 3 years');
  return { from, to };
}

function where(scope, range) {
  return { sql: `${scope.sql} AND o.created_at >= ? AND o.created_at < DATE_ADD(?, INTERVAL 1 DAY)`, args: [...scope.args, range.from, range.to] };
}

const num = (v) => Number(v) || 0;

// ------------------------------------------------------------ Summary

router.get('/summary', asyncHandler(async (req, res) => {
  const scope = scopeFor(req);
  const range = rangeFor(req);
  const W = where(scope, range);
  const q = async (sql, extra = []) => (await pool.query(sql, [...W.args, ...extra]))[0];

  const [t] = await q(
    `SELECT COUNT(*) AS orders,
            SUM(o.status <> 'cancelled') AS active,
            SUM(o.status = 'cancelled') AS cancelled,
            SUM(IF(o.status <> 'cancelled', o.total_amount, 0)) AS value,
            SUM(IF(o.status <> 'cancelled', o.gst_total, 0)) AS gst,
            SUM(IF(o.status = 'completed', o.total_amount, 0)) AS completed_value,
            SUM(IF(o.status IN ('confirmed','payment_pending'), o.total_amount, 0)) AS awaiting_payment
       FROM orders o WHERE ${W.sql}`);
  const totals = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, num(v)]));
  totals.average = totals.active ? Math.round((totals.value / totals.active) * 100) / 100 : 0;

  const months = await q(
    `SELECT DATE_FORMAT(o.created_at, '%Y-%m') AS month, SUM(o.status <> 'cancelled') AS orders, SUM(IF(o.status <> 'cancelled', o.total_amount, 0)) AS value
       FROM orders o WHERE ${W.sql} GROUP BY month ORDER BY month`);
  const byMonth = new Map(months.map((m) => [m.month, { month: m.month, orders: num(m.orders), value: num(m.value) }]));
  const series = [];
  for (let d = new Date(`${range.from.slice(0, 7)}-01T00:00:00`); ymd(d).slice(0, 7) <= range.to.slice(0, 7); d.setMonth(d.getMonth() + 1)) {
    const key = ymd(d).slice(0, 7);
    series.push(byMonth.get(key) || { month: key, orders: 0, value: 0 });
  }

  const statuses = (await q(`SELECT o.status, COUNT(*) AS orders, SUM(o.total_amount) AS value FROM orders o WHERE ${W.sql} GROUP BY o.status ORDER BY orders DESC`))
    .map((s) => ({ status: s.status, orders: num(s.orders), value: num(s.value) }));

  const top = async (title, join, name) => ({
    title,
    rows: (await q(
      `SELECT ${name} AS name, COUNT(*) AS orders, SUM(o.total_amount) AS value FROM orders o ${join}
        WHERE ${W.sql} AND o.status <> 'cancelled' GROUP BY ${name} ORDER BY value DESC LIMIT 8`)).map((r) => ({ name: r.name, orders: num(r.orders), value: num(r.value) })),
  });
  const parties = [];
  if (scope.party !== 'supplier') parties.push(await top('Top suppliers', 'JOIN suppliers s ON s.id = o.supplier_id', 's.company_name'));
  if (scope.party !== 'hospital') parties.push(await top('Top hospitals', 'JOIN hospitals h ON h.id = o.hospital_id', 'h.hospital_name'));

  const products = (await q(
    `SELECT oi.item_name AS name, SUM(oi.quantity) AS quantity, SUM(oi.line_subtotal) AS value
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE ${W.sql} AND o.status <> 'cancelled' GROUP BY oi.item_name ORDER BY value DESC LIMIT 8`)).map((r) => ({ name: r.name, quantity: num(r.quantity), value: num(r.value) }));

  let money = null;
  if (scope.party !== 'hospital') {
    const [p] = await q(
      `SELECT SUM(IF(sp.status <> 'reversed', sp.gross_amount, 0)) AS gross,
              SUM(IF(o.status = 'completed' AND sp.status IN ('eligible','released'), sp.platform_fee, 0)) AS fee,
              SUM(IF(o.status <> 'cancelled' AND sp.status = 'held', sp.platform_fee, 0)) AS pending_fee,
              SUM(IF(sp.status IN ('held','eligible'), sp.net_amount, 0)) AS to_be_paid,
              SUM(IF(sp.status = 'released', sp.net_amount, 0)) AS paid_out
         FROM supplier_payouts sp JOIN orders o ON o.id = sp.order_id WHERE ${W.sql}`);
    money = {
      gross: num(p.gross),
      platform_fee: num(p.fee),
      platform_fee_pending: num(p.pending_fee),
      to_be_paid: num(p.to_be_paid),
      paid_out: num(p.paid_out),
    };
  }

  res.json({ party: scope.party, range, totals, months: series, statuses, parties, products, money });
}));

// ------------------------------------------------------------ Excel

router.get('/orders.xlsx', asyncHandler(async (req, res) => {
  const scope = scopeFor(req);
  const range = rangeFor(req);
  const W = where(scope, range);
  const party = scope.party;

  const [orders] = await pool.query(
    `SELECT o.id, o.order_number, o.po_number, DATE_FORMAT(o.created_at, '%Y-%m-%d') AS placed_on, o.status, o.source, o.created_via,
            h.hospital_name, s.company_name, o.subtotal, o.gst_total, o.freight_charge, o.installation_charge, o.service_charge, o.total_amount,
            (SELECT COALESCE(SUM(p.amount - (SELECT COALESCE(SUM(r.amount),0) FROM refunds r WHERE r.payment_id=p.id AND r.status='processed')), 0)
             FROM payments p WHERE p.order_id = o.id AND p.status IN ('captured','partially_refunded')) AS paid,
            o.delivery_city, o.delivery_state, sp.platform_fee, sp.net_amount, sp.status AS payout_status
       FROM orders o
       JOIN hospitals h ON h.id = o.hospital_id
       JOIN suppliers s ON s.id = o.supplier_id
       LEFT JOIN supplier_payouts sp ON sp.order_id = o.id
      WHERE ${W.sql} ORDER BY o.created_at DESC, o.id DESC LIMIT ${MAX_ROWS + 1}`, W.args);
  const truncated = orders.length > MAX_ROWS;
  if (truncated) orders.length = MAX_ROWS;
  const ids = orders.map((o) => o.id);
  const [items] = ids.length ? await pool.query(
    `SELECT oi.order_id, oi.item_name, oi.model_number, oi.quantity, oi.unit_price, oi.gst_rate, oi.line_subtotal, oi.line_gst
       FROM order_items oi WHERE oi.order_id IN (?) ORDER BY oi.order_id, oi.id`, [ids]) : [[]];
  const numberOf = new Map(orders.map((o) => [o.id, o.order_number]));

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Hospi Bazaar';
  const money = '#,##0.00';
  const header = (ws) => {
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B5D4F' } };
    ws.getRow(1).alignment = { vertical: 'middle' };
    ws.views = [{ state: 'frozen', ySplit: 1 }];
  };

  // ---- Orders
  const ws = wb.addWorksheet('Orders');
  const cols = [
    { header: 'Order', key: 'order_number', width: 16 }, { header: 'PO number', key: 'po_number', width: 16 },
    { header: 'Placed on', key: 'placed_on', width: 12 }, { header: 'Status', key: 'status', width: 22 },
  ];
  if (party !== 'hospital') cols.push({ header: 'Hospital', key: 'hospital_name', width: 28 });
  if (party !== 'supplier') cols.push({ header: 'Supplier', key: 'company_name', width: 28 });
  cols.push(
    { header: 'Source', key: 'source', width: 10 }, { header: 'Arranged', key: 'created_via', width: 18 },
    { header: 'Subtotal', key: 'subtotal', width: 14, style: { numFmt: money } }, { header: 'GST', key: 'gst_total', width: 13, style: { numFmt: money } },
    { header: 'Freight', key: 'freight_charge', width: 12, style: { numFmt: money } }, { header: 'Installation', key: 'installation_charge', width: 13, style: { numFmt: money } },
    { header: 'Service', key: 'service_charge', width: 12, style: { numFmt: money } },
    { header: 'Total', key: 'total_amount', width: 15, style: { numFmt: money } }, { header: 'Paid', key: 'paid', width: 15, style: { numFmt: money } },
    { header: 'Delivery city', key: 'delivery_city', width: 16 }, { header: 'Delivery state', key: 'delivery_state', width: 18 },
  );
  if (party !== 'hospital') {
    cols.push(
      { header: 'Platform fee', key: 'platform_fee', width: 14, style: { numFmt: money } },
      { header: 'Net to supplier', key: 'net_amount', width: 15, style: { numFmt: money } }, { header: 'Payout status', key: 'payout_status', width: 14 },
    );
  }
  ws.columns = cols;
  for (const o of orders) {
    ws.addRow({
      ...o, status: text(o.status), source: o.source === 'rfq' ? 'RFQ' : 'Cart', created_via: o.created_via === 'manual_admin' ? 'By our team' : 'Online',
      payout_status: o.payout_status ? text(o.payout_status) : '', platform_fee: o.platform_fee ?? null, net_amount: o.net_amount ?? null,
    });
  }
  header(ws);
  const last = orders.length + 1;
  const colLetter = (key) => ws.getColumn(key).letter;
  if (orders.length) {
    const totalRow = ws.addRow({});
    totalRow.getCell(1).value = 'Total (all rows)';
    for (const key of ['subtotal', 'gst_total', 'freight_charge', 'installation_charge', 'service_charge', 'total_amount', 'paid']) {
      const L = colLetter(key);
      totalRow.getCell(key).value = { formula: `SUM(${L}2:${L}${last})`, result: orders.reduce((a, o) => a + num(o[key]), 0) };
    }
    totalRow.font = { bold: true };
    totalRow.eachCell((c) => { c.border = { top: { style: 'thin' } }; });
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
  }

  // ---- Items
  const wi = wb.addWorksheet('Items');
  wi.columns = [
    { header: 'Order', key: 'order', width: 16 }, { header: 'Item', key: 'item_name', width: 40 }, { header: 'Model', key: 'model_number', width: 16 },
    { header: 'Quantity', key: 'quantity', width: 10 }, { header: 'Unit price', key: 'unit_price', width: 14, style: { numFmt: money } },
    { header: 'GST %', key: 'gst_rate', width: 8 }, { header: 'Line subtotal', key: 'line_subtotal', width: 15, style: { numFmt: money } },
    { header: 'Line GST', key: 'line_gst', width: 14, style: { numFmt: money } },
  ];
  for (const it of items) wi.addRow({ ...it, order: numberOf.get(it.order_id) });
  header(wi);
  if (items.length) wi.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 8 } };

  // ---- Summary (formulas, so it follows any edits in the Orders sheet)
  const wsum = wb.addWorksheet('Summary', { views: [{ showGridLines: false }] });
  wsum.columns = [{ width: 34 }, { width: 20 }];
  const status = colLetter('status'); const total = colLetter('total_amount'); const gst = colLetter('gst_total');
  const orderCol = colLetter('order_number');
  const live = orders.filter((o) => o.status !== 'cancelled');
  const sum = (arr, k) => arr.reduce((a, o) => a + num(o[k]), 0);
  wsum.addRow(['Hospi Bazaar report']).font = { bold: true, size: 14 };
  wsum.addRow(['Period', `${range.from} to ${range.to}`]);
  wsum.addRow(['Who', party === 'admin' ? 'All orders on the platform' : party === 'hospital' ? 'Your hospital purchases' : 'Your sales']);
  if (truncated) wsum.addRow([`Only the newest ${MAX_ROWS} orders are listed. Choose a shorter period for the rest.`]).font = { color: { argb: 'FFB42318' } };
  wsum.addRow([]);
  const lines = [
    ['Orders placed', { formula: `COUNTA(Orders!${orderCol}2:${orderCol}${last})`, result: orders.length }, '0'],
    ['Cancelled orders', { formula: `COUNTIF(Orders!${status}2:${status}${last},"Cancelled")`, result: orders.length - live.length }, '0'],
    ['Order value (excluding cancelled)', { formula: `SUMIFS(Orders!${total}2:${total}${last},Orders!${status}2:${status}${last},"<>Cancelled")`, result: sum(live, 'total_amount') }, money],
    ['GST in that value', { formula: `SUMIFS(Orders!${gst}2:${gst}${last},Orders!${status}2:${status}${last},"<>Cancelled")`, result: sum(live, 'gst_total') }, money],
    ['Completed orders value', { formula: `SUMIFS(Orders!${total}2:${total}${last},Orders!${status}2:${status}${last},"Completed")`, result: sum(orders.filter((o) => o.status === 'completed'), 'total_amount') }, money],
  ];
  if (party !== 'hospital' && orders.length) {
    const feeCol = colLetter('platform_fee');
    const payoutCol = colLetter('payout_status');
    const earned = orders.filter((o) => o.status === 'completed' && ['eligible', 'released'].includes(o.payout_status));
    const pending = orders.filter((o) => o.status !== 'cancelled' && o.payout_status === 'held');
    lines.push(
      ['Platform fee earned (completed)', { formula: `SUMIFS(Orders!${feeCol}2:${feeCol}${last},Orders!${status}2:${status}${last},"Completed",Orders!${payoutCol}2:${payoutCol}${last},"Eligible")+SUMIFS(Orders!${feeCol}2:${feeCol}${last},Orders!${status}2:${status}${last},"Completed",Orders!${payoutCol}2:${payoutCol}${last},"Released")`, result: sum(earned, 'platform_fee') }, money],
      ['Platform fee pending (held)', { formula: `SUMIFS(Orders!${feeCol}2:${feeCol}${last},Orders!${status}2:${status}${last},"<>Cancelled",Orders!${payoutCol}2:${payoutCol}${last},"Held")`, result: sum(pending, 'platform_fee') }, money]
    );
  }
  for (const [k, v, fmt] of lines) { const r = wsum.addRow([k, v]); r.getCell(2).numFmt = fmt; r.getCell(2).alignment = { horizontal: 'right' }; }
  wsum.addRow([]);
  wsum.addRow(['Amounts are in Indian rupees. Order status and totals are as of the time of download.']).font = { italic: true, color: { argb: 'FF5C6D68' } };

  wb.views = [{ activeTab: 0 }];
  const buf = await wb.xlsx.writeBuffer();
  res.set({
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="hospi-bazaar-orders-${range.from}-to-${range.to}.xlsx"`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  });
  res.send(Buffer.from(buf));
}));

module.exports = router;

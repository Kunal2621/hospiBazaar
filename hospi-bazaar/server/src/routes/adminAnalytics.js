'use strict';

// Admin analytics, supplier performance, audit log reader, and category management.
// Mounted before routes/admin.js so each endpoint applies its own strict admin sub-role guard.
const express = require('express');
const ExcelJS = require('exceljs');
const { pool, withTransaction } = require('../db');
const { z, str, optionalStr } = require('../utils/validation');
const { ApiError, asyncHandler } = require('../utils/errors');
const { parsePagination, pageMeta } = require('../utils/pagination');
const { audit } = require('../utils/audit');
const realtime = require('../services/realtime');
const { authenticate, requireType, requireAdminRole } = require('../middleware/auth');
const { idParam } = require('../middleware/guards');
const { reportPeriod, inIndia, eventReport } = require('../services/reporting');

const router = express.Router();
router.use(authenticate, requireType('admin'));

const ops = requireAdminRole('support');
const catalog = requireAdminRole('catalog_manager');
const superOnly = requireAdminRole();

const dateRe = /^\d{4}-\d{2}-\d{2}$/;
const rangeSchema = z.object({
  from: z.string().regex(dateRe, 'Use YYYY-MM-DD').optional(),
  to: z.string().regex(dateRe, 'Use YYYY-MM-DD').optional(),
});

const isValidCalendarDate = (s) => {
  if (!dateRe.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

const pad = (n) => String(n).padStart(2, '0');
const utcYmd = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

function parseRange(query, defaultDays = 90) {
  const q = rangeSchema.parse({ from: query.from || undefined, to: query.to || undefined });
  const now = new Date();
  const fromDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  fromDate.setUTCDate(fromDate.getUTCDate() - (defaultDays - 1));
  const from = q.from || utcYmd(fromDate);
  const to = q.to || utcYmd(now);
  if (!isValidCalendarDate(from) || !isValidCalendarDate(to)) throw new ApiError(400, 'Invalid date');
  if (from > to) throw new ApiError(400, 'The start date must be on or before the end date');
  const spanDays = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 864e5;
  if (spanDays > 3 * 366) throw new ApiError(400, 'Choose a period of up to 3 years');
  return { from, to };
}

const num = (v) => (v === null || v === undefined ? 0 : Number(v) || 0);
const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const pct = (numerator, denominator) => (denominator > 0 ? round2((numerator / denominator) * 100) : 0);

const ANALYTICS_DEFINITIONS = {
  range_basis: 'Inclusive India calendar days (Asia/Kolkata).',
  active_buyers: 'Distinct hospitals that created at least one non-cancelled RFQ or placed at least one non-cancelled order in the selected period.',
  repeat_buyer_rate: 'Percentage of hospitals with at least one non-cancelled order in the period that have 2 or more cumulative non-cancelled orders up to the period end date.',
  rfq_response_rate: 'Percentage of RFQ-supplier invitations sent in the period where the supplier submitted a quotation or explicitly declined.',
  avg_quotations_per_rfq: 'Total submitted (non-withdrawn) quotations for RFQs created in the period divided by non-cancelled RFQs created in the period.',
  rfq_to_completed_order_rate: 'Primary KPI: percentage of non-cancelled RFQs created in the period whose awarded order reached completed status.',
  gmv: 'Sum of total_amount for all non-cancelled orders created in the period (includes GST, freight, installation, and service).',
  completed_gmv: 'Sum of total_amount for orders created in the period that are currently in completed status.',
  platform_fee_earned: 'Platform fees earned on completed legacy orders and dispatched wallet orders.',
  platform_fee_pending: 'Sum of platform_fee from supplier_payouts for non-cancelled orders created in the period whose payout status is held.',
  cancellation_rate: 'Percentage of all orders created in the period whose status is cancelled.',
  dispute_rate: 'Percentage of non-cancelled orders created in the period that have at least one dispute row.',
  negotiation_agreement_rate: 'Percentage of negotiations created in the period that reached agreed status.',
  supplier_response_rate: 'For each supplier, percentage of RFQ invitations sent in the period that were responded to (quoted or declined).',
  avg_response_hours: 'Mean hours from rfq_recipients.sent_at to rfq_recipients.responded_at for invitations sent in the period with a recorded response.',
  avg_dispatch_hours: 'Mean hours from order payment capture (or order creation if no captured timestamp) to deliveries.dispatched_at for orders created in the period.',
  avg_delivery_days: 'Mean days from deliveries.dispatched_at to deliveries.delivered_at for orders created in the period.',
  avg_ticket_resolution_hours: 'Mean hours from service_requests.created_at to service_requests.resolved_at for tickets created in the period that are resolved or closed.',
  neutrality_note: 'All supplier metrics are factual operational measurements. Hospi Bazaar does not rank or label any supplier as "best".',
};
const PERFORMANCE_DEFINITIONS = { ...ANALYTICS_DEFINITIONS, range_basis: 'Inclusive UTC calendar days.' };

const SENSITIVE_KEY_RE = /password|secret|token|signature|account_number|ifsc|authorization|api_?key/i;

function sanitizeAuditValue(raw) {
  if (raw === null || raw === undefined) return null;
  let obj = raw;
  if (typeof raw === 'string') {
    try { obj = JSON.parse(raw); } catch { return raw; }
  }
  if (Array.isArray(obj)) return obj.map(sanitizeAuditValue);
  if (obj && typeof obj === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = SENSITIVE_KEY_RE.test(k) ? '[redacted]' : sanitizeAuditValue(v);
    }
    return out;
  }
  return obj;
}

const slugify = (name) => String(name || '')
  .toLowerCase()
  .trim()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 150);

// ------------------------------------------------------------------ Advanced Analytics

// GET /api/admin/analytics?from=YYYY-MM-DD&to=YYYY-MM-DD
router.get('/analytics', ops, asyncHandler(async (req, res) => {
  const window = reportPeriod(req.query, '90d');
  const { range, period, start: from, lastDay: to } = window;

  const [
    [orderTotals],
    [payoutTotals],
    [buyerTotals],
    [rfqTotals],
    [rfqRespTotals],
    [quoteTotals],
    [negoTotals],
    [disputeTotals],
    [ticketTotals],
    [manualTotals],
    verifActions,
    [backlog],
    monthlyRows,
    categoryRows,
    [statuses],
    events,
  ] = await Promise.all([
    pool.query(
      `SELECT COUNT(*) AS orders_total,
              SUM(o.status <> 'cancelled') AS orders_active,
              SUM(o.status = 'cancelled') AS orders_cancelled,
              SUM(o.status = 'completed') AS orders_completed,
              SUM(o.status IN ('paid','dispatched','delivered','installed','completed')) AS orders_paid_or_beyond,
              SUM(o.source = 'rfq' AND o.status <> 'cancelled') AS rfq_orders,
              SUM(o.source = 'rfq' AND o.status = 'completed') AS rfq_orders_completed,
              SUM(o.created_via = 'manual_admin' AND o.status <> 'cancelled') AS manual_orders,
              COALESCE(SUM(IF(o.status <> 'cancelled', o.total_amount, 0)), 0) AS gmv,
              COALESCE(SUM(IF(o.status = 'completed', o.total_amount, 0)), 0) AS completed_gmv,
              COALESCE(SUM(IF(o.status <> 'cancelled', o.gst_total, 0)), 0) AS gst_total
         FROM orders o
        WHERE o.created_at >= ? AND o.created_at < DATE_ADD(?, INTERVAL 1 DAY)`,
      [from, to]
    ),
    pool.query(
      `SELECT COALESCE(SUM(IF(((o.order_policy_version = 1 AND o.status = 'completed' AND sp.status IN ('eligible','released')) OR (o.order_policy_version = 2 AND sp.status = 'released')), sp.platform_fee, 0)), 0) AS platform_fee_earned,
              COALESCE(SUM(IF(o.status <> 'cancelled' AND sp.status = 'held', sp.platform_fee, 0)), 0) AS platform_fee_pending,
              COALESCE(SUM(IF(sp.status = 'eligible', sp.net_amount, 0)), 0) AS payouts_eligible,
              COALESCE(SUM(IF(sp.status = 'held', sp.net_amount, 0)), 0) AS payouts_held,
              COALESCE(SUM(IF(sp.status = 'released', sp.net_amount, 0)), 0) AS payouts_released
         FROM supplier_payouts sp
         JOIN orders o ON o.id = sp.order_id
        WHERE o.created_at >= ? AND o.created_at < DATE_ADD(?, INTERVAL 1 DAY)`,
      [from, to]
    ),
    pool.query(
      `SELECT COUNT(DISTINCT t.hospital_id) AS active_buyers,
              COUNT(DISTINCT CASE WHEN o_cnt.total_orders >= 2 THEN t.hospital_id END) AS repeat_buyers,
              COUNT(DISTINCT CASE WHEN o_cnt.in_range_orders >= 1 THEN t.hospital_id END) AS ordering_buyers
         FROM (
           SELECT hospital_id FROM orders
            WHERE status <> 'cancelled' AND created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)
           UNION
           SELECT hospital_id FROM rfqs
            WHERE status <> 'cancelled' AND created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)
         ) t
         LEFT JOIN (
           SELECT hospital_id,
                  COUNT(*) AS total_orders,
                  SUM(created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)) AS in_range_orders
             FROM orders
            WHERE status <> 'cancelled' AND created_at < DATE_ADD(?, INTERVAL 1 DAY)
            GROUP BY hospital_id
         ) o_cnt ON o_cnt.hospital_id = t.hospital_id`,
      [from, to, from, to, from, to, to]
    ),
    pool.query(
      `SELECT COUNT(*) AS rfqs_total,
              SUM(r.status <> 'cancelled' AND r.status <> 'draft') AS rfqs_active,
              SUM(r.status = 'cancelled') AS rfqs_cancelled,
              SUM(r.status IN ('quotes_received','awarded')
                  OR EXISTS (SELECT 1 FROM quotations q WHERE q.rfq_id = r.id AND q.status <> 'withdrawn')) AS rfqs_quoted,
              SUM(r.status = 'awarded') AS rfqs_awarded,
              SUM(EXISTS (
                SELECT 1 FROM orders o
                 WHERE o.rfq_id = r.id AND o.status = 'completed'
              )) AS rfqs_completed
         FROM rfqs r
        WHERE r.created_at >= ? AND r.created_at < DATE_ADD(?, INTERVAL 1 DAY)`,
      [from, to]
    ),
    pool.query(
      `SELECT COUNT(*) AS invitations_sent,
              SUM(rr.status IN ('quoted','declined')) AS invitations_responded,
              SUM(rr.status = 'quoted') AS invitations_quoted,
              AVG(CASE WHEN rr.responded_at IS NOT NULL THEN TIMESTAMPDIFF(MINUTE, rr.sent_at, rr.responded_at) / 60.0 END) AS avg_response_hours
         FROM rfq_recipients rr
        WHERE rr.sent_at >= ? AND rr.sent_at < DATE_ADD(?, INTERVAL 1 DAY)`,
      [from, to]
    ),
    pool.query(
      `SELECT COUNT(*) AS quotations_submitted
         FROM quotations q
         JOIN rfqs r ON r.id = q.rfq_id
        WHERE r.created_at >= ? AND r.created_at < DATE_ADD(?, INTERVAL 1 DAY)
          AND r.status NOT IN ('cancelled','draft')
          AND q.status <> 'withdrawn'`,
      [from, to]
    ),
    pool.query(
      `SELECT COUNT(*) AS negotiations_total,
              SUM(status = 'agreed') AS negotiations_agreed,
              SUM(status = 'closed_no_deal') AS negotiations_closed_no_deal,
              SUM(status = 'open') AS negotiations_open
         FROM negotiations
        WHERE created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)`,
      [from, to]
    ),
    pool.query(
      `SELECT COUNT(DISTINCT d.order_id) AS disputed_orders,
              COUNT(*) AS disputes_total,
              SUM(d.status = 'open') AS disputes_open,
              SUM(d.status = 'resolved_refund') AS disputes_refunded,
              SUM(d.status = 'resolved_release') AS disputes_released,
              SUM(d.status = 'closed') AS disputes_closed
         FROM order_disputes d
         JOIN orders o ON o.id = d.order_id
        WHERE o.created_at >= ? AND o.created_at < DATE_ADD(?, INTERVAL 1 DAY)`,
      [from, to]
    ),
    pool.query(
      `SELECT COUNT(*) AS tickets_total,
              SUM(status NOT IN ('resolved','closed')) AS tickets_open,
              SUM(status IN ('resolved','closed')) AS tickets_resolved,
              AVG(CASE WHEN resolved_at IS NOT NULL THEN TIMESTAMPDIFF(MINUTE, created_at, resolved_at) / 60.0 END) AS avg_resolution_hours
         FROM service_requests
        WHERE created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)`,
      [from, to]
    ),
    pool.query(
      `SELECT COUNT(*) AS requests_total,
              SUM(status = 'converted') AS requests_converted,
              SUM(status = 'closed') AS requests_closed,
              SUM(status IN ('new','contacted')) AS requests_open
         FROM manual_order_requests
        WHERE created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)`,
      [from, to]
    ),
    pool.query(
      `SELECT action, COUNT(*) AS n
         FROM audit_logs
        WHERE created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)
          AND action IN ('supplier.verified','supplier.rejected','hospital.verified','hospital.rejected','product.approved','product.rejected')
        GROUP BY action`,
      [from, to]
    ),
    pool.query(
      `SELECT
         (SELECT COUNT(*) FROM supplier_verification WHERE verification_status IN ('pending','under_verification')) AS suppliers_pending,
         (SELECT MAX(DATEDIFF(UTC_TIMESTAMP(), updated_at)) FROM supplier_verification WHERE verification_status IN ('pending','under_verification')) AS suppliers_oldest_days,
         (SELECT COUNT(*) FROM hospitals WHERE verification_status = 'under_review') AS hospitals_pending,
         (SELECT MAX(DATEDIFF(UTC_TIMESTAMP(), updated_at)) FROM hospitals WHERE verification_status = 'under_review') AS hospitals_oldest_days,
         (SELECT COUNT(*) FROM products WHERE status = 'pending_approval') AS products_pending,
         (SELECT MAX(DATEDIFF(UTC_TIMESTAMP(), updated_at)) FROM products WHERE status = 'pending_approval') AS products_oldest_days,
         (SELECT COUNT(*) FROM manual_order_requests WHERE status IN ('new','contacted')) AS manual_open,
         (SELECT MAX(DATEDIFF(UTC_TIMESTAMP(), created_at)) FROM manual_order_requests WHERE status IN ('new','contacted')) AS manual_oldest_days,
         (SELECT COUNT(*) FROM order_disputes WHERE status = 'open') AS disputes_open,
         (SELECT MAX(DATEDIFF(UTC_TIMESTAMP(), created_at)) FROM order_disputes WHERE status = 'open') AS disputes_oldest_days`
    ),
    pool.query(
      `SELECT DATE_FORMAT(${inIndia('o.created_at')}, '%Y-%m') AS month,
              SUM(o.status <> 'cancelled') AS orders,
              COALESCE(SUM(IF(o.status <> 'cancelled', o.total_amount, 0)), 0) AS gmv,
              COALESCE(SUM(IF(o.status = 'completed', o.total_amount, 0)), 0) AS completed_gmv
         FROM orders o
        WHERE o.created_at >= ? AND o.created_at < DATE_ADD(?, INTERVAL 1 DAY)
        GROUP BY month
        ORDER BY month`,
      [from, to]
    ),
    pool.query(
      `SELECT c.id AS category_id, c.name AS category_name,
              COUNT(DISTINCT o.id) AS orders,
              COALESCE(SUM(oi.quantity), 0) AS units,
              COALESCE(SUM(oi.line_subtotal), 0) AS value_before_gst
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         JOIN products p ON p.id = oi.product_id
         JOIN categories c ON c.id = p.category_id
        WHERE o.status <> 'cancelled'
          AND o.created_at >= ? AND o.created_at < DATE_ADD(?, INTERVAL 1 DAY)
        GROUP BY c.id, c.name
        ORDER BY value_before_gst DESC
        LIMIT 12`,
      [from, to]
    ),
    pool.query(`SELECT o.status, COUNT(*) AS orders, SUM(o.total_amount) AS value FROM orders o
                 WHERE o.created_at >= ? AND o.created_at < ? GROUP BY o.status ORDER BY orders DESC`, [from, window.end]),
    eventReport({ party: 'admin', sql: '1 = 1', args: [] }, window),
  ]);

  const ot = orderTotals[0];
  const pt = payoutTotals[0];
  const bt = buyerTotals[0];
  const rt = rfqTotals[0];
  const rrt = rfqRespTotals[0];
  const qt = quoteTotals[0];
  const nt = negoTotals[0];
  const dt = disputeTotals[0];
  const tt = ticketTotals[0];
  const mt = manualTotals[0];
  const bl = backlog[0];

  const ordersTotal = num(ot.orders_total);
  const ordersActive = num(ot.orders_active);
  const ordersCancelled = num(ot.orders_cancelled);
  const ordersCompleted = num(ot.orders_completed);
  const gmv = round2(ot.gmv);
  const rfqsActive = num(rt.rfqs_active);
  const rfqsQuoted = num(rt.rfqs_quoted);
  const rfqsAwarded = num(rt.rfqs_awarded);
  const rfqsCompleted = num(rt.rfqs_completed);
  const invSent = num(rrt.invitations_sent);
  const invResp = num(rrt.invitations_responded);
  const quotesSub = num(qt.quotations_submitted);
  const orderingBuyers = num(bt.ordering_buyers);
  const repeatBuyers = num(bt.repeat_buyers);
  const negoTotal = num(nt.negotiations_total);
  const negoAgreed = num(nt.negotiations_agreed);
  const disputedOrders = num(dt.disputed_orders);

  const monthMap = new Map(monthlyRows[0].map((m) => [m.month, {
    month: m.month,
    orders: num(m.orders),
    gmv: round2(m.gmv),
    completed_gmv: round2(m.completed_gmv),
  }]));
  const monthly = [];
  for (let d = new Date(`${range.from.slice(0, 7)}-01T00:00:00Z`); utcYmd(d).slice(0, 7) <= range.to.slice(0, 7); d.setUTCMonth(d.getUTCMonth() + 1)) {
    const key = utcYmd(d).slice(0, 7);
    monthly.push(monthMap.get(key) || { month: key, orders: 0, gmv: 0, completed_gmv: 0 });
  }

  const actionCounts = {
    'supplier.verified': 0,
    'supplier.rejected': 0,
    'hospital.verified': 0,
    'hospital.rejected': 0,
    'product.approved': 0,
    'product.rejected': 0,
  };
  for (const row of verifActions[0]) actionCounts[row.action] = num(row.n);

  res.json({
    range,
    timezone: period.timezone,
    period,
    statuses,
    events,
    kpis: {
      active_buyers: num(bt.active_buyers),
      ordering_buyers: orderingBuyers,
      repeat_buyers: repeatBuyers,
      repeat_buyer_rate: pct(repeatBuyers, orderingBuyers),
      rfqs_total: num(rt.rfqs_total),
      rfqs_active: rfqsActive,
      rfqs_quoted: rfqsQuoted,
      rfqs_awarded: rfqsAwarded,
      rfqs_completed: rfqsCompleted,
      quotations_submitted: quotesSub,
      avg_quotations_per_rfq: rfqsActive > 0 ? round2(quotesSub / rfqsActive) : 0,
      invitations_sent: invSent,
      invitations_responded: invResp,
      rfq_response_rate: pct(invResp, invSent),
      avg_rfq_response_hours: rrt.avg_response_hours === null ? null : round2(rrt.avg_response_hours),
      rfq_to_completed_order_rate: pct(rfqsCompleted, rfqsActive),
      orders_total: ordersTotal,
      orders_active: ordersActive,
      orders_completed: ordersCompleted,
      orders_cancelled: ordersCancelled,
      rfq_orders: num(ot.rfq_orders),
      rfq_orders_completed: num(ot.rfq_orders_completed),
      manual_orders: num(ot.manual_orders),
      cancellation_rate: pct(ordersCancelled, ordersTotal),
      gmv,
      completed_gmv: round2(ot.completed_gmv),
      gst_total: round2(ot.gst_total),
      avg_order_value: ordersActive > 0 ? round2(gmv / ordersActive) : 0,
      platform_fee_earned: round2(pt.platform_fee_earned),
      platform_fee_pending: round2(pt.platform_fee_pending),
      payouts_eligible: round2(pt.payouts_eligible),
      payouts_held: round2(pt.payouts_held),
      payouts_released: round2(pt.payouts_released),
      disputed_orders: disputedOrders,
      disputes_total: num(dt.disputes_total),
      disputes_open: num(dt.disputes_open),
      dispute_rate: pct(disputedOrders, ordersActive),
      negotiations_total: negoTotal,
      negotiations_agreed: negoAgreed,
      negotiations_closed_no_deal: num(nt.negotiations_closed_no_deal),
      negotiations_open: num(nt.negotiations_open),
      negotiation_agreement_rate: pct(negoAgreed, negoTotal),
      tickets_total: num(tt.tickets_total),
      tickets_open: num(tt.tickets_open),
      tickets_resolved: num(tt.tickets_resolved),
      avg_ticket_resolution_hours: tt.avg_resolution_hours === null ? null : round2(tt.avg_resolution_hours),
      manual_requests_total: num(mt.requests_total),
      manual_requests_converted: num(mt.requests_converted),
      manual_requests_closed: num(mt.requests_closed),
    },
    funnel: [
      { key: 'rfqs_active', label: 'RFQs issued', count: rfqsActive },
      { key: 'rfqs_quoted', label: 'RFQs quoted', count: rfqsQuoted },
      { key: 'rfqs_awarded', label: 'RFQs awarded', count: rfqsAwarded },
      { key: 'orders_active', label: 'Active orders (all)', count: ordersActive },
      { key: 'orders_paid', label: 'Paid or beyond', count: num(ot.orders_paid_or_beyond) },
      { key: 'orders_completed', label: 'Completed orders', count: ordersCompleted },
      { key: 'repeat_buyers', label: 'Repeat buyers', count: repeatBuyers },
    ],
    monthly,
    categories: categoryRows[0].map((c) => ({
      category_id: c.category_id,
      category_name: c.category_name,
      orders: num(c.orders),
      units: num(c.units),
      value_before_gst: round2(c.value_before_gst),
    })),
    throughput: {
      suppliers_verified: actionCounts['supplier.verified'],
      suppliers_rejected: actionCounts['supplier.rejected'],
      hospitals_verified: actionCounts['hospital.verified'],
      hospitals_rejected: actionCounts['hospital.rejected'],
      products_approved: actionCounts['product.approved'],
      products_rejected: actionCounts['product.rejected'],
    },
    backlog: {
      suppliers_pending: num(bl.suppliers_pending),
      suppliers_oldest_days: bl.suppliers_oldest_days === null ? 0 : num(bl.suppliers_oldest_days),
      hospitals_pending: num(bl.hospitals_pending),
      hospitals_oldest_days: bl.hospitals_oldest_days === null ? 0 : num(bl.hospitals_oldest_days),
      products_pending: num(bl.products_pending),
      products_oldest_days: bl.products_oldest_days === null ? 0 : num(bl.products_oldest_days),
      manual_open: num(bl.manual_open),
      manual_oldest_days: bl.manual_oldest_days === null ? 0 : num(bl.manual_oldest_days),
      disputes_open: num(bl.disputes_open),
      disputes_oldest_days: bl.disputes_oldest_days === null ? 0 : num(bl.disputes_oldest_days),
    },
    definitions: ANALYTICS_DEFINITIONS,
  });
}));

// ------------------------------------------------------------------ Supplier Performance

const PERF_SORTS = {
  gmv_desc: 'gmv DESC, s.id ASC',
  orders_desc: 'orders_active DESC, gmv DESC, s.id ASC',
  response_desc: 'response_rate DESC, rfqs_received DESC, s.id ASC',
  disputes_desc: 'disputes_count DESC, orders_active DESC, s.id ASC',
  name_asc: 's.company_name ASC, s.id ASC',
};

const SUPPLIER_VERIF_STATUSES = ['pending', 'under_verification', 'verified', 'rejected'];

async function querySupplierPerformance({ from, to, q, status, sort, limit, offset }) {
  const where = [];
  const filterArgs = [];
  if (status) {
    where.push('sv.verification_status = ?');
    filterArgs.push(status);
  }
  if (q) {
    where.push('(s.company_name LIKE ? OR s.city LIKE ? OR s.state LIKE ? OR s.gstin LIKE ?)');
    const like = `%${q}%`;
    filterArgs.push(like, like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const orderBy = PERF_SORTS[sort] || PERF_SORTS.gmv_desc;

  const [[{ total }]] = await pool.query(
    `SELECT COUNT(*) AS total
       FROM suppliers s
       JOIN supplier_verification sv ON sv.supplier_id = s.id
      ${whereSql}`,
    filterArgs
  );

  const [rows] = await pool.query(
    `SELECT s.id, s.company_name, s.supplier_type, s.city, s.state, s.gstin,
            sv.verification_status,
            COALESCE(ord.orders_total, 0) AS orders_total,
            COALESCE(ord.orders_active, 0) AS orders_active,
            COALESCE(ord.orders_completed, 0) AS orders_completed,
            COALESCE(ord.orders_cancelled, 0) AS orders_cancelled,
            COALESCE(ord.gmv, 0) AS gmv,
            COALESCE(ord.completed_gmv, 0) AS completed_gmv,
            ord.avg_dispatch_hours,
            ord.avg_delivery_days,
            COALESCE(rfq.rfqs_received, 0) AS rfqs_received,
            COALESCE(rfq.rfqs_responded, 0) AS rfqs_responded,
            COALESCE(rfq.rfqs_quoted, 0) AS rfqs_quoted,
            rfq.avg_response_hours,
            IF(COALESCE(rfq.rfqs_received, 0) > 0, (rfq.rfqs_responded / rfq.rfqs_received) * 100, 0) AS response_rate,
            COALESCE(dis.disputes_count, 0) AS disputes_count,
            COALESCE(ref.refunds_count, 0) AS refunds_processed_count,
            COALESCE(ref.refunds_amount, 0) AS refunds_processed_amount,
            COALESCE(sr.tickets_total, 0) AS service_tickets_count,
            COALESCE(sr.tickets_open, 0) AS service_tickets_open,
            sr.avg_ticket_resolution_hours,
            COALESCE(prod.live_products, 0) AS live_products,
            COALESCE(prod.pending_products, 0) AS pending_products
       FROM suppliers s
       JOIN supplier_verification sv ON sv.supplier_id = s.id
       LEFT JOIN (
         SELECT o.supplier_id,
                COUNT(*) AS orders_total,
                SUM(o.status <> 'cancelled') AS orders_active,
                SUM(o.status = 'completed') AS orders_completed,
                SUM(o.status = 'cancelled') AS orders_cancelled,
                SUM(IF(o.status <> 'cancelled', o.total_amount, 0)) AS gmv,
                SUM(IF(o.status = 'completed', o.total_amount, 0)) AS completed_gmv,
                AVG(CASE WHEN d.dispatched_at IS NOT NULL THEN TIMESTAMPDIFF(MINUTE, COALESCE(pay.first_captured_at, o.created_at), d.dispatched_at) / 60.0 END) AS avg_dispatch_hours,
                AVG(CASE WHEN d.dispatched_at IS NOT NULL AND d.delivered_at IS NOT NULL THEN TIMESTAMPDIFF(HOUR, d.dispatched_at, d.delivered_at) / 24.0 END) AS avg_delivery_days
           FROM orders o
           LEFT JOIN deliveries d ON d.order_id = o.id
           LEFT JOIN (
             SELECT order_id, MIN(captured_at) AS first_captured_at
               FROM payments
              WHERE status IN ('captured','partially_refunded','refunded')
              GROUP BY order_id
           ) pay ON pay.order_id = o.id
          WHERE o.created_at >= ? AND o.created_at < DATE_ADD(?, INTERVAL 1 DAY)
          GROUP BY o.supplier_id
       ) ord ON ord.supplier_id = s.id
       LEFT JOIN (
         SELECT rr.supplier_id,
                COUNT(*) AS rfqs_received,
                SUM(rr.status IN ('quoted','declined')) AS rfqs_responded,
                SUM(rr.status = 'quoted') AS rfqs_quoted,
                AVG(CASE WHEN rr.responded_at IS NOT NULL THEN TIMESTAMPDIFF(MINUTE, rr.sent_at, rr.responded_at) / 60.0 END) AS avg_response_hours
           FROM rfq_recipients rr
          WHERE rr.sent_at >= ? AND rr.sent_at < DATE_ADD(?, INTERVAL 1 DAY)
          GROUP BY rr.supplier_id
       ) rfq ON rfq.supplier_id = s.id
       LEFT JOIN (
         SELECT o.supplier_id, COUNT(*) AS disputes_count
           FROM order_disputes od
           JOIN orders o ON o.id = od.order_id
          WHERE o.created_at >= ? AND o.created_at < DATE_ADD(?, INTERVAL 1 DAY)
          GROUP BY o.supplier_id
       ) dis ON dis.supplier_id = s.id
       LEFT JOIN (
         SELECT o.supplier_id, COUNT(*) AS refunds_count, SUM(r.amount) AS refunds_amount
           FROM refunds r
           JOIN payments p ON p.id = r.payment_id
           JOIN orders o ON o.id = p.order_id
          WHERE r.status = 'processed'
            AND o.created_at >= ? AND o.created_at < DATE_ADD(?, INTERVAL 1 DAY)
          GROUP BY o.supplier_id
       ) ref ON ref.supplier_id = s.id
       LEFT JOIN (
         SELECT supplier_id,
                COUNT(*) AS tickets_total,
                SUM(status NOT IN ('resolved','closed')) AS tickets_open,
                AVG(CASE WHEN resolved_at IS NOT NULL THEN TIMESTAMPDIFF(MINUTE, created_at, resolved_at) / 60.0 END) AS avg_ticket_resolution_hours
           FROM service_requests
          WHERE created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)
          GROUP BY supplier_id
       ) sr ON sr.supplier_id = s.id
       LEFT JOIN (
         SELECT supplier_id,
                SUM(status = 'approved') AS live_products,
                SUM(status = 'pending_approval') AS pending_products
           FROM products
          GROUP BY supplier_id
       ) prod ON prod.supplier_id = s.id
      ${whereSql}
      ORDER BY ${orderBy}
      LIMIT ? OFFSET ?`,
    [from, to, from, to, from, to, from, to, from, to, ...filterArgs, limit, offset]
  );

  const suppliers = rows.map((r) => {
    const ordersTotal = num(r.orders_total);
    const ordersActive = num(r.orders_active);
    const ordersCancelled = num(r.orders_cancelled);
    const gmv = round2(r.gmv);
    const rfqsReceived = num(r.rfqs_received);
    const rfqsResponded = num(r.rfqs_responded);
    const disputesCount = num(r.disputes_count);
    return {
      supplier_id: r.id,
      company_name: r.company_name,
      supplier_type: r.supplier_type,
      city: r.city,
      state: r.state,
      gstin: r.gstin,
      verification_status: r.verification_status,
      orders_total: ordersTotal,
      orders_active: ordersActive,
      orders_completed: num(r.orders_completed),
      orders_cancelled: ordersCancelled,
      cancellation_rate: pct(ordersCancelled, ordersTotal),
      gmv,
      completed_gmv: round2(r.completed_gmv),
      avg_order_value: ordersActive > 0 ? round2(gmv / ordersActive) : 0,
      rfqs_received: rfqsReceived,
      rfqs_responded: rfqsResponded,
      rfqs_quoted: num(r.rfqs_quoted),
      response_rate: pct(rfqsResponded, rfqsReceived),
      avg_response_hours: r.avg_response_hours === null ? null : round2(r.avg_response_hours),
      avg_dispatch_hours: r.avg_dispatch_hours === null ? null : round2(r.avg_dispatch_hours),
      avg_delivery_days: r.avg_delivery_days === null ? null : round2(r.avg_delivery_days),
      disputes_count: disputesCount,
      dispute_rate: pct(disputesCount, ordersActive),
      refunds_processed_count: num(r.refunds_processed_count),
      refunds_processed_amount: round2(r.refunds_processed_amount),
      service_tickets_count: num(r.service_tickets_count),
      service_tickets_open: num(r.service_tickets_open),
      avg_ticket_resolution_hours: r.avg_ticket_resolution_hours === null ? null : round2(r.avg_ticket_resolution_hours),
      live_products: num(r.live_products),
      pending_products: num(r.pending_products),
    };
  });

  return { total, suppliers };
}

// GET /api/admin/suppliers/performance
router.get('/suppliers/performance', ops, asyncHandler(async (req, res) => {
  const range = parseRange(req.query, 90);
  const { page, limit, offset } = parsePagination(req.query);
  const q = String(req.query.q || '').trim().slice(0, 100);
  const status = req.query.status ? String(req.query.status) : '';
  const sort = String(req.query.sort || 'gmv_desc');
  if (status && !SUPPLIER_VERIF_STATUSES.includes(status)) throw new ApiError(400, 'Invalid status');
  if (!PERF_SORTS[sort]) throw new ApiError(400, 'Invalid sort');

  const { total, suppliers } = await querySupplierPerformance({ ...range, q, status, sort, limit, offset });
  res.json({
    range,
    timezone: 'UTC',
    suppliers,
    definitions: PERFORMANCE_DEFINITIONS,
    ...pageMeta(total, page, limit),
  });
}));

// GET /api/admin/suppliers/performance.xlsx
router.get('/suppliers/performance.xlsx', ops, asyncHandler(async (req, res) => {
  const range = parseRange(req.query, 90);
  const q = String(req.query.q || '').trim().slice(0, 100);
  const status = req.query.status ? String(req.query.status) : '';
  const sort = String(req.query.sort || 'gmv_desc');
  if (status && !SUPPLIER_VERIF_STATUSES.includes(status)) throw new ApiError(400, 'Invalid status');
  if (!PERF_SORTS[sort]) throw new ApiError(400, 'Invalid sort');

  const { suppliers } = await querySupplierPerformance({ ...range, q, status, sort, limit: 2000, offset: 0 });
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Hospi Bazaar';
  const ws = wb.addWorksheet('Supplier Performance');
  ws.columns = [
    { header: 'Supplier', key: 'company_name', width: 28 },
    { header: 'Type', key: 'supplier_type', width: 18 },
    { header: 'City', key: 'city', width: 16 },
    { header: 'Status', key: 'verification_status', width: 18 },
    { header: 'Orders (active)', key: 'orders_active', width: 14 },
    { header: 'Completed', key: 'orders_completed', width: 12 },
    { header: 'Cancelled', key: 'orders_cancelled', width: 12 },
    { header: 'GMV (INR)', key: 'gmv', width: 16, style: { numFmt: '#,##0.00' } },
    { header: 'Completed GMV', key: 'completed_gmv', width: 16, style: { numFmt: '#,##0.00' } },
    { header: 'RFQs received', key: 'rfqs_received', width: 14 },
    { header: 'RFQs quoted', key: 'rfqs_quoted', width: 13 },
    { header: 'Response %', key: 'response_rate', width: 12 },
    { header: 'Avg response (h)', key: 'avg_response_hours', width: 15 },
    { header: 'Avg dispatch (h)', key: 'avg_dispatch_hours', width: 15 },
    { header: 'Avg delivery (d)', key: 'avg_delivery_days', width: 15 },
    { header: 'Disputes', key: 'disputes_count', width: 10 },
    { header: 'Dispute %', key: 'dispute_rate', width: 11 },
    { header: 'Refunds (INR)', key: 'refunds_processed_amount', width: 14, style: { numFmt: '#,##0.00' } },
    { header: 'Open tickets', key: 'service_tickets_open', width: 13 },
    { header: 'Live products', key: 'live_products', width: 13 },
  ];
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4A4A4A' } };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  for (const s of suppliers) ws.addRow(s);

  const defSheet = wb.addWorksheet('Definitions');
  defSheet.columns = [{ header: 'Metric', key: 'key', width: 32 }, { header: 'Definition', key: 'def', width: 90 }];
  defSheet.addRow({ key: 'Period (UTC)', def: `${range.from} to ${range.to}` });
  for (const [key, def] of Object.entries(PERFORMANCE_DEFINITIONS)) defSheet.addRow({ key, def });

  const buf = await wb.xlsx.writeBuffer();
  res.set({
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="hospi-bazaar-supplier-performance-${range.from}-to-${range.to}.xlsx"`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  });
  res.send(Buffer.from(buf));
}));

// ------------------------------------------------------------------ Audit Logs (super_admin only)

router.get('/audit-logs', superOnly, asyncHandler(async (req, res) => {
  const { page, limit, offset } = parsePagination(req.query, { defaultLimit: 25, maxLimit: 100 });
  const where = [];
  const args = [];

  const from = req.query.from ? String(req.query.from).trim() : '';
  const to = req.query.to ? String(req.query.to).trim() : '';
  if (from) {
    if (!isValidCalendarDate(from)) throw new ApiError(400, 'Invalid start date');
    where.push('al.created_at >= ?');
    args.push(from);
  }
  if (to) {
    if (!isValidCalendarDate(to)) throw new ApiError(400, 'Invalid end date');
    where.push('al.created_at < DATE_ADD(?, INTERVAL 1 DAY)');
    args.push(to);
  }
  if (from && to && from > to) throw new ApiError(400, 'The start date must be on or before the end date');

  const action = String(req.query.action || '').trim().slice(0, 80);
  if (action) {
    where.push('al.action = ?');
    args.push(action);
  }
  const entityType = String(req.query.entity_type || '').trim().slice(0, 40);
  if (entityType) {
    where.push('al.entity_type = ?');
    args.push(entityType);
  }
  if (req.query.entity_id !== undefined && req.query.entity_id !== '') {
    const eid = Number(req.query.entity_id);
    if (!Number.isInteger(eid) || eid <= 0) throw new ApiError(400, 'Invalid entity id');
    where.push('al.entity_id = ?');
    args.push(eid);
  }
  if (req.query.actor_id !== undefined && req.query.actor_id !== '') {
    const aid = Number(req.query.actor_id);
    if (!Number.isInteger(aid) || aid <= 0) throw new ApiError(400, 'Invalid actor id');
    where.push('al.actor_id = ?');
    args.push(aid);
  }
  const batchId = String(req.query.batch_id || '').trim().slice(0, 80);
  if (batchId) {
    where.push("JSON_UNQUOTE(JSON_EXTRACT(al.new_values, '$.batch_id')) = ?");
    args.push(batchId);
  }
  const q = String(req.query.q || '').trim().slice(0, 100);
  if (q) {
    where.push('(al.action LIKE ? OR al.entity_type LIKE ? OR u.full_name LIKE ? OR u.email LIKE ?)');
    const like = `%${q}%`;
    args.push(like, like, like, like);
  }

  const fromSql = 'FROM audit_logs al LEFT JOIN users u ON u.id = al.actor_id';
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${fromSql} ${whereSql}`, args);
  const [rows] = await pool.query(
    `SELECT al.id, al.actor_id, u.full_name AS actor_name, u.email AS actor_email, u.admin_role AS actor_admin_role, u.user_type AS actor_type,
            al.action, al.entity_type, al.entity_id, al.old_values, al.new_values, al.ip_address, al.created_at
       ${fromSql}
      ${whereSql}
      ORDER BY al.id DESC
      LIMIT ? OFFSET ?`,
    [...args, limit, offset]
  );

  const [[actionsRes], [entitiesRes]] = await Promise.all([
    pool.query('SELECT DISTINCT action FROM audit_logs ORDER BY action LIMIT 200'),
    pool.query('SELECT DISTINCT entity_type FROM audit_logs ORDER BY entity_type LIMIT 100'),
  ]);

  res.json({
    logs: rows.map((r) => ({
      ...r,
      old_values: sanitizeAuditValue(r.old_values),
      new_values: sanitizeAuditValue(r.new_values),
    })),
    filters: {
      actions: actionsRes.map((r) => r.action),
      entity_types: entitiesRes.map((r) => r.entity_type),
    },
    ...pageMeta(total, page, limit),
  });
}));

// ------------------------------------------------------------------ Category Management (catalog_manager / super_admin)

router.get('/categories', catalog, asyncHandler(async (_req, res) => {
  const [rows] = await pool.query(
    `SELECT c.id, c.parent_id, p.name AS parent_name, c.name, c.slug, c.sort_order, c.is_active,
            (SELECT COUNT(*) FROM products pr WHERE pr.category_id = c.id) AS product_count,
            (SELECT COUNT(*) FROM supplier_categories sc WHERE sc.category_id = c.id) AS supplier_count
       FROM categories c
       LEFT JOIN categories p ON p.id = c.parent_id
      ORDER BY COALESCE(c.parent_id, c.id), c.parent_id IS NOT NULL, c.sort_order, c.name`
  );
  res.json({ categories: rows.map((r) => ({ ...r, is_active: Boolean(r.is_active), product_count: num(r.product_count), supplier_count: num(r.supplier_count) })) });
}));

const createCategorySchema = z.object({
  name: str(150),
  slug: optionalStr(160),
  parent_id: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number().int().positive().optional()),
  sort_order: z.coerce.number().int().min(0).max(10000).default(0),
  is_active: z.boolean().default(true),
});

router.post('/categories', catalog, asyncHandler(async (req, res) => {
  const d = createCategorySchema.parse(req.body);
  const slug = slugify(d.slug || d.name);
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new ApiError(400, 'Enter a valid category slug using letters, numbers, and hyphens');
  }
  const out = await withTransaction(async (conn) => {
    if (d.parent_id) {
      const [[parent]] = await conn.query('SELECT id, parent_id FROM categories WHERE id = ?', [d.parent_id]);
      if (!parent) throw new ApiError(400, 'Selected parent category does not exist');
      if (parent.parent_id) throw new ApiError(400, 'Categories support at most two levels (group and subcategory)');
    }
    const [[dup]] = await conn.query('SELECT id FROM categories WHERE slug = ?', [slug]);
    if (dup) throw new ApiError(409, 'A category with this slug already exists');
    const [r] = await conn.query(
      'INSERT INTO categories (parent_id, name, slug, sort_order, is_active) VALUES (?, ?, ?, ?, ?)',
      [d.parent_id ?? null, d.name, slug, d.sort_order, d.is_active ? 1 : 0]
    );
    await audit(conn, {
      actorId: req.user.id,
      action: 'category.created',
      entityType: 'category',
      entityId: r.insertId,
      newValues: { name: d.name, slug, parent_id: d.parent_id ?? null, sort_order: d.sort_order, is_active: d.is_active },
      ip: req.ip,
    });
    return { id: r.insertId, name: d.name, slug, parent_id: d.parent_id ?? null, sort_order: d.sort_order, is_active: d.is_active };
  });
  realtime.catalogChanged();
  res.status(201).json({ category: out });
}));

const updateCategorySchema = z.object({
  name: str(150).optional(),
  slug: optionalStr(160),
  parent_id: z.preprocess((v) => (v === '' ? null : v), z.union([z.null(), z.coerce.number().int().positive()]).optional()),
  sort_order: z.coerce.number().int().min(0).max(10000).optional(),
  is_active: z.boolean().optional(),
});

router.patch('/categories/:id', catalog, asyncHandler(async (req, res) => {
  const id = idParam(req);
  const d = updateCategorySchema.parse(req.body);
  const out = await withTransaction(async (conn) => {
    const [[cur]] = await conn.query('SELECT * FROM categories WHERE id = ? FOR UPDATE', [id]);
    if (!cur) throw new ApiError(404, 'Category not found');

    const nextName = d.name ?? cur.name;
    const nextSlug = d.slug !== undefined ? slugify(d.slug) : cur.slug;
    if (!nextSlug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(nextSlug)) {
      throw new ApiError(400, 'Enter a valid category slug using letters, numbers, and hyphens');
    }
    if (nextSlug !== cur.slug) {
      const [[dup]] = await conn.query('SELECT id FROM categories WHERE slug = ? AND id <> ?', [nextSlug, id]);
      if (dup) throw new ApiError(409, 'A category with this slug already exists');
    }

    const nextParentId = d.parent_id !== undefined ? d.parent_id : cur.parent_id;
    if (nextParentId !== null) {
      if (Number(nextParentId) === id) throw new ApiError(400, 'A category cannot be its own parent');
      const [[parent]] = await conn.query('SELECT id, parent_id FROM categories WHERE id = ?', [nextParentId]);
      if (!parent) throw new ApiError(400, 'Selected parent category does not exist');
      if (parent.parent_id) throw new ApiError(400, 'Categories support at most two levels (group and subcategory)');
      const [[hasChildren]] = await conn.query('SELECT COUNT(*) AS n FROM categories WHERE parent_id = ?', [id]);
      if (hasChildren.n > 0) throw new ApiError(409, 'A category group with subcategories cannot be moved under another group');
    }

    const nextSort = d.sort_order ?? cur.sort_order;
    const nextActive = d.is_active !== undefined ? (d.is_active ? 1 : 0) : cur.is_active;

    await conn.query(
      'UPDATE categories SET parent_id = ?, name = ?, slug = ?, sort_order = ?, is_active = ? WHERE id = ?',
      [nextParentId, nextName, nextSlug, nextSort, nextActive, id]
    );
    await audit(conn, {
      actorId: req.user.id,
      action: 'category.updated',
      entityType: 'category',
      entityId: id,
      oldValues: { name: cur.name, slug: cur.slug, parent_id: cur.parent_id, sort_order: cur.sort_order, is_active: Boolean(cur.is_active) },
      newValues: { name: nextName, slug: nextSlug, parent_id: nextParentId, sort_order: nextSort, is_active: Boolean(nextActive) },
      ip: req.ip,
    });
    return { id, name: nextName, slug: nextSlug, parent_id: nextParentId, sort_order: nextSort, is_active: Boolean(nextActive) };
  });
  realtime.catalogChanged();
  res.json({ category: out });
}));

module.exports = router;

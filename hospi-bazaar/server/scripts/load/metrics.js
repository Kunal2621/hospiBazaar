'use strict';

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return Number(sorted[Math.max(0, Math.min(sorted.length - 1, idx))].toFixed(2));
}

function summarizeLatencies(samples) {
  if (!samples || !samples.length) {
    return { count: 0, min: 0, mean: 0, p50: 0, p90: 0, p95: 0, p99: 0, max: 0 };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    count: sorted.length,
    min: Number(sorted[0].toFixed(2)),
    mean: Number((sum / sorted.length).toFixed(2)),
    p50: percentile(sorted, 50),
    p90: percentile(sorted, 90),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: Number(sorted[sorted.length - 1].toFixed(2)),
  };
}

class StatCollector {
  constructor() {
    this.startedAt = Date.now();
    this.latencies = [];
    this.byEndpoint = new Map();
    this.statusCounts = new Map();
    this.errorTypes = new Map();
    this.total = 0;
    this.errors = 0;
    this.clientInFlight = 0;
    this.clientPeakInFlight = 0;
    this.activeWorkers = 0;
    this.peakActiveWorkers = 0;
  }

  enterWorker() {
    this.activeWorkers += 1;
    if (this.activeWorkers > this.peakActiveWorkers) this.peakActiveWorkers = this.activeWorkers;
  }

  leaveWorker() {
    this.activeWorkers = Math.max(0, this.activeWorkers - 1);
  }

  enterRequest() {
    this.clientInFlight += 1;
    if (this.clientInFlight > this.clientPeakInFlight) this.clientPeakInFlight = this.clientInFlight;
  }

  record({ label, status, durationMs, error = null, expectedStatuses = null }) {
    this.clientInFlight = Math.max(0, this.clientInFlight - 1);
    this.total += 1;
    this.latencies.push(durationMs);

    const statusKey = status > 0 ? String(status) : 'ERR';
    this.statusCounts.set(statusKey, (this.statusCounts.get(statusKey) || 0) + 1);

    const isOk = expectedStatuses
      ? expectedStatuses.includes(status)
      : status >= 200 && status < 400;
    if (!isOk) {
      this.errors += 1;
      const errKey = error || `HTTP_${status}`;
      this.errorTypes.set(errKey, (this.errorTypes.get(errKey) || 0) + 1);
    }

    let ep = this.byEndpoint.get(label);
    if (!ep) {
      ep = { latencies: [], total: 0, errors: 0, statusCounts: {} };
      this.byEndpoint.set(label, ep);
    }
    ep.latencies.push(durationMs);
    ep.total += 1;
    ep.statusCounts[statusKey] = (ep.statusCounts[statusKey] || 0) + 1;
    if (!isOk) ep.errors += 1;
  }

  snapshot() {
    const durationMs = Math.max(1, Date.now() - this.startedAt);
    const byEndpoint = {};
    for (const [label, ep] of [...this.byEndpoint.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      byEndpoint[label] = {
        total: ep.total,
        errors: ep.errors,
        errorRatePct: Number(((ep.errors / Math.max(1, ep.total)) * 100).toFixed(2)),
        statusCounts: ep.statusCounts,
        latencyMs: summarizeLatencies(ep.latencies),
      };
    }
    return {
      durationMs,
      totalRequests: this.total,
      errors: this.errors,
      errorRatePct: Number(((this.errors / Math.max(1, this.total)) * 100).toFixed(2)),
      throughputRps: Number(((this.total / durationMs) * 1000).toFixed(2)),
      clientPeakInFlight: this.clientPeakInFlight,
      clientPeakWorkers: this.peakActiveWorkers,
      statusCounts: Object.fromEntries([...this.statusCounts.entries()].sort()),
      errorTypes: Object.fromEntries([...this.errorTypes.entries()].sort()),
      latencyMs: summarizeLatencies(this.latencies),
      byEndpoint,
    };
  }
}

const MYSQL_STATUS_VARS = [
  'Threads_connected',
  'Threads_running',
  'Max_used_connections',
  'Questions',
  'Slow_queries',
  'Innodb_row_lock_waits',
  'Innodb_row_lock_time',
  'Innodb_row_lock_current_waits',
  'Innodb_buffer_pool_reads',
  'Innodb_buffer_pool_read_requests',
  'Aborted_connects',
  'Aborted_clients',
  'Connections',
];

async function readMysqlStatus(pool) {
  const placeholders = MYSQL_STATUS_VARS.map(() => '?').join(',');
  const [rows] = await pool.query(
    `SHOW GLOBAL STATUS WHERE Variable_name IN (${placeholders})`,
    MYSQL_STATUS_VARS
  );
  const out = {};
  for (const r of rows) out[r.Variable_name] = Number(r.Value);
  return out;
}

function diffMysqlStatus(before, after, durationMs) {
  const delta = {};
  const counterVars = [
    'Questions', 'Slow_queries', 'Innodb_row_lock_waits', 'Innodb_row_lock_time',
    'Innodb_buffer_pool_reads', 'Innodb_buffer_pool_read_requests',
    'Aborted_connects', 'Aborted_clients', 'Connections',
  ];
  for (const v of counterVars) delta[v] = (after[v] || 0) - (before[v] || 0);
  const seconds = Math.max(0.001, durationMs / 1000);
  return {
    snapshotAfter: {
      Threads_connected: after.Threads_connected || 0,
      Threads_running: after.Threads_running || 0,
      Max_used_connections: after.Max_used_connections || 0,
      Innodb_row_lock_current_waits: after.Innodb_row_lock_current_waits || 0,
    },
    delta,
    qps: Number((delta.Questions / seconds).toFixed(2)),
  };
}

function summarizeProcessSamples(samples) {
  if (!samples.length) return null;
  const peakRssMb = Math.max(...samples.map((s) => s.rssMb));
  const peakHeapUsedMb = Math.max(...samples.map((s) => s.heapUsedMb));
  const peakHeapTotalMb = Math.max(...samples.map((s) => s.heapTotalMb));
  const peakInFlight = Math.max(...samples.map((s) => s.peakInFlight));
  const peakSse = Math.max(...samples.map((s) => s.sseTotal));
  const peakSseAuth = Math.max(...samples.map((s) => s.sseAuthUsers));
  const peakSsePublic = Math.max(...samples.map((s) => s.ssePublic));
  const peakPoolTotal = Math.max(...samples.map((s) => s.poolTotal));
  const peakPoolQueued = Math.max(...samples.map((s) => s.poolQueued));
  const maxEventLoopP95Ms = Math.max(...samples.map((s) => s.elP95Ms));
  const maxEventLoopP99Ms = Math.max(...samples.map((s) => s.elP99Ms));
  const first = samples[0];
  const last = samples[samples.length - 1];
  const elapsedMs = Math.max(1, last.ts - first.ts);
  const cpuUserDeltaMs = last.cpuUserMs - first.cpuUserMs;
  const cpuSysDeltaMs = last.cpuSysMs - first.cpuSysMs;
  const cpuTotalPct = Number((((cpuUserDeltaMs + cpuSysDeltaMs) / elapsedMs) * 100).toFixed(1));
  return {
    samples: samples.length,
    peakRssMb: Number(peakRssMb.toFixed(1)),
    endRssMb: Number(last.rssMb.toFixed(1)),
    peakHeapUsedMb: Number(peakHeapUsedMb.toFixed(1)),
    peakHeapTotalMb: Number(peakHeapTotalMb.toFixed(1)),
    cpuUserDeltaMs: Number(cpuUserDeltaMs.toFixed(1)),
    cpuSysDeltaMs: Number(cpuSysDeltaMs.toFixed(1)),
    avgCpuPctOneCore: cpuTotalPct,
    serverPeakInFlight: peakInFlight,
    peakSse,
    peakSseAuth,
    peakSsePublic,
    peakPoolTotal,
    peakPoolQueued,
    endPoolQueued: last.poolQueued,
    maxEventLoopP95Ms: Number(maxEventLoopP95Ms.toFixed(2)),
    maxEventLoopP99Ms: Number(maxEventLoopP99Ms.toFixed(2)),
  };
}

async function runInvariants(pool) {
  const checks = [
    {
      name: 'duplicate_order_numbers',
      sql: `SELECT COUNT(*) AS n FROM (SELECT order_number FROM orders WHERE order_number IS NOT NULL GROUP BY order_number HAVING COUNT(*) > 1) t`,
      expect: 0,
    },
    {
      name: 'duplicate_po_numbers',
      sql: `SELECT COUNT(*) AS n FROM (SELECT po_number FROM orders WHERE po_number IS NOT NULL GROUP BY po_number HAVING COUNT(*) > 1) t`,
      expect: 0,
    },
    {
      name: 'order_total_mismatch',
      sql: `SELECT COUNT(*) AS n FROM orders WHERE ABS(total_amount - ROUND(subtotal + gst_total + freight_charge + installation_charge + service_charge, 2)) > 0.01`,
      expect: 0,
    },
    {
      name: 'orders_without_items',
      sql: `SELECT COUNT(*) AS n FROM orders o LEFT JOIN order_items oi ON oi.order_id = o.id WHERE oi.id IS NULL`,
      expect: 0,
    },
    {
      name: 'orders_without_status_history',
      sql: `SELECT COUNT(*) AS n FROM orders o LEFT JOIN order_status_history h ON h.order_id = o.id WHERE h.id IS NULL`,
      expect: 0,
    },
    {
      name: 'overcaptured_orders',
      sql: `SELECT COUNT(*) AS n FROM orders o JOIN (SELECT order_id, SUM(amount) AS paid FROM payments WHERE status IN ('captured','partially_refunded','refunded') GROUP BY order_id) p ON p.order_id = o.id WHERE p.paid > o.total_amount + 0.01`,
      expect: 0,
    },
    {
      name: 'paid_orders_missing_capture',
      sql: `SELECT COUNT(*) AS n FROM orders o LEFT JOIN (SELECT order_id, SUM(amount) AS paid FROM payments WHERE status = 'captured' GROUP BY order_id) p ON p.order_id = o.id WHERE o.status IN ('paid','dispatched','delivered','installed','completed') AND COALESCE(p.paid, 0) + 0.01 < o.total_amount`,
      expect: 0,
    },
    {
      name: 'paid_orders_wrong_payout_count',
      sql: `SELECT COUNT(*) AS n FROM orders o LEFT JOIN (SELECT order_id, COUNT(*) AS cnt FROM supplier_payouts GROUP BY order_id) sp ON sp.order_id = o.id WHERE o.status IN ('paid','dispatched','delivered','installed','completed') AND COALESCE(sp.cnt, 0) <> 1`,
      expect: 0,
    },
    {
      name: 'payout_net_amount_mismatch',
      sql: `SELECT COUNT(*) AS n FROM supplier_payouts WHERE ABS(net_amount - ROUND(gross_amount - platform_fee, 2)) > 0.01`,
      expect: 0,
    },
    {
      name: 'duplicate_negotiation_in_orders',
      sql: `SELECT COUNT(*) AS n FROM (SELECT negotiation_id FROM order_items WHERE negotiation_id IS NOT NULL GROUP BY negotiation_id HAVING COUNT(*) > 1) t`,
      expect: 0,
    },
    {
      name: 'negative_product_prices_or_moq',
      sql: `SELECT COUNT(*) AS n FROM products WHERE unit_price <= 0 OR min_order_qty < 1`,
      expect: 0,
    },
    {
      name: 'negative_order_item_amounts',
      sql: `SELECT COUNT(*) AS n FROM order_items WHERE quantity < 1 OR unit_price < 0 OR line_subtotal < 0 OR line_gst < 0`,
      expect: 0,
    },
    {
      name: 'negative_cart_qty_or_price',
      sql: `SELECT COUNT(*) AS n FROM cart_items WHERE quantity < 1 OR unit_price < 0`,
      expect: 0,
    },
    {
      name: 'duplicate_razorpay_payment_ids',
      sql: `SELECT COUNT(*) AS n FROM (SELECT razorpay_payment_id FROM payments WHERE razorpay_payment_id IS NOT NULL GROUP BY razorpay_payment_id HAVING COUNT(*) > 1) t`,
      expect: 0,
    },
    {
      name: 'captured_payment_without_captured_at',
      sql: `SELECT COUNT(*) AS n FROM payments WHERE status = 'captured' AND captured_at IS NULL`,
      expect: 0,
    },
  ];
  const results = [];
  let passed = true;
  for (const c of checks) {
    const [[row]] = await pool.query(c.sql);
    const actual = Number(row.n);
    const ok = actual === c.expect;
    if (!ok) passed = false;
    results.push({ name: c.name, expect: c.expect, actual, ok });
  }
  const [[counts]] = await pool.query(`
    SELECT
      (SELECT COUNT(*) FROM users) AS users,
      (SELECT COUNT(*) FROM hospitals) AS hospitals,
      (SELECT COUNT(*) FROM suppliers) AS suppliers,
      (SELECT COUNT(*) FROM products) AS products,
      (SELECT COUNT(*) FROM negotiations) AS negotiations,
      (SELECT COUNT(*) FROM orders) AS orders,
      (SELECT COUNT(*) FROM payments WHERE status = 'captured') AS captured_payments,
      (SELECT COUNT(*) FROM supplier_payouts) AS payouts,
      (SELECT COUNT(*) FROM notifications) AS notifications,
      (SELECT COUNT(*) FROM audit_logs) AS audit_logs
  `);
  return { passed, checks: results, rowCounts: counts };
}

module.exports = {
  percentile,
  summarizeLatencies,
  StatCollector,
  readMysqlStatus,
  diffMysqlStatus,
  summarizeProcessSamples,
  runInvariants,
};

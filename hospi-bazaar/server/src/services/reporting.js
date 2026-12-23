'use strict';

const { pool } = require('../db');
const { ApiError } = require('../utils/errors');
const { z } = require('../utils/validation');

const TIMEZONE = 'Asia/Kolkata';
const DAY = 86_400_000;
const dateString = /^\d{4}-\d{2}-\d{2}$/;
const filters = z.object({
  preset: z.enum(['today', 'week', 'last_week', 'month', '3m', 'fy', '12m', '30d', '90d', 'custom']).optional(),
  from: z.string().regex(dateString).optional(),
  to: z.string().regex(dateString).optional(),
  grain: z.enum(['hour', 'day', 'month']).optional(),
});

const dayText = (date) => date.toISOString().slice(0, 10);
const civil = (day) => new Date(`${day}T00:00:00Z`);
const calendarDate = (day) => {
  const date = civil(day);
  return Number.isFinite(+date) && day === dayText(date) && day >= '1000-01-01' && day < '9999-12-31';
};

function reportPeriod(query, defaultPreset, now = new Date()) {
  const { preset: selected, from: givenFrom, to: givenTo, grain: exportGrain } = filters.parse(query);
  const preset = selected || (givenFrom || givenTo ? 'custom' : defaultPreset);
  const today = civil(dayText(new Date(+now + 330 * 60_000)));
  const [year, month, weekday] = [today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDay()];
  const monthStart = (offset) => dayText(new Date(Date.UTC(year, month + offset, 1)));
  const monday = (weekday + 6) % 7;
  const daysAgo = (n) => dayText(new Date(+today - n * DAY));
  const starts = {
    today: daysAgo(0), week: daysAgo(monday), last_week: daysAgo(monday + 7),
    month: monthStart(0), '3m': monthStart(-2), '12m': monthStart(-11),
    fy: dayText(new Date(Date.UTC(month < 3 ? year - 1 : year, 3, 1))),
    '30d': daysAgo(29), '90d': daysAgo(89),
  };
  const from = preset === 'custom' ? givenFrom || starts[defaultPreset] : starts[preset];
  const to = preset === 'custom' ? givenTo || daysAgo(0) : preset === 'last_week' ? daysAgo(monday + 1) : daysAgo(0);
  if (!calendarDate(from) || !calendarDate(to)) throw new ApiError(400, 'Invalid date');
  const span = (+civil(to) - +civil(from)) / DAY;
  if (span < 0) throw new ApiError(400, 'The start date must be on or before the end date');
  if (span > 3 * 366) throw new ApiError(400, 'Choose a period of up to 3 years');
  const grain = exportGrain || (preset === 'today' ? 'hour' : preset === '3m' || span > 92 ? 'month' : 'day');
  if ((grain === 'hour' && span > 0) || (grain === 'day' && span > 92)) throw new ApiError(400, 'Choose a shorter period for this interval');
  const start = new Date(`${from}T00:00:00+05:30`);
  const lastDay = new Date(`${to}T00:00:00+05:30`);
  const end = new Date(+lastDay + DAY);
  return { range: { from, to }, period: { preset, grain, timezone: TIMEZONE }, start, lastDay, end };
}

const inIndia = (column) => `CONVERT_TZ(${column}, @@session.time_zone, '+05:30')`;
const formats = { hour: '%Y-%m-%d %H:00', day: '%Y-%m-%d', month: '%Y-%m' };

function buckets({ range, period }) {
  if (period.grain === 'hour') return Array.from({ length: 24 }, (_, h) => `${range.from} ${String(h).padStart(2, '0')}:00`);
  const keys = [];
  if (period.grain === 'month') {
    for (const day = civil(`${range.from.slice(0, 7)}-01`); dayText(day) <= range.to; day.setUTCMonth(day.getUTCMonth() + 1)) {
      keys.push(dayText(day).slice(0, 7));
    }
  } else {
    for (let time = +civil(range.from); time <= +civil(range.to); time += DAY) keys.push(dayText(new Date(time)));
  }
  return keys;
}

const ORDER = 'orders o';
const PAYOUT = 'supplier_payouts sp JOIN orders o ON o.id = sp.order_id';
const CREDITED_INSTALMENTS = '(SELECT COALESCE(SUM(pi.amount_paise), 0) / 100 FROM payout_instalments pi WHERE pi.payout_id = sp.id AND pi.credited_at IS NOT NULL)';
const MONEY = [
  { key: 'placed', label: 'Placed order value', from: ORDER, date: 'o.created_at', value: 'o.total_amount', filter: "o.status <> 'cancelled'" },
  { key: 'captured', label: 'Captured payments', from: 'payments p JOIN orders o ON o.id = p.order_id', date: 'p.captured_at', value: 'p.amount', filter: "p.status IN ('captured','partially_refunded','refunded')" },
  { key: 'refunded', label: 'Processed refunds', from: 'refunds r JOIN payments p ON p.id = r.payment_id JOIN orders o ON o.id = p.order_id', date: 'r.processed_at', value: 'r.amount', filter: "r.status = 'processed'" },
];
const PAYOUTS = [
  { key: 'held', label: 'Payout balances currently held', from: PAYOUT, date: 'sp.created_at', value: `sp.net_amount - ${CREDITED_INSTALMENTS}`, filter: "sp.status = 'held'" },
  { key: 'eligible', label: 'Outstanding dispatch payouts', from: PAYOUT, date: 'sp.eligible_at', value: `sp.net_amount - ${CREDITED_INSTALMENTS}`, filter: "sp.status = 'eligible'" },
  { key: 'released', label: 'Payouts credited', from: PAYOUT, date: 'sp.released_at', value: 'sp.net_amount', filter: 'o.dispatch_payout_policy = 0' },
];
const FEES = [
  { key: 'fee', label: 'Platform fees earned', from: PAYOUT, date: 'sp.eligible_at', value: 'sp.platform_fee', filter: "((o.order_policy_version = 1 AND sp.status IN ('eligible','released') AND o.status = 'completed') OR (o.order_policy_version = 2 AND sp.status = 'released'))" },
];

async function eventReport(scope, window) {
  const { period, start, end } = window;
  const metrics = [...MONEY, ...(scope.party === 'hospital' ? [] : PAYOUTS), ...(scope.party === 'admin' ? FEES : [])];
  const rows = await Promise.all(metrics.map(async ({ date, value, from, filter }) => {
    const [values] = await pool.query(
      `SELECT DATE_FORMAT(${inIndia(date)}, '${formats[period.grain]}') AS bucket, SUM(${value}) AS value
         FROM ${from} WHERE ${scope.sql} AND ${date} >= ? AND ${date} < ? AND ${filter} GROUP BY bucket`,
      [...scope.args, start, end]);
    return new Map(values.map((row) => [row.bucket, Math.round(row.value * 100)]));
  }));
  const released = rows[metrics.findIndex(({ key }) => key === 'released')];
  if (released) {
    const [instalments] = await pool.query(
      `SELECT DATE_FORMAT(${inIndia('pi.credited_at')}, '${formats[period.grain]}') AS bucket, SUM(pi.amount_paise) AS amount
       FROM ${PAYOUT} JOIN payout_instalments pi ON pi.payout_id = sp.id
       WHERE ${scope.sql} AND pi.credited_at >= ? AND pi.credited_at < ? GROUP BY bucket`,
      [...scope.args, start, end]);
    for (const row of instalments) released.set(row.bucket, (released.get(row.bucket) || 0) + Number(row.amount));
  }
  const totals = Object.fromEntries([...metrics.map(({ key }) => [key, 0]), ['net', 0]]);
  const series = buckets(window).map((bucket) => {
    const values = Object.fromEntries(metrics.map(({ key }, idx) => [key, rows[idx].get(bucket) || 0]));
    values.net = values.captured - values.refunded;
    for (const key of Object.keys(totals)) totals[key] += values[key];
    return { bucket, ...Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value / 100])) };
  });
  return {
    totals: Object.fromEntries(Object.entries(totals).map(([key, value]) => [key, value / 100])),
    metrics: [...metrics.slice(0, 3), { key: 'net', label: 'Net cash movement' }, ...metrics.slice(3)].map(({ key, label }) => ({ key, label })),
    series,
  };
}

module.exports = { TIMEZONE, reportPeriod, inIndia, eventReport, CREDITED_INSTALMENTS };

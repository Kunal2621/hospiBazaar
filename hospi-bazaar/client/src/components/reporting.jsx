import { numericCell, SortHeader, useTableSort } from './TableSort.jsx';
import { useState } from 'react';
import { Download } from 'lucide-react';
import { downloadFile } from '../api.js';
import { inr } from '../lib.js';
import { validate } from '../validation.js';
import { Stat, StateBadge } from './common.jsx';
import { SelectField, TextField, useToast } from './ui.jsx';

const PERIODS = [
  ['today', 'Today'], ['week', 'This week'], ['last_week', 'Last week'],
  ['month', 'This month'], ['3m', 'Last three months'],
];
const OLDER = { '30d': 'Last 30 days', '90d': 'Last 90 days', '12m': 'Last 12 months', fy: 'This financial year' };
const todayInIndia = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', dateStyle: 'short' }).format(new Date());

export function useReportFilter(initial) {
  const [preset, pick] = useState(initial);
  const [custom, setCustom] = useState(null);
  const range = custom || { from: todayInIndia(), to: todayInIndia() };
  const fromError = preset === 'custom' ? validate('from', range.from) : '';
  const toError = preset === 'custom'
    ? (validate('to', range.to) || (!fromError && range.from > range.to ? 'Choose an end date on or after the start date.' : ''))
    : '';
  const invalid = fromError || toError || '';
  const query = preset === 'custom' ? new URLSearchParams(range).toString() : `preset=${preset}`;
  return { preset, pick, range, invalid, fromError, toError, query, setCustom, hasCustom: custom !== null };
}

export function ReportFilters({ filter, displayedRange, older, dropdown = false }) {
  const { preset, pick, range, setCustom, invalid, fromError, toError, hasCustom } = filter;
  if (dropdown) {
    const options = [...PERIODS, ...older.map((key) => [key, OLDER[key]]), ['custom', 'Custom']];
    const selectPreset = (e) => {
      const next = e.target.value;
      if (next === 'custom' && !hasCustom && displayedRange?.from && displayedRange?.to) {
        setCustom({ from: displayedRange.from, to: displayedRange.to });
      }
      pick(next);
    };
    const changeCustom = (key) => (e) => {
      setCustom({ ...range, [key]: e.target.value });
      pick('custom');
    };
    return (
      <div className="report-filters report-filters--dropdown">
        <div className="report-filters__period">
          <SelectField label="Period" field="period" value={preset} onChange={selectPreset}>
            {options.map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </SelectField>
        </div>
        {preset === 'custom' && (
          <div className="report-filters__dates">
            <TextField
              rule="from"
              field="from"
              error={fromError || undefined}
              label="From (IST)"
              type="date"
              value={range.from}
              max={range.to || undefined}
              onChange={changeCustom('from')}
            />
            <TextField
              rule="to"
              field="to"
              error={toError || undefined}
              label="To (IST)"
              type="date"
              value={range.to}
              min={range.from || undefined}
              onChange={changeCustom('to')}
            />
          </div>
        )}
      </div>
    );
  }
  const dates = preset === 'custom' ? range : displayedRange || range;
  const change = (key) => (e) => {
    setCustom({ ...dates, [key]: e.target.value });
    pick('custom');
  };
  return (
    <div className="toolbar report-filters">
      <div className="segmented" role="group" aria-label="Period">
        {[...PERIODS, ...older.map((key) => [key, OLDER[key]])].map(([key, label]) => (
          <button type="button" key={key} className="segmented__item" aria-pressed={preset === key} onClick={() => pick(key)}>{label}</button>
        ))}
      </div>
      <TextField rule="from" field="from" error={!dates.from ? invalid : undefined} label="From (IST)" type="date" value={dates.from} max={dates.to} onChange={change('from')} />
      <TextField rule="to" field="to" error={dates.from ? invalid : undefined} label="To (IST)" type="date" value={dates.to} min={dates.from} onChange={change('to')} />
    </div>
  );
}

export function ReportDownload({ filter, data, loading = false }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  async function download() {
    const query = data.range && data.period
      ? new URLSearchParams({ ...data.range, grain: data.period.grain }).toString()
      : filter.query;
    setBusy(true);
    try { await downloadFile(`/reports/orders.xlsx?${query}`, 'hospi-bazaar-orders.xlsx'); }
    catch (error) { toast(error.message, 'bad'); }
    finally { setBusy(false); }
  }
  return <button type="button" className="btn btn--small" onClick={download} disabled={busy || loading || !data || Boolean(filter.invalid)}>
    <Download size={16} aria-hidden /> {busy ? 'Preparing…' : 'Download Excel'}
  </button>;
}

const COLORS = ['#aa4c00', '#315ba0', '#a35b16', '#754d91', '#ab4665', '#50712b', '#435870', '#946d03'];
const shortINR = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1, style: 'currency', currency: 'INR' });
const bucketLabel = (bucket, grain) => {
  if (grain === 'hour') return bucket.slice(-5);
  const date = new Date(`${grain === 'month' ? `${bucket}-01` : bucket}T00:00:00Z`);
  return date.toLocaleDateString('en-IN', { ...(grain === 'month' ? { year: 'numeric' } : { day: 'numeric' }), month: 'short', timeZone: 'UTC' });
};

function Trend({ events, grain, sortable }) {
  const [key, select] = useState('placed');
  const { metrics, series } = events;
  const current = metrics.find((metric) => metric.key === key) || metrics[0];
  const sort = useTableSort({ period: row => row.bucket, value: row => numericCell(row[current.key]) }, { enabled: sortable });
  const values = series.map((row) => row[current.key]);
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const scale = high - low || 1;
  const x = (i) => values.length === 1 ? 172 : 45 + i * 255 / (values.length - 1);
  const y = (value) => 108 - (value - low) * 88 / scale;
  const ticks = [...new Set([0, Math.floor((series.length - 1) / 2), series.length - 1])];
  return (
    <section className="panel report-trend">
      <div className="panel__head">
        <h2>Trend over time</h2>
        <label>Trend metric <select className="input" value={current.key} onChange={(e) => select(e.target.value)}>
          {metrics.map((metric) => <option key={metric.key} value={metric.key}>{metric.label}</option>)}
        </select></label>
      </div>
      <svg viewBox="0 0 325 142" aria-hidden="true" className="report-line">
        <path d={`M45 20V108H300 M45 ${y(0)}H300`} stroke="#71847d" strokeWidth="0.7" fill="none" />
        <text x="40" y={y(high) + 3} textAnchor="end">{shortINR.format(high)}</text>
        {low !== high && <text x="40" y={y(low) + 3} textAnchor="end">{shortINR.format(low)}</text>}
        <polyline points={values.map((value, idx) => `${x(idx)},${y(value)}`).join(' ')} fill="none" stroke={COLORS[0]} strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {values.length <= 31 && values.map((value, idx) => <circle key={series[idx].bucket} cx={x(idx)} cy={y(value)} r="2" fill={COLORS[0]} />)}
        {ticks.map((idx) => <text key={idx} x={x(idx)} y="128" textAnchor="middle">{bucketLabel(series[idx].bucket, grain)}</text>)}
      </svg>
      <details>
        <summary>View trend data</summary>
        <div className="table-wrap"><table className="table">
          <caption className="sr-only">{current.label} by {grain} in India Standard Time</caption>
          <thead><tr><SortHeader sort={sort} column="period">Period (IST)</SortHeader><SortHeader sort={sort} column="value" className="is-num">{current.label}</SortHeader></tr></thead>
          <tbody>{sort.rows(series).map((row) => <tr key={row.bucket}><th scope="row">{row.bucket}</th><td className="is-num">{inr(row[current.key])}</td></tr>)}</tbody>
        </table></div>
      </details>
    </section>
  );
}

function StatusBreakdown({ statuses }) {
  const total = statuses.reduce((sum, row) => sum + row.orders, 0);
  let start = 0;
  const arcs = statuses.map((row, idx) => {
    const end = start + row.orders / total * 100;
    const arc = `${COLORS[idx % COLORS.length]} ${start}% ${end}%`;
    start = end;
    return arc;
  });
  return (
    <section className="panel report-breakdown report-status">
      <h2>Orders by status</h2>
      {total ? <>
        <div className="report-donut" aria-hidden="true" style={{ background: `conic-gradient(${arcs.join(', ')})` }}><strong>{total}</strong></div>
        <div className="table-wrap"><table className="table">
          <thead><tr><th scope="col">Status</th><th scope="col" className="is-num">Orders</th><th scope="col" className="is-num">Value</th></tr></thead>
          <tbody>{statuses.map((row, idx) => <tr key={row.status}>
            <td><span className="report-swatch" aria-hidden="true" style={{ background: COLORS[idx % COLORS.length] }} /> <StateBadge status={row.status} /></td>
            <td className="is-num">{row.orders}</td><td className="is-num">{inr(row.value)}</td>
          </tr>)}</tbody>
        </table></div>
      </> : <p className="muted">No orders placed in this period.</p>}
    </section>
  );
}

function TopItems({ items, title }) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <section className="panel report-breakdown">
      <h2>{title}</h2>
      {items.length ? <>
        <p className="small muted">Order value before GST</p>
        <ul className="report-rank">
          {items.map((item) => <li key={item.id || item.name}>
            <div className="row row--between small"><span>{item.name}</span><strong>{inr(item.value)}</strong></div>
            <span className="report-rank-bar" aria-hidden="true" style={{ width: `${item.value / max * 100}%` }} />
          </li>)}
        </ul>
      </> : <p className="muted">No item sales in this period.</p>}
    </section>
  );
}

export function ReportingCharts({ data, items, itemTitle, party = data.party }) {
  if (!data.events?.series?.length) return null;
  const { events, range, period } = data;
  const placed = { hospital: 'Hospital purchase orders placed', supplier: 'Supplier sales orders placed', admin: 'Marketplace orders placed' };
  return (
    <div className="stack stack--lg">
      <p className="muted small report-range">{range.from} to {range.to} · India Standard Time</p>
      <div className="stats">
        {events.metrics.map(({ key, label }) => <Stat key={key} value={inr(events.totals[key])} label={key === 'placed' ? placed[party] || label : label} />)}
      </div>
      <p className="muted small">Placed order value excludes cancelled orders. Net cash movement is captures minus refunds processed in the selected period.
        {party !== 'hospital' && ' Held and ready payouts reflect their current status and are dated by creation and eligibility respectively.'}
      </p>
      <Trend events={events} grain={period.grain} sortable={party === "hospital"} />
      <div className="rgrid">
        <StatusBreakdown statuses={data.statuses} />
        <TopItems items={items} title={itemTitle} />
      </div>
    </div>
  );
}

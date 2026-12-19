import { validate } from '../../validation.js';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { useState } from 'react';
import { Download } from 'lucide-react';
import { downloadFile } from '../../api.js';
import { inr, useLoad } from '../../lib.js';
import { Alert, Loading, TextField, useToast } from '../../components/ui.jsx';
import { Empty, PageHead, Stat, StateBadge } from '../../components/common.jsx';

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function presets() {
  const now = new Date();
  const y = now.getFullYear(); const m = now.getMonth();
  const fyStart = new Date(m >= 3 ? y : y - 1, 3, 1); // Indian financial year starts 1 April
  return [
    { key: 'month', text: 'This month', from: ymd(new Date(y, m, 1)), to: ymd(now) },
    { key: '3m', text: 'Last 3 months', from: ymd(new Date(y, m - 2, 1)), to: ymd(now) },
    { key: 'fy', text: 'This financial year', from: ymd(fyStart), to: ymd(now) },
    { key: '12m', text: 'Last 12 months', from: ymd(new Date(y, m - 11, 1)), to: ymd(now) },
  ];
}

/** ₹1.2 L, ₹3.4 Cr: short enough for chart labels. */
function short(n) {
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(n >= 1e8 ? 0 : 1)} Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(n >= 1e6 ? 0 : 1)} L`;
  if (n >= 1e3) return `₹${(n / 1e3).toFixed(0)}k`;
  return `₹${Math.round(n)}`;
}
const monthText = (m) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });

export default function Reports() {
  const toast = useToast();
  const list = presets();
  const [preset, setPreset] = useState('12m');
  const [range, setRange] = useState({ from: list[3].from, to: list[3].to });
  const [busy, setBusy] = useState(false);
  const invalid = validate('from', range.from) || validate('to', range.to) ||
    (range.from > range.to ? 'Choose an end date on or after the start date.' : '');
  const { data, error, failure, reload } = useLoad(invalid ? null : `/reports/summary?from=${range.from}&to=${range.to}`);

  const pick = (p) => { setPreset(p.key); setRange({ from: p.from, to: p.to }); };
  const custom = (k) => (e) => { setPreset('custom'); setRange((r) => ({ ...r, [k]: e.target.value })); };
  async function download() {
    setBusy(true);
    try { await downloadFile(`/reports/orders.xlsx?from=${range.from}&to=${range.to}`, 'hospi-bazaar-orders.xlsx'); }
    catch (e) { toast(e.message, 'bad'); } finally { setBusy(false); }
  }

  const t = data?.totals;
  const max = data ? Math.max(1, ...data.months.map((m) => m.value)) : 1;
  const intro = data?.party === 'hospital' ? 'What your hospital has bought.' : data?.party === 'supplier' ? 'What you have sold.' : 'Orders across the whole platform.';

  return (
    <>
      <PageHead title="Reports" sub={intro}>
        <button className="btn btn--small" onClick={download} disabled={busy || !data || !!invalid}><Download size={16} aria-hidden /> {busy ? 'Preparing…' : 'Download Excel'}</button>
      </PageHead>

      <div className="toolbar" style={{ marginBottom: '1.25rem' }}>
        <div className="segmented" role="group" aria-label="Period">
          {list.map((p) => <button key={p.key} className="segmented__item" aria-pressed={preset === p.key} onClick={() => pick(p)}>{p.text}</button>)}
        </div>
        <TextField rule="from" field="from" error={!range.from ? invalid : undefined} label="From" type="date" value={range.from} max={range.to} onChange={custom('from')} />
        <TextField rule="to" field="to" error={range.from ? invalid : undefined} label="To" type="date" value={range.to} min={range.from} onChange={custom('to')} />
      </div>

      <ReadError compact failure={failure} reload={reload} />
      {!invalid && !data && !error && <Loading />}
      {data && t.orders === 0 && <Empty title="No orders in this period">Pick a longer period to see more.</Empty>}
      {data && t.orders > 0 && (
        <div className="stack stack--lg">
          <div className="stats">
            <Stat value={t.active} label={`Orders${t.cancelled ? ` (${t.cancelled} cancelled)` : ''}`} />
            <Stat value={inr(t.value)} label="Order value" />
            <Stat value={inr(t.average)} label="Average order" />
            <Stat value={inr(t.awaiting_payment)} label="Waiting for payment" />
            {data.money && <Stat value={inr(data.money.to_be_paid)} label="Supplier payouts pending" />}
            {data.money && <Stat value={inr(data.money.paid_out)} label="Supplier payouts released" />}
            {data.party === 'admin' && data.money && <Stat value={inr(data.money.platform_fee)} label="Platform fee earned" />}
            {data.party === 'admin' && data.money && <Stat value={inr(data.money.platform_fee_pending)} label="Platform fee pending" />}
          </div>

          <section className="panel" aria-label="Order value by month">
            <h2 style={{ fontSize: '1.1rem' }}>Order value by month</h2>
            <div className="rbars" role="img" aria-label={data.months.map((m) => `${monthText(m.month)}: ${inr(m.value)}`).join('. ')}>
              {data.months.map((m) => (
                <div key={m.month} className="rbar" title={`${monthText(m.month)}: ${inr(m.value)} from ${m.orders} orders`}>
                  <span className="rbar__value">{m.value ? short(m.value) : ''}</span>
                  <span className="rbar__col" style={{ height: `${Math.max(m.value ? 3 : 0, (m.value / max) * 100)}%` }} />
                  <span className="rbar__label">{monthText(m.month)}</span>
                </div>
              ))}
            </div>
          </section>

          <div className="rgrid">
            <section className="panel">
              <h2 style={{ fontSize: '1.1rem' }}>Orders by status</h2>
              <div className="table-wrap"><table className="table">
                <thead><tr><th scope="col">Status</th><th scope="col" className="is-num">Orders</th><th scope="col" className="is-num">Value</th></tr></thead>
                <tbody>{data.statuses.map((s) => <tr key={s.status}><td><StateBadge status={s.status} /></td><td className="is-num">{s.orders}</td><td className="is-num">{inr(s.value)}</td></tr>)}</tbody>
              </table></div>
            </section>
            {data.parties.map((p) => (
              <section key={p.title} className="panel">
                <h2 style={{ fontSize: '1.1rem' }}>{p.title}</h2>
                <div className="table-wrap"><table className="table">
                  <thead><tr><th scope="col">Name</th><th scope="col" className="is-num">Orders</th><th scope="col" className="is-num">Value</th></tr></thead>
                  <tbody>{p.rows.map((r) => <tr key={r.name}><td>{r.name}</td><td className="is-num">{r.orders}</td><td className="is-num">{inr(r.value)}</td></tr>)}</tbody>
                </table></div>
              </section>
            ))}
            <section className="panel">
              <h2 style={{ fontSize: '1.1rem' }}>Top items</h2>
              <div className="table-wrap"><table className="table">
                <thead><tr><th scope="col">Item</th><th scope="col" className="is-num">Units</th><th scope="col" className="is-num">Value before GST</th></tr></thead>
                <tbody>{data.products.map((r) => <tr key={r.name}><td>{r.name}</td><td className="is-num">{r.quantity}</td><td className="is-num">{inr(r.value)}</td></tr>)}</tbody>
              </table></div>
            </section>
          </div>
          <p className="muted small">Cancelled orders are left out of values. The Excel file lists every order and item in this period, with totals that recalculate if you filter it.</p>
        </div>
      )}
    </>
  );
}        
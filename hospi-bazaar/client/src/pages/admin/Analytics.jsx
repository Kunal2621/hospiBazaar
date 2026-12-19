import { useState } from 'react';
import { Link } from 'react-router-dom';
import { validate } from '../../validation.js';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { inr, useLoad } from '../../lib.js';
import { Loading, TextField } from '../../components/ui.jsx';
import { Empty, PageHead, Stat } from '../../components/common.jsx';

const pad = (n) => String(n).padStart(2, '0');
const utcYmd = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

export function utcPresets() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d30 = new Date(Date.UTC(y, m, now.getUTCDate() - 29));
  const d90 = new Date(Date.UTC(y, m, now.getUTCDate() - 89));
  const fyStart = new Date(Date.UTC(m >= 3 ? y : y - 1, 3, 1));
  const d12m = new Date(Date.UTC(y, m - 11, 1));
  const today = utcYmd(now);
  return [
    { key: '30d', text: 'Last 30 days', from: utcYmd(d30), to: today },
    { key: '90d', text: 'Last 90 days', from: utcYmd(d90), to: today },
    { key: 'fy', text: 'This FY', from: utcYmd(fyStart), to: today },
    { key: '12m', text: 'Last 12 months', from: utcYmd(d12m), to: today },
  ];
}

function shortInr(n) {
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(n >= 1e8 ? 0 : 1)} Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(n >= 1e6 ? 0 : 1)} L`;
  if (n >= 1e3) return `₹${(n / 1e3).toFixed(0)}k`;
  return `₹${Math.round(n)}`;
}

const monthText = (m) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });

export default function Analytics() {
  const list = utcPresets();
  const [preset, setPreset] = useState('90d');
  const [range, setRange] = useState({ from: list[1].from, to: list[1].to });
  const [showDefs, setShowDefs] = useState(false);

  const invalid = validate('from', range.from) || validate('to', range.to) ||
    (range.from > range.to ? 'Choose an end date on or after the start date.' : '');
  const { data, error, failure, reload } = useLoad(
    invalid ? null : `/admin/analytics?from=${range.from}&to=${range.to}`
  );

  const pick = (p) => { setPreset(p.key); setRange({ from: p.from, to: p.to }); };
  const custom = (k) => (e) => { setPreset('custom'); setRange((r) => ({ ...r, [k]: e.target.value })); };

  const k = data?.kpis;
  const maxMonth = data ? Math.max(1, ...data.monthly.map((m) => m.gmv)) : 1;
  const maxFunnel = data ? Math.max(1, ...data.funnel.map((f) => f.count)) : 1;

  return (
    <>
      <PageHead
        title="Analytics"
        sub="Procurement funnel, conversion KPIs, GMV and queue health. Date filters use inclusive UTC calendar days."
      >
        <Link to="/admin/supplier-performance" className="btn btn--quiet btn--small">Supplier performance</Link>
      </PageHead>

      <div className="toolbar" style={{ marginBottom: '1.25rem' }}>
        <div className="segmented" role="group" aria-label="Period">
          {list.map((p) => (
            <button key={p.key} type="button" className="segmented__item" aria-pressed={preset === p.key} onClick={() => pick(p)}>{p.text}</button>
          ))}
        </div>
        <TextField rule="from" field="from" error={!range.from ? invalid : undefined} label="From (UTC)" type="date" value={range.from} max={range.to} onChange={custom('from')} />
        <TextField rule="to" field="to" error={range.from ? invalid : undefined} label="To (UTC)" type="date" value={range.to} min={range.from} onChange={custom('to')} />
      </div>

      <ReadError compact failure={failure} reload={reload} />
      {!invalid && !data && !error && <Loading />}
      {data && k && (
        <div className="stack stack--lg">
          <div className="stats">
            <Stat value={`${k.rfq_to_completed_order_rate}%`} label={`RFQ → Completed (${k.rfqs_completed}/${k.rfqs_active})`} hot />
            <Stat value={inr(k.gmv)} label="GMV (excl. cancelled)" />
            <Stat value={inr(k.completed_gmv)} label="Completed GMV" />
            <Stat value={inr(k.avg_order_value)} label="Average order value" />
            <Stat value={k.active_buyers} label={`Active buyers (${k.repeat_buyers} repeat · ${k.repeat_buyer_rate}%)`} />
            <Stat value={`${k.rfq_response_rate}%`} label={`Supplier RFQ response (${k.invitations_responded}/${k.invitations_sent})`} />
            <Stat value={k.avg_quotations_per_rfq} label="Avg quotations per RFQ" />
            <Stat value={inr(k.platform_fee_earned)} label={`Platform fee earned (${inr(k.platform_fee_pending)} held)`} />
          </div>

          <div className="rgrid">
            <section className="panel" aria-label="Procurement funnel">
              <h2 style={{ fontSize: '1.1rem' }}>Procurement funnel</h2>
              <div className="stack" style={{ gap: '0.6rem' }}>
                {data.funnel.map((step) => (
                  <div key={step.key} className="funnel-row">
                    <div className="row row--between small">
                      <span>{step.label}</span>
                      <strong className="num">{step.count}</strong>
                    </div>
                    <div className="progress" aria-hidden>
                      <div className="progress__bar" style={{ width: `${Math.max(step.count ? 2 : 0, (step.count / maxFunnel) * 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
              <p className="muted small">
                Avg RFQ response time: {k.avg_rfq_response_hours !== null ? `${k.avg_rfq_response_hours} h` : '—'} ·
                {' '}Cancellation rate: {k.cancellation_rate}% ({k.orders_cancelled}/{k.orders_total}) ·
                {' '}Dispute rate: {k.dispute_rate}% ({k.disputed_orders}/{k.orders_active})
              </p>
            </section>

            <section className="panel" aria-label="Queue health and period throughput">
              <h2 style={{ fontSize: '1.1rem' }}>Queue backlog & throughput</h2>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr><th scope="col">Queue</th><th scope="col" className="is-num">Waiting</th><th scope="col" className="is-num">Oldest</th></tr>
                  </thead>
                  <tbody>
                    <tr><td><Link to="/admin/suppliers">Supplier verification</Link></td><td className="is-num">{data.backlog.suppliers_pending}</td><td className="is-num">{data.backlog.suppliers_oldest_days}d</td></tr>
                    <tr><td><Link to="/admin/hospitals">Hospital verification</Link></td><td className="is-num">{data.backlog.hospitals_pending}</td><td className="is-num">{data.backlog.hospitals_oldest_days}d</td></tr>
                    <tr><td><Link to="/admin/products">Product approvals</Link></td><td className="is-num">{data.backlog.products_pending}</td><td className="is-num">{data.backlog.products_oldest_days}d</td></tr>
                    <tr><td><Link to="/admin/manual">Manual requests</Link></td><td className="is-num">{data.backlog.manual_open}</td><td className="is-num">{data.backlog.manual_oldest_days}d</td></tr>
                    <tr><td><Link to="/admin/disputes">Open disputes</Link></td><td className="is-num">{data.backlog.disputes_open}</td><td className="is-num">{data.backlog.disputes_oldest_days}d</td></tr>
                  </tbody>
                </table>
              </div>
              <p className="muted small">
                Decisions in period: {data.throughput.suppliers_verified} suppliers verified ({data.throughput.suppliers_rejected} rejected) ·
                {' '}{data.throughput.hospitals_verified} hospitals verified ({data.throughput.hospitals_rejected} rejected) ·
                {' '}{data.throughput.products_approved} products approved ({data.throughput.products_rejected} rejected).
              </p>
            </section>
          </div>

          <section className="panel" aria-label="GMV by month">
            <h2 style={{ fontSize: '1.1rem' }}>GMV by month (UTC)</h2>
            <div className="rbars" role="img" aria-label={data.monthly.map((m) => `${monthText(m.month)}: ${inr(m.gmv)}`).join('. ')}>
              {data.monthly.map((m) => (
                <div key={m.month} className="rbar" title={`${monthText(m.month)}: ${inr(m.gmv)} GMV (${inr(m.completed_gmv)} completed) from ${m.orders} active orders`}>
                  <span className="rbar__value">{m.gmv ? shortInr(m.gmv) : ''}</span>
                  <span className="rbar__col" style={{ height: `${Math.max(m.gmv ? 3 : 0, (m.gmv / maxMonth) * 100)}%` }} />
                  <span className="rbar__label">{monthText(m.month)}</span>
                </div>
              ))}
            </div>
          </section>

          <div className="rgrid">
            <section className="panel">
              <h2 style={{ fontSize: '1.1rem' }}>Categories by value</h2>
              {data.categories.length === 0 ? <Empty title="No category sales in this period" /> : (
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th scope="col">Category</th><th scope="col" className="is-num">Orders</th><th scope="col" className="is-num">Units</th><th scope="col" className="is-num">Value excl. GST</th></tr></thead>
                    <tbody>
                      {data.categories.map((c) => (
                        <tr key={c.category_id}>
                          <td>{c.category_name}</td>
                          <td className="is-num">{c.orders}</td>
                          <td className="is-num">{c.units}</td>
                          <td className="is-num">{inr(c.value_before_gst)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="panel">
              <h2 style={{ fontSize: '1.1rem' }}>Negotiations, manual & service</h2>
              <div className="table-wrap">
                <table className="table">
                  <tbody>
                    <tr><td>Negotiations</td><td className="is-num">{k.negotiations_total} ({k.negotiations_agreed} agreed · {k.negotiation_agreement_rate}%)</td></tr>
                    <tr><td>Manual order requests</td><td className="is-num">{k.manual_requests_total} ({k.manual_requests_converted} converted · {k.manual_requests_closed} closed)</td></tr>
                    <tr><td>Manual orders placed</td><td className="is-num">{k.manual_orders}</td></tr>
                    <tr><td>Payouts released</td><td className="is-num">{inr(k.payouts_released)}</td></tr>
                    <tr><td>Payouts ready / held</td><td className="is-num">{inr(k.payouts_eligible)} / {inr(k.payouts_held)}</td></tr>
                    <tr><td>Service tickets</td><td className="is-num">{k.tickets_total} ({k.tickets_open} open · avg {k.avg_ticket_resolution_hours !== null ? `${k.avg_ticket_resolution_hours} h` : '—'})</td></tr>
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <section className="panel">
            <div className="panel__head">
              <h2 style={{ fontSize: '1.05rem' }}>Metric definitions</h2>
              <button type="button" className="btn btn--quiet btn--small" aria-expanded={showDefs} onClick={() => setShowDefs((v) => !v)}>
                {showDefs ? 'Hide definitions' : 'Show definitions'}
              </button>
            </div>
            {showDefs && (
              <dl className="facts">
                {Object.entries(data.definitions).map(([key, val]) => (
                  <div key={key} style={{ display: 'contents' }}>
                    <dt>{key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())}</dt>
                    <dd className="small">{val}</dd>
                  </div>
                ))}
              </dl>
            )}
          </section>
        </div>
      )}
    </>
  );
}

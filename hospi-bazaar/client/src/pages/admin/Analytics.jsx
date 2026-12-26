import '../../styles/admin-analytics.css';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { inr, useLoad } from '../../lib.js';
import { Loading } from '../../components/ui.jsx';
import { Empty, Pagination, Stat } from '../../components/common.jsx';
import { ReportDownload, ReportFilters, ReportingCharts, useReportFilter } from '../../components/reporting.jsx';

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

export default function Analytics() {
  const filter = useReportFilter('90d');
  const [showDefs, setShowDefs] = useState(false);
  const [categoryPage, setCategoryPage] = useState(1);
  const { data, error, failure, reload } = useLoad(filter.invalid ? null : `/admin/analytics?${filter.query}`);
  const k = data?.kpis;
  const pages = Math.ceil((data?.categories.length || 0) / 10);
  const page = Math.min(categoryPage, Math.max(1, pages));
  const maxFunnel = data ? Math.max(1, ...data.funnel.map((f) => f.count)) : 1;

  return (
    <div className="admin-analytics">
      <section className="admin-analytics__filters hb-rpt-filter-card--dropdown" aria-label="Analytics filters">
        <ReportFilters filter={filter} displayedRange={data?.range} older={['30d', '90d', 'fy', '12m']} dropdown />
        <div className="row admin-analytics__filter-actions">
          <ReportDownload filter={filter} data={data} />
          <Link to="/admin/reports" className="btn btn--quiet btn--small">Reports (IST)</Link>
          <Link to="/admin/supplier-performance" className="btn btn--quiet btn--small">Supplier performance</Link>
        </div>
      </section>

      <ReadError compact failure={failure} reload={reload} />
      {!filter.invalid && !data && !error && <Loading />}

      {data && k && (
        <div className="admin-analytics__content stack stack--lg">
          <div className="admin-analytics__charts">
            <ReportingCharts
              data={data}
              party="admin"
              itemTitle="Top categories"
              items={data.categories.map((c) => ({ id: c.category_id, name: c.category_name, value: c.value_before_gst }))}
            />
          </div>

            <section className="panel admin-analytics__card admin-analytics__card--table">
              <div className="admin-analytics__card-head">
                <h2 className="admin-analytics__title">Marketplace Analytics &amp; Category Ledger (IST)</h2>
                {data.categories.length > 0 && (
                  <span className="admin-analytics__pill">
                    {data.categories.length} {data.categories.length === 1 ? 'category' : 'categories'}
                  </span>
                )}
              </div>
              {data.categories.length === 0 ? (
                <div className="admin-analytics__empty">
                  <Empty title="No category sales in this period" />
                </div>
              ) : (
                <div className="table-wrap admin-analytics__table-wrap">
                  <table className="table admin-analytics__table">
                    <thead>
                      <tr>
                        <th scope="col">Category</th>
                        <th scope="col" className="is-num">Orders</th>
                        <th scope="col" className="is-num">Units</th>
                        <th scope="col" className="is-num">Value excl. GST</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.categories.slice((page - 1) * 10, page * 10).map((c) => (
                        <tr key={c.category_id}>
                          <td className="admin-analytics__cell-strong">{c.category_name}</td>
                          <td className="is-num">{c.orders}</td>
                          <td className="is-num">{c.units}</td>
                          <td className="is-num admin-analytics__cell-strong">{inr(c.value_before_gst)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <Pagination page={page} pages={pages} total={data.categories.length} limit={10}
                onPage={setCategoryPage} label="Category ledger pages" itemLabel={['category', 'categories']} />
            </section>

          <section className="stats admin-analytics__kpis" aria-label="Key metrics">
            <Stat value={`${k.rfq_to_completed_order_rate}%`} label={`RFQ → Completed (${k.rfqs_completed}/${k.rfqs_active})`} hot />
            <Stat value={inr(k.completed_gmv)} label="Completed GMV" />
            <Stat value={inr(k.avg_order_value)} label="Average order value" />
            <Stat value={k.active_buyers} label={`Active buyers (${k.repeat_buyers} repeat · ${k.repeat_buyer_rate}%)`} />
            <Stat value={`${k.rfq_response_rate}%`} label={`Supplier RFQ response (${k.invitations_responded}/${k.invitations_sent})`} />
            <Stat value={k.avg_quotations_per_rfq} label="Avg quotations per RFQ" />
          </section>

          <div className="rgrid admin-analytics__grid">
            <section className="panel admin-analytics__card" aria-label="Procurement funnel">
              <div className="admin-analytics__section-head">
                <h2 className="admin-analytics__title">Procurement funnel</h2>
              </div>
              <div className="admin-analytics__funnel stack">
                {data.funnel.map((step) => (
                  <div key={step.key} className="funnel-row admin-analytics__funnel-row">
                    <div className="row row--between small">
                      <span className="admin-analytics__funnel-label">{step.label}</span>
                      <strong className="num admin-analytics__funnel-count">{step.count}</strong>
                    </div>
                    <div className="progress admin-analytics__progress" aria-hidden>
                      <div
                        className="progress__bar admin-analytics__progress-bar"
                        style={{ width: `${Math.max(step.count ? 2 : 0, (step.count / maxFunnel) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <p className="admin-analytics__meta muted small">
                Avg RFQ response time: {k.avg_rfq_response_hours !== null ? `${k.avg_rfq_response_hours} h` : '—'} ·
                {' '}Cancellation rate: {k.cancellation_rate}% ({k.orders_cancelled}/{k.orders_total}) ·
                {' '}Dispute rate: {k.dispute_rate}% ({k.disputed_orders}/{k.orders_active})
              </p>
            </section>

            <section className="panel admin-analytics__card admin-analytics__card--table" aria-label="Queue health and period throughput">
              <div className="admin-analytics__card-head">
                <h2 className="admin-analytics__title">Queue backlog &amp; throughput</h2>
              </div>
              <div className="table-wrap admin-analytics__table-wrap">
                <table className="table admin-analytics__table">
                  <thead>
                    <tr>
                      <th scope="col">Queue</th>
                      <th scope="col" className="is-num">Waiting</th>
                      <th scope="col" className="is-num">Oldest</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td><Link to="/admin/suppliers">Supplier verification</Link></td>
                      <td className="is-num">{data.backlog.suppliers_pending}</td>
                      <td className="is-num">{data.backlog.suppliers_oldest_days}d</td>
                    </tr>
                    <tr>
                      <td><Link to="/admin/hospitals">Hospital verification</Link></td>
                      <td className="is-num">{data.backlog.hospitals_pending}</td>
                      <td className="is-num">{data.backlog.hospitals_oldest_days}d</td>
                    </tr>
                    <tr>
                      <td><Link to="/admin/products">Product approvals</Link></td>
                      <td className="is-num">{data.backlog.products_pending}</td>
                      <td className="is-num">{data.backlog.products_oldest_days}d</td>
                    </tr>
                    <tr>
                      <td><Link to="/admin/manual">Manual requests</Link></td>
                      <td className="is-num">{data.backlog.manual_open}</td>
                      <td className="is-num">{data.backlog.manual_oldest_days}d</td>
                    </tr>
                    <tr>
                      <td><Link to="/admin/disputes">Open disputes</Link></td>
                      <td className="is-num">{data.backlog.disputes_open}</td>
                      <td className="is-num">{data.backlog.disputes_oldest_days}d</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="admin-analytics__card-foot muted small">
                Decisions in period: {data.throughput.suppliers_verified} suppliers verified ({data.throughput.suppliers_rejected} rejected) ·
                {' '}{data.throughput.hospitals_verified} hospitals verified ({data.throughput.hospitals_rejected} rejected) ·
                {' '}{data.throughput.products_approved} products approved ({data.throughput.products_rejected} rejected).
              </p>
            </section>
          </div>

          <div className="rgrid admin-analytics__grid">
            <section className="panel admin-analytics__card admin-analytics__card--table">
              <div className="admin-analytics__card-head">
                <h2 className="admin-analytics__title">Negotiations, manual &amp; service</h2>
              </div>
              <div className="table-wrap admin-analytics__table-wrap">
                <table className="table admin-analytics__table">
                  <tbody>
                    <tr>
                      <td>Negotiations</td>
                      <td className="is-num admin-analytics__cell-strong">{k.negotiations_total} ({k.negotiations_agreed} agreed · {k.negotiation_agreement_rate}%)</td>
                    </tr>
                    <tr>
                      <td>Manual order requests</td>
                      <td className="is-num admin-analytics__cell-strong">{k.manual_requests_total} ({k.manual_requests_converted} converted · {k.manual_requests_closed} closed)</td>
                    </tr>
                    <tr>
                      <td>Manual orders placed</td>
                      <td className="is-num admin-analytics__cell-strong">{k.manual_orders}</td>
                    </tr>
                    <tr>
                      <td>Service tickets</td>
                      <td className="is-num admin-analytics__cell-strong">{k.tickets_total} ({k.tickets_open} open · avg {k.avg_ticket_resolution_hours !== null ? `${k.avg_ticket_resolution_hours} h` : '—'})</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <section className="panel admin-analytics__card">
            <div className="panel__head admin-analytics__defs-head">
              <h2 className="admin-analytics__title">Metric definitions</h2>
              <button
                type="button"
                className="btn btn--quiet btn--small"
                aria-expanded={showDefs}
                onClick={() => setShowDefs((v) => !v)}
              >
                {showDefs ? 'Hide definitions' : 'Show definitions'}
              </button>
            </div>
            {showDefs && (
              <dl className="facts admin-analytics__defs">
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
    </div>
  );
}

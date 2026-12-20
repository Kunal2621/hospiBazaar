import '../../styles/admin-supplier-performance.css';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Search } from 'lucide-react';
import { downloadFile } from '../../api.js';
import { validate } from '../../validation.js';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { inr, label, useLoad, usePageClamp } from '../../lib.js';
import { withPageParams } from '../../query.js';
import { Loading, SelectField, TextField, useToast } from '../../components/ui.jsx';
import { Empty, PageHead, Pagination, StateBadge } from '../../components/common.jsx';
import { utcPresets } from './Analytics.jsx';

const SORTS = [
  ['gmv_desc', 'Order value (high to low)'],
  ['orders_desc', 'Active orders (high to low)'],
  ['response_desc', 'RFQ response rate (high to low)'],
  ['disputes_desc', 'Disputes (high to low)'],
  ['name_asc', 'Supplier name (A–Z)'],
];

export default function SupplierPerformance() {
  const toast = useToast();
  const list = utcPresets();
  const [preset, setPreset] = useState('90d');
  const [range, setRange] = useState({ from: list[1].from, to: list[1].to });
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('gmv_desc');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [busyExport, setBusyExport] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const invalid = validate('from', range.from) || validate('to', range.to) ||
    (range.from > range.to ? 'Choose an end date on or after the start date.' : '');

  const path = invalid ? null : withPageParams('/admin/suppliers/performance', {
    page, limit: 20, from: range.from, to: range.to, ...(status && { status }), sort, ...(q && { q }),
  });
  const { data, error, failure, reload, isPlaceholderData, isFetching } = useLoad(path, { keepPrevious: true });
  usePageClamp(data, page, setPage, isPlaceholderData);

  const pick = (p) => { setPreset(p.key); setRange({ from: p.from, to: p.to }); setPage(1); };
  const custom = (k) => (e) => { setPreset('custom'); setRange((r) => ({ ...r, [k]: e.target.value })); setPage(1); };

  async function exportXlsx() {
    setBusyExport(true);
    try {
      const qs = new URLSearchParams({ from: range.from, to: range.to, sort });
      if (status) qs.set('status', status);
      if (q) qs.set('q', q);
      await downloadFile(`/admin/suppliers/performance.xlsx?${qs.toString()}`, `hospi-bazaar-supplier-performance-${range.from}-to-${range.to}.xlsx`);
    } catch (e) {
      toast(e.message, 'bad');
    } finally {
      setBusyExport(false);
    }
  }

  return (
    <div className="sp-page">
      <PageHead
        title="Supplier performance"
        sub="Factual fulfilment, RFQ responsiveness, dispute and service metrics in the selected UTC period."
      >
        <button type="button" className="btn btn--small" disabled={busyExport || !data || Boolean(invalid)} onClick={exportXlsx}>
          <Download size={16} aria-hidden /> {busyExport ? 'Preparing…' : 'Export Excel'}
        </button>
      </PageHead>

      <section className="panel sp-filters" aria-label="Performance filters">
        <div className="toolbar sp-toolbar">
          <div className="segmented" role="group" aria-label="Period">
            {list.map((p) => (
              <button key={p.key} type="button" className="segmented__item" aria-pressed={preset === p.key} onClick={() => pick(p)}>{p.text}</button>
            ))}
          </div>
          <TextField rule="from" field="from" error={!range.from ? invalid : undefined} label="From (UTC)" type="date" value={range.from} max={range.to} onChange={custom('from')} />
          <TextField rule="to" field="to" error={range.from ? invalid : undefined} label="To (UTC)" type="date" value={range.to} min={range.from} onChange={custom('to')} />
        </div>

        <div className="toolbar sp-toolbar sp-toolbar--filters">
          <div className="usearch sp-search">
            <Search size={18} aria-hidden />
            <input className="input" type="search" aria-label="Search suppliers" placeholder="Search supplier, city, state or GSTIN" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <SelectField label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">All statuses</option>
            <option value="verified">Verified</option>
            <option value="under_verification">Under verification</option>
            <option value="pending">Pending</option>
            <option value="rejected">Rejected</option>
          </SelectField>
          <SelectField label="Sort by" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}>
            {SORTS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </SelectField>
        </div>
      </section>

      <ReadError compact failure={failure} reload={reload} />
      {!invalid && !data && !error && <Loading />}
      {data && data.suppliers.length === 0 && <Empty title="No matching suppliers">Try clearing your search or status filter.</Empty>}
      {data && data.suppliers.length > 0 && (
        <>
          <section className="panel sp-card" aria-labelledby="sp-table-heading">
            <div className="sp-card__head">
              <h2 id="sp-table-heading" className="sp-card__title">Supplier SLA &amp; Service Performance</h2>
              <span className="muted small sp-card__meta">
                {data.total} {data.total === 1 ? 'supplier' : 'suppliers'} · {range.from} to {range.to} UTC
              </span>
            </div>
            <div className="table-wrap sp-table-wrap">
              <table className="table sp-table">
                <thead>
                  <tr>
                    <th>Supplier</th>
                    <th>Status</th>
                    <th className="is-num">Orders (done/cancel)</th>
                    <th className="is-num">GMV</th>
                    <th className="is-num">RFQ response</th>
                    <th className="is-num">Dispatch / Delivery</th>
                    <th className="is-num">Disputes / Refunds</th>
                    <th className="is-num">Tickets (open)</th>
                    <th className="is-num">Catalog</th>
                  </tr>
                </thead>
                <tbody>
                  {data.suppliers.map((s) => (
                    <tr key={s.supplier_id}>
                      <td>
                        <strong className="sp-supplier-name">{s.company_name}</strong>
                        <div className="muted small">{label(s.supplier_type)} · {s.city}, {s.state}</div>
                        <div className="small sp-supplier-links">
                          <Link to={`/admin/orders?supplier_id=${s.supplier_id}`}>Orders</Link>
                          <Link to="/admin/suppliers">Verification</Link>
                        </div>
                      </td>
                      <td><StateBadge status={s.verification_status} /></td>
                      <td className="is-num">
                        {s.orders_active}
                        <div className="muted small">{s.orders_completed} / {s.orders_cancelled} ({s.cancellation_rate}%)</div>
                      </td>
                      <td className="is-num">
                        {inr(s.gmv)}
                        <div className="muted small">Done {inr(s.completed_gmv)}</div>
                      </td>
                      <td className="is-num">
                        {s.rfqs_received ? `${s.response_rate}%` : '—'}
                        <div className="muted small">{s.rfqs_responded}/{s.rfqs_received} · {s.avg_response_hours !== null ? `${s.avg_response_hours}h` : '—'}</div>
                      </td>
                      <td className="is-num">
                        {s.avg_dispatch_hours !== null ? `${s.avg_dispatch_hours}h` : '—'}
                        <div className="muted small">{s.avg_delivery_days !== null ? `${s.avg_delivery_days}d transit` : '—'}</div>
                      </td>
                      <td className="is-num">
                        {s.disputes_count} ({s.dispute_rate}%)
                        <div className="muted small">{s.refunds_processed_count ? `${inr(s.refunds_processed_amount)} refunded` : 'No refunds'}</div>
                      </td>
                      <td className="is-num">
                        {s.service_tickets_count} ({s.service_tickets_open})
                        <div className="muted small">{s.avg_ticket_resolution_hours !== null ? `${s.avg_ticket_resolution_hours}h avg` : '—'}</div>
                      </td>
                      <td className="is-num">
                        {s.live_products} live
                        <div className="muted small">{s.pending_products} waiting</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="sp-card__footer">
              <Pagination page={data.page} pages={data.pages} total={data.total} limit={data.limit} busy={isPlaceholderData || isFetching} onPage={setPage} />
            </div>
          </section>
          <p className="muted small sp-note">
            {data.definitions?.neutrality_note} Dates use inclusive UTC calendar days ({range.from} to {range.to}).
          </p>
        </>
      )}
    </div>
  );
}

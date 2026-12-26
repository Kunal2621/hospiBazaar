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
import { Empty, Facts, Pagination, StateBadge } from '../../components/common.jsx';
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
      <div className="panel sp-controls">
        <details className="sp-filters">
          <summary>Reporting period (UTC)</summary>
          <div className="toolbar sp-toolbar">
            <div className="segmented" role="group" aria-label="Period">
              {list.map((p) => (
                <button key={p.key} type="button" className="segmented__item" aria-pressed={preset === p.key} onClick={() => pick(p)}>{p.text}</button>
              ))}
            </div>
            <TextField rule="from" field="from" error={!range.from ? invalid : undefined} label="From (UTC)" type="date" value={range.from} max={range.to} onChange={custom('from')} />
            <TextField rule="to" field="to" error={range.from ? invalid : undefined} label="To (UTC)" type="date" value={range.to} min={range.from} onChange={custom('to')} />
          </div>
        </details>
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
          <button type="button" className="btn btn--small" disabled={busyExport || !data || Boolean(invalid)} onClick={exportXlsx}>
            <Download size={16} aria-hidden /> {busyExport ? 'Preparing…' : 'Export Excel'}
          </button>
        </div>
      </div>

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
            <div className="table-wrap sp-table-wrap" role="region" aria-label="Supplier performance table" tabIndex={0}>
              <table role="table" className="table sp-table hb-record-table">
                <thead>
                  <tr>
                    <th>Supplier</th>
                    <th className="is-num">Dispatch</th>
                    <th className="is-num">Active Tickets</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {data.suppliers.map((s) => (
                    <tr role="row" key={s.supplier_id}>
                      <td role="cell">
                        <strong className="sp-supplier-name">{s.company_name}</strong>
                        <div className="muted small">{label(s.supplier_type)} · {s.city}, {s.state}</div>
                        <div className="small sp-supplier-links">
                          <Link to={`/admin/orders?supplier_id=${s.supplier_id}`}>Orders</Link>
                          <Link to="/admin/suppliers">Verification</Link>
                        </div>
                      </td>
                      <td role="cell" className="is-num"><span className="hb-record-label">Dispatch</span>
                        {s.avg_dispatch_hours == null ? '—' : `${s.avg_dispatch_hours}h avg`}
                        {s.avg_delivery_days != null && <div className="muted small">{s.avg_delivery_days}d transit</div>}
                      </td>
                      <td role="cell" className="is-num"><span className="hb-record-label">Active tickets</span>
                        {s.service_tickets_open ?? '—'}
                        {s.avg_ticket_resolution_hours != null && <div className="muted small">{s.avg_ticket_resolution_hours}h avg resolution</div>}
                      </td>
                      <td role="cell">
                        <details className="sp-metrics">
                          <summary>Performance metrics</summary>
                          <Facts rows={[
                            ['Status', <StateBadge status={s.verification_status} />],
                            ['Active orders', s.orders_active],
                            ['Completed orders', s.orders_completed],
                            ['Cancelled orders', s.orders_cancelled == null ? null : `${s.orders_cancelled} (${s.cancellation_rate}%)`],
                            ['GMV', s.gmv == null ? null : inr(s.gmv)],
                            ['Completed GMV', s.completed_gmv == null ? null : inr(s.completed_gmv)],
                            ['RFQ response', s.rfqs_received ? `${s.rfqs_responded}/${s.rfqs_received} (${s.response_rate}%)` : null],
                            ['Average RFQ response', s.avg_response_hours == null ? null : `${s.avg_response_hours}h`],
                            ['Disputes', s.disputes_count == null ? null : `${s.disputes_count} (${s.dispute_rate}%)`],
                            ['Processed refunds', s.refunds_processed_count ? inr(s.refunds_processed_amount) : null],
                            ['Service tickets', s.service_tickets_count],
                            ['Live listings', s.live_products],
                            ['Listings waiting for approval', s.pending_products],
                          ]} />
                        </details>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} pages={data.pages} total={data.total} limit={data.limit} busy={isPlaceholderData || isFetching} onPage={setPage} />
          </section>
          <p className="muted small sp-note">
            {data.definitions?.neutrality_note} Dates use inclusive UTC calendar days ({range.from} to {range.to}).
          </p>
        </>
      )}
    </div>
  );
}

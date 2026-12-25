import { numericCell, SortHeader, useTableSort } from '../../components/TableSort.jsx';
import '../../styles/shared-reports.css';
import { useState } from 'react';
import { useAuth } from '../../auth.jsx';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { inr, useLoad } from '../../lib.js';
import { Loading } from '../../components/ui.jsx';
import { Pagination, Stat } from '../../components/common.jsx';
import { ReportDownload, ReportFilters, ReportingCharts, useReportFilter } from '../../components/reporting.jsx';

const REPORT_PAGE_SIZE = 10;

function FinancialLedger({ events, money }) {
  const [page, setPage] = useState(1);
  const rows = events?.series || [];
  const pages = Math.ceil(rows.length / REPORT_PAGE_SIZE);
  const currentPage = Math.min(page, Math.max(1, pages));
  const first = (currentPage - 1) * REPORT_PAGE_SIZE;

  if (!rows.length) return null;
  return (
    <section className="panel hb-rpt-card" aria-labelledby="admin-financial-ledger">
      <div className="hb-rpt-card-head">
        <h2 className="hb-rpt-card-title" id="admin-financial-ledger">Marketplace Financial &amp; Fee Ledger (IST)</h2>
      </div>
      {money?.platform_fee != null && <div className="hb-rpt-card-head muted small">
        <span>Earned fee {inr(money.platform_fee)}</span>
        {money.platform_fee_pending != null && <span>Pending fee {inr(money.platform_fee_pending)}</span>}
      </div>}
      <div className="table-wrap hb-rpt-table-wrap">
        <table className="table hb-rpt-table">
          <thead><tr><th scope="col">Period (IST)</th>
            {events.metrics.map(({ key, label }) => <th key={key} scope="col" className="is-num">{label}</th>)}
          </tr></thead>
          <tbody>{rows.slice(first, first + REPORT_PAGE_SIZE).map((row) => (
            <tr key={row.bucket}><th scope="row">{row.bucket}</th>
              {events.metrics.map(({ key }) => <td key={key} className="is-num">{row[key] == null ? '—' : inr(row[key])}</td>)}
            </tr>
          ))}</tbody>
        </table>
      </div>
      <Pagination page={currentPage} pages={pages} total={rows.length} limit={REPORT_PAGE_SIZE}
        onPage={setPage} label="Financial ledger pages" itemLabel={['period', 'periods']} />
    </section>
  );
}

export default function Reports() {
  const { user } = useAuth();
  const hospital = user?.type === 'hospital_user';
  const supplier = user?.type === 'supplier_user';
  const filter = useReportFilter('12m');
  const { data, error, failure, reload, isFetching } = useLoad(filter.invalid ? null : `/reports/summary?${filter.query}`);
  const t = data?.totals;
  const partySort = useTableSort({ name: row => row.name, orders: row => numericCell(row.orders), value: row => numericCell(row.value) }, { enabled: hospital });
  const panelReport = hospital || supplier;

  return (
    <div className={hospital ? 'hb-reports hb-reports--hospital' : 'hb-reports'}>
      {panelReport && <h1 className="sr-only">{supplier ? 'Reports (IST)' : 'Procurement Reports (IST)'}</h1>}

      <section className={`hb-rpt-filter-card${hospital ? ' hb-rpt-filter-card--dropdown' : ''}`} aria-label="Report filters">
        <ReportFilters filter={filter} displayedRange={data?.range} older={['fy', '12m']} dropdown={hospital} />
        <ReportDownload filter={filter} data={data} loading={hospital && isFetching} />
      </section>

      <div className="hb-rpt-feedback">
        <ReadError compact failure={failure} reload={reload} />
      </div>

      {!filter.invalid && !data && !error && (
        <div className="hb-rpt-loading">
          <Loading />
        </div>
      )}

      {data && (
        <section className="hb-rpt-charts" aria-label="Reporting charts">
          <ReportingCharts data={data} items={data.products} itemTitle={data.party === 'hospital' ? 'Top Products / Category' : 'Top items'} />
        </section>
      )}

      {!panelReport && data && <FinancialLedger key={filter.query} events={data.events} money={data.money} />}

      {data && t.orders > 0 && (
        <div className="stack stack--lg hb-rpt-body">
          {(data.party !== 'hospital' || !data.events?.series?.length) && (
          <section className="stats hb-rpt-kpis" aria-label="Order summary">
            <div className="hb-rpt-kpi-card">
              <Stat value={t.active} label={`Orders${t.cancelled ? ` (${t.cancelled} cancelled)` : ''}`} />
            </div>
            <div className="hb-rpt-kpi-card">
              <Stat value={inr(t.average)} label="Average order" />
            </div>
            <div className="hb-rpt-kpi-card">
              <Stat value={inr(t.awaiting_payment)} label="Waiting for payment" />
            </div>
          </section>
          )}

          <div className="rgrid hb-rpt-grid">
            {data.parties.map((p) => (
              <section key={p.title} className="panel hb-rpt-card">
                <div className="hb-rpt-card-head">
                  <h2 className="hb-rpt-card-title">{p.title}</h2>
                  <span className="hb-rpt-count">
                    {p.rows.length} {p.rows.length === 1 ? 'entry' : 'entries'}
                  </span>
                </div>
                <div className="table-wrap hb-rpt-table-wrap">
                  <table className="table hb-rpt-table">
                    <thead>
                      <tr>
                        <SortHeader sort={partySort} column="name">Name</SortHeader>
                        <SortHeader sort={partySort} column="orders" className="is-num">Orders</SortHeader>
                        <SortHeader sort={partySort} column="value" className="is-num">Value</SortHeader>
                      </tr>
                    </thead>
                    <tbody>
                      {partySort.rows(p.rows).map((r) => (
                        <tr key={r.name}>
                          <td>{r.name}</td>
                          <td className="is-num">{r.orders}</td>
                          <td className="is-num">{inr(r.value)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </div>

          <div className="hb-rpt-note-bar">
            <p className="muted small hb-rpt-note">The Excel file includes orders, item lines and period activity totals.</p>
          </div>
        </div>
      )}
    </div>
  );
}

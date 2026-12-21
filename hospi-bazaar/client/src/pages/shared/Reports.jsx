import '../../styles/shared-reports.css';
import { useAuth } from '../../auth.jsx';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { inr, useLoad } from '../../lib.js';
import { Loading } from '../../components/ui.jsx';
import { PageHead, Stat } from '../../components/common.jsx';
import { ReportDownload, ReportFilters, ReportingCharts, useReportFilter } from '../../components/reporting.jsx';

export default function Reports() {
  const { user } = useAuth();
  const hospital = user?.type === 'hospital_user';
  const supplier = user?.type === 'supplier_user';
  const filter = useReportFilter('12m');
  const { data, error, failure, reload } = useLoad(filter.invalid ? null : `/reports/summary?${filter.query}`);
  const t = data?.totals;
  const intro = data?.party === 'hospital' ? 'What your hospital has bought.' : data?.party === 'supplier' ? 'What you have sold.' : 'Orders across the whole platform.';

  return (
    <div className="hb-reports">
      {hospital ? <h1 className="sr-only">Procurement Reports (IST)</h1> : <div className="hb-rpt-head">
        <PageHead title={supplier ? 'Supplier Reports (IST)' : 'Reports'} sub={intro}>
          <ReportDownload filter={filter} data={data} />
        </PageHead>
      </div>}

      <section className="hb-rpt-filter-card" aria-label="Report filters">
        <ReportFilters filter={filter} displayedRange={data?.range} older={['fy', '12m']} />
        {hospital && <ReportDownload filter={filter} data={data} />}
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
                        <th scope="col">Name</th>
                        <th scope="col" className="is-num">Orders</th>
                        <th scope="col" className="is-num">Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {p.rows.map((r) => (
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

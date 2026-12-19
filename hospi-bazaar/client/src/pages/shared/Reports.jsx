import { ReadError } from '../../components/errors/ReadError.jsx';
import { inr, useLoad } from '../../lib.js';
import { Loading } from '../../components/ui.jsx';
import { PageHead, Stat } from '../../components/common.jsx';
import { ReportDownload, ReportFilters, ReportingCharts, useReportFilter } from '../../components/reporting.jsx';

export default function Reports() {
  const filter = useReportFilter('12m');
  const { data, error, failure, reload } = useLoad(filter.invalid ? null : `/reports/summary?${filter.query}`);
  const t = data?.totals;
  const intro = data?.party === 'hospital' ? 'What your hospital has bought.' : data?.party === 'supplier' ? 'What you have sold.' : 'Orders across the whole platform.';

  return (
    <>
      <PageHead title="Reports" sub={intro}>
        <ReportDownload filter={filter} data={data} />
      </PageHead>
      <ReportFilters filter={filter} displayedRange={data?.range} older={['fy', '12m']} />
      <ReadError compact failure={failure} reload={reload} />
      {!filter.invalid && !data && !error && <Loading />}
      {data && <ReportingCharts data={data} items={data.products} itemTitle="Top items" />}
      {data && t.orders > 0 && (
        <div className="stack stack--lg">
          <div className="stats">
            <Stat value={t.active} label={`Orders${t.cancelled ? ` (${t.cancelled} cancelled)` : ''}`} />
            <Stat value={inr(t.average)} label="Average order" />
            <Stat value={inr(t.awaiting_payment)} label="Waiting for payment" />
          </div>

          <div className="rgrid">
            {data.parties.map((p) => (
              <section key={p.title} className="panel">
                <h2 style={{ fontSize: '1.1rem' }}>{p.title}</h2>
                <div className="table-wrap"><table className="table">
                  <thead><tr><th scope="col">Name</th><th scope="col" className="is-num">Orders</th><th scope="col" className="is-num">Value</th></tr></thead>
                  <tbody>{p.rows.map((r) => <tr key={r.name}><td>{r.name}</td><td className="is-num">{r.orders}</td><td className="is-num">{inr(r.value)}</td></tr>)}</tbody>
                </table></div>
              </section>
            ))}
          </div>
          <p className="muted small">The Excel file includes orders, item lines and period activity totals.</p>
        </div>
      )}
    </>
  );
}        
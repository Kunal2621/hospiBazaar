import '../../styles/admin-audit-logs.css';
import { Fragment, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { useLoad, usePageClamp } from '../../lib.js';
import { withPageParams } from '../../query.js';
import { Loading, SelectField, TextField } from '../../components/ui.jsx';
import { Empty, Pagination } from '../../components/common.jsx';

const auditTimestamp = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

export default function AuditLogs() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') || '');
  const [q, setQ] = useState(params.get('q') || '');
  const [action, setAction] = useState(params.get('action') || '');
  const [entityType, setEntityType] = useState(params.get('entity_type') || '');
  const [batchId, setBatchId] = useState(params.get('batch_id') || '');
  const [from, setFrom] = useState(params.get('from') || '');
  const [to, setTo] = useState(params.get('to') || '');
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    const urlBatch = params.get('batch_id') || '';
    if (urlBatch !== batchId) { setBatchId(urlBatch); setPage(1); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const invalid = from && to && from > to ? 'Start date must be on or before end date.' : '';
  const path = invalid ? null : withPageParams('/admin/audit-logs', {
    page, limit: 25,
    ...(q && { q }),
    ...(action && { action }),
    ...(entityType && { entity_type: entityType }),
    ...(batchId && { batch_id: batchId }),
    ...(from && { from }),
    ...(to && { to }),
  });

  const { data, error, failure, reload, isPlaceholderData, isFetching } = useLoad(path, { keepPrevious: true });
  usePageClamp(data, page, setPage, isPlaceholderData);

  function clearFilters() {
    setSearch(''); setQ(''); setAction(''); setEntityType(''); setBatchId(''); setFrom(''); setTo(''); setPage(1);
    setParams({});
  }

  return (
    <div className="audit-logs">
      <details className="audit-logs__card audit-logs__filters" open={Boolean(q || action || entityType || batchId || from || to) || undefined}>
        <summary>Audit log filters</summary>
        <div className="audit-logs__toolbar">
          <div className="usearch audit-logs__search">
            <Search size={18} aria-hidden />
            <input
              className="input"
              type="search"
              aria-label="Search audit logs"
              placeholder="Search action, entity or actor"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <SelectField label="Action" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}>
            <option value="">All actions</option>
            {(data?.filters?.actions || []).map((a) => <option key={a} value={a}>{a}</option>)}
          </SelectField>
          <SelectField label="Entity" value={entityType} onChange={(e) => { setEntityType(e.target.value); setPage(1); }}>
            <option value="">All entities</option>
            {(data?.filters?.entity_types || []).map((t) => <option key={t} value={t}>{t}</option>)}
          </SelectField>

          <TextField
            label="From (UTC)"
            type="date"
            value={from}
            max={to || undefined}
            onChange={(e) => { setFrom(e.target.value); setPage(1); }}
            error={invalid || undefined}
          />
          <TextField
            label="To (UTC)"
            type="date"
            value={to}
            min={from || undefined}
            onChange={(e) => { setTo(e.target.value); setPage(1); }}
          />
          <TextField
            label="Bulk batch ID"
            value={batchId}
            placeholder="Optional UUID"
            onChange={(e) => { setBatchId(e.target.value.trim()); setPage(1); }}
          />
          {(q || action || entityType || batchId || from || to) && (
            <button type="button" className="btn btn--quiet btn--small" onClick={clearFilters}>Clear filters</button>
          )}
        </div>
      </details>

      <ReadError compact failure={failure} reload={reload} />
      {!invalid && !data && !error && <Loading />}
      {data && data.logs.length === 0 && (
        <Empty title="No audit entries match">Try adjusting or clearing your filters.</Empty>
      )}
      {data && data.logs.length > 0 && (
        <section className="panel audit-logs__card audit-logs__ledger" aria-label="Audit log entries">
          <div className="audit-logs__card-head">
            <h2 className="audit-logs__title">Immutable Audit Logs (Admin Only)</h2>
            <span className="audit-logs__count">{data.total} {data.total === 1 ? 'event' : 'events'}</span>
          </div>

          <div className="table-wrap" role="region" aria-label="Audit log records" tabIndex={0}>
            <table role="table" className="table audit-logs__table hb-record-table">
              <thead>
                <tr>
                  <th className="audit-logs__col-expand" aria-label="Expand" />
                  <th>Timestamp (IST)</th>
                  <th>Actor</th>
                  <th>Event</th>
                  <th>Target</th>
                  <th className="audit-logs__col-end">IP</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {data.logs.map((row) => {
                  const isOpen = expanded === row.id;
                  const hasDetail = row.old_values !== null || row.new_values !== null;
                  return (
                    <Fragment key={row.id}>
                      <tr role="row" className={isOpen ? 'audit-logs__row audit-logs__row--open' : 'audit-logs__row'}>
                        <td role="cell" className="audit-logs__col-expand">
                          {hasDetail && (
                            <button
                              type="button"
                              className="icon-button audit-logs__expand-btn"
                              aria-expanded={isOpen}
                              aria-label={`${isOpen ? 'Collapse' : 'Expand'} details for audit log ${row.id}`}
                              onClick={() => setExpanded(isOpen ? null : row.id)}
                            >
                              {isOpen ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
                            </button>
                          )}
                        </td>
                        <td role="cell" className="small audit-logs__time">{row.created_at && auditTimestamp.format(new Date(row.created_at))}</td>
                        <td role="cell">
                          <span className="audit-logs__actor">{row.actor_name || 'System'}</span>
                          {row.actor_email && <div className="muted small">{row.actor_email}</div>}
                        </td>
                        <td role="cell">
                          <code className="audit-logs__action-code">{row.action}</code>
                          {row.new_values?.bulk && <span className="badge audit-logs__bulk-badge">Bulk</span>}
                        </td>
                        <td role="cell" className="small audit-logs__entity"><span className="hb-record-label">Target</span>
                          {row.entity_type}{row.entity_id !== null ? ` #${row.entity_id}` : ''}
                        </td>
                        <td role="cell" className="muted small audit-logs__col-end audit-logs__ip"><span className="hb-record-label">IP</span>
                          {row.ip_address || '—'}
                        </td>
                      </tr>
                      {isOpen && hasDetail && (
                        <tr role="row" className="audit-logs__detail-row">
                          <td role="cell" colSpan={6} className="audit-logs__detail-cell">
                            <div className="rgrid">
                              {row.old_values !== null && (
                                <div>
                                  <div className="muted small audit-logs__detail-label">Previous values</div>
                                  <pre className="audit-pre">{JSON.stringify(row.old_values, null, 2)}</pre>
                                </div>
                              )}
                              {row.new_values !== null && (
                                <div>
                                  <div className="muted small audit-logs__detail-label">New values</div>
                                  <pre className="audit-pre">{JSON.stringify(row.new_values, null, 2)}</pre>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          <Pagination
            page={data.page}
            pages={data.pages}
            total={data.total}
            limit={data.limit}
            busy={isPlaceholderData || isFetching}
            onPage={setPage}
          />
        </section>
      )}
    </div>
  );
}

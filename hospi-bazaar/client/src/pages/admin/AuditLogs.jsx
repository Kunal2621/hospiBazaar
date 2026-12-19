import { Fragment, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { dateTimeText, useLoad, usePageClamp } from '../../lib.js';
import { withPageParams } from '../../query.js';
import { Loading, SelectField, TextField } from '../../components/ui.jsx';
import { Empty, PageHead, Pagination } from '../../components/common.jsx';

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
    <>
      <PageHead
        title="Audit logs"
        sub="Read-only record of administrative, verification, catalog, user and financial state changes. Sensitive fields are redacted."
      >
        {(q || action || entityType || batchId || from || to) && (
          <button type="button" className="btn btn--quiet btn--small" onClick={clearFilters}>Clear filters</button>
        )}
      </PageHead>

      <div className="toolbar" style={{ marginBottom: '1rem' }}>
        <div className="usearch" style={{ margin: 0, flex: '1 1 14rem' }}>
          <Search size={18} aria-hidden />
          <input className="input" type="search" aria-label="Search audit logs" placeholder="Search action, entity or actor" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <SelectField label="Action" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}>
          <option value="">All actions</option>
          {(data?.filters?.actions || []).map((a) => <option key={a} value={a}>{a}</option>)}
        </SelectField>
        <SelectField label="Entity" value={entityType} onChange={(e) => { setEntityType(e.target.value); setPage(1); }}>
          <option value="">All entities</option>
          {(data?.filters?.entity_types || []).map((t) => <option key={t} value={t}>{t}</option>)}
        </SelectField>
      </div>

      <div className="toolbar" style={{ marginBottom: '1.25rem' }}>
        <TextField label="From (UTC)" type="date" value={from} max={to || undefined} onChange={(e) => { setFrom(e.target.value); setPage(1); }} error={invalid || undefined} />
        <TextField label="To (UTC)" type="date" value={to} min={from || undefined} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
        <TextField label="Bulk batch ID" value={batchId} placeholder="Optional UUID" onChange={(e) => { setBatchId(e.target.value.trim()); setPage(1); }} />
      </div>

      <ReadError compact failure={failure} reload={reload} />
      {!invalid && !data && !error && <Loading />}
      {data && data.logs.length === 0 && <Empty title="No audit entries match">Try adjusting or clearing your filters.</Empty>}
      {data && data.logs.length > 0 && (
        <>
          <div className="panel" style={{ padding: 0, overflow: 'hidden' }}>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: '2.5rem' }} aria-label="Expand" />
                    <th>When</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Entity</th>
                    <th>IP</th>
                  </tr>
                </thead>
                <tbody>
                  {data.logs.map((row) => {
                    const isOpen = expanded === row.id;
                    const hasDetail = row.old_values !== null || row.new_values !== null;
                    return (
                      <Fragment key={row.id}>
                        <tr>
                          <td>
                            {hasDetail && (
                              <button
                                type="button"
                                className="icon-button"
                                aria-expanded={isOpen}
                                aria-label={`${isOpen ? 'Collapse' : 'Expand'} details for audit log ${row.id}`}
                                onClick={() => setExpanded(isOpen ? null : row.id)}
                                style={{ width: '2rem', height: '2rem' }}
                              >
                                {isOpen ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
                              </button>
                            )}
                          </td>
                          <td className="small" style={{ whiteSpace: 'nowrap' }}>{dateTimeText(row.created_at)}</td>
                          <td>
                            {row.actor_name || 'System'}
                            {row.actor_email && <div className="muted small">{row.actor_email}</div>}
                          </td>
                          <td>
                            <code>{row.action}</code>
                            {row.new_values?.bulk && <span className="badge" style={{ marginLeft: '0.4rem' }}>Bulk</span>}
                          </td>
                          <td className="small">{row.entity_type}{row.entity_id !== null ? ` #${row.entity_id}` : ''}</td>
                          <td className="muted small">{row.ip_address || '—'}</td>
                        </tr>
                        {isOpen && hasDetail && (
                          <tr>
                            <td colSpan={6} style={{ background: '#f7f9f8' }}>
                              <div className="rgrid">
                                {row.old_values !== null && (
                                  <div>
                                    <div className="muted small" style={{ marginBottom: '0.25rem' }}>Previous values</div>
                                    <pre className="audit-pre">{JSON.stringify(row.old_values, null, 2)}</pre>
                                  </div>
                                )}
                                {row.new_values !== null && (
                                  <div>
                                    <div className="muted small" style={{ marginBottom: '0.25rem' }}>New values</div>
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
          </div>
          <Pagination page={data.page} pages={data.pages} total={data.total} limit={data.limit} busy={isPlaceholderData || isFetching} onPage={setPage} />
        </>
      )}
    </>
  );
}

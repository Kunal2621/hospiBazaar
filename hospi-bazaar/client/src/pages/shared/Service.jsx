import '../../styles/shared-service.css';
import VerifiedSupplierBadge from '../../components/VerifiedSupplierBadge.jsx';
import HospitalPageFilters from '../../components/HospitalPageFilters.jsx';
import { validate } from '../../validation.js';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { ValidatedForm } from '../../components/ValidatedForm.jsx';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { dateText, dateTimeText, label, useLoad, usePageClamp } from '../../lib.js';
import { withPageParams } from '../../query.js';
import { Alert, AreaField, Loading, SelectField, TextField, useToast } from '../../components/ui.jsx';
import { Empty, Facts, FileField, FileLink, PageHead, Pagination, StateBadge } from '../../components/common.jsx';

export function WarrantyList({ base, party }) {
  const [page, setPage] = useState(1);
  const { data, error, failure, reload, isPlaceholderData, isFetching } = useLoad(
    withPageParams('/warranties', { page, limit: 20 }),
    { keepPrevious: true }
  );
  usePageClamp(data, page, setPage, isPlaceholderData);
  return (
    <div className="hb-ws-page">
      {party === 'supplier' ? <h1 className="sr-only">Warranty Claims</h1> :
        <PageHead title="Warranty" sub="Created automatically when an order is completed." />}
      <ReadError compact failure={failure} reload={reload} />
      {!data && !error && <Loading />}
      {data && data.warranties.length === 0 && <Empty title="No warranties yet">Warranty details appear here once an order is completed.</Empty>}
      {data && data.warranties.length > 0 && (
        <section className="hb-ws-card">
          <div className="hb-ws-card__head">
            <h2 className="hb-ws-card__title">{party === 'supplier' ? 'Active Warranty Obligations' : 'Active Equipment Warranties'}</h2>
            {typeof data.total === 'number' && (
              <span className="hb-ws-meta-pill">{data.total} {data.total === 1 ? 'record' : 'records'}</span>
            )}
          </div>
          <div className="hb-ws-table-scroll">
            <table className="hb-ws-table">
              <thead>
                <tr className="hb-ws-thead-row">
                  {party === 'supplier' && <th className="hb-ws-th">Order</th>}
                  <th className="hb-ws-th">{party === 'supplier' ? 'Equipment' : 'Item'}</th>
                  <th className="hb-ws-th">{party === 'hospital' ? 'Supplier' : 'Hospital'}</th>
                  {party !== 'supplier' && <th className="hb-ws-th">Coverage / serial number</th>}
                  <th className="hb-ws-th">Covered until</th>
                  <th className="hb-ws-th hb-ws-th--num">{party === 'hospital' ? 'Action' : 'Service'}</th>
                </tr>
              </thead>
              <tbody>
                {data.warranties.map((w) => (
                  <WarrantyRow key={w.id} w={w} base={base} party={party} />
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} pages={data.pages} total={data.total} limit={data.limit} busy={isPlaceholderData || isFetching} onPage={setPage} />
        </section>
      )}
    </div>
  );
}

function WarrantyRow({ w, base, party }) {
  const [edit, setEdit] = useState(false);
  const [serial, setSerial] = useState(w.serial_number || '');
  const [date, setDate] = useState(w.installation_date ? String(w.installation_date).slice(0, 10) : '');
  const [row, setRow] = useState(w);
  const [err, setErr] = useState('');
  const toast = useToast();
  async function save(e) {
    const problem = validate('serial_number', serial) || validate('installation_date', date);
    if (problem) {
      setErr(problem);
      e.currentTarget.closest('tr')?.querySelector('input')?.focus();
      return;
    }
    setErr('');
    try {
      await api(`/warranties/${w.id}`, { method: 'PATCH', body: { serial_number: serial, installation_date: date || undefined } });
      toast('Saved');
      setEdit(false);
      setRow({ ...row, serial_number: serial });
    } catch (e) {
      setErr(e.message);
    }
  }
  return (
    <tr className="hb-ws-tr">
      {party === 'supplier' && <td className="hb-ws-td">{w.order_id ? <Link to={`${base}/orders/${w.order_id}`}>{w.order_number}</Link> : w.order_number}</td>}
      <td className="hb-ws-td">
        <div className="hb-ws-cell-strong">{w.item_name}</div>
        {party !== 'supplier' && <div className="hb-ws-cell-sub">{party === 'hospital' && w.order_id
          ? <Link to={`${base}/orders/${w.order_id}`}>{w.order_number}</Link> : w.order_number}{w.model_number ? ` · ${w.model_number}` : ''}</div>}
      </td>
      <td className="hb-ws-td">
        {party === 'hospital' ? (
          <span className="hb-ws-inline-group">{w.company_name} {Boolean(w.supplier_verified) && <VerifiedSupplierBadge />}</span>
        ) : (
          w.hospital_name
        )}
      </td>
      {party !== 'supplier' && <td className="hb-ws-td">
        {party === 'hospital' && w.warranty_months != null && <div>{w.warranty_months} months</div>}
        {edit ? (
          <div className="hb-ws-edit-stack">
            <TextField rule="serial_number" label="Serial number" value={serial} onChange={(e) => setSerial(e.target.value)} />
            <TextField rule="installation_date" type="date" label="Installation date" value={date} onChange={(e) => setDate(e.target.value)} />
            {err && <span className="field__error">{err}</span>}
          </div>
        ) : (
          row.serial_number || <span className="hb-ws-muted">Not added</span>
        )}
      </td>}
      <td className="hb-ws-td">
        <div className="hb-ws-badges">
          <span>{w.expires_on ? dateText(w.expires_on) : '—'}</span>
          {w.expired ? <span className="badge badge--bad">Expired</span> : null}
        </div>
      </td>
      <td className="hb-ws-td hb-ws-td--num">
        {party === 'supplier' && w.open_tickets != null && <span>{w.open_tickets} open</span>}
        {party === 'hospital' && (
          edit ? (
            <div className="hb-ws-actions">
              <button className="btn btn--small hb-ws-btn-primary" onClick={save}>Save</button>
              <button className="btn btn--quiet btn--small hb-ws-btn-secondary" onClick={() => setEdit(false)}>Cancel</button>
            </div>
          ) : (
            <div className="hb-ws-actions">
              <button className="btn btn--quiet btn--small hb-ws-btn-secondary" onClick={() => setEdit(true)}>Edit serial</button>
              <Link className="btn btn--small hb-ws-btn-primary" to={`${base}/service/new?warranty=${w.id}`}>Raise request</Link>
            </div>
          )
        )}
      </td>
    </tr>
  );
}

export function ServiceList({ base, party }) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const { data, error, failure, reload, isPlaceholderData, isFetching } = useLoad(
    withPageParams('/service-requests', { page, limit: 20, ...(party !== 'hospital' && status ? { status } : {}), ...(party === 'admin' ? { queue: 'external' } : {}) }),
    { keepPrevious: true }
  );
  usePageClamp(data, page, setPage, isPlaceholderData);
  const term = search.trim().toLowerCase();
  const tickets = party === 'hospital' ? data?.requests.filter(ticket =>
    (!status || ticket.status === status) && [ticket.ticket_number, ticket.item_name, ticket.issue_summary]
      .some(value => value?.toLowerCase().includes(term))) : data?.requests;
  return (
    <div className="hb-ws-page">
      {party === 'hospital' ? <div className="hospital-list-toolbar">
        <h1 className="sr-only">Service Tickets</h1>
        <HospitalPageFilters search={search} setSearch={setSearch} status={status} setStatus={setStatus}
          statuses={data?.requests.map(ticket => ticket.status) || []} placeholder="Ticket number or equipment" />
        <Link className="btn btn--quiet btn--small" to={base}>Back</Link>
        <Link className="btn btn--small hb-ws-btn-primary" to={`${base}/service/new`}>New Service Ticket</Link>
      </div> : <div className="hospital-list-toolbar">
        <h1 className="sr-only">Service &amp; Calibration Queue</h1>
        <label>Ticket status <select className="input" value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
          <option value="">All tickets</option>
          {['open', 'acknowledged', 'in_progress', 'resolved', 'closed'].map(value => <option key={value} value={value}>{label(value)}</option>)}
        </select></label>
        <Link className="btn btn--small btn--quiet" to={base}>Back</Link>
      </div>}
      <ReadError compact failure={failure} reload={reload} />
      {!data && !error && <Loading />}
      {data && data.requests.length === 0 && (
        <Empty title={party === 'supplier' && status ? 'No tickets with this status' : 'No service requests'}>
          {party === 'hospital' ? 'Raise a request from the Warranty page when something needs attention.' : 'Requests from hospitals show up here.'}
        </Empty>
      )}
      {data && data.requests.length > 0 && (
        <section className="hb-ws-card">
          <div className="hb-ws-card__head">
            <h2 className="hb-ws-card__title">{party === 'supplier' ? 'Service & Calibration Queue' : 'Service requests'}</h2>
            {typeof data.total === 'number' && (
              <span className="hb-ws-meta-pill">{data.total} {data.total === 1 ? 'ticket' : 'tickets'}</span>
            )}
          </div>
          <div className="hb-ws-table-scroll">
            <table className="hb-ws-table">
              <thead>
                <tr className="hb-ws-thead-row">
                  <th className="hb-ws-th">Ticket</th>
                  {party === 'hospital' && <th className="hb-ws-th">Equipment</th>}
                  <th className="hb-ws-th">{party === 'hospital' ? 'Supplier' : 'Hospital'}</th>
                  <th className="hb-ws-th">{party === 'hospital' ? 'Priority' : 'Item'}</th>
                  <th className="hb-ws-th">Status</th>
                  <th className="hb-ws-th hb-ws-th--num">Action</th>
                </tr>
              </thead>
              <tbody>
                {tickets.length === 0 && <tr><td colSpan={6} className="hb-ws-td">No matching tickets on this page.</td></tr>}
                {tickets.map((r) => (
                  <tr key={r.id} className="hb-ws-tr">
                    <td className="hb-ws-td">
                      <Link to={`${base}/service/${r.id}`} className="hb-ws-ticket-link">{r.ticket_number}</Link>
                      {party !== 'hospital' && <div className="hb-ws-cell-sub">{r.issue_summary}</div>}
                    </td>
                    {party === 'hospital' && <td className="hb-ws-td">
                      <div className="hb-ws-cell-main">{r.item_name}</div>
                      <div className="hb-ws-cell-sub">{r.issue_summary}</div>
                    </td>}
                    <td className="hb-ws-td">
                      {party === 'hospital' ? (
                        <span className="hb-ws-inline-group">{r.company_name || 'Hospi Bazaar support'} {Boolean(r.supplier_verified) && <VerifiedSupplierBadge />}</span>
                      ) : (
                        r.hospital_name
                      )}
                    </td>
                    <td className="hb-ws-td">
                      {party === 'hospital' ? label(r.priority) || '—' : <>
                        <div className="hb-ws-cell-main">{r.item_name}</div>
                        <div className="hb-ws-cell-sub">{dateText(r.created_at)}</div>
                      </>}
                    </td>
                    <td className="hb-ws-td">
                      <div className="hb-ws-badges">
                        <StateBadge status={r.status} />
                        {party !== 'hospital' && ['high', 'critical'].includes(r.priority) && <span className="badge badge--bad">{label(r.priority)}</span>}
                      </div>
                    </td>
                    <td className="hb-ws-td hb-ws-td--num">
                      <Link to={`${base}/service/${r.id}`} className="hb-ws-action-link">{party === 'supplier' ? 'Manage' : 'View'}</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} pages={data.pages} total={data.total} limit={data.limit} busy={isPlaceholderData || isFetching} onPage={setPage} />
        </section>
      )}
    </div>
  );
}

export function ServiceNew({ base }) {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const canReportExternal = user?.hospitalRole === 'biomedical_engineer';
  const [external, setExternal] = useState(false);
  const [equipment, setEquipment] = useState('');
  const [photo, setPhoto] = useState('');
  const { data, failure, reload } = useLoad('/warranties');
  const navigate = useNavigate();
  const toast = useToast();
  const [f, setF] = useState({ warranty_id: params.get('warranty') || '', issue_summary: '', description: '', priority: 'normal' });
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  if (!external && failure && !data && !canReportExternal) return <ReadError failure={failure} reload={reload} />;
  if (!external && !data && !failure) return <Loading />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault();
    setErrs({});
    setBusy(true);
    try {
      const { warranty_id, ...details } = f;
      const body = external
        ? { ...details, external_equipment_name: equipment, equipment_photo_url: photo }
        : { ...details, warranty_id };
      const r = await api('/service-requests', { method: 'POST', body });
      toast(r.routed_to === 'admin' ? `Request ${r.ticket_number} sent to Hospi Bazaar support` : `Request ${r.ticket_number} sent`);
      navigate(`${base}/service/${r.id}`);
    } catch (err) {
      setErrs(err instanceof ApiError && Object.keys(err.fields).length ? err.fields : { form: err.message });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="hb-ws-page">
      <PageHead title="Raise New Service / Calibration Ticket" />
      {canReportExternal && <SelectField label="Equipment source" value={external ? 'external' : 'platform'}
        onChange={(e) => { setExternal(e.target.value === 'external'); setErrs({}); }}>
        <option value="platform">Equipment purchased on Hospi Bazaar</option>
        <option value="external">Other equipment</option>
      </SelectField>}
      {!external && failure && !data && <ReadError failure={failure} reload={reload} />}
      {!external && !data ? null : !external && data.warranties.length === 0 ? <Empty title="No linked equipment available"
        action={<Link className="btn btn--quiet" to={`${base}/warranty`}>View warranty registry</Link>}>
        A service ticket needs an item from your warranty registry.
      </Empty> :
      <ValidatedForm serverErrors={errs} className="hb-ws-card hb-ws-card--narrow" onSubmit={submit}>
        <div className="hb-ws-card__head">
          <div>
            <h2 className="hb-ws-card__title">Request details</h2>
            <p className="hb-ws-card__sub">{external ? 'Hospi Bazaar support will review this request.' : 'Report an issue on an item covered by warranty.'}</p>
          </div>
          <Link to={`${base}/service`} className="hb-ws-btn-secondary">Back to service requests</Link>
        </div>
        <div className="hb-ws-card__body hb-ws-form-stack">
          <Alert>{errs.form}</Alert>
          <div className="hb-ws-form-grid">
            {external ? <>
              <TextField label="Equipment name" required maxLength={250} value={equipment} onChange={(e) => setEquipment(e.target.value)} />
              <FileField label="Equipment photo" accept=".jpg,.jpeg,.png,.webp" value={photo} onChange={setPhoto} />
            </> : <div>
              <SelectField rule="id" field="warranty_id" label="Linked order / asset" value={f.warranty_id} onChange={set('warranty_id')} error={errs.warranty_id}>
                <option value="">Choose an item</option>
                {data.warranties.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.item_name} ({w.order_number}){w.serial_number ? `, ${w.serial_number}` : ''}{w.expired ? ', warranty expired' : ''}
                  </option>
                ))}
              </SelectField>
            </div>}
            <SelectField rule="priority" field="priority" label="Priority" value={f.priority} onChange={set('priority')}>
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
              <option value="critical">Critical, equipment is down</option>
            </SelectField>
            <div className="hb-ws-form-grid__full">
              <TextField rule="issue_summary" field="issue_summary" label="What is wrong?" value={f.issue_summary} onChange={set('issue_summary')} error={errs.issue_summary} />
            </div>
            <div className="hb-ws-form-grid__full">
              <AreaField rule="details" field="description" label={external ? 'Describe the fault' : 'Details'} optional={!external} value={f.description} onChange={set('description')} />
            </div>
          </div>
        </div>
        <div className="hb-ws-card__foot">
          <Link to={`${base}/service`} className="hb-ws-btn-secondary">Cancel</Link>
          <button className="btn hb-ws-btn-primary" disabled={busy || (external && (!equipment.trim() || !photo || !f.description.trim()))}>Submit Ticket</button>
        </div>
      </ValidatedForm>}
    </div>
  );
}

export function ServiceDetail({ base, party }) {
  const { id } = useParams();
  const { data, error, failure, reload } = useLoad(`/service-requests/${id}`);
  const toast = useToast();
  const [msg, setMsg] = useState('');
  const [status, setStatus] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  if (failure && !data) return <ReadError failure={failure} reload={reload} detail />;
  if (!data) return <Loading />;
  const r = data.request;
  async function send(e) {
    e.preventDefault();
    setBusy(true);
    setProblem('');
    try {
      await api(`/service-requests/${id}/updates`, { method: 'POST', body: { message: msg, status: status || undefined } });
      setMsg('');
      setStatus('');
      toast('Sent');
      await reload();
    } catch (err) {
      setProblem(err.fields?.message || err.message);
    } finally {
      setBusy(false);
    }
  }
  async function close() {
    setBusy(true);
    try {
      await api(`/service-requests/${id}/close`, { method: 'POST' });
      toast('Request closed');
      await reload();
    } catch (err) {
      setProblem(err.message);
    } finally {
      setBusy(false);
    }
  }
  const assetFacts = (
    <Facts
      rows={[
        ['Item', r.item_name],
        ['Serial number', r.serial_number],
        ['Warranty until', dateText(r.expires_on)],
        [party === 'hospital' ? 'Supplier' : 'Hospital', party === 'hospital' ? <>{r.company_name} {Boolean(r.supplier_verified) && <VerifiedSupplierBadge />}</> : r.hospital_name],
        ['Priority', label(r.priority)],
        ['Raised', dateTimeText(r.created_at)],
        ['Details', r.description],
        ['Photo', r.equipment_photo_name && <FileLink url={`/files/${r.equipment_photo_name}`}>View equipment photo</FileLink>],
      ]}
    />
  );

  return (
    <div className="hb-ws-page">
      {failure && <ReadError compact failure={failure} reload={reload} detail />}
      <PageHead title={r.ticket_number} sub={r.issue_summary}>
        <StateBadge status={r.status} />
      </PageHead>
      <Alert>{problem}</Alert>
      <section className="hb-ws-card hb-ws-card--narrow">
        <div className="hb-ws-card__head">
          <div className="hb-ws-card__heading">
            <h2 className="hb-ws-card__title">
              Ticket {r.ticket_number} •{' '}
              {party === 'hospital' ? (
                <span className="hb-ws-inline-group">{r.company_name || 'Hospi Bazaar support'} {Boolean(r.supplier_verified) && <VerifiedSupplierBadge />}</span>
              ) : (
                r.hospital_name
              )}
            </h2>
            <p className="hb-ws-card__sub">
              {r.item_name}{r.serial_number ? ` • ${r.serial_number}` : ''} • {r.issue_summary}
            </p>
          </div>
          <Link to={`${base}/service`} className="hb-ws-btn-secondary">Back to service requests</Link>
        </div>
        {party !== 'hospital' && <div className="hb-ws-card__body">{assetFacts}</div>}
      </section>
      <div className={party === 'hospital' ? 'hospital-service-layout' : undefined} style={party === 'hospital' ? undefined : { display: 'contents' }}>
        <div className={party === 'hospital' ? 'hospital-service-thread' : 'service-detail-thread'}>
          <section className="hb-ws-card hb-ws-card--narrow">
            <div className="hb-ws-card__head">
              <h2 className="hb-ws-card__title">{party === 'hospital' ? 'Service Log & Engineer Notes' : 'Updates'}</h2>
              <span className="hb-ws-meta-pill">{data.updates.length}</span>
            </div>
            <div className="hb-ws-card__body">
              {data.updates.length === 0 ? (
                <p className="hb-ws-muted hb-ws-empty-note">No updates yet.</p>
              ) : (
                <div className="history hb-ws-history">
                  {data.updates.map((u) => (
                    <div key={u.id} className="history__item hb-ws-history__item">
                      <span className="history__when hb-ws-history__when">{dateTimeText(u.created_at)}</span>
                      <span className="hb-ws-history__body">
                        <strong>{u.full_name}</strong>
                        {u.new_status ? ` (${label(u.new_status).toLowerCase()})` : ''}: {u.message}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
          {r.status !== 'closed' && (
            <ValidatedForm className="hb-ws-card hb-ws-card--narrow" onSubmit={send}>
              <div className="hb-ws-card__head">
                <h2 className="hb-ws-card__title">{party === 'hospital' ? 'Add Hospital Note' : 'Update ticket'}</h2>
              </div>
              <div className="hb-ws-card__body">
                <div className="hb-ws-form-grid">
                  {party !== 'hospital' && (
                    <SelectField rule="status" field="status" label="Change status" optional value={status} onChange={(e) => setStatus(e.target.value)}>
                      <option value="">Keep as it is</option>
                      <option value="acknowledged">Acknowledged</option>
                      <option value="in_progress">In progress</option>
                      <option value="resolved">Resolved</option>
                    </SelectField>
                  )}
                  <div className="hb-ws-form-grid__full">
                    <AreaField rule="message" field="message" label={party === 'supplier' ? 'Engineer resolution notes' : 'Add an update'} value={msg} onChange={(e) => setMsg(e.target.value)} />
                  </div>
                </div>
              </div>
              <div className="hb-ws-card__foot">
                {party === 'hospital' && (
                  <button type="button" className="btn btn--quiet hb-ws-btn-secondary" onClick={close} disabled={busy}>Close request</button>
                )}
                <button className="btn hb-ws-btn-primary" disabled={busy || !msg.trim()}>{party === 'hospital' ? 'Post Note' : 'Update Ticket'}</button>
              </div>
            </ValidatedForm>
          )}
        </div>
        {party === 'hospital' && (
          <aside className="hb-ws-card" aria-labelledby="service-asset-heading">
            <div className="hb-ws-card__head"><h2 id="service-asset-heading" className="hb-ws-card__title">Asset &amp; Warranty Info</h2></div>
            <div className="hb-ws-card__body">{assetFacts}</div>
          </aside>
        )}
      </div>
    </div>
  );
}

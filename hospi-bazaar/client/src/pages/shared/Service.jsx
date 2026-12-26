import { useTableSort, SortHeader, PageSortNote, PageSortSelect } from "../../components/TableSort.jsx";
import '../../styles/shared-service.css';
import VerifiedSupplierBadge from '../../components/VerifiedSupplierBadge.jsx';
import HospitalPageFilters from '../../components/HospitalPageFilters.jsx';
import { validate } from '../../validation.js';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { ValidatedForm } from '../../components/ValidatedForm.jsx';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, ApiError, uploadFile } from '../../api.js';
import { dateText, dateTimeText, label, useLoad, usePageClamp } from '../../lib.js';
import { withPageParams } from '../../query.js';
import { Alert, AreaField, Loading, SelectField, TextField, useToast } from '../../components/ui.jsx';
import { Empty, Facts, FileLink, PageHead, Pagination, StateBadge } from '../../components/common.jsx';

const WARRANTY_SORT_COLUMNS = [['item', 'Item'], ['supplier', 'Supplier'], ['until', 'Covered until']];
const SERVICE_SORT_COLUMNS = [['ticket', 'Ticket'], ['supplier', 'Supplier'], ['priority', 'Priority'], ['status', 'Status']];

function ServiceSort({ sort, columns }) {
  return <>
    <PageSortNote />
    <PageSortSelect sort={sort} columns={columns} className="hb-ws-phone-sort" />
  </>;
}

export function WarrantyList({ base, party }) {
  const [page, setPage] = useState(1);
  const { data, error, failure, reload, isPlaceholderData, isFetching } = useLoad(
    withPageParams('/warranties', { page, limit: 20 }),
    { keepPrevious: true }
  );
  usePageClamp(data, page, setPage, isPlaceholderData);
  const sort = useTableSort({ item: w => w.item_name, supplier: w => w.company_name, until: w => w.expires_on && Date.parse(w.expires_on) }, { enabled: party === 'hospital', busy: isPlaceholderData });
  return (
    <div className="hb-ws-page hb-ws--compact hb-ws--warranty">
      {party === 'supplier' ? <h1 className="sr-only">Warranty Claims</h1> :
        <h1 className="sr-only">Warranty</h1>}
      <ReadError compact failure={failure} reload={reload} />
      {!data && !error && <Loading />}
      {(party === 'hospital' || data?.total > 0) && <div className="hb-ws-toolbar">
        {typeof data?.total === 'number' && <span className="hb-ws-meta-pill">{data.total} {data.total === 1 ? 'record' : 'records'}</span>}
        {party === 'hospital' && <>
          {data?.warranties.length > 0 && <ServiceSort sort={sort} columns={WARRANTY_SORT_COLUMNS} />}
          <Link className="btn btn--small hb-ws-btn-primary hb-ws-toolbar__action" to={`${base}/service/new`}>New Service Ticket</Link>
        </>}
      </div>}
      {data && data.warranties.length === 0 && <Empty title="No warranties yet">Warranty details appear here once an order is completed.</Empty>}
      {data && data.warranties.length > 0 && (
        <section className="hb-ws-card">
          <div className="hb-ws-table-scroll table-wrap" tabIndex={0} role="region" aria-label="Warranty table">
            <table role="table" className={"hb-ws-table" + (party === "hospital" ? " table hospital-data-table" : "")}>
              <thead>
                <tr className="hb-ws-thead-row">
                  {party === 'supplier' && <th className="hb-ws-th">Order</th>}
                  <SortHeader sort={sort} column="item" className="hb-ws-th">{party === 'supplier' ? 'Equipment' : 'Item'}</SortHeader>
                  <SortHeader sort={sort} column="supplier" className="hb-ws-th">{party === 'hospital' ? 'Supplier' : 'Hospital'}</SortHeader>
                  {party !== 'supplier' && <th className="hb-ws-th">Coverage / serial number</th>}
                  <SortHeader sort={sort} column="until" className="hb-ws-th">Covered until</SortHeader>
                  <th className="hb-ws-th hb-ws-th--num">{party === 'hospital' ? 'Action' : 'Service'}</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {sort.rows(data.warranties).map((w) => (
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
    <tr role="row" className="hb-ws-tr">
      {party === 'supplier' && <td role="cell" className="hb-ws-td"><span className="hb-ws-phone-label">Order</span>{w.order_id ? <Link to={`${base}/orders/${w.order_id}`}>{w.order_number}</Link> : w.order_number}</td>}
      <td role="cell" className="hb-ws-td hb-ws-cell--identity">
        <div className="hb-ws-cell-strong">{w.item_name}</div>
        {party !== 'supplier' && <div className="hb-ws-cell-sub">{party === 'hospital' && w.order_id
          ? <Link to={`${base}/orders/${w.order_id}`}>{w.order_number}</Link> : w.order_number}{w.model_number ? ` · ${w.model_number}` : ''}</div>}
      </td>
      <td role="cell" className="hb-ws-td">
        <span className="hb-ws-phone-label">{party === 'hospital' ? 'Supplier' : 'Hospital'}</span>
        {party === 'hospital' ? (
          <span className="hb-ws-inline-group">{w.company_name} {Boolean(w.supplier_verified) && <VerifiedSupplierBadge />}</span>
        ) : (
          w.hospital_name
        )}
      </td>
      {party !== 'supplier' && <td role="cell" className="hb-ws-td hb-ws-cell--coverage">
        <span className="hb-ws-phone-label">Coverage / serial number</span>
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
      <td role="cell" className="hb-ws-td hb-ws-cell--status">
        <span className="hb-ws-phone-label">Covered until</span>
        <div className="hb-ws-badges">
          <span>{w.expires_on ? dateText(w.expires_on) : '—'}</span>
          {w.expired ? <span className="badge badge--bad">Expired</span> : null}
        </div>
      </td>
      <td role="cell" className="hb-ws-td hb-ws-td--num hb-ws-cell--action">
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
  const sort = useTableSort({ ticket: r => r.ticket_number, supplier: r => r.company_name || "Hospi Bazaar support", priority: r => r.priority, status: r => r.status }, { enabled: party === 'hospital', busy: isPlaceholderData });
  const count = typeof data?.total === 'number' && <span className="hb-ws-meta-pill">{data.total} {data.total === 1 ? 'ticket' : 'tickets'}</span>;
  return (
    <div className="hb-ws-page hb-ws--compact hb-ws--queue">
      {party === 'hospital' ? <div className="hb-ws-toolbar">
        <h1 className="sr-only">Service Tickets</h1>
        <HospitalPageFilters search={search} setSearch={setSearch} status={status} setStatus={setStatus}
          statuses={data?.requests.map(ticket => ticket.status) || []} placeholder="Ticket number or equipment" />
        {count}
        {data?.requests.length > 0 && <ServiceSort sort={sort} columns={SERVICE_SORT_COLUMNS} />}
        <Link className="btn btn--small hb-ws-btn-primary hb-ws-toolbar__action" to={`${base}/service/new`}>New Service Ticket</Link>
      </div> : <div className="hb-ws-toolbar">
        <h1 className="sr-only">{party === 'admin' ? 'External Equipment Service' : 'Service & Calibration Queue'}</h1>
        <label>Ticket status <select className="input" value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
          <option value="">All tickets</option>
          {['open', 'acknowledged', 'in_progress', 'resolved', 'closed'].map(value => <option key={value} value={value}>{label(value)}</option>)}
        </select></label>
        {count}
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
          <div className="hb-ws-table-scroll table-wrap" tabIndex={0} role="region" aria-label="Service tickets table">
            <table role="table" className={"hb-ws-table" + (party === "hospital" ? " table hospital-data-table" : "")}>
              <thead>
                <tr className="hb-ws-thead-row">
                  <SortHeader sort={sort} column="ticket" className="hb-ws-th">Ticket</SortHeader>
                  {party === 'hospital' && <th className="hb-ws-th">Equipment</th>}
                  <SortHeader sort={sort} column="supplier" className="hb-ws-th">{party === 'hospital' ? 'Supplier' : 'Hospital'}</SortHeader>
                  <SortHeader sort={sort} column="priority" className="hb-ws-th">{party === 'hospital' ? 'Priority' : 'Item'}</SortHeader>
                  <SortHeader sort={sort} column="status" className="hb-ws-th">Status</SortHeader>
                  <th className="hb-ws-th hb-ws-th--num">Action</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {tickets.length === 0 && <tr><td colSpan={6} className="hb-ws-td">No matching tickets on this page.</td></tr>}
                {sort.rows(tickets).map((r) => (
                  <tr key={r.id} role="row" className="hb-ws-tr">
                    <td role="cell" className="hb-ws-td hb-ws-cell--identity">
                      <Link to={`${base}/service/${r.id}`} className="hb-ws-ticket-link">{r.ticket_number}</Link>
                      {party !== 'hospital' && <div className="hb-ws-cell-sub">{r.issue_summary}</div>}
                    </td>
                    {party === 'hospital' && <td role="cell" className="hb-ws-td">
                      <span className="hb-ws-phone-label">Equipment</span>
                      <div className="hb-ws-cell-main">{r.item_name}</div>
                      <div className="hb-ws-cell-sub">{r.issue_summary}</div>
                    </td>}
                    <td role="cell" className="hb-ws-td">
                      <span className="hb-ws-phone-label">{party === 'hospital' ? 'Supplier' : 'Hospital'}</span>
                      {party === 'hospital' ? (
                        <span className="hb-ws-inline-group">{r.company_name || 'Hospi Bazaar support'} {Boolean(r.supplier_verified) && <VerifiedSupplierBadge />}</span>
                      ) : (
                        r.hospital_name
                      )}
                    </td>
                    <td role="cell" className="hb-ws-td">
                      <span className="hb-ws-phone-label">{party === 'hospital' ? 'Priority' : 'Equipment'}</span>
                      {party === 'hospital' ? label(r.priority) || '—' : <>
                        <div className="hb-ws-cell-main">{r.item_name}</div>
                        {party === 'admin' && <div className="hb-ws-cell-sub">Not purchased on HospiBazaar{r.visit_fee_paise === 250000 && ' · ₹2,500 collect on site'}</div>}
                        <div className="hb-ws-cell-sub">{dateText(r.created_at)}</div>
                      </>}
                    </td>
                    <td role="cell" className="hb-ws-td hb-ws-cell--status">
                      <div className="hb-ws-badges">
                        <StateBadge status={r.status} />
                        {party !== 'hospital' && ['high', 'critical'].includes(r.priority) && <span className="badge badge--bad">{label(r.priority)}</span>}
                      </div>
                    </td>
                    <td role="cell" className="hb-ws-td hb-ws-td--num hb-ws-cell--action">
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

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const VISIT_NOTICE = 'The visit and inspection cost ₹2,500, collected on site. Repairs, spare parts, and any other work are charged separately. We will share the estimate before carrying out extra work.';
const months = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleString('en-IN', { month: 'long' }));

function equipmentAge(year, month) {
  if (!year || !month) return '';
  const now = new Date();
  const elapsed = (now.getFullYear() - Number(year)) * 12 + now.getMonth() + 1 - Number(month);
  if (elapsed < 0) return '';
  const years = Math.floor(elapsed / 12);
  const remaining = elapsed % 12;
  return [years && `${years} ${years === 1 ? 'year' : 'years'}`, remaining && `${remaining} ${remaining === 1 ? 'month' : 'months'}`].filter(Boolean).join(', ') || 'Under one month';
}

export function ServiceNew({ base }) {
  const [params] = useSearchParams();
  const [external, setExternal] = useState(false);
  const [equipment, setEquipment] = useState('');
  const [purchase, setPurchase] = useState({ month: '', year: '' });
  const [media, setMedia] = useState([]);
  const [submissionKey] = useState(() => crypto.randomUUID());
  const [confirmed, setConfirmed] = useState(false);
  const currentYear = new Date().getFullYear();
  const { data, failure, reload } = useLoad('/warranties');
  const navigate = useNavigate();
  const toast = useToast();
  const [f, setF] = useState({ warranty_id: params.get('warranty') || '', issue_summary: '', description: '', priority: 'normal' });
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  function selectMedia(e) {
    const files = [...e.target.files];
    const photos = files.filter((file) => PHOTO_TYPES.includes(file.type));
    const videos = files.filter((file) => file.type === 'video/mp4');
    const limit = 1024 * 1024;
    if (files.length !== photos.length + videos.length || photos.length > 5 || videos.length > 1
      || photos.some(file => file.size > 10 * limit) || videos.some(file => file.size > 25 * limit)) {
      setErrs({ form: 'Choose up to five JPG, PNG or WebP photos at 10 MB each and one MP4 video up to 25 MB.' });
      e.target.value = '';
      setMedia([]);
      return;
    }
    setErrs({});
    setMedia(files.map((file) => ({ file })));
    setConfirmed(false);
  }
  async function submit(e) {
    e.preventDefault();
    setErrs({});
    if (!media.length || (external && !media.some(({ file }) => PHOTO_TYPES.includes(file.type)))) {
      setErrs({ form: external ? 'Attach at least one photo of the equipment.' : 'Attach at least one photo or video.' });
      return;
    }
    if (external && (!equipment.trim() || !equipmentAge(purchase.year, purchase.month))) {
      setErrs({ form: 'Enter the equipment name and a purchase month and year that have already started.' });
      return;
    }
    if (external && !confirmed) { setConfirmed(true); return; }
    setBusy(true);
    try {
      const urls = [];
      for (const attachment of media) {
        if (!attachment.url) attachment.url = (await uploadFile(attachment.file, { serviceMedia: true })).url;
        urls.push(attachment.url);
      }
      const { warranty_id, ...details } = f;
      const body = { ...details, media: urls, submission_key: submissionKey, ...(external ? {
        external_equipment_name: equipment, purchased_month: Number(purchase.month), purchased_year: Number(purchase.year),
        visit_fee_acknowledged: true,
      } : { warranty_id }) };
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
    <div className="hb-ws-page hb-ws--compact hb-ws--new">
      <h1 className="sr-only">New Service Ticket</h1>
      <div className="hb-ws-toolbar">
        <SelectField label="Equipment source" disabled={busy} value={external ? 'external' : 'platform'}
          onChange={(e) => { setExternal(e.target.value === 'external'); setConfirmed(false); setErrs({}); }}>
          <option value="platform">Bought on HospiBazaar</option>
          <option value="external">Other equipment or furniture</option>
        </SelectField>
      </div>
      {!external && failure && !data && <ReadError failure={failure} reload={reload} />}
      {!external && !data && !failure && <Loading />}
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
        </div>
        <div className="hb-ws-card__body hb-ws-form-stack">
          <Alert>{errs.form}</Alert>
          <div className="hb-ws-form-grid">
            {external ? <>
              <div className="hb-ws-form-grid__full">
                <TextField label="Equipment name" required maxLength={250} value={equipment} onChange={(e) => setEquipment(e.target.value)} />
              </div>
              <SelectField label="Purchase month" required value={purchase.month} onChange={(e) => setPurchase({ ...purchase, month: e.target.value })}>
                <option value="">Choose month</option>
                {months.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}
              </SelectField>
              <SelectField label="Purchase year" required value={purchase.year} onChange={(e) => setPurchase({ ...purchase, year: e.target.value })}>
                <option value="">Choose year</option>
                {Array.from({ length: currentYear - 1899 }, (_, i) => currentYear - i).map((year) => <option key={year} value={year}>{year}</option>)}
              </SelectField>
            </> : <div>
              <SelectField rule="id" field="warranty_id" label="Product" value={f.warranty_id} onChange={set('warranty_id')} error={errs.warranty_id}>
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
            {external && equipmentAge(purchase.year, purchase.month) && <p className="hb-ws-equipment-age">Equipment age {equipmentAge(purchase.year, purchase.month)}</p>}
            <div className="hb-ws-form-grid__full">
              <TextField rule="issue_summary" field="issue_summary" label="What is wrong?" value={f.issue_summary} onChange={set('issue_summary')} error={errs.issue_summary} />
            </div>
            <div className="hb-ws-form-grid__full">
              <AreaField rule="required_service_details" field="description" label="Details" required value={f.description} onChange={set('description')} error={errs.description} />
            </div>
            <div className="hb-ws-form-grid__full">
              <TextField type="file" multiple disabled={busy} label={external ? 'Equipment photos and optional video' : 'Photos or video'}
                accept=".jpg,.jpeg,.png,.webp,.mp4" onChange={selectMedia} error={errs.media}
                hint="Attach up to five photos at 10 MB each and one MP4 video up to 25 MB." />
              {media.length > 0 && <ul>{media.map(({ file }, index) => <li key={index}>{file.name}</li>)}</ul>}
            </div>
          </div>
          {external && <Alert kind={confirmed ? 'warn' : 'info'}>{confirmed && <strong>Confirm the visit fee before submitting. </strong>}{VISIT_NOTICE}</Alert>}
        </div>
        <div className="hb-ws-card__foot">
          {confirmed && <button className="btn btn--quiet" type="button" disabled={busy} onClick={() => setConfirmed(false)}>Go back</button>}
          <Link to={`${base}/service`} className="hb-ws-btn-secondary">Cancel</Link>
          <button className="btn hb-ws-btn-primary" disabled={busy}>{confirmed ? 'Confirm and submit ticket' : external ? 'Review visit fee' : 'Submit ticket'}</button>
        </div>
      </ValidatedForm>}
    </div>
  );
}

export function ServiceDetail({ party }) {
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
        [party === 'hospital' ? 'Supplier' : 'Hospital', party === 'hospital' ? <>{r.company_name || 'Hospi Bazaar support'} {Boolean(r.supplier_verified) && <VerifiedSupplierBadge />}</> : r.hospital_name],
        ['Raised', dateTimeText(r.created_at)],
        ['Details', r.description],
        ['Equipment source', r.external_equipment_name && 'Not purchased on HospiBazaar'],
        ['Purchased', r.purchased_month && r.purchased_year && `${months[r.purchased_month - 1]} ${r.purchased_year}`],
        ['Visit fee', r.visit_fee_paise === 250000 ? '₹2,500 · Collect on site' : null],
        ['Attachments', data.media?.length ? <ul>{data.media.map((file) => <li key={file.stored_name}><FileLink url={`/files/${file.stored_name}`}>{file.original_name}</FileLink></li>)}</ul> : null],
        ['Photo', r.equipment_photo_name && <FileLink url={`/files/${r.equipment_photo_name}`}>View equipment photo</FileLink>],
      ]}
    />
  );

  return (
    <div className="hb-ws-page hb-ws--compact hb-ws--detail">
      {failure && <ReadError compact failure={failure} reload={reload} detail />}
      <PageHead title={r.ticket_number} sub={r.issue_summary}>
        <StateBadge status={r.status} />
        {r.priority && <span className="hb-ws-meta-pill">{label(r.priority)} priority</span>}
      </PageHead>
      <Alert>{problem}</Alert>
      <div className="hb-ws-detail-layout">
        <aside className="hb-ws-card hb-ws-detail-facts" aria-labelledby="service-asset-heading">
          <div className="hb-ws-card__head"><h2 id="service-asset-heading" className="hb-ws-card__title">{party === 'admin' ? 'External Equipment & Attachments' : 'Asset & Warranty Info'}</h2></div>
          <div className="hb-ws-card__body">{assetFacts}</div>
        </aside>
        <div className="hb-ws-detail-thread">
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
      </div>
    </div>
  );
}

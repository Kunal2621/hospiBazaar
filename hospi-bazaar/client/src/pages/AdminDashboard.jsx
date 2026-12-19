import { ReadError } from '../components/errors/ReadError.jsx';
import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Check, ExternalLink, FileText, Search } from 'lucide-react';
import { api, ApiError } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Alert, AreaField, Dialog, Loading, StatusBadge, useToast } from '../components/ui.jsx';
import { FileLink, Pagination } from '../components/common.jsx';
import { useLoad, usePageClamp } from '../lib.js';
import { withPageParams } from '../query.js';
import { BULK_MAX, BulkBar } from './admin/BulkBar.jsx';

const label = (s) => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const canDecide = (u) => u.adminRole === 'super_admin' || u.adminRole === 'verifier';

export function AdminHome() { return <Navigate to="/admin/suppliers" replace />; }

/** Page for /admin/suppliers and /admin/hospitals. */
export default function AdminQueue({ kind }) {
  return <Queue key={kind} kind={kind} />;
}

const FILTERS = {
  suppliers: [['pending', 'Waiting'], ['under_verification', 'In review'], ['verified', 'Verified'], ['rejected', 'Not approved']],
  hospitals: [['under_review', 'In review'], ['unverified', 'Not requested'], ['verified', 'Verified'], ['rejected', 'Not approved']],
};

function Queue({ kind }) {
  const { user } = useAuth();
  const toast = useToast();
  const isSupplier = kind === 'suppliers';
  const [status, setStatus] = useState(FILTERS[kind][0][0]);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState(null);
  const [checked, setChecked] = useState([]);

  useEffect(() => {
    const t = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const { data, failure, reload: load, isPlaceholderData, isFetching } = useLoad(
    withPageParams(`/admin/${kind}`, { page, limit: 20, status, ...(q && { q }) }),
    { keepPrevious: true }
  );
  usePageClamp(data, page, setPage, isPlaceholderData);
  const rows = data?.[kind];
  useEffect(() => { setSelected(null); }, [status, page, q]);
  useEffect(() => { setChecked([]); }, [status, q]);

  const bulkAllowed = canDecide(user) && (isSupplier ? (status === 'pending' || status === 'under_verification') : status === 'under_review');
  const bulkActions = isSupplier
    ? (status === 'pending'
      ? [{ key: 'start_verification', label: 'Start verification', help: 'Moves pending suppliers whose owner email is verified to Under Verification. Unverified emails are skipped safely.' }]
      : [{ key: 'reject', label: 'Reject selected', danger: true, needsReason: true, reasonPrompt: 'Shared reason shown to each rejected supplier' }])
    : [
      { key: 'reject', label: 'Reject selected', danger: true, needsReason: true, reasonPrompt: 'Shared reason shown to each rejected hospital' },
    ];

  function toggleChecked(id) {
    setChecked((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= BULK_MAX) {
        toast(`You can select up to ${BULK_MAX} records at a time`, 'bad');
        return prev;
      }
      return [...prev, id];
    });
  }

  return (
    <>
      <header className="page-head">
        <h1 style={{ fontSize: '1.9rem' }}>{isSupplier ? 'Supplier verification' : 'Hospital verification'}</h1>
        <p className="page-head__sub">
          {isSupplier ? 'Review applications, check documents and decide. Verification itself stays per supplier to protect checklist review.' : 'Hospitals are verified before their first order.'}
        </p>
      </header>

      <div className="queue">
        <div className="queue__toolbar stack" style={{ gap: '0.75rem' }}>
          <div className="toolbar">
            <div className="segmented" role="group" aria-label="Filter by status">
              {FILTERS[kind].map(([value, text]) => (
                <button key={value} className="segmented__item" aria-pressed={status === value} onClick={() => { setStatus(value); setPage(1); }}>{text}</button>
              ))}
            </div>
            <div className="usearch" style={{ margin: 0, flex: '1 1 15rem' }}>
              <Search size={18} aria-hidden />
              <input
                className="input"
                type="search"
                aria-label={`Search ${kind}`}
                placeholder={isSupplier ? 'Search company, GSTIN or city' : 'Search hospital, GSTIN, reg. no. or city'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          {bulkAllowed && rows && (
            <BulkBar
              endpoint={`/admin/${kind}/bulk`}
              rows={rows}
              labelKey={isSupplier ? 'company_name' : 'hospital_name'}
              selected={checked}
              setSelected={setChecked}
              actions={bulkActions}
              onDone={() => { setSelected(null); load(); }}
            />
          )}
        </div>

        <div>
          <ReadError compact failure={failure} reload={load} />
          {!rows ? (failure ? null : <Loading />) : rows.length === 0 ? (
            <div className="empty"><span className="empty__title">Nothing here</span><span className="muted">No {isSupplier ? 'suppliers' : 'hospitals'} match this filter.</span></div>
          ) : (
            <>
              <ul className="queue__list">
                {rows.map((r) => (
                  <li key={r.id} className={bulkAllowed ? 'queue__row' : undefined}>
                    {bulkAllowed && (
                      <input
                        type="checkbox"
                        className="queue__check"
                        aria-label={`Select ${isSupplier ? r.company_name : r.hospital_name}`}
                        checked={checked.includes(r.id)}
                        onChange={() => toggleChecked(r.id)}
                      />
                    )}
                    <button type="button" className="queue__item" aria-current={selected === r.id ? 'true' : undefined} onClick={() => setSelected(r.id)}>
                      <span className="queue__name">{isSupplier ? r.company_name : r.hospital_name}</span>
                      <span className="queue__meta">{label(isSupplier ? r.supplier_type : r.hospital_type)} in {r.city}{typeof r.age_days === 'number' && !['verified', 'rejected'].includes(status) ? ` · ${r.age_days === 0 ? 'today' : `${r.age_days}d waiting`}` : ''}</span>
                      <span className="queue__meta">GSTIN {r.gstin}</span>
                      {isSupplier && Boolean(r.review_overdue) && <span className="badge">Over 48 hours</span>}
                      {!isSupplier && Boolean(r.evidence_follow_up) && <span className="badge">Evidence follow-up</span>}
                    </button>
                  </li>
                ))}
              </ul>
              <Pagination page={data.page} pages={data.pages} total={data.total} limit={data.limit} busy={isPlaceholderData || isFetching} onPage={setPage} />
            </>
          )}
        </div>

        {selected ? (
          isSupplier
            ? <SupplierReview key={selected} id={selected} onDone={() => { setSelected(null); load(); }} />
            : <HospitalReview key={selected} id={selected} onDone={() => { setSelected(null); load(); }} />
        ) : (
          <div className="review__empty">Select {isSupplier ? 'a supplier' : 'a hospital'} to review.</div>
        )}
      </div>
    </>
  );
}

/* ---------------- Decision dialogs ---------------- */
function RejectDialog({ open, onClose, onConfirm, busy, subject }) {
  const [reason, setReason] = useState('');
  useEffect(() => { if (open) setReason(''); }, [open]);
  return (
    <Dialog open={open} onClose={onClose} title={`Reject ${subject}?`}>
      <p className="muted">They will see this reason and can apply again, so say what to fix.</p>
      <AreaField rule="reject" field="reason" label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} hint="At least 5 characters" autoFocus />
      <div className="dialog__actions">
        <button type="button" className="btn btn--quiet" onClick={onClose}>Cancel</button>
        <button type="button" className="btn btn--danger" disabled={busy || reason.trim().length < 5 || reason.trim().length > 500} onClick={() => onConfirm(reason.trim())}>
          {busy ? 'Rejecting…' : 'Reject'}
        </button>
      </div>
    </Dialog>
  );
}

/* ---------------- Supplier review ---------------- */
function SupplierReview({ id, onDone }) {
  const { user } = useAuth();
  const toast = useToast();
  const { data: d, failure, reload } = useLoad(`/admin/suppliers/${id}`, { refresh: false });
  const [checklist, setChecklist] = useState({});
  const [rejecting, setRejecting] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);


  async function act(path, body, done) {
    setBusy(true); setError('');
    try { await api(`/admin/suppliers/${id}/${path}`, { method: 'POST', body }); toast(done); setRejecting(false); onDone(); }
    catch (e) {
      const failed = e instanceof ApiError && e.details?.failed;
      setError(failed ? `${e.message}. Still unchecked: ${failed.map((k) => d.required_checks.find((c) => c.key === k)?.label || k).join('; ')}` : e.message);
      setRejecting(false);
    } finally { setBusy(false); }
  }

  if (!d) return failure ? <ReadError compact detail failure={failure} reload={reload} /> : <Loading rows={4} />;
  const s = d.supplier;
  const st = d.verification.verification_status;
  const done = d.required_checks.filter((c) => checklist[c.key]).length;

  return (
    <article className="review panel" aria-label={`Review ${s.company_name}`}>
      <div className="panel__head">
        <h2 style={{ fontSize: '1.35rem' }}>{s.company_name}</h2>
        <StatusBadge status={st} />
      </div>
      <Alert>{error}</Alert>

      <dl className="facts">
        <dt>Type</dt><dd>{label(s.supplier_type)}{s.has_own_factory ? ', own factory' : ''}</dd>
        <dt>PAN</dt><dd>{s.pan}</dd>
        <dt>GSTIN</dt><dd>{s.gstin}</dd>
        <dt>Business proof</dt><dd>{label(s.business_proof_type)}, {s.business_proof_number}</dd>
        <dt>Address</dt><dd>{s.registered_address}, {s.city}, {s.state} {s.pincode}</dd>
        <dt>Contact</dt><dd>{s.phone}, {s.email}</dd>
        <dt>Bank</dt><dd>{d.bank_accounts.map((b) => `${b.account_holder_name}, ${b.account_number}, ${b.ifsc}`).join('; ') || 'None'}</dd>
        <dt>Cancelled cheque</dt><dd>{d.bank_accounts.filter((b) => b.cancelled_cheque_url).map((b) => <FileLink key={b.cancelled_cheque_url} className="doc-list__link" url={b.cancelled_cheque_url}><FileText size={16} aria-hidden /> View cheque</FileLink>)}{d.bank_accounts.length === 0 && 'None'}</dd>
        <dt>Terms accepted</dt><dd>{d.terms_acceptances.map((t) => `Version ${t.version} on ${new Date(t.accepted_at).toLocaleDateString('en-IN')}`).join(', ') || 'Not accepted'}</dd>
      </dl>

      <div className="review__block">
        <h3 className="review__block-title">Supplies</h3>
        <div className="tag-list">{d.categories.map((c) => <span key={c.id} className="tag">{c.name}</span>)}</div>
        {d.brands.length > 0 && <div className="tag-list">{d.brands.map((b) => <span key={b.name} className="tag">{b.name}</span>)}</div>}
      </div>

      <div className="review__block">
        <h3 className="review__block-title">Documents</h3>
        <ul className="doc-list">
          {d.documents.map((x) => (
            <li key={x.id} className="doc-list__item">
             <FileLink className="doc-list__link" url={x.file_url}><FileText size={16} aria-hidden /> {label(x.document_type)}</FileLink>
              <ExternalLink size={14} aria-hidden className="muted" />
            </li>
          ))}
        </ul>
      </div>

      {d.verification.rejection_reason && <Alert kind="warn">Earlier rejection: {d.verification.rejection_reason}</Alert>}

      {canDecide(user) && st === 'pending' && (
        <div className="review__actions">
          <button className="btn" disabled={busy} onClick={() => act('start-verification', undefined, 'Verification started')}>Start verification</button>
        </div>
      )}

      {canDecide(user) && st === 'under_verification' && (
        <div className="review__block">
          <h3 className="review__block-title">Checklist <span className="muted" style={{ fontWeight: 400 }}>({done} of {d.required_checks.length} passed)</span></h3>
          <div className="progress" aria-hidden><div className="progress__bar" style={{ width: `${(done / d.required_checks.length) * 100}%` }} /></div>
          <p className="muted small">Cross-check the GSTIN on the GST portal before ticking it. Every item must pass to verify.</p>
          {d.required_checks.map((c) => (
            <label key={c.key} className="check">
              <input type="checkbox" checked={Boolean(checklist[c.key])} onChange={(e) => setChecklist((x) => ({ ...x, [c.key]: e.target.checked }))} />
              <span>{c.label}</span>
            </label>
          ))}
          <div className="review__actions">
            <button className="btn" disabled={busy || done < d.required_checks.length} onClick={() => act('verify', { checklist }, 'Supplier verified')}>
              <Check size={16} aria-hidden /> Verify supplier
            </button>
            <button className="btn btn--quiet" disabled={busy} onClick={() => setRejecting(true)}>Reject</button>
          </div>
        </div>
      )}

      <RejectDialog open={rejecting} busy={busy} subject="this supplier" onClose={() => setRejecting(false)}
        onConfirm={(reason) => act('reject', { reason, checklist }, 'Supplier rejected')} />
    </article>
  );
}

/* ---------------- Hospital review ---------------- */
function HospitalReview({ id, onDone }) {
  const { user } = useAuth();
  const toast = useToast();
  const { data, failure, reload } = useLoad(`/admin/hospitals/${id}`, { refresh: false });
  const h = data?.hospital;
  const [rejecting, setRejecting] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const evidence = data?.evidence;
  const checks = [...(data?.required_checks || []), ...(data?.duplicate_count ? [{ key: 'duplicates_reviewed', label: 'Duplicate registration reviewed and resolved' }] : [])];


  async function act(path, body, done) {
    setBusy(true); setError('');
    try { await api(`/admin/hospitals/${id}/${path}`, { method: 'POST', body }); toast(done); setRejecting(false); onDone(); }
    catch (e) { setError(e.message); setRejecting(false); }
    finally { setBusy(false); }
  }

  if (!h) return failure ? <ReadError compact detail failure={failure} reload={reload} /> : <Loading rows={4} />;

  return (
    <article className="review panel" aria-label={`Review ${h.hospital_name}`}>
      <div className="panel__head">
        <h2 style={{ fontSize: '1.35rem' }}>{h.hospital_name}</h2>
        <StatusBadge status={h.verification_status} />
      </div>
      <Alert>{error}</Alert>
      <dl className="facts">
        <dt>Type</dt><dd>{label(h.hospital_type)}</dd>
        <dt>Registration no.</dt><dd>{h.registration_number}</dd>
        <dt>GSTIN</dt><dd>{h.gstin}</dd>
        <dt>PAN</dt><dd>{h.pan}</dd>
        <dt>Address</dt><dd>{h.registered_address}, {h.city}, {h.state} {h.pincode}</dd>
        <dt>Hospital contact</dt><dd>{h.phone}, {h.email}</dd>
        <dt>Contact person</dt><dd>{h.contact_person_name}, {h.contact_person_designation}, {h.contact_person_mobile}, {h.contact_person_email}</dd>
      </dl>
      {canDecide(user) && <>
        {evidence ? <div className="stack">
          {data.submitted_by && <p>Submitted by {data.submitted_by.full_name}, {data.submitted_by.email} ({label(data.submitted_by.role)} · {data.submitted_by.email_verified_at ? 'Email verified' : 'Email unverified'})</p>}
          <p>{label(evidence.evidence_type)} from {evidence.issuing_authority} · {evidence.expires_on ? 'Expires ' + evidence.expires_on : 'No expiry recorded'}</p>
          {evidence.abdm_facility_id && <p>ABDM Facility ID {evidence.abdm_facility_id}</p>}
          <FileLink url={evidence.certificate_url}>View facility certificate</FileLink>
          {evidence.authorization_url && <FileLink url={evidence.authorization_url}>View procurement authorization letter</FileLink>}
        </div> : <Alert kind="info">{h.verification_status === 'verified' ? 'Previously approved. Facility evidence is missing and needs follow-up.' : 'Facility evidence is missing.'}</Alert>}
        {Boolean(data.duplicate_count) && <Alert kind="warn">Another facility has the same registration number. Check the issuing authority and official records before approving.</Alert>}
        {h.verification_status === 'under_review' && <div className="stack">
          {evidence && <form className="stack" key={id} onSubmit={event => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            const checklist = Object.fromEntries(checks.map(({key}) => [key, fields.has(key)]));
            act('verify', { checklist, source: fields.get('source'), reference: fields.get('reference') }, 'Hospital verified');
          }}>
            <fieldset className="stack"><legend>Verification checklist</legend>
              {checks.map(c => <label key={c.key}><input type="checkbox" name={c.key} required /> {c.label}</label>)}
            </fieldset>
            <label>Verification source <select name="source"><option value="official_registry">Official registry</option><option value="issuing_authority">Issuing authority</option></select></label>
            <label>Registry reference or confirmation details <input name="reference" maxLength={500} required /></label>
            <div><button className="btn" disabled={busy}><Check size={16} aria-hidden /> Verify hospital</button></div>
          </form>}
          <div><button className="btn btn--quiet" disabled={busy} onClick={() => setRejecting(true)}>Reject</button></div>
        </div>}
      </>}
      {h.verification_status === 'unverified' && <Alert kind="info">This hospital has not asked for verification yet.</Alert>}
      <RejectDialog open={rejecting} busy={busy} subject="this hospital" onClose={() => setRejecting(false)}
        onConfirm={(reason) => act('reject', { reason }, 'Hospital rejected')} />
    </article>
  );
}

import '../styles/admin-dashboard.css';
import { ReadError } from '../components/errors/ReadError.jsx';
import { useEffect, useRef, useState } from 'react';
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
  const queueView = useRef(null);
  const reviewView = useRef(null);
  const reviewTrigger = useRef(null);

  function openReview(id, event) {
    reviewTrigger.current = event.currentTarget;
    setSelected(id);
    requestAnimationFrame(() => reviewView.current?.focus());
  }

  function closeReview() {
    setSelected(null);
    requestAnimationFrame(() => {
      if (reviewTrigger.current?.isConnected) reviewTrigger.current.focus();
      else queueView.current?.focus();
    });
  }

  function finishReview() {
    closeReview();
    load();
  }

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
    <section className={`aq${selected !== null ? ' aq--reviewing' : ''}`}>
      <div className="aq__queue-card" ref={queueView} tabIndex={-1}>
        <div className="aq__toolbar">
          <div className="toolbar">
            <div className="segmented" role="group" aria-label="Filter by status">
              {FILTERS[kind].map(([value, text]) => (
                <button
                  key={value}
                  type="button"
                  className="segmented__item"
                  aria-pressed={status === value}
                  onClick={() => { setStatus(value); setPage(1); }}
                >
                  {text}
                </button>
              ))}
            </div>
            <div className="usearch aq__search">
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

        <div className="aq__list-wrap">
          <ReadError compact failure={failure} reload={load} />
          {!rows ? (failure ? null : <Loading />) : rows.length === 0 ? (
            <div className="empty">
              <span className="empty__title">Nothing here</span>
              <span className="muted">No {isSupplier ? 'suppliers' : 'hospitals'} match this filter.</span>
            </div>
          ) : (
            <>
              <ul className="aq__list">
                {rows.map((r) => (
                  <li
                    key={r.id}
                    className={`aq__row${selected === r.id ? ' aq__row--selected' : ''}${bulkAllowed ? ' aq__row--checkable' : ''}`}
                  >
                    {bulkAllowed && (
                      <input
                        type="checkbox"
                        className="aq__check"
                        aria-label={`Select ${isSupplier ? r.company_name : r.hospital_name}`}
                        checked={checked.includes(r.id)}
                        onChange={() => toggleChecked(r.id)}
                      />
                    )}
                    <button
                      type="button"
                      className="aq__item"
                      aria-current={selected === r.id ? 'true' : undefined}
                      onClick={event => openReview(r.id, event)}
                    >
                      <span className="aq__item-top">
                        <span className="aq__name">{isSupplier ? r.company_name : r.hospital_name}</span>
                        {isSupplier && Boolean(r.review_overdue) && <span className="badge aq__badge--warn">Over 48 hours</span>}
                        {!isSupplier && Boolean(r.evidence_follow_up) && <span className="badge aq__badge--warn">Evidence follow-up</span>}
                      </span>
                      <span className="aq__meta">
                        {label(isSupplier ? r.supplier_type : r.hospital_type)} in {[r.city, r.state].filter(Boolean).join(', ')}
                        {!isSupplier && r.registration_number && ` · Reg. ${r.registration_number}`}
                        {typeof r.age_days === 'number' && !['verified', 'rejected'].includes(status)
                          ? ` · ${r.age_days === 0 ? 'today' : `${r.age_days}d waiting`}`
                          : ''}
                      </span>
                      {r.gstin && <span className="aq__meta aq__gstin">GSTIN {r.gstin}</span>}
                    </button>
                  </li>
                ))}
              </ul>
              <Pagination page={data.page} pages={data.pages} total={data.total} limit={data.limit} busy={isPlaceholderData || isFetching} onPage={setPage} />
            </>
          )}
        </div>
      </div>

      {selected !== null && <div className="aq__selected" ref={reviewView} tabIndex={-1}>
        <button type="button" className="btn btn--quiet btn--small aq__return" onClick={closeReview}>Back to queue</button>
        {isSupplier
          ? <SupplierReview key={selected} id={selected} onDone={finishReview} />
          : <HospitalReview key={selected} id={selected} onDone={finishReview} />}
      </div>}
    </section>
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
    <article className="aq__review" aria-label={`Review ${s.company_name}`}>
      <Alert>{error}</Alert>
      <div className="aq__grid">
        <section className="aq__card">
          <div className="aq__card-head">
            <div className="aq__card-heading">
              <h2 className="aq__card-title">{s.company_name}{s.city && ` (${[s.city, s.state].filter(Boolean).join(', ')})`}</h2>
              <p className="aq__card-sub">
                {canDecide(user) ? 'Private Compliance Evidence (Verifier Only)' : 'Compliance Records & Application Details'}
              </p>
            </div>
            <StatusBadge status={st} />
          </div>

          {d.verification.rejection_reason && <Alert kind="warn">Earlier rejection: {d.verification.rejection_reason}</Alert>}

          <div className="aq__section">
            <h3 className="aq__section-title">Documents</h3>
            {d.documents.length === 0 ? (
              <p className="muted small aq__none">No documents uploaded.</p>
            ) : (
              <ul className="aq__docs">
                {d.documents.map((x) => (
                  <li key={x.id}>
                    <FileLink className="aq__doc" url={x.file_url}>
                      <span className="aq__doc-main">
                        <FileText size={16} aria-hidden className="aq__doc-icon" />
                        <span className="aq__doc-name">{label(x.document_type)}</span>
                      </span>
                      <span className="aq__doc-cta">
                        Inspect <ExternalLink size={13} aria-hidden />
                      </span>
                    </FileLink>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <dl className="facts aq__facts">
            <dt>Type</dt><dd>{label(s.supplier_type)}{s.has_own_factory ? ', own factory' : ''}</dd>
            <dt>PAN</dt><dd>{s.pan}</dd>
            <dt>GSTIN</dt><dd>{s.gstin}</dd>
            <dt>Business proof</dt><dd>{label(s.business_proof_type)}, {s.business_proof_number}</dd>
            <dt>Address</dt><dd>{s.registered_address}, {s.city}, {s.state} {s.pincode}</dd>
            <dt>Contact</dt><dd>{s.phone}, {s.email}</dd>
            <dt>Bank</dt><dd>{d.bank_accounts.map((b) => `${b.account_holder_name}, ${b.account_number}, ${b.ifsc}`).join('; ') || 'None'}</dd>
            <dt>Cancelled cheque</dt>
            <dd>
              {d.bank_accounts.filter((b) => b.cancelled_cheque_url).map((b) => (
                <FileLink key={b.cancelled_cheque_url} className="aq__inline-link" url={b.cancelled_cheque_url}>
                  <FileText size={15} aria-hidden /> View cheque
                </FileLink>
              ))}
              {d.bank_accounts.length === 0 && 'None'}
            </dd>
            <dt>Terms accepted</dt>
            <dd>{d.terms_acceptances.map((t) => `Version ${t.version} on ${new Date(t.accepted_at).toLocaleDateString('en-IN')}`).join(', ') || 'Not accepted'}</dd>
          </dl>

          <div className="aq__section aq__section--divider">
            <h3 className="aq__section-title">Supplies</h3>
            <div className="tag-list">{d.categories.map((c) => <span key={c.id} className="tag">{c.name}</span>)}</div>
            {d.brands.length > 0 && <div className="tag-list aq__tags-spaced">{d.brands.map((b) => <span key={b.name} className="tag">{b.name}</span>)}</div>}
          </div>
        </section>

        <section className="aq__card">
          <h3 className="aq__card-title aq__card-title--standalone">Verification Checklist &amp; Decision</h3>
          {!canDecide(user) ? (
            <p className="muted small aq__none">Your role can review supplier records. Decisions require verifier or super admin access.</p>
          ) : st === 'pending' ? (
            <div className="aq__status-summary">
              <p className="muted small aq__none">Start verification to open the compliance checklist and decide on this supplier.</p>
              <div className="aq__actions aq__actions--divider">
                <button type="button" className="btn" disabled={busy} onClick={() => act('start-verification', undefined, 'Verification started')}>Start verification</button>
              </div>
            </div>
          ) : st === 'under_verification' ? (
            <div className="aq__decision-body">
              <div className="aq__checklist-head">
                <span className="aq__section-title">Checklist</span>
                <span className="muted small">{done} of {d.required_checks.length} passed</span>
              </div>
              <div className="progress" aria-hidden>
                <div className="progress__bar" style={{ width: `${d.required_checks.length ? (done / d.required_checks.length) * 100 : 0}%` }} />
              </div>
              <p className="muted small aq__hint">Cross-check the GSTIN on the GST portal before ticking it. Every item must pass to verify.</p>
              <div className="aq__checks">
                {d.required_checks.map((c) => (
                  <label key={c.key} className="aq__check-row">
                    <input
                      type="checkbox"
                      className="aq__checkbox"
                      checked={Boolean(checklist[c.key])}
                      onChange={(e) => setChecklist((x) => ({ ...x, [c.key]: e.target.checked }))}
                    />
                    <span>{c.label}</span>
                  </label>
                ))}
              </div>
              <div className="aq__actions aq__actions--divider">
                <button type="button" className="btn btn--quiet" disabled={busy} onClick={() => setRejecting(true)}>Reject</button>
                <button type="button" className="btn" disabled={busy || done < d.required_checks.length} onClick={() => act('verify', { checklist }, 'Supplier verified')}>
                  <Check size={16} aria-hidden /> Verify supplier
                </button>
              </div>
            </div>
          ) : (
            <div className="aq__status-summary">
              <p className="muted small aq__none">
                {st === 'verified' ? 'This supplier is verified.' : 'This application was not approved.'}
              </p>
            </div>
          )}
        </section>
      </div>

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
    <article className="aq__review" aria-label={`Review ${h.hospital_name}`}>
      <Alert>{error}</Alert>
      <div className="aq__grid">
        <section className="aq__card">
          <div className="aq__card-head">
            <div className="aq__card-heading">
              <h2 className="aq__card-title">{h.hospital_name}{h.city && ` (${[h.city, h.state].filter(Boolean).join(', ')})`}</h2>
              <p className="aq__card-sub">
                {canDecide(user) ? 'Private Compliance Evidence (Verifier Only)' : 'Hospital Registration Details'}
              </p>
            </div>
            <StatusBadge status={h.verification_status} />
          </div>

          {canDecide(user) && (
            <div className="aq__section">
              {evidence ? (
                <>
                  <h3 className="aq__section-title">Compliance Evidence</h3>
                  <ul className="aq__docs">
                    <li>
                      <FileLink className="aq__doc" url={evidence.certificate_url}>
                        <span className="aq__doc-main">
                          <FileText size={16} aria-hidden className="aq__doc-icon" />
                          <span className="aq__doc-name">View facility certificate</span>
                        </span>
                        <span className="aq__doc-cta">
                          Inspect <ExternalLink size={13} aria-hidden />
                        </span>
                      </FileLink>
                    </li>
                    {evidence.authorization_url && (
                      <li>
                        <FileLink className="aq__doc" url={evidence.authorization_url}>
                          <span className="aq__doc-main">
                            <FileText size={16} aria-hidden className="aq__doc-icon" />
                            <span className="aq__doc-name">View procurement authorization letter</span>
                          </span>
                          <span className="aq__doc-cta">
                            Inspect <ExternalLink size={13} aria-hidden />
                          </span>
                        </FileLink>
                      </li>
                    )}
                  </ul>
                  <div className="aq__evidence-meta">
                    {data.submitted_by && (
                      <p>
                        Submitted by {data.submitted_by.full_name}, {data.submitted_by.email} ({label(data.submitted_by.role)} · {data.submitted_by.email_verified_at ? 'Email verified' : 'Email unverified'})
                      </p>
                    )}
                    <p>
                      {label(evidence.evidence_type)} from {evidence.issuing_authority} · {evidence.expires_on ? 'Expires ' + evidence.expires_on : 'No expiry recorded'}
                    </p>
                  </div>
                </>
              ) : (
                <Alert kind="info">
                  {h.verification_status === 'verified' ? 'Previously approved. Facility evidence is missing and needs follow-up.' : 'Facility evidence is missing.'}
                </Alert>
              )}
              {Boolean(data.duplicate_count) && (
                <Alert kind="warn">Another facility has the same registration number. Check the issuing authority and official records before approving.</Alert>
              )}
            </div>
          )}

          {h.verification_status === 'unverified' && (
            <Alert kind="info">This hospital has not asked for verification yet.</Alert>
          )}

          <dl className="facts aq__facts">
            <dt>Type</dt><dd>{label(h.hospital_type)}</dd>
            <dt>Hospital registration number or hospital ID</dt><dd>{h.registration_number}</dd>
            <dt>Address</dt><dd>{h.registered_address}, {h.city}, {h.state} {h.pincode}</dd>
            <dt>Hospital contact</dt><dd>{h.phone}, {h.email}</dd>
            <dt>Contact person</dt><dd>{h.contact_person_name}, {h.contact_person_designation}, {h.contact_person_mobile}, {h.contact_person_email}</dd>
          </dl>
        </section>

        <section className="aq__card">
          <h3 className="aq__card-title aq__card-title--standalone">Verification Checklist &amp; Decision</h3>
          {!canDecide(user) ? (
            <p className="muted small aq__none">Your role can review hospital records. Decisions require verifier or super admin access.</p>
          ) : h.verification_status === 'under_review' ? (
            evidence ? (
              <form className="aq__form" key={id} onSubmit={(event) => {
                event.preventDefault();
                const fields = new FormData(event.currentTarget);
                const checklist = Object.fromEntries(checks.map(({ key }) => [key, fields.has(key)]));
                act('verify', { checklist, source: fields.get('source'), reference: fields.get('reference') }, 'Hospital verified');
              }}>
                <fieldset className="aq__fieldset">
                  <legend className="aq__section-title">Verification checklist</legend>
                  <div className="aq__checks">
                    {checks.map((c) => (
                      <label key={c.key} className="aq__check-row">
                        <input type="checkbox" className="aq__checkbox" name={c.key} required />
                        <span>{c.label}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div className="aq__field-group aq__field-group--divider">
                  <label className="aq__field">
                    <span className="aq__label">Verification source</span>
                    <select className="input aq__control" name="source">
                      <option value="official_registry">Official registry</option>
                      <option value="issuing_authority">Issuing authority</option>
                    </select>
                  </label>
                  <label className="aq__field">
                    <span className="aq__label">Registry reference or confirmation details</span>
                    <input className="input aq__control" name="reference" maxLength={500} required />
                  </label>
                </div>
                <div className="aq__actions">
                  <button type="button" className="btn btn--quiet" disabled={busy} onClick={() => setRejecting(true)}>Reject</button>
                  <button type="submit" className="btn" disabled={busy}><Check size={16} aria-hidden /> Verify hospital</button>
                </div>
              </form>
            ) : (
              <div className="aq__status-summary">
                <p className="muted small aq__none">Facility evidence is required before verifying this hospital.</p>
                <div className="aq__actions aq__actions--divider">
                  <button type="button" className="btn btn--quiet" disabled={busy} onClick={() => setRejecting(true)}>Reject</button>
                </div>
              </div>
            )
          ) : (
            <div className="aq__status-summary">
              <p className="muted small aq__none">
                {h.verification_status === 'verified'
                  ? 'This hospital is verified.'
                  : h.verification_status === 'rejected'
                    ? 'This hospital verification request was not approved.'
                    : 'Waiting for the hospital to submit verification evidence.'}
              </p>
            </div>
          )}
        </section>
      </div>

      <RejectDialog open={rejecting} busy={busy} subject="this hospital" onClose={() => setRejecting(false)}
        onConfirm={(reason) => act('reject', { reason }, 'Hospital rejected')} />
    </article>
  );
}

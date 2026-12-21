import { createPortal } from 'react-dom';
import '../styles/supplier-dashboard.css';
import { ReadError } from '../components/errors/ReadError.jsx';
import { useState } from 'react';
import { ExternalLink, FileText } from 'lucide-react';
import { api, ApiError, uploadFile } from '../api.js';
import { Link, Navigate } from 'react-router-dom';
import { Alert, Loading, StatusBadge, Timeline, useToast } from '../components/ui.jsx';
import { FileLink, StateBadge, Pagination } from '../components/common.jsx';
import { inr, useLoad } from '../lib.js';

const STATUS_COPY = {
  pending: 'We have received your application. A verifier will pick it up soon.',
  under_verification: 'A verifier is checking your documents against the list below.',
  verified: 'You are verified. List products, answer RFQs and handle orders from the menu.',
  rejected: 'Your application was not approved. Read the reason below, fix the issue, then apply again.',
};

const DOCUMENT_TYPES = [
  'business_proof',
  'factory_license',
  'udyam',
  'trademark',
  'iso_13485',
  'cdsco_licence',
  'dealer_authorisation',
  'distribution_agreement',
  'sourcing_invoice',
  'cancelled_cheque',
  'service_proof',
  'other',
];

function timeline(status) {
  const bad = status === 'rejected';
  return [
    { label: 'Application received', state: 'done' },
    { label: 'Under verification', state: status === 'pending' ? 'current' : 'done' },
    { label: bad ? 'Not approved' : 'Verified', state: status === 'verified' ? 'done' : bad ? 'bad' : status === 'under_verification' ? 'current' : 'todo' },
  ];
}

const label = (s) => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

const statusTone = (status) => {
  if (status === 'verified') return 'verified';
  if (status === 'rejected') return 'rejected';
  if (status === 'under_verification') return 'open';
  return 'pending';
};

export function SupplierVerification() {
  const profile = useLoad('/suppliers/me');
  const data = profile.data;
  const checklist = useLoad('/suppliers/me/checklist');
  const checks = checklist.data?.checks || [];
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [documentType, setDocumentType] = useState('business_proof');
  const [expiry, setExpiry] = useState('');
  const toast = useToast();

  const load = () => Promise.all([profile.reload(), checklist.reload()]);

  async function reapply() {
    setBusy(true); setError('');
    try { await api('/suppliers/me/reapply', { method: 'POST' }); await load(); toast('Application submitted again'); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Something went wrong. Try again.'); }
    finally { setBusy(false); }
  }

  async function addDocument(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busy) return;
    setBusy(true);
    setError('');
    try {
      const uploaded = await uploadFile(file);
      await api('/suppliers/me/documents', { method: 'POST', body: { document_type: documentType, file_url: uploaded.url, valid_until: expiry || undefined } });
      await load();
      toast('Verification document submitted');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!data) return profile.failure ? <ReadError {...profile} /> : <Loading />;
  const { supplier: s, verification: v } = data;
  const status = v.verification_status;
  const tone = statusTone(status);

  const suspended = s.account_status === 'suspended';

  return (
    <div className="sd-page">
      <ReadError compact {...profile} />
      <ReadError compact {...checklist} />
      <Alert>{error}</Alert>
      <section className="sd-card">
        <div className="sd-card__title-row">
          <h1>Supplier Verification</h1>
          <StatusBadge status={suspended ? 'suspended' : tone} />
        </div>
        <p>{suspended ? 'Your supplier account is suspended.' : STATUS_COPY[status]}</p>
        <Timeline label="Verification progress" steps={timeline(status)} />
        {v.rejection_reason && <Alert kind="warn">{v.rejection_reason}</Alert>}
        {status === 'rejected' && !suspended && <button className="btn" type="button" onClick={reapply} disabled={busy}>Resubmit for Review</button>}
      </section>
      <div className="sd-split">
          <section className="sd-card" aria-labelledby="docs">
            <div className="sd-card__title-row">
              <h2 id="docs" className="sd-section-title">Private Compliance Evidence</h2>
              <span className="sd-caption">{data.documents.length} submitted</span>
            </div>
            {data.documents.length === 0 ? (
              <div className="sd-empty">
                <span className="sd-empty__title">No documents yet</span>
                <span className="sd-caption">Documents you submit appear here.</span>
              </div>
            ) : (
              <ul className="sd-doc-list">
                {data.documents.map((d) => (
                  <li key={d.id} className="sd-doc-item">
                    <FileLink className="sd-doc-link" url={d.file_url}>
                      <FileText size={16} aria-hidden className="sd-doc-icon" />
                      <span>{label(d.document_type)}{d.valid_until && ` · Expires ${String(d.valid_until).slice(0, 10)}`}</span>
                    </FileLink>
                    <ExternalLink size={14} aria-hidden className="sd-doc-ext" />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="sd-card" aria-labelledby="upload-doc">
            <h2 id="upload-doc" className="sd-section-title">Submit compliance evidence</h2>
            <div className="sd-form">
              <div className="sd-field">
                <label htmlFor="sd-doc-type" className="sd-label">Document type</label>
                <select
                  id="sd-doc-type"
                  className="sd-select"
                  value={documentType}
                  onChange={(e) => setDocumentType(e.target.value)}
                  disabled={busy}
                >
                  {DOCUMENT_TYPES.map((type) => (
                    <option key={type} value={type}>{label(type)}</option>
                  ))}
                </select>
              </div>
              <div className="sd-field">
                <label htmlFor="sd-doc-expiry" className="sd-label">Expiry date (optional)</label>
                <input id="sd-doc-expiry" className="input" type="date" value={expiry} onChange={event => setExpiry(event.target.value)} disabled={busy} />
              </div>
              <div className="sd-field">
                <label htmlFor="sd-doc-file" className="sd-label">Upload verification document</label>
                <input
                  id="sd-doc-file"
                  className="sd-file-input"
                  type="file"
                  onChange={addDocument}
                  disabled={busy}
                />
              </div>
              <p className="sd-caption">
                {busy ? 'Uploading document…' : 'The selected file is submitted immediately for verifier review.'}
              </p>
            </div>
          </section>

      </div>
      {checks.length > 0 && <section className="sd-card">
        <h2 className="sd-section-title">What the verifier checks</h2>
        <ul className="sd-checklist">{checks.map(check => <li key={check.key}>{check.label}</li>)}</ul>
      </section>}
      <Link to="/account">Security &amp; Account</Link>
    </div>
  );
}

export default function SupplierDashboard() {
  const profile = useLoad('/suppliers/me');
  const supplier = profile.data?.supplier;
  const eligible = profile.data?.verification?.verification_status === 'verified' && supplier?.account_status !== 'suspended';
  if (!supplier) return profile.failure ? <ReadError {...profile} /> : <Loading />;
  return eligible ? <SupplierOverview /> : <Navigate to="/supplier/verification" replace />;
}

function SupplierOverview() {
  const summary = useLoad('/summary');
  const rfqs = useLoad('/supplier/rfqs?page=1&limit=5');
  const orders = useLoad('/orders?page=1&limit=5');
  const service = useLoad('/service-requests?page=1&limit=5');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const totals = summary.data;
  const metrics = [
    ['Incoming RFQs', totals?.rfqs_to_quote, 'Awaiting a quote', '/supplier/rfqs'],
    ['Orders needing action', totals ? Number(totals.orders_to_confirm ?? 0) + Number(totals.orders_to_dispatch ?? 0) : null, 'Confirm or dispatch', '/supplier/orders'],
    ['Live Products', totals?.live_products, 'Published in the catalogue', '/supplier/products'],
    ['Service Tickets', totals?.open_tickets, 'Open tickets', '/supplier/service'],
  ];
  const streams = [rfqs, orders, service];
  const rows = [
    ...(rfqs.data?.rfqs || []).map(r => ({
      ref: r.rfq_number, hospital: r.hospital_name, title: r.title, value: r.total_amount, status: r.quotation_status || r.status,
      to: '/supplier/rfqs/' + r.id, action: r.quote_open && r.my_status !== 'declined' && !r.quotation_id ? 'Respond' : 'View RFQ', created: r.created_at,
    })),
    ...(orders.data?.orders || []).map(o => ({
      ref: o.order_number, hospital: o.hospital_name, title: o.first_item, value: o.total_amount, status: o.status,
      to: '/supplier/orders/' + o.id, action: o.status === 'paid' ? 'Dispatch' : o.status === 'pending_supplier_confirmation' ? 'Review Order' : 'View Order', created: o.created_at,
    })),
    ...(service.data?.requests || []).map(t => ({
      ref: t.ticket_number, hospital: t.hospital_name, title: t.item_name || t.issue_summary, status: t.status,
      to: '/supplier/service/' + t.id, action: 'Manage', created: t.created_at,
    })),
  ].sort((a, b) => new Date(b.created) - new Date(a.created));
  const term = search.trim().toLowerCase();
  const matches = rows.filter(row => [row.ref, row.hospital, row.title].some(value => String(value || '').toLowerCase().includes(term)));
  const pages = Math.max(1, Math.ceil(matches.length / 3));
  const current = Math.min(page, pages);
  const searchSlot = document.getElementById('supplier-overview-search');
  const searchField = (
    <label><span className="sr-only">Search recent activity</span>
      <input className="input" type="search" placeholder="Search recent activity" value={search}
        onChange={event => { setSearch(event.target.value); setPage(1); }} />
    </label>
  );

  return (
    <div className="hospital-overview supplier-overview">
      <h1 className="sr-only">Supplier Overview</h1>
      {searchSlot && createPortal(searchField, searchSlot)}
      <ReadError compact {...summary} />
      <section className="overview-metrics" aria-label="Supplier activity summary">
        {metrics.map(([title, value, caption, to]) => <Link key={to} to={to}>
          <span>{title}</span><strong>{value ?? '—'}</strong><small>{caption}</small>
        </Link>)}
      </section>
      <section className="overview-panel">
        <header>
          <h2>Priority Hospital Activity</h2>
          <nav aria-label="View activity"><Link to="/supplier/rfqs">All RFQs</Link><Link to="/supplier/orders">All Orders</Link></nav>
        </header>
        <div className="supplier-activity-search supplier-activity-search--mobile">{searchField}</div>
        {streams.map((query, index) => <ReadError key={index} compact {...query} />)}
        {streams.some(query => query.isFetching && !query.data) && <Loading />}
        {matches.length > 0 && <>
          <div className="table-wrap"><table className="overview-table">
            <thead><tr><th>Ref</th><th>Hospital / Requirement</th><th>Value</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>{matches.slice((current - 1) * 3, current * 3).map(row => <tr key={row.to}>
              <th scope="row">{row.ref}</th><td>{[row.hospital, row.title].filter(Boolean).join(' · ')}</td>
              <td>{row.value == null ? '—' : inr(row.value)}</td><td><StateBadge status={row.status} /></td>
              <td><Link to={row.to}>{row.action}</Link></td>
            </tr>)}</tbody>
          </table></div>
          <Pagination page={current} pages={pages} total={matches.length} limit={3} onPage={setPage} />
        </>}
        {matches.length === 0 && (rows.length > 0 || streams.every(query => query.data)) &&
          <p className="supplier-activity-search">{term ? 'No matching recent activity.' : 'No recent hospital activity.'}</p>}
      </section>
    </div>
  );
}

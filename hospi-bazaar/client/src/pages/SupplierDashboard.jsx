import { ReadError } from '../components/errors/ReadError.jsx';
import { useState } from 'react';
import { ExternalLink, FileText } from 'lucide-react';
import { api, ApiError, uploadFile } from '../api.js';
import VerifiedSupplierBadge from '../components/VerifiedSupplierBadge.jsx';
import { Link } from 'react-router-dom';
import { Alert, Loading, StatusBadge, Timeline, useToast } from '../components/ui.jsx';
import {FileLink , Stat } from '../components/common.jsx';
import { inr, useLoad } from '../lib.js';

const STATUS_COPY = {
  pending: 'We have received your application. A verifier will pick it up soon.',
  under_verification: 'A verifier is checking your documents against the list below.',
  verified: 'You are verified. List products, answer RFQs and handle orders from the menu.',
  rejected: 'Your application was not approved. Read the reason below, fix the issue, then apply again.',
};

function timeline(status) {
  const bad = status === 'rejected';
  return [
    { label: 'Application received', state: 'done' },
    { label: 'Under verification', state: status === 'pending' ? 'current' : 'done' },
    { label: bad ? 'Not approved' : 'Verified', state: status === 'verified' ? 'done' : bad ? 'bad' : status === 'under_verification' ? 'current' : 'todo' },
  ];
}

const label = (s) => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

export default function SupplierDashboard() {
  const profile = useLoad('/suppliers/me');
  const data = profile.data;
  const verified = data?.verification?.verification_status === 'verified' && data?.supplier?.account_status !== 'suspended';
  const { data: summary } = useLoad(verified ? '/summary' : null);
  const checklist = useLoad('/suppliers/me/checklist');
  const checks = checklist.data?.checks || [];
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [documentType, setDocumentType] = useState('business_proof');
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
      await api('/suppliers/me/documents', { method: 'POST', body: { document_type: documentType, file_url: uploaded.url } });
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

  return (
    <>
      <header className="page-head">
        <div className="page-head__row">
          <h1 style={{ fontSize: '1.9rem' }}>{verified ? s.company_name : 'Verification status'} {verified && <VerifiedSupplierBadge />}</h1>
          <StatusBadge status={status} />
        </div>
        <p className="page-head__sub">{label(s.supplier_type)} in {s.city}, {s.state}</p>
      </header>

      <ReadError compact {...profile} />
      <ReadError compact {...checklist} />
      <Alert>{error}</Alert>

      <section className="panel" aria-labelledby="app">
        <div className="panel__head"><h2 id="app" style={{ fontSize: '1.2rem' }}>Application status</h2></div>
        <Timeline label="Verification progress" steps={timeline(status)} />
        <p>{STATUS_COPY[status]}</p>
        {['pending', 'under_verification'].includes(status) && <p>Review usually takes around 48 hours from submission{v.submitted_at ? ' on ' + new Date(v.submitted_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST' : ''}.</p>}
        {v.rejection_reason && <Alert>Reason from our team: {v.rejection_reason}</Alert>}
        {status === 'rejected' && (
          <div><button className="btn" onClick={reapply} disabled={busy}>{busy ? 'Submitting…' : 'Apply again'}</button></div>
        )}
      </section>

      {status === 'verified' && summary && (
        <section aria-labelledby="today" className="stack">
          <h2 id="today" style={{ fontSize: '1.2rem' }}>Where things stand</h2>
          <div className="stats">
            <Stat to="/supplier/orders" value={summary.orders_to_confirm} label="Orders to confirm" hot />
            <Stat to="/supplier/orders" value={summary.orders_to_dispatch} label="Paid orders to dispatch" hot />
            <Stat to="/supplier/rfqs" value={summary.rfqs_to_quote} label="RFQs waiting for a quote" hot />
            <Stat to="/supplier/negotiations" value={summary.negotiations_awaiting_you} label="Offers waiting for your reply" hot />
            <Stat to="/supplier/service" value={summary.open_tickets} label="Open service requests" />
            <Stat to="/supplier/products" value={summary.live_products} label="Live products" />
            <Stat value={inr(summary.payout_pending)} label="Payouts on the way" />
          </div>
          <div className="row"><Link className="btn" to="/supplier/products/new">Add a product</Link></div>
        </section>
      )}

      {status !== 'verified' && (
        <section className="panel" aria-labelledby="checks">
          <h2 id="checks" style={{ fontSize: '1.2rem' }}>What the verifier checks</h2>
          <p className="muted">This list is based on your supplier type and categories.</p>
          <ul className="checklist">
            {checks.map((c) => (
              <li key={c.key} className="checklist__item">
                <span aria-hidden style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--scrub)', marginTop: '0.55rem' }} />
                <span>{c.label}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div style={{ display: 'grid', gap: '2rem', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 20rem), 1fr))' }}>
        <section className="panel" aria-labelledby="docs">
          <h2 id="docs" style={{ fontSize: '1.2rem' }}>Your documents</h2>
          {!verified && <div className="stack">
            <label>Document type <select value={documentType} onChange={e => setDocumentType(e.target.value)} disabled={busy}>
              {['business_proof', 'factory_license', 'udyam', 'trademark', 'iso_13485', 'cdsco_licence', 'dealer_authorisation', 'distribution_agreement', 'sourcing_invoice', 'cancelled_cheque', 'service_proof', 'other'].map(type =>
                <option key={type} value={type}>{label(type)}</option>)}
            </select></label>
            <label>Upload verification document <input type="file" onChange={addDocument} disabled={busy} /></label>
          </div>}
          {data.documents.length === 0 ? (
            <div className="empty"><span className="empty__title">No documents yet</span><span className="muted">Documents you submit appear here.</span></div>
          ) : (
            <ul className="doc-list">
              {data.documents.map((d) => (
                <li key={d.id} className="doc-list__item">
                <FileLink className="doc-list__link" url={d.file_url}><FileText size={16} aria-hidden /> {label(d.document_type)}</FileLink>
                  <ExternalLink size={14} aria-hidden className="muted" />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel" aria-labelledby="prof">
          <h2 id="prof" style={{ fontSize: '1.2rem' }}>What you supply</h2>
          <div>
            <p className="muted small" style={{ marginBottom: '0.4rem' }}>Categories</p>
            <div className="tag-list">{data.categories.map((c) => <span key={c.id} className="tag">{c.name}</span>)}</div>
          </div>
          {data.brands.length > 0 && (
            <div>
              <p className="muted small" style={{ marginBottom: '0.4rem' }}>Brands</p>
              <div className="tag-list">{data.brands.map((b) => <span key={b.id} className="tag">{b.name}</span>)}</div>
            </div>
          )}
          {data.service_locations.length > 0 && (
            <div>
              <p className="muted small" style={{ marginBottom: '0.4rem' }}>Service in</p>
              <div className="tag-list">{data.service_locations.map((l) => <span key={l.id} className="tag">{l.state}</span>)}</div>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

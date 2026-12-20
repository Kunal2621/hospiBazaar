import '../styles/supplier-dashboard.css';
import { ReadError } from '../components/errors/ReadError.jsx';
import { useState } from 'react';
import { ExternalLink, FileText } from 'lucide-react';
import { api, ApiError, uploadFile } from '../api.js';
import VerifiedSupplierBadge from '../components/VerifiedSupplierBadge.jsx';
import { Link } from 'react-router-dom';
import { Alert, Loading, StatusBadge, Timeline, useToast } from '../components/ui.jsx';
import { FileLink } from '../components/common.jsx';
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
  const tone = statusTone(status);
  const showOverview = status === 'verified' && Boolean(summary);
  const showChecklist = status !== 'verified';
  const payoutPendingAmount = summary ? Number(summary.payout_pending) || 0 : 0;

  const queueRows = showOverview
    ? [
        {
          id: 'orders-confirm',
          area: 'Orders',
          text: 'Orders to confirm',
          value: summary.orders_to_confirm,
          statusText: summary.orders_to_confirm > 0 ? 'Action needed' : 'Clear',
          pillTone: summary.orders_to_confirm > 0 ? 'amber' : 'green',
          to: '/supplier/orders',
          action: 'Review',
        },
        {
          id: 'orders-dispatch',
          area: 'Orders',
          text: 'Paid orders to dispatch',
          value: summary.orders_to_dispatch,
          statusText: summary.orders_to_dispatch > 0 ? 'Ready to dispatch' : 'Clear',
          pillTone: summary.orders_to_dispatch > 0 ? 'amber' : 'green',
          to: '/supplier/orders',
          action: 'Dispatch',
        },
        {
          id: 'rfqs',
          area: 'RFQs',
          text: 'RFQs waiting for a quote',
          value: summary.rfqs_to_quote,
          statusText: summary.rfqs_to_quote > 0 ? 'Quote needed' : 'Clear',
          pillTone: summary.rfqs_to_quote > 0 ? 'open' : 'green',
          to: '/supplier/rfqs',
          action: 'Respond',
        },
        {
          id: 'negotiations',
          area: 'Negotiations',
          text: 'Offers waiting for your reply',
          value: summary.negotiations_awaiting_you,
          statusText: summary.negotiations_awaiting_you > 0 ? 'Reply needed' : 'Clear',
          pillTone: summary.negotiations_awaiting_you > 0 ? 'amber' : 'green',
          to: '/supplier/negotiations',
          action: 'Reply',
        },
        {
          id: 'service',
          area: 'Service',
          text: 'Open service requests',
          value: summary.open_tickets,
          statusText: summary.open_tickets > 0 ? 'Open' : 'Clear',
          pillTone: summary.open_tickets > 0 ? 'open' : 'green',
          to: '/supplier/service',
          action: 'Open',
        },
        {
          id: 'products',
          area: 'Catalog',
          text: 'Live products',
          value: summary.live_products,
          statusText: summary.live_products > 0 ? 'Active' : 'None live',
          pillTone: summary.live_products > 0 ? 'green' : 'neutral',
          to: '/supplier/products',
          action: 'Manage',
        },
        {
          id: 'payouts',
          area: 'Payouts',
          text: 'Payouts on the way',
          value: inr(summary.payout_pending),
          statusText: payoutPendingAmount > 0 ? 'Pending' : 'Settled',
          pillTone: payoutPendingAmount > 0 ? 'open' : 'green',
          to: null,
          action: '—',
        },
      ]
    : [];

  return (
    <div className="sd-page">
      <header className="sd-header">
        <div className="sd-header__main">
          <div className="sd-header__title-row">
            <h1 className="sd-title">
              {verified ? s.company_name : 'Verification status'}{' '}
              {verified && <VerifiedSupplierBadge />}
            </h1>
            <StatusBadge status={status} />
          </div>
          <p className="sd-subtitle">{label(s.supplier_type)} in {s.city}, {s.state}</p>
        </div>
        {showOverview && (
          <div className="sd-header__actions">
            <Link className="sd-btn sd-btn--primary" to="/supplier/products/new">Add a product</Link>
          </div>
        )}
      </header>

      <ReadError compact {...profile} />
      <ReadError compact {...checklist} />
      <Alert>{error}</Alert>

      <section className={`sd-banner sd-banner--${tone}`} aria-labelledby="app">
        <div className="sd-banner__top">
          <div className="sd-banner__meta">
            <h2 id="app" className="sd-section-title">Application status</h2>
            <span className="sd-caption">{s.company_name}</span>
          </div>
          {status === 'rejected' && (
            <button type="button" className="sd-btn sd-btn--primary" onClick={reapply} disabled={busy}>
              {busy ? 'Submitting…' : 'Apply again'}
            </button>
          )}
        </div>
        <Timeline label="Verification progress" steps={timeline(status)} />
        <p className="sd-body-copy">{STATUS_COPY[status]}</p>
        {['pending', 'under_verification'].includes(status) && (
          <p className="sd-caption">
            Review usually takes around 48 hours from submission
            {v.submitted_at ? ' on ' + new Date(v.submitted_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST' : ''}.
          </p>
        )}
        {v.rejection_reason && <Alert>Reason from our team: {v.rejection_reason}</Alert>}
      </section>

      {showOverview && (
        <section aria-labelledby="today" className="sd-overview">
          <div className="sd-kpi-grid">
            <Link to="/supplier/orders" className={`sd-kpi-card${summary.orders_to_confirm > 0 ? ' sd-kpi-card--hot' : ''}`}>
              <p className="sd-kpi-card__label">Orders to confirm</p>
              <p className="sd-kpi-card__value">{summary.orders_to_confirm}</p>
              <p className={`sd-kpi-card__hint${summary.orders_to_confirm > 0 ? ' sd-tone-amber' : ' sd-tone-green'}`}>
                {summary.orders_to_confirm > 0 ? 'Needs confirmation' : 'All caught up'}
              </p>
            </Link>
            <Link to="/supplier/orders" className={`sd-kpi-card${summary.orders_to_dispatch > 0 ? ' sd-kpi-card--hot' : ''}`}>
              <p className="sd-kpi-card__label">Paid orders to dispatch</p>
              <p className="sd-kpi-card__value">{summary.orders_to_dispatch}</p>
              <p className={`sd-kpi-card__hint${summary.orders_to_dispatch > 0 ? ' sd-tone-amber' : ' sd-tone-green'}`}>
                {summary.orders_to_dispatch > 0 ? 'Ready to ship' : 'All dispatched'}
              </p>
            </Link>
            <Link to="/supplier/rfqs" className={`sd-kpi-card${summary.rfqs_to_quote > 0 ? ' sd-kpi-card--hot' : ''}`}>
              <p className="sd-kpi-card__label">RFQs waiting for a quote</p>
              <p className="sd-kpi-card__value">{summary.rfqs_to_quote}</p>
              <p className={`sd-kpi-card__hint${summary.rfqs_to_quote > 0 ? ' sd-tone-accent' : ' sd-tone-green'}`}>
                {summary.rfqs_to_quote > 0 ? 'Awaiting response' : 'No pending RFQs'}
              </p>
            </Link>
            <Link to="/supplier/negotiations" className={`sd-kpi-card${summary.negotiations_awaiting_you > 0 ? ' sd-kpi-card--hot' : ''}`}>
              <p className="sd-kpi-card__label">Offers waiting for your reply</p>
              <p className="sd-kpi-card__value">{summary.negotiations_awaiting_you}</p>
              <p className={`sd-kpi-card__hint${summary.negotiations_awaiting_you > 0 ? ' sd-tone-amber' : ' sd-tone-green'}`}>
                {summary.negotiations_awaiting_you > 0 ? 'Reply required' : 'No pending offers'}
              </p>
            </Link>
          </div>

          <div className="sd-kpi-grid sd-kpi-grid--three">
            <Link to="/supplier/service" className="sd-kpi-card">
              <p className="sd-kpi-card__label">Open service requests</p>
              <p className="sd-kpi-card__value">{summary.open_tickets}</p>
              <p className={`sd-kpi-card__hint${summary.open_tickets > 0 ? ' sd-tone-open' : ' sd-tone-muted'}`}>
                {summary.open_tickets > 0 ? 'Active requests' : 'No open requests'}
              </p>
            </Link>
            <Link to="/supplier/products" className="sd-kpi-card">
              <p className="sd-kpi-card__label">Live products</p>
              <p className="sd-kpi-card__value">{summary.live_products}</p>
              <p className="sd-kpi-card__hint sd-tone-muted">Published in catalog</p>
            </Link>
            <div className="sd-kpi-card sd-kpi-card--static">
              <p className="sd-kpi-card__label">Payouts on the way</p>
              <p className="sd-kpi-card__value">{inr(summary.payout_pending)}</p>
              <p className={`sd-kpi-card__hint${payoutPendingAmount > 0 ? ' sd-tone-open' : ' sd-tone-muted'}`}>
                {payoutPendingAmount > 0 ? 'Pending settlement' : 'No pending payout'}
              </p>
            </div>
          </div>

          <div className="sd-card sd-card--flush">
            <div className="sd-card__head">
              <h2 id="today" className="sd-section-title">Where things stand</h2>
              <div className="sd-card__links">
                <Link to="/supplier/rfqs" className="sd-text-link">All RFQs</Link>
                <Link to="/supplier/orders" className="sd-text-link">All Orders</Link>
              </div>
            </div>
            <div className="sd-table-wrap">
              <table className="sd-table">
                <thead>
                  <tr>
                    <th>Area</th>
                    <th>Queue</th>
                    <th>Count / Value</th>
                    <th>Status</th>
                    <th className="sd-align-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {queueRows.map((row) => (
                    <tr key={row.id}>
                      <td className="sd-cell-strong">{row.area}</td>
                      <td>{row.text}</td>
                      <td className="sd-cell-strong">{row.value}</td>
                      <td>
                        <span className={`sd-pill sd-pill--${row.pillTone}`}>{row.statusText}</span>
                      </td>
                      <td className="sd-align-right">
                        {row.to ? (
                          <Link to={row.to} className="sd-text-link">{row.action}</Link>
                        ) : (
                          <span className="sd-caption">{row.action}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {!verified && (
        <div className="sd-split">
          <section className="sd-card" aria-labelledby="docs">
            <div className="sd-card__title-row">
              <h2 id="docs" className="sd-section-title">Your documents</h2>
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
                      <span>{label(d.document_type)}</span>
                    </FileLink>
                    <ExternalLink size={14} aria-hidden className="sd-doc-ext" />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="sd-card" aria-labelledby="upload-doc">
            <h2 id="upload-doc" className="sd-section-title">Submit verification document</h2>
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
      )}

      <div className={`sd-split${(!verified && !showChecklist) ? ' sd-split--single' : ''}`}>
        {showChecklist && (
          <section className="sd-card" aria-labelledby="checks">
            <h2 id="checks" className="sd-section-title">What the verifier checks</h2>
            <p className="sd-caption">This list is based on your supplier type and categories.</p>
            <ul className="sd-checklist">
              {checks.map((c) => (
                <li key={c.key} className="sd-checklist__item">
                  <span aria-hidden className="sd-checklist__dot" />
                  <span>{c.label}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {verified && (
          <section className="sd-card" aria-labelledby="docs">
            <div className="sd-card__title-row">
              <h2 id="docs" className="sd-section-title">Your documents</h2>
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
                      <span>{label(d.document_type)}</span>
                    </FileLink>
                    <ExternalLink size={14} aria-hidden className="sd-doc-ext" />
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section className="sd-card" aria-labelledby="prof">
          <h2 id="prof" className="sd-section-title">What you supply</h2>
          <div className="sd-tag-group">
            <p className="sd-label">Categories</p>
            <div className="sd-tag-list">
              {data.categories.map((c) => <span key={c.id} className="sd-tag">{c.name}</span>)}
            </div>
          </div>
          {data.brands.length > 0 && (
            <div className="sd-tag-group">
              <p className="sd-label">Brands</p>
              <div className="sd-tag-list">
                {data.brands.map((b) => <span key={b.id} className="sd-tag">{b.name}</span>)}
              </div>
            </div>
          )}
          {data.service_locations.length > 0 && (
            <div className="sd-tag-group">
              <p className="sd-label">Service in</p>
              <div className="sd-tag-list">
                {data.service_locations.map((l) => <span key={l.id} className="sd-tag">{l.state}</span>)}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

import '../../styles/admin-admin.css';
import { useOutcome } from '../../components/errors/useOutcome.jsx';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { settingRule, validate } from '../../validation.js';
import { ValidatedForm } from '../../components/ValidatedForm.jsx';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Trash2 } from 'lucide-react';
import { api, ApiError } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { dateText, inr, label, parseSpecs, useLoad, usePageClamp } from '../../lib.js';
import { withPageParams } from '../../query.js';
import { Alert, AreaField, Dialog, Loading, SelectField, TextField, useToast } from '../../components/ui.jsx';
import { Empty, Facts, FileLink, PageHead, Pagination, ReasonDialog, StateBadge } from '../../components/common.jsx';
import { BULK_MAX, BulkBar } from './BulkBar.jsx';

/* ---------------- Overview ---------------- */
const OVERVIEW_PAGE_SIZE = 3;

function OverviewMetric({ to, title, value, detail }) {
  return (
    <Link to={to} className="admin-home__metric">
      <span className="muted">{title}</span>
      <strong>{value}</strong>
      {detail && <span className="admin-home__metric-detail">{detail}</span>}
    </Link>
  );
}

export function AdminHome() {
  const { user } = useAuth();
  const { data, failure, reload } = useLoad('/admin/stats');
  const [page, setPage] = useState(1);

  if (failure && !data) return <ReadError failure={failure} reload={reload} />;
  if (!data) return <Loading />;

  const role = user?.adminRole;
  const canVerify = ['super_admin', 'verifier', 'support'].includes(role);
  const canCatalog = ['super_admin', 'catalog_manager'].includes(role);
  const canSupport = ['super_admin', 'support'].includes(role);
  const queues = [
    canVerify && { name: 'Suppliers', to: '/admin/suppliers', count: data.suppliers_pending, detail: 'Supplier verification', status: 'Review' },
    canVerify && { name: 'Hospitals', to: '/admin/hospitals', count: data.hospitals_pending, detail: 'Hospital verification', status: 'Pending' },
    { name: 'Orders', to: '/admin/orders', count: data.orders_in_progress, detail: 'Orders in progress', status: 'Active', action: 'View Orders' },
    canCatalog && { name: 'Products', to: '/admin/products', count: data.products_pending, detail: 'Product approvals', status: 'Pending' },
    canSupport && { name: 'Manual Orders', to: '/admin/manual', count: data.manual_requests_open, detail: 'Manual order requests', status: 'Open' },
    canSupport && { name: 'Disputes', to: '/admin/disputes', count: data.disputes_open, detail: 'Open disputes', status: 'Open' },
    canSupport && { name: 'Payouts', to: '/admin/payouts', count: data.payouts_ready, detail: data.payouts_ready_amount == null ? 'Payouts ready' : `Payouts ready · ${inr(data.payouts_ready_amount)}`, status: 'Ready' },
  ].filter((queue) => queue && queue.count != null);
  const verificationCounts = [data.suppliers_pending, data.hospitals_pending];
  const pages = Math.ceil(queues.length / OVERVIEW_PAGE_SIZE);
  const currentPage = Math.min(page, Math.max(1, pages));
  const first = (currentPage - 1) * OVERVIEW_PAGE_SIZE;

  return (
    <div className="admin-home">
      {failure && <ReadError compact failure={failure} reload={reload} />}
      <section className="admin-home__stats" aria-label="Key metrics">
        {canVerify && verificationCounts.every((count) => count != null) && (
          <OverviewMetric to="/admin/suppliers" title="Pending Verifications"
            value={verificationCounts.reduce((sum, count) => sum + Number(count), 0)}
            detail={`${data.suppliers_pending} suppliers · ${data.hospitals_pending} hospitals`} />
        )}
        {canSupport && data.completed_value != null
          ? <OverviewMetric to="/admin/orders" title="Completed order value" value={inr(data.completed_value)}
              detail={data.orders_in_progress == null ? undefined : `${data.orders_in_progress} orders in progress`} />
          : data.orders_in_progress != null && <OverviewMetric to="/admin/orders" title="Orders in progress" value={data.orders_in_progress} />}
        {canCatalog && data.products_pending != null && (
          <OverviewMetric to="/admin/products" title="Product Approvals" value={data.products_pending} />
        )}
        {canSupport && data.disputes_open != null && (
          <OverviewMetric to="/admin/disputes" title="Open Disputes" value={data.disputes_open} />
        )}
      </section>
      <section className="admin-home__panel" aria-labelledby="admin-home-queues-title">
        <div className="admin-home__panel-head">
          <h2 id="admin-home-queues-title" className="admin-home__panel-title">Priority Verification &amp; Order Queues</h2>
          {role === 'super_admin' && <Link to="/admin/audit-logs" className="admin-home__panel-link">Audit Trail →</Link>}
        </div>
        {queues.length ? <>
          <div className="admin-home__table-wrap" tabIndex={0} aria-label="Priority queues table" role="region">
            <table role="table" className="admin-home__table hb-record-table">
              <thead><tr><th>Queue / Ref</th><th>Count</th><th>Detail</th><th>Status</th><th className="admin-home__th-right">Action</th></tr></thead>
              <tbody role="rowgroup">
                {queues.slice(first, first + OVERVIEW_PAGE_SIZE).map(({ name, to, count, detail, status, action }) => (
                  <tr role="row" key={to}>
                    <td role="cell" className="admin-home__cell-strong hb-record-id">{name}</td>
                    <td role="cell" className="admin-home__cell-num"><span className="hb-record-label">Count</span>{count}</td>
                    <td role="cell" className="hb-record-wide">{detail}</td>
                    <td role="cell" className="hb-record-status"><span className={`admin-home__badge admin-home__badge--${Number(count) === 0 ? 'green' : status === 'Review' ? 'amber' : 'open'}`}>{Number(count) === 0 ? 'Clear' : status}</span></td>
                    <td role="cell" className="admin-home__cell-right hb-record-action"><Link to={to} className="admin-home__action">{action || 'Inspect Queue'}</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={currentPage} pages={pages} total={queues.length} limit={OVERVIEW_PAGE_SIZE}
            onPage={setPage} label="Priority queues pagination" itemLabel={['queue', 'queues']} />
        </> : <Empty title="No queue data available" />}
      </section>
    </div>
  );
}

export function ProductApproval() {
  const toast = useToast();
  const [status, setStatus] = useState('pending_approval');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [checked, setChecked] = useState([]);
  const [sel, setSel] = useState(null);
  const reviewPane = useRef(null);
  const reviewTrigger = useRef(null);

  function openProductReview(id, event) {
    reviewTrigger.current = event.currentTarget;
    setSel(id);
    requestAnimationFrame(() => reviewPane.current?.focus());
  }

  function closeProductReview() {
    setSel(null);
    requestAnimationFrame(() => reviewTrigger.current?.focus());
  }

  useEffect(() => {
    const t = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => { setChecked([]); setSel(null); }, [status, q]);

  const { data, error, failure, reload, isPlaceholderData, isFetching } = useLoad(
    withPageParams('/admin/products', { page, limit: 20, status, ...(q && { q }) }),
    { keepPrevious: true }
  );
  usePageClamp(data, page, setPage, isPlaceholderData);

  const bulkAllowed = status === 'pending_approval';
  function toggleChecked(id) {
    setChecked((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= BULK_MAX) {
        toast(`You can select up to ${BULK_MAX} products at a time`, 'bad');
        return prev;
      }
      return [...prev, id];
    });
  }

  return (
    <>
      <div className={`pa-shell${sel ? ' pa-shell--reviewing' : ''}`}>
        <section className="pa-card" aria-label="Product Approval Queue">
          <div className="pa-toolbar">
            <div className="pa-toolbar__row">
              <div className="segmented" role="group" aria-label="Filter">
                {[['pending_approval', 'Waiting'], ['approved', 'Approved'], ['rejected', 'Sent back'], ['draft', 'Draft'], ['inactive', 'Inactive']].map(([v, t]) => (
                  <button
                    key={v}
                    type="button"
                    className="segmented__item"
                    aria-pressed={status === v}
                    onClick={() => { setStatus(v); setPage(1); setSel(null); }}
                  >
                    {t}
                  </button>
                ))}
              </div>
              {data && <span className="pa-card__count">{data.total} total</span>}
              <div className="usearch pa-search">
                <Search size={18} aria-hidden />
                <input
                  className="input"
                  type="search"
                  aria-label="Search products"
                  placeholder="Search product, model, supplier or brand"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            {bulkAllowed && data?.products && (
              <BulkBar
                endpoint="/admin/products/bulk"
                rows={data.products}
                labelKey="name"
                selected={checked}
                setSelected={setChecked}
                actions={[
                  { key: 'approve', label: 'Approve selected', help: 'Approves selected products waiting for review and publishes them to the marketplace.' },
                  { key: 'reject', label: 'Send back selected', danger: true, needsReason: true, reasonPrompt: 'Shared reason shown to each supplier' },
                ]}
                onDone={() => { setSel(null); reload(); }}
              />
            )}
          </div>
          {failure && (
            <div className="pa-error">
              <ReadError compact failure={failure} reload={reload} />
            </div>
          )}
          {!data && !error && <div className="pa-state"><Loading /></div>}
          {data && data.products.length === 0 && <div className="pa-state"><Empty title="Nothing here" /></div>}
          {data && data.products.length > 0 && (
            <>
              <div className="pa-table-wrap" role="region" aria-label="Product approvals table" tabIndex={0}>
                <table role="table" className="pa-table hb-record-table">
                  <thead>
                    <tr>
                      {bulkAllowed && <th className="pa-col-check" aria-label="Select" />}
                      <th>Product</th>
                      <th>Supplier</th>
                      <th>Unit Price</th>
                      <th>Status</th>
                      <th className="pa-col-action">Decision</th>
                    </tr>
                  </thead>
                  <tbody role="rowgroup">
                    {data.products.map((p) => (
                      <tr role="row" key={p.id} className={sel === p.id ? 'pa-row--selected' : undefined}>
                        {bulkAllowed && (
                          <td role="cell" className="pa-col-check hb-record-id">
                            <input
                              type="checkbox"
                              className="pa-check"
                              aria-label={`Select ${p.name}`}
                              checked={checked.includes(p.id)}
                              onChange={() => toggleChecked(p.id)}
                            />
                          </td>
                        )}
                        <td role="cell" className="hb-record-wide">
                          <button
                            type="button"
                            className="pa-product-btn"
                            aria-current={sel === p.id}
                            onClick={(event) => openProductReview(p.id, event)}
                          >
                            <span className="pa-product__name">{p.name}</span>
                            <span className="pa-product__meta">
                              {p.category}
                              {typeof p.age_days === 'number' && status === 'pending_approval'
                                ? ` · ${p.age_days === 0 ? 'today' : `${p.age_days}d waiting`}`
                                : ''}
                            </span>
                          </button>
                        </td>
                        <td role="cell"><span className="hb-record-label">Supplier</span>{p.company_name}</td>
                        <td role="cell" className="pa-price"><span className="hb-record-label">Price</span>{p.unit_price == null ? '—' : inr(p.unit_price)}</td>
                        <td role="cell" className="hb-record-status"><StateBadge status={p.status || status} /></td>
                        <td role="cell" className="pa-col-action hb-record-action">
                          <button
                            type="button"
                            className="pa-action-btn"
                            aria-current={sel === p.id}
                            onClick={(event) => openProductReview(p.id, event)}
                          >
                            {status === 'pending_approval' ? 'Review' : 'View'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={data.page}
                pages={data.pages}
                total={data.total}
                limit={data.limit}
                busy={isPlaceholderData || isFetching}
                onPage={(p) => { setPage(p); setSel(null); }}
              />
            </>
          )}
        </section>
        {sel && <div ref={reviewPane} className="pa-review-pane" tabIndex={-1}>
          <button type="button" className="btn btn--quiet btn--small" onClick={closeProductReview}>Back to queue</button>
          <ProductReview key={sel} id={sel} onDone={() => { closeProductReview(); reload(); }} />
        </div>}
      </div>
    </>
  );
}

function ProductReview({ id, onDone }) {
  const { data, error, failure, reload } = useLoad(`/admin/products/${id}`);
  const toast = useToast();
  const [reject, setReject] = useState(false);
  if (failure && !data) return <ReadError failure={failure} reload={reload} detail />;
  if (!data) return <Loading />;
  const p = data.product;
  const specs = parseSpecs(p.specifications);
  return (
    <div className="panel review pa-review">
      <div className="pa-review__head">
        <h2 className="pa-review__title">{p.name}</h2>
        <StateBadge status={p.status} />
      </div>
      <div className="pa-review__body">
        {failure && <ReadError compact failure={failure} reload={reload} detail />}
        {data.images.length > 0 && (
          <div className="tag-list">
            {data.images.map((i) => (
              <a key={i.image_url} href={i.image_url} target="_blank" rel="noreferrer">
                <img className="pa-review__thumb" src={i.image_url} alt="" />
              </a>
            ))}
          </div>
        )}
        <Facts rows={[
          ['Supplier', p.company_name],
          ['Category', p.category],
          ['Model', p.model_number],
          ['Price', `${inr(p.unit_price)} + ${p.gst_rate}% GST`],
          ['HSN', p.hsn_code],
          ['Stock', label(p.stock_status)],
          ['Warranty', p.warranty_months ? `${p.warranty_months} months` : ''],
          ['Summary', p.short_description],
          ['Description', p.description],
          ...Object.entries(specs),
        ]} />
        {data.documents.length > 0 && (
          <div className="doc-list">
            {data.documents.map((d) => (
              <div key={d.file_url} className="doc-list__item">
                <a className="doc-list__link" href={d.file_url} target="_blank" rel="noreferrer">{label(d.document_type)}</a>
              </div>
            ))}
          </div>
        )}
      </div>
      {p.status === 'pending_approval' && (
        <div className="pa-review__actions">
          <button
            type="button"
            className="btn"
            onClick={() => api(`/admin/products/${id}/approve`, { method: 'POST' }).then(() => { toast('Product approved'); onDone(); }).catch((e) => toast(e.message, 'bad'))}
          >
            Approve
          </button>
          <button type="button" className="btn btn--quiet" onClick={() => setReject(true)}>Send back</button>
        </div>
      )}
      <ReasonDialog
        open={reject}
        onClose={() => setReject(false)}
        title="Send back to the supplier"
        prompt="What should they fix?"
        confirmText="Send back"
        onSubmit={(r) => api(`/admin/products/${id}/reject`, { method: 'POST', body: { reason: r } }).then(() => { toast('Sent back'); onDone(); })}
      />
    </div>
  );
}

export function ManualOrders() {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, failure, reload, isPlaceholderData, isFetching } = useLoad(
    withPageParams('/admin/manual-requests', { page, limit: 20, status }),
    { keepPrevious: true }
  );
  usePageClamp(data, page, setPage, isPlaceholderData);
  const [convert, setConvert] = useState(null);
  const [custom, setCustom] = useState(false);
  const toast = useToast();
  const mark = (r, s) => api(`/admin/manual-requests/${r.id}`, { method: 'PATCH', body: { status: s } }).then(() => { toast('Updated'); reload(); }).catch((e) => toast(e.message, 'bad'));
  return (
    <div className="mo-page">
      <div className="mo-toolbar">
        <div className="mo-filters" role="group" aria-label="Filter">
          {[['', 'All'], ['new', 'New'], ['contacted', 'Contacted'], ['converted', 'Converted'], ['closed', 'Closed']].map(([v, t]) => (
            <button key={v} type="button" className="mo-filter-btn" aria-pressed={status === v} onClick={() => { setStatus(v); setPage(1); }}>{t}</button>
          ))}
        </div>
        <button type="button" className="btn btn--small" onClick={() => setCustom(true)}>
          <Plus size={16} aria-hidden /> Create Custom Order
        </button>
      </div>
      <ReadError compact failure={failure} reload={reload} />
      {!data && !error && <Loading />}
      {data && data.requests.length === 0 && <Empty title="No requests">Requests appear when a cart or an accepted quotation is above the online limit.</Empty>}
      {data && data.requests.length > 0 && (
        <>
          <div className="mo-card">
            <div className="mo-table-wrap" role="region" aria-label="Manual order requests" tabIndex={0}>
              <table role="table" className="mo-table hb-record-table">
                <thead>
                  <tr>
                    <th>Request ID</th>
                    <th>Source</th>
                    <th>Hospital</th>
                    <th>Est. Value</th>
                    <th>Status</th>
                    <th className="mo-th-actions">Actions</th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {data.requests.map((r) => (
                    <tr role="row" key={r.id} className="mo-row">
                      <td role="cell" className="num hb-record-id"><span className="hb-record-label">Request</span>{r.id}</td>
                      <td role="cell" className="mo-cell-source">
                        <span className={r.source === 'rfq' ? 'mo-source mo-source--rfq' : 'mo-source'}>{r.source === 'rfq' ? `RFQ ${r.rfq_number}` : 'Cart'}</span>
                      </td>
                      <td role="cell" className="mo-cell-hospital hb-record-wide">
                        <div className="mo-hospital-name">{r.hospital_name}</div>
                        <div className="mo-meta">asked by {r.requested_by_name} · {dateText(r.created_at)}{r.admin_notes ? ` · ${r.admin_notes}` : ''}</div>
                      </td>
                      <td role="cell" className="mo-cell-amount"><span className="hb-record-label">Estimated value</span>{inr(r.total_amount)}</td>
                      <td role="cell" className="mo-cell-status hb-record-status"><StateBadge status={r.status} /></td>
                      <td role="cell" className="mo-cell-actions hb-record-wide hb-record-action">
                        <div className="mo-actions">
                          {['new', 'contacted'].includes(r.status) && (
                            <>
                              {r.status === 'new' && <button type="button" className="btn btn--quiet btn--small" onClick={() => mark(r, 'contacted')}>Mark contacted</button>}
                              <button type="button" className="btn btn--small" onClick={() => setConvert(r)}>Convert</button>
                              <button type="button" className="btn btn--quiet btn--small mo-btn-close" onClick={() => mark(r, 'closed')}>Close</button>
                            </>
                          )}
                          {r.converted_order_id && <Link to={`/admin/orders/${r.converted_order_id}`} className="small mo-order-link">Open order</Link>}
                          {r.status === 'closed' && !r.converted_order_id && <span className="mo-archived">Archived</span>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} pages={data.pages} total={data.total} limit={data.limit} busy={isPlaceholderData || isFetching} onPage={setPage} />
          </div>
        </>
      )}
      <ConvertDialog request={convert} onClose={() => setConvert(null)} onDone={() => { setConvert(null); reload(); }} />
      <CustomOrder open={custom} onClose={() => setCustom(false)} onDone={() => { setCustom(false); reload(); }} />
    </div>
  );
}

function ConvertDialog({ request, onClose, onDone }) {
  const outcome = useOutcome(null, '/admin/orders', request?.id);
  const toast = useToast();
  const [f, setF] = useState({ freight: '0', installation: '0', service: '0', payment_terms: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [supplierFreight, setSupplierFreight] = useState({});
  const rfq = request?.source === 'rfq';
  const rawSnapshot = request?.cart_snapshot;
  const snapshot = typeof rawSnapshot === 'string' ? JSON.parse(rawSnapshot) : rawSnapshot;
  const acceptedFreight = snapshot?.transport_quote_id ? snapshot.freight : null;
  const suppliers = new Map(snapshot?.items?.map((item) => [item.supplier_id, item.supplier_name]));
  const multiSupplier = suppliers.size > 1;
  async function go(e) {
    if (outcome.held) return;
    e.preventDefault(); setBusy(true); setErr('');
    try { const r = await api('/admin/orders', { method: 'POST', body: {
      manual_request_id: request.id, freight: Number(f.freight), installation: Number(f.installation),
      service: Number(f.service), payment_terms: f.payment_terms || undefined,
      supplier_freight: multiSupplier ? Object.fromEntries(Object.entries(supplierFreight).map(([id, charge]) => [id, Number(charge)])) : undefined,
    } }); toast(`${r.orders.length} order created. Waiting for supplier confirmation before offline payment`); onDone(); }
    catch (e2) { if (!outcome.uncertain(e2)) setErr(e2.message); } finally { setBusy(false); }
  }
  return (
    <Dialog open={Boolean(request)} onClose={onClose} title="Create the order">
      <ValidatedForm className="stack mo-dialog-form" onSubmit={go}>
        {outcome.notice}
        <Alert>{err}</Alert>
        <p className={rfq ? 'mo-note mo-note--rfq' : 'mo-note'}>{rfq ? 'The accepted quotation becomes the order, with its own charges and terms.' : multiSupplier ? 'This saved request has multiple suppliers. Record the agreed freight for each supplier.' : 'Create the order for the selected supplier.'} The supplier confirms before you record the offline payment.</p>
        {!rfq && (
          <div className="form-grid mo-grid-3">
            {acceptedFreight != null ? <p>Accepted freight <strong>{inr(acceptedFreight)}</strong></p>
              : multiSupplier ? [...suppliers].map(([id, name]) => <TextField key={id} rule="charge" field={`freight-${id}`}
                label={`Freight for ${name || 'supplier'} (₹)`} required inputMode="decimal" value={supplierFreight[id] || ''}
                onChange={(event) => setSupplierFreight({ ...supplierFreight, [id]: event.target.value })} />)
                : <TextField rule="charge" field="freight" label="Freight (₹)" inputMode="decimal" value={f.freight} onChange={(e) => setF({ ...f, freight: e.target.value })} />}
            <TextField rule="charge" field="installation" label="Installation (₹)" inputMode="decimal" value={f.installation} onChange={(e) => setF({ ...f, installation: e.target.value })} />
            <TextField rule="charge" field="service" label="Service (₹)" inputMode="decimal" value={f.service} onChange={(e) => setF({ ...f, service: e.target.value })} />
          </div>
        )}
        {!rfq && <TextField rule="payment_terms" field="payment_terms" label="Payment terms" optional value={f.payment_terms} onChange={(e) => setF({ ...f, payment_terms: e.target.value })} />}
        <div className="dialog__actions mo-dialog-actions"><button type="button" className="btn btn--quiet" onClick={onClose}>Back</button><button className="btn" disabled={busy || outcome.held}>Create order</button></div>
      </ValidatedForm>
    </Dialog>
  );
}

const blankItem = () => ({ key: Math.random(), item_name: '', model_number: '', quantity: '1', unit_price: '', gst_rate: '12', warranty_months: '12', dispatch_days: '3' });
function CustomOrder({ open, onClose, onDone }) {
  const outcome = useOutcome(null, '/admin/orders');
  const hospitals = useLoad(open ? '/admin/lookup/hospitals' : null);
  const suppliers = useLoad(open ? '/admin/lookup/suppliers' : null);
  const h = hospitals.data, s = suppliers.data;
  const toast = useToast();
  const [f, setF] = useState({ hospital_id: '', supplier_id: '', delivery_address: '', delivery_city: '', delivery_state: '', delivery_pincode: '', freight: '0', installation: '0', service: '0', installation_required: false, payment_terms: '' });
  const [items, setItems] = useState([blankItem()]);
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setItem = (key, k, v) => setItems(items.map((i) => (i.key === key ? { ...i, [k]: v } : i)));
  async function go(e) {
    if (outcome.held) return;
    e.preventDefault(); setErrs({}); setBusy(true);
    try {
      await api('/admin/orders', { method: 'POST', body: { ...f, freight: Number(f.freight), installation: Number(f.installation), service: Number(f.service), items: items.map(({ key, ...i }) => ({ ...i, model_number: i.model_number || undefined })) } });
      toast('Order created'); onDone();
    } catch (err) { if (!outcome.uncertain(err)) setErrs(err instanceof ApiError && Object.keys(err.fields).length ? err.fields : { form: err.message }); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Create an order">
      <ValidatedForm serverErrors={errs} className="stack mo-dialog-form" onSubmit={go} noValidate>
        {outcome.notice}
        <Alert>{errs.form}</Alert>
        <ReadError compact {...hospitals} />
        <ReadError compact {...suppliers} />
        {!h || !s ? (hospitals.failure || suppliers.failure ? null : <Loading rows={2} />) : (
          <>
            <div className="mo-grid-2">
              <SelectField rule="id" field="hospital_id" label="Hospital" value={f.hospital_id} onChange={set('hospital_id')} error={errs.hospital_id}><option value="">Choose</option>{h.hospitals.map((x) => <option key={x.id} value={x.id}>{x.hospital_name}, {x.city}</option>)}</SelectField>
              <SelectField rule="id" field="supplier_id" label="Supplier" value={f.supplier_id} onChange={set('supplier_id')} error={errs.supplier_id}><option value="">Choose</option>{s.suppliers.map((x) => <option key={x.id} value={x.id}>{x.company_name}, {x.city}</option>)}</SelectField>
            </div>
            <div className="mo-section">
              <div className="mo-section-head">
                <span className="mo-section-title">Order line items</span>
                <button type="button" className="btn btn--quiet btn--small" onClick={() => setItems([...items, blankItem()])}><Plus size={16} aria-hidden /> Add an item</button>
              </div>
              <div className="mo-items">
                {items.map((it, idx) => (
                  <div key={it.key} className="item-card mo-item-card">
                    <TextField rule="item_name" field={`items.${idx}.item_name`} label="Item" value={it.item_name} onChange={(e) => setItem(it.key, 'item_name', e.target.value)} />
                    <div className="form-grid mo-item-grid">
                      <TextField rule="quantity" field={`items.${idx}.quantity`} label="Quantity" inputMode="numeric" value={it.quantity} onChange={(e) => setItem(it.key, 'quantity', e.target.value)} />
                      <TextField rule="unit_price" field={`items.${idx}.unit_price`} label="Unit price (₹)" inputMode="decimal" value={it.unit_price} onChange={(e) => setItem(it.key, 'unit_price', e.target.value)} />
                      <TextField rule="gst_rate" field={`items.${idx}.gst_rate`} label="GST (%)" inputMode="decimal" value={it.gst_rate} onChange={(e) => setItem(it.key, 'gst_rate', e.target.value)} />
                      <SelectField rule="dispatch_days" field={`items.${idx}.dispatch_days`} label="Dispatch time (days)" value={it.dispatch_days} onChange={(e) => setItem(it.key, 'dispatch_days', e.target.value)}>
                        {Array.from({ length: 13 }, (_, i) => i + 3).map((day) => <option key={day} value={day}>{day} days</option>)}
                      </SelectField>
                      <TextField rule="months" field={`items.${idx}.warranty_months`} label="Warranty (months)" inputMode="numeric" value={it.warranty_months} onChange={(e) => setItem(it.key, 'warranty_months', e.target.value)} />
                    </div>
                    {items.length > 1 && <div className="mo-item-remove"><button type="button" className="text-button small" onClick={() => setItems(items.filter((x) => x.key !== it.key))}><Trash2 size={14} aria-hidden style={{ display: 'inline', verticalAlign: '-2px' }} /> Remove</button></div>}
                  </div>
                ))}
              </div>
            </div>
            <div className="mo-section">
              <TextField rule="delivery_address" field="delivery_address" label="Delivery address" value={f.delivery_address} onChange={set('delivery_address')} />
              <div className="form-grid mo-grid-3">
                <TextField rule="delivery_city" field="delivery_city" label="City" value={f.delivery_city} onChange={set('delivery_city')} />
                <TextField rule="delivery_state" field="delivery_state" label="State" value={f.delivery_state} onChange={set('delivery_state')} />
                <TextField rule="delivery_pincode" field="delivery_pincode" label="Pincode" inputMode="numeric" value={f.delivery_pincode} onChange={set('delivery_pincode')} error={errs.delivery_pincode} />
              </div>
              <div className="form-grid mo-grid-3">
                <TextField rule="charge" field="freight" label="Freight (₹)" inputMode="decimal" value={f.freight} onChange={set('freight')} />
                <TextField rule="charge" field="installation" label="Installation (₹)" inputMode="decimal" value={f.installation} onChange={set('installation')} />
                <TextField rule="charge" field="service" label="Service (₹)" inputMode="decimal" value={f.service} onChange={set('service')} />
              </div>
              <label className="check"><input type="checkbox" checked={f.installation_required} onChange={(e) => setF({ ...f, installation_required: e.target.checked })} /><span>Installation needed</span></label>
            </div>
          </>
        )}
        <div className="dialog__actions mo-dialog-actions"><button type="button" className="btn btn--quiet" onClick={onClose}>Back</button><button className="btn" disabled={busy || outcome.held || !h || !s}>Create order</button></div>
      </ValidatedForm>
    </Dialog>
  );
}

export function Payouts() {
  const [status, setStatus] = useState('eligible');
  const [page, setPage] = useState(1);
  const { data, error, failure, reload, isPlaceholderData, isFetching } = useLoad(
    withPageParams('/admin/payouts', { page, limit: 20, status }),
    { keepPrevious: true }
  );
  usePageClamp(data, page, setPage, isPlaceholderData);
  const [sel, setSel] = useState(null);
  const [manageId, setManageId] = useState(null);
  const outcome = useOutcome(reload, null, sel?.id, id => setSel(current => current?.id === id ? null : current));
  const [ref, setRef] = useState('');
  const [err, setErr] = useState('');
  const toast = useToast();
  async function release(e) {
    if (outcome.held) return;
    e.preventDefault(); setErr('');
    try { await api(`/admin/payouts/${sel.id}/release`, { method: 'POST', body: { bank_reference: ref } }); toast('Payout released'); setSel(null); reload(); } catch (e2) { if (!outcome.uncertain(e2)) setErr(e2.fields?.bank_reference || e2.message); }
  }
  return (
    <div className="payouts-page">
      <PageHead sub="Review payment milestones, then record the transfer and confirmed bank credit." />
      <section className="payouts-queue" aria-label="Supplier Payouts Queue">
        <div className="payouts-queue__head">
          <h2 className="payouts-queue__title">Supplier Payouts Queue</h2>
          <div className="segmented payouts-queue__filters" role="group" aria-label="Filter">
            {[['eligible', 'Ready to release'], ['held', 'On hold'], ['released', 'Released'], ['reversed', 'Reversed']].map(([v, t]) => (
              <button key={v} className="segmented__item" aria-pressed={status === v} onClick={() => { setStatus(v); setPage(1); }}>{t}</button>
            ))}
          </div>
        </div>
        <div className="payouts-queue__feedback">
          <ReadError compact failure={failure} reload={reload} />
          {!data && !error && <Loading />}
          {data && data.payouts.length === 0 && <Empty title="Nothing here" />}
        </div>
        {data && data.payouts.length > 0 && (
          <>
            <div className="table-wrap payouts-queue__table-wrap" role="region" aria-label="Supplier payout records" tabIndex={0}>
              <table role="table" className="table payouts-queue__table hb-record-table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Supplier</th>
                    <th className="is-num">Amount</th>
                    <th>Status</th>
                    <th className="is-num">Action</th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {data.payouts.map((p) => (
                    <tr role="row" key={p.id}>
                      <td role="cell" className="payouts-queue__order hb-record-id">
                        <Link to={`/admin/orders/${p.order_id}`}>{p.order_number}</Link>
                      </td>
                      <td role="cell" className="payouts-queue__supplier hb-record-wide">
                        <span className="payouts-queue__company">{p.company_name}</span>
                        <span className="muted small payouts-queue__bank">{p.account_holder_name}, {p.account_number}, {p.ifsc}</span>
                      </td>
                      <td role="cell" className="is-num payouts-queue__amount payouts-queue__amount--net"><span className="hb-record-label">Amount</span>
                        <strong>{p.net_amount == null ? '—' : inr(p.net_amount)}</strong>
                        {p.gross_amount != null && <div className="muted small">Order {inr(p.gross_amount)}</div>}
                        {p.platform_fee != null && <div className="muted small">Fee {inr(p.platform_fee)}</div>}
                      </td>
                      <td role="cell"><StateBadge status={p.status} />
                        {p.bank_credit_target_on && <div className="muted small">Target {dateText(p.bank_credit_target_on)}</div>}
                        {p.bank_credit_target_on && p.status !== 'released' && p.status !== 'reversed' && new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' }) > p.bank_credit_target_on &&
                          <span className="badge badge--bad">Overdue</span>}
                      </td>
                      <td role="cell" className="is-num payouts-queue__action hb-record-action">
                        {p.dispatch_payout_policy
                          ? <button type="button" className="btn btn--small" onClick={() => setManageId(p.id)}>Instalments</button>
                          : p.status === 'eligible'
                          ? <button type="button" className="btn btn--small" onClick={() => { setSel(p); setRef(''); setErr(''); }}>Release</button>
                          : p.bank_reference && <span className="muted small">{p.bank_reference}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} pages={data.pages} total={data.total} limit={data.limit} busy={isPlaceholderData || isFetching} onPage={setPage} />
          </>
        )}
      </section>
      <Dialog open={Boolean(sel)} onClose={() => setSel(null)} title="Release payout">
        <ValidatedForm className="stack" onSubmit={release}>
          {outcome.notice}
          <p>Pay <strong className="num">{inr(sel?.net_amount)}</strong> to {sel?.company_name}, then enter the bank reference.</p>
          <TextField rule="bank_reference" field="bank_reference" label="Bank reference (UTR)" value={ref} onChange={(e) => setRef(e.target.value)} error={err} autoFocus />
          <div className="dialog__actions"><button type="button" className="btn btn--quiet" onClick={() => setSel(null)}>Back</button><button className="btn" disabled={outcome.held}>Mark as released</button></div>
        </ValidatedForm>
      </Dialog>
      {manageId && <DispatchPayoutDialog payout={data?.payouts.find((p) => p.id === manageId)}
        close={() => setManageId(null)} reload={reload} />}
    </div>
  );
}

function DispatchPayoutDialog({ payout, close, reload }) {
  const [note, setNote] = useState('');
  const [references, setReferences] = useState({});
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const outcome = useOutcome(reload);
  if (!payout) return null;
  async function save(path, body) {
    if (busy || outcome.held) return;
    setBusy(true);
    setProblem('');
    try {
      await api(`/admin/payouts/${payout.id}/${path}`, { method: 'POST', body });
      await reload();
    } catch (error) {
      if (!outcome.uncertain(error)) setProblem(error.message);
    } finally {
      setBusy(false);
    }
  }
  return <Dialog open onClose={close} title={`Payout for ${payout.order_number}`}>
    <div className="stack">
      <Alert>{problem}</Alert>
      {outcome.notice}
      {Boolean(payout.claim_open) && <Alert kind="warn">An open claim is holding new transfers.</Alert>}
      {payout.dispatch_evidence_url && <FileLink url={payout.dispatch_evidence_url}>Review dispatch evidence</FileLink>}
      {!payout.dispatch_verified_at && payout.dispatch_evidence_url && <form className="stack" onSubmit={(event) => {
        event.preventDefault();
        save('verify-dispatch', { note });
      }}>
        <TextField label="Dispatch verification note" required value={note} onChange={(event) => setNote(event.target.value)} />
        <div><button type="submit" className="btn" disabled={busy || outcome.held}>Verify dispatch</button></div>
      </form>}
      {payout.instalments.map((line) => {
        const reference = line.bank_reference || references[line.id] || '';
        const authorized = (line.instalment_no === 1 ? payout.dispatched_at : payout.dispatch_verified_at)
          && !payout.claim_open && payout.status === 'eligible';
        return <section className="stack" key={line.id}>
          <h3>{line.instalment_no === 1 ? 'At dispatch' : 'After verified dispatch'} · {inr(line.amount)}</h3>
          {line.credited_at ? <p>Bank credit confirmed · {line.bank_reference}</p> : authorized || line.submitted_at ? <>
            <TextField label="Bank reference" value={reference} readOnly={Boolean(line.bank_reference)}
              onChange={(event) => setReferences({ ...references, [line.id]: event.target.value })} />
            <div>
              <button type="button" className="btn" disabled={busy || outcome.held || !reference.trim()} onClick={() => save(
                `instalments/${line.instalment_no}/record`, { bank_reference: reference, credited: Boolean(line.submitted_at) },
              )}>{line.submitted_at ? 'Confirm bank credit' : 'Record submitted bank transfer'}</button>
            </div>
          </> : <p>Waiting for the payout milestone or hold to clear.</p>}
        </section>;
      })}
    </div>
  </Dialog>;
}

function QualityCaseEvidence({ data }) {
  const { dispute, transport, negotiation, quotation } = data;
  const specs = Object.entries(parseSpecs(dispute.purchased_specifications));
  return <div className="stack">
    <Facts rows={[
      ['Purchased item', dispute.item_name],
      ['Reported specification', dispute.promised_specification],
      ['Evidence', dispute.quality_evidence_url && <FileLink url={dispute.quality_evidence_url}>Open private evidence</FileLink>],
      ['RFQ freight', quotation && inr(quotation.freight_charge)],
      ['RFQ service terms', quotation?.service_terms],
    ]} />
    {dispute.quality_order_item_id && (
      <details><summary>Purchased specifications</summary>
        {specs.length ? <Facts rows={specs} /> : <p>No purchased specification snapshot is available for this item.</p>}
      </details>
    )}
    {[['Transport conversation', transport], ['Product negotiations', negotiation]].map(([title, messages]) => (
      <details key={title}><summary>{title} ({messages.length})</summary>
        {messages.map((message) => <p key={message.id}>
          <strong>{message.sender}</strong> · {dateText(message.created_at)} ·{' '}
          {message.offer_amount != null && <>{inr(message.offer_amount)} per unit · </>}{message.body}
        </p>)}
      </details>
    ))}
  </div>;
}

export function Disputes() {
  const [status, setStatus] = useState('open');
  const [page, setPage] = useState(1);
  const { data, error, failure, reload, isPlaceholderData, isFetching } = useLoad(
    withPageParams('/admin/disputes', { page, limit: 20, status }),
    { keepPrevious: true }
  );
  usePageClamp(data, page, setPage, isPlaceholderData);
  const [sel, setSel] = useState(null);
  const outcome = useOutcome(reload, null, sel?.id, id => setSel(current => current?.id === id ? null : current));
  const [resolution, setResolution] = useState('release');
  const [note, setNote] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const [recovery, setRecovery] = useState('');
  const evidence = useLoad(sel?.id ? `/admin/disputes/${sel.id}/evidence` : null, { refresh: false });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  async function go(e) {
    if (outcome.held) return;
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const r = await api(`/admin/disputes/${sel.id}/resolve`, { method: 'POST', body: { resolution, note, quality_reviewed: reviewed, recovery_note: recovery } });
      toast(r.pending ? 'Refund submitted; dispute stays open until Razorpay confirms.' : 'Dispute resolved');
      setSel(null); reload();
    } catch (e2) { if (!outcome.uncertain(e2)) setErr(e2.fields?.note || e2.message); } finally { setBusy(false); }
  }
  async function reconcile(d) {
    try {
      const r = await api(`/admin/disputes/${d.id}/reconcile-refunds`, { method: 'POST' });
      toast(r.pending ? 'The dispute remains open. Review processed amounts and any pending or failed refunds.' : 'Refund confirmed and dispute resolved');
      reload();
    } catch (e2) { toast(e2.message, 'bad'); reload(); }
  }
  return (
    <>
      <div className="disputes-page">
        <Alert kind="warn">A dispute holds the supplier payout until you decide.</Alert>
        <div className="segmented" role="group" aria-label="Filter">
          {[['open', 'Open'], ['resolved_release', 'Released'], ['resolved_refund', 'Refunded'], ['closed', 'Closed']].map(([v, t]) => (
            <button
              key={v}
              type="button"
              className="segmented__item"
              aria-pressed={status === v}
              onClick={() => { setStatus(v); setPage(1); }}
            >
              {t}
            </button>
          ))}
        </div>
        <ReadError compact failure={failure} reload={reload} />
        {!data && !error && <Loading />}
        {data && data.disputes.length === 0 && <Empty title="No disputes here" />}
        {data && data.disputes.length > 0 && (
          <section className="disputes-card" aria-label="Disputes and escalations">
            <div className="disputes-card__head">
              <h2 className="disputes-card__title">Dispute Queue</h2>
              <span className="disputes-card__count num">{data.total} {data.total === 1 ? 'dispute' : 'disputes'}</span>
            </div>
            <div className="disputes-table-wrap" role="region" aria-label="Dispute records" tabIndex={0}>
              <table role="table" className="disputes-table hb-record-table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Parties</th>
                    <th>Reason &amp; Refunds</th>
                    <th>Status</th>
                    <th className="is-right">Action</th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {data.disputes.map((d) => {
                    const refunds = d.refunds || [];
                    const refundPending = refunds.some((refund) => refund.status === 'requested');
                    const refunded = refunds.reduce((sum, r) => sum + (r.status === 'processed' ? Number(r.amount) : 0), 0);
                    return (
                      <tr role="row" key={d.id}>
                        <td role="cell">
                          <Link className="disputes-order-link" to={`/admin/orders/${d.order_id}`}>{d.order_number}</Link>
                          <div className="disputes-meta num">{inr(d.total_amount)} · {dateText(d.created_at)}</div>
                        </td>
                        <td role="cell">
                          <div className="disputes-parties">
                            <span>{d.hospital_name}</span>
                            <span className="disputes-parties__sep" aria-hidden="true">↔</span>
                            <span>{d.company_name}</span>
                          </div>
                        </td>
                        <td role="cell">
                          <div className="disputes-details">
                            <p className="disputes-reason">“{d.reason}”</p>
                            {d.resolution_note && <p className="disputes-decision">Decision: {d.resolution_note}</p>}
                            {refunds.length > 0 && (
                              <div className="disputes-refunds">
                                <strong className="disputes-refunds__title num">Refunded {inr(refunded)}</strong>
                                {refunds.map((r) => (
                                  <div key={r.id} className="disputes-refunds__row small">
                                    <StateBadge status={r.status} />
                                    <span className="num">{inr(r.amount)}</span>
                                    <span className="muted">
                                      {r.refund_channel === 'offline' ? 'Offline refund (outside Razorpay)' : `Razorpay${r.razorpay_refund_id ? ` · ${r.razorpay_refund_id}` : ''}`}
                                      {r.gateway_status === 'ambiguous' ? ' · unconfirmed timeout' : ''}
                                    </span>
                                    {r.failure_reason && <span className="field__error">{r.failure_reason}</span>}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </td>
                        <td role="cell">
                          <StateBadge status={d.status} />
                        </td>
                        <td role="cell" className="is-right hb-record-wide hb-record-action">
                          {d.status === 'open' && (
                            <div className="disputes-actions">
                              <button type="button" className="btn btn--quiet btn--small" onClick={() => reconcile(d)}>Check refund status</button>
                              {!refundPending && <button type="button" className="btn btn--small" onClick={() => { setSel(d); setResolution(refunds.length ? 'refund' : d.dispatch_payout_policy ? 'close' : 'release'); setReviewed(false); setRecovery(''); setNote(d.resolution_note || ''); setErr(''); }}>{refunded > 0 ? 'Refund remaining balance' : refunds.some((r) => r.status === 'failed') ? 'Review failed refund' : 'Decide'}</button>}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} pages={data.pages} total={data.total} limit={data.limit} busy={isPlaceholderData || isFetching} onPage={setPage} />
          </section>
        )}
      </div>
      <Dialog open={Boolean(sel)} onClose={() => setSel(null)} title={`Decide ${sel?.order_number || ''}`}>
        <ValidatedForm className="stack" onSubmit={go}>
          {outcome.notice}
          <Alert>{err}</Alert>
          <p className="muted">“{sel?.reason}”</p>
          <ReadError compact {...evidence} />
          {evidence.data && <QualityCaseEvidence data={evidence.data} />}
          {sel?.dispatch_payout_policy && resolution === 'refund' && <>
            <label><input type="checkbox" checked={reviewed} onChange={(event) => setReviewed(event.target.checked)} />
              {' '}I reviewed the order history and confirmed a specification mismatch.
            </label>
            <AreaField label="Recovery decision if a supplier transfer was submitted" optional maxLength={1000}
              value={recovery} onChange={(event) => setRecovery(event.target.value)} />
          </>}
          <SelectField rule="resolution" field="resolution" label="Outcome" value={resolution} onChange={(e) => setResolution(e.target.value)}>
            <option value="release">Supplier is right: complete the order and make the payout ready</option>
            <option value="refund">Hospital is right: refund the payment and cancel the order</option>
            <option value="close">Close with no change: the order continues as it was</option>
          </SelectField>
          <AreaField rule="decision" field="note" label="Note for both sides" value={note} onChange={(e) => setNote(e.target.value)} error={err} />
          <div className="dialog__actions"><button type="button" className="btn btn--quiet" onClick={() => setSel(null)}>Back</button><button className={`btn${resolution === 'refund' ? ' btn--danger' : ''}`} disabled={busy || outcome.held || (sel?.dispatch_payout_policy && resolution === 'refund' && (!reviewed || !evidence.data))}>Save decision</button></div>
        </ValidatedForm>
      </Dialog>
    </>
  );
}

export function PlatformSettings() {
  const { data, error, failure, reload } = useLoad('/admin/settings');
  const toast = useToast();
  const [vals, setVals] = useState({});
  const [errs, setErrs] = useState({});
  if (failure && !data) return <ReadError failure={failure} reload={reload} />;
  if (!data) return <Loading />;
  async function save(k) {
    const problem = validate(settingRule(k), vals[k]);
    if (problem) {
      setErrs(old => ({ ...old, [k]: problem }));
      requestAnimationFrame(() => document.querySelector('[data-field="value"][aria-invalid="true"]')?.focus());
      return;
    }
    setErrs({ ...errs, [k]: '' });
    try {
      await api(`/admin/settings/${k}`, { method: 'PUT', body: { value: vals[k] } });
      toast('Saved');
      setVals((v) => { const { [k]: _, ...rest } = v; return rest; });
      reload();
    } catch (e) {
      setErrs((x) => ({ ...x, [k]: e.message }));
    }
  }
  return (
    <div className="ps-page">
      {failure && <ReadError compact failure={failure} reload={reload} />}
      <section className="ps-card" aria-labelledby="ps-card-title">
        <div className="ps-card__head">
          <h2 id="ps-card-title" className="ps-card__title">Platform Settings (Admin Only)</h2>
        </div>
        {data.settings.length === 0 && <Empty title="No platform settings available" />}
        <div className="rowlist ps-list">
          {data.settings.map((s) => (
            <div key={s.setting_key} className="rowlist__item ps-item">
              <div className="ps-item__info">
                <div className="rowlist__title ps-item__title">{label(s.setting_key)}</div>
                <div className="rowlist__meta ps-item__meta">{s.description}</div>
              </div>
              <div className="ps-item__field">
                <TextField
                  rule={settingRule(s.setting_key)}
                  field="value"
                  label={`${label(s.setting_key)} value`}
                  value={vals[s.setting_key] ?? s.setting_value}
                  onChange={(e) => setVals({ ...vals, [s.setting_key]: e.target.value })}
                  error={errs[s.setting_key]}
                />
              </div>
              <button
                type="button"
                className="btn btn--small ps-save"
                disabled={vals[s.setting_key] === undefined || vals[s.setting_key] === s.setting_value}
                onClick={() => save(s.setting_key)}
              >
                Save <span className="sr-only">{label(s.setting_key)}</span>
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

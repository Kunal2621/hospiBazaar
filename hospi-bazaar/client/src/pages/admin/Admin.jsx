import '../../styles/admin-admin.css';
import { useOutcome } from '../../components/errors/useOutcome.jsx';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { settingRule, validate } from '../../validation.js';
import { ValidatedForm } from '../../components/ValidatedForm.jsx';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Trash2 } from 'lucide-react';
import { api, ApiError } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { dateText, inr, label, parseSpecs, useLoad, usePageClamp } from '../../lib.js';
import { withPageParams } from '../../query.js';
import { Alert, AreaField, Dialog, Loading, SelectField, TextField, useToast } from '../../components/ui.jsx';
import { Empty, Facts, PageHead, Pagination, ReasonDialog, Stat, StateBadge } from '../../components/common.jsx';
import { BULK_MAX, BulkBar } from './BulkBar.jsx';

/* ---------------- Overview ---------------- */
export function AdminHome() {
  const { user } = useAuth();
  const { data, error, failure, reload } = useLoad('/admin/stats');
  if (failure && !data) return <ReadError failure={failure} reload={reload} />;
  if (!data) return <Loading />;
  const role = user?.adminRole;
  const can = (...roles) => role === 'super_admin' || roles.includes(role);
  return (
    <div className="admin-home">
      {failure && <ReadError compact failure={failure} reload={reload} />}
      <PageHead title="Overview" sub="What needs a decision today." />
      <section className="stats admin-home__stats" aria-label="Key metrics">
        {can('verifier', 'support') && <Stat to="/admin/suppliers" value={data.suppliers_pending} label="Suppliers to verify" hot />}
        {can('verifier', 'support') && <Stat to="/admin/hospitals" value={data.hospitals_pending} label="Hospitals to verify" hot />}
        {can('catalog_manager') && <Stat to="/admin/products" value={data.products_pending} label="Products to approve" hot />}
        {can('support') && <Stat to="/admin/manual" value={data.manual_requests_open} label="Manual order requests" hot />}
        {can('support') && <Stat to="/admin/disputes" value={data.disputes_open} label="Open disputes" hot />}
        {can('support') && <Stat to="/admin/payouts" value={data.payouts_ready} label={`Payouts ready (${inr(data.payouts_ready_amount)})`} hot />}
        <Stat to="/admin/orders" value={data.orders_in_progress} label="Orders in progress" />
        {can('support') && data.completed_value !== undefined && <Stat value={inr(data.completed_value)} label="Completed order value" />}
      </section>
      <section className="admin-home__panel" aria-labelledby="admin-home-queues-title">
        <div className="admin-home__panel-head">
          <h2 id="admin-home-queues-title" className="admin-home__panel-title">Priority Verification &amp; Order Queues</h2>
          {role === 'super_admin' && (
            <Link to="/admin/audit-logs" className="admin-home__panel-link">Audit Trail →</Link>
          )}
        </div>
        <div className="admin-home__table-wrap">
          <table className="admin-home__table">
            <thead>
              <tr>
                <th>Queue</th>
                <th>Detail</th>
                <th>Count</th>
                <th>Status</th>
                <th className="admin-home__th-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {can('verifier', 'support') && (
                <tr>
                  <td className="admin-home__cell-strong">Suppliers</td>
                  <td>Suppliers to verify</td>
                  <td className="admin-home__cell-num">{data.suppliers_pending}</td>
                  <td><span className={`admin-home__badge ${Number(data.suppliers_pending) > 0 ? 'admin-home__badge--amber' : 'admin-home__badge--green'}`}>{Number(data.suppliers_pending) > 0 ? 'Review' : 'Clear'}</span></td>
                  <td className="admin-home__cell-right"><Link to="/admin/suppliers" className="admin-home__action admin-home__action--strong">Inspect Queue</Link></td>
                </tr>
              )}
              {can('verifier', 'support') && (
                <tr>
                  <td className="admin-home__cell-strong">Hospitals</td>
                  <td>Hospitals to verify</td>
                  <td className="admin-home__cell-num">{data.hospitals_pending}</td>
                  <td><span className={`admin-home__badge ${Number(data.hospitals_pending) > 0 ? 'admin-home__badge--open' : 'admin-home__badge--green'}`}>{Number(data.hospitals_pending) > 0 ? 'Pending' : 'Clear'}</span></td>
                  <td className="admin-home__cell-right"><Link to="/admin/hospitals" className="admin-home__action">Inspect Queue</Link></td>
                </tr>
              )}
              {can('catalog_manager') && (
                <tr>
                  <td className="admin-home__cell-strong">Products</td>
                  <td>Products to approve</td>
                  <td className="admin-home__cell-num">{data.products_pending}</td>
                  <td><span className={`admin-home__badge ${Number(data.products_pending) > 0 ? 'admin-home__badge--amber' : 'admin-home__badge--green'}`}>{Number(data.products_pending) > 0 ? 'Pending' : 'Clear'}</span></td>
                  <td className="admin-home__cell-right"><Link to="/admin/products" className="admin-home__action">Inspect Queue</Link></td>
                </tr>
              )}
              {can('support') && (
                <tr>
                  <td className="admin-home__cell-strong">Manual Orders</td>
                  <td>Manual order requests</td>
                  <td className="admin-home__cell-num">{data.manual_requests_open}</td>
                  <td><span className={`admin-home__badge ${Number(data.manual_requests_open) > 0 ? 'admin-home__badge--open' : 'admin-home__badge--green'}`}>{Number(data.manual_requests_open) > 0 ? 'Open' : 'Clear'}</span></td>
                  <td className="admin-home__cell-right"><Link to="/admin/manual" className="admin-home__action">Inspect Queue</Link></td>
                </tr>
              )}
              {can('support') && (
                <tr>
                  <td className="admin-home__cell-strong">Disputes</td>
                  <td>Open disputes</td>
                  <td className="admin-home__cell-num">{data.disputes_open}</td>
                  <td><span className={`admin-home__badge ${Number(data.disputes_open) > 0 ? 'admin-home__badge--amber' : 'admin-home__badge--green'}`}>{Number(data.disputes_open) > 0 ? 'Open' : 'Clear'}</span></td>
                  <td className="admin-home__cell-right"><Link to="/admin/disputes" className="admin-home__action">Inspect Queue</Link></td>
                </tr>
              )}
              {can('support') && (
                <tr>
                  <td className="admin-home__cell-strong">Payouts</td>
                  <td>{`Payouts ready (${inr(data.payouts_ready_amount)})`}</td>
                  <td className="admin-home__cell-num">{data.payouts_ready}</td>
                  <td><span className={`admin-home__badge ${Number(data.payouts_ready) > 0 ? 'admin-home__badge--green' : 'admin-home__badge--open'}`}>{Number(data.payouts_ready) > 0 ? 'Ready' : 'Clear'}</span></td>
                  <td className="admin-home__cell-right"><Link to="/admin/payouts" className="admin-home__action">Inspect Queue</Link></td>
                </tr>
              )}
              <tr>
                <td className="admin-home__cell-strong">Orders</td>
                <td>Orders in progress</td>
                <td className="admin-home__cell-num">{data.orders_in_progress}</td>
                <td><span className={`admin-home__badge ${Number(data.orders_in_progress) > 0 ? 'admin-home__badge--open' : 'admin-home__badge--green'}`}>{Number(data.orders_in_progress) > 0 ? 'Active' : 'Clear'}</span></td>
                <td className="admin-home__cell-right"><Link to="/admin/orders" className="admin-home__action">View Orders</Link></td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <div className="row admin-home__actions">
        {can('support') && <Link to="/admin/analytics" className="btn btn--quiet btn--small">View analytics</Link>}
        {can('support') && <Link to="/admin/supplier-performance" className="btn btn--quiet btn--small">Supplier performance</Link>}
        {can('catalog_manager') && <Link to="/admin/categories" className="btn btn--quiet btn--small">Manage categories</Link>}
        {role === 'super_admin' && <Link to="/admin/audit-logs" className="btn btn--quiet btn--small">Audit logs</Link>}
      </div>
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
      <PageHead title="Product approval" sub="Check the listing and photos, then approve or send it back with a reason." />
      <div className="pa-shell">
        <section className="pa-card" aria-label="Product Approval Queue">
          <div className="pa-card__head">
            <h2 className="pa-card__title">Product Approval Queue</h2>
            <span className="pa-card__count">{data ? `${data.total} total` : ''}</span>
          </div>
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
              <div className="pa-table-wrap">
                <table className="pa-table">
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
                  <tbody>
                    {data.products.map((p) => (
                      <tr key={p.id} className={sel === p.id ? 'pa-row--selected' : undefined}>
                        {bulkAllowed && (
                          <td className="pa-col-check">
                            <input
                              type="checkbox"
                              className="pa-check"
                              aria-label={`Select ${p.name}`}
                              checked={checked.includes(p.id)}
                              onChange={() => toggleChecked(p.id)}
                            />
                          </td>
                        )}
                        <td>
                          <button
                            type="button"
                            className="pa-product-btn"
                            aria-current={sel === p.id}
                            onClick={() => setSel(p.id)}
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
                        <td>{p.company_name}</td>
                        <td className="pa-price">{inr(p.unit_price)}</td>
                        <td><StateBadge status={p.status || status} /></td>
                        <td className="pa-col-action">
                          <button
                            type="button"
                            className="pa-action-btn"
                            aria-current={sel === p.id}
                            onClick={() => setSel(p.id)}
                          >
                            {status === 'pending_approval' ? 'Review' : 'View'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="pa-card__footer">
                <Pagination
                  page={data.page}
                  pages={data.pages}
                  total={data.total}
                  limit={data.limit}
                  busy={isPlaceholderData || isFetching}
                  onPage={(p) => { setPage(p); setSel(null); }}
                />
              </div>
            </>
          )}
        </section>
        {sel ? (
          <ProductReview key={sel} id={sel} onDone={() => { setSel(null); reload(); }} />
        ) : (
          <div className="review__empty pa-review-empty">Select a product to review.</div>
        )}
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
      <PageHead title="Manual orders" sub="Orders above the online limit, and anything you arrange on a hospital's behalf."><button type="button" className="btn btn--small" onClick={() => setCustom(true)}><Plus size={16} aria-hidden /> Create an order</button></PageHead>
      <div className="mo-toolbar">
        <div className="mo-filters" role="group" aria-label="Filter">
          {[['', 'All'], ['new', 'New'], ['contacted', 'Contacted'], ['converted', 'Converted'], ['closed', 'Closed']].map(([v, t]) => (
            <button key={v} type="button" className="mo-filter-btn" aria-pressed={status === v} onClick={() => { setStatus(v); setPage(1); }}>{t}</button>
          ))}
        </div>
      </div>
      <ReadError compact failure={failure} reload={reload} />
      {!data && !error && <Loading />}
      {data && data.requests.length === 0 && <Empty title="No requests">Requests appear when a cart or an accepted quotation is above the online limit.</Empty>}
      {data && data.requests.length > 0 && (
        <>
          <div className="mo-card">
            <div className="mo-table-wrap">
              <table className="mo-table">
                <thead>
                  <tr>
                    <th>Source</th>
                    <th>Hospital</th>
                    <th>Est. Value</th>
                    <th>Status</th>
                    <th className="mo-th-actions">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.requests.map((r) => (
                    <tr key={r.id} className="mo-row">
                      <td className="mo-cell-source">
                        <span className={r.source === 'rfq' ? 'mo-source mo-source--rfq' : 'mo-source'}>{r.source === 'rfq' ? `RFQ ${r.rfq_number}` : 'Cart'}</span>
                      </td>
                      <td className="mo-cell-hospital">
                        <div className="mo-hospital-name">{r.hospital_name}</div>
                        <div className="mo-meta">asked by {r.requested_by_name} · {dateText(r.created_at)}{r.admin_notes ? ` · ${r.admin_notes}` : ''}</div>
                      </td>
                      <td className="mo-cell-amount">{inr(r.total_amount)}</td>
                      <td className="mo-cell-status"><StateBadge status={r.status} /></td>
                      <td className="mo-cell-actions">
                        <div className="mo-actions">
                          {['new', 'contacted'].includes(r.status) && (
                            <>
                              {r.status === 'new' && <button type="button" className="btn btn--quiet btn--small" onClick={() => mark(r, 'contacted')}>Mark contacted</button>}
                              <button type="button" className="btn btn--small" onClick={() => setConvert(r)}>Create order</button>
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
          </div>
          <Pagination page={data.page} pages={data.pages} total={data.total} limit={data.limit} busy={isPlaceholderData || isFetching} onPage={setPage} />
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
  async function go(e) {
    if (outcome.held) return;
    e.preventDefault(); setBusy(true); setErr('');
    try { const r = await api('/admin/orders', { method: 'POST', body: { manual_request_id: request.id, freight: Number(f.freight), installation: Number(f.installation), service: Number(f.service), payment_terms: f.payment_terms || undefined } }); toast(`${r.orders.length} order created. Waiting for supplier confirmation before offline payment`); onDone(); }
    catch (e2) { if (!outcome.uncertain(e2)) setErr(e2.message); } finally { setBusy(false); }
  }
  const rfq = request?.source === 'rfq';
  return (
    <Dialog open={Boolean(request)} onClose={onClose} title="Create the order">
      <ValidatedForm className="stack mo-dialog-form" onSubmit={go}>
        {outcome.notice}
        <Alert>{err}</Alert>
        <p className={rfq ? 'mo-note mo-note--rfq' : 'mo-note'}>{rfq ? 'The accepted quotation becomes the order, with its own charges and terms.' : 'One order is created for each supplier in the cart. Add any charges to include.'} The supplier confirms first, then you record the offline payment once received.</p>
        {!rfq && (
          <div className="form-grid mo-grid-3">
            <TextField rule="charge" field="freight" label="Freight (₹)" inputMode="decimal" value={f.freight} onChange={(e) => setF({ ...f, freight: e.target.value })} />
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

const blankItem = () => ({ key: Math.random(), item_name: '', model_number: '', quantity: '1', unit_price: '', gst_rate: '12', warranty_months: '12' });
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
      <PageHead title="Supplier payouts" sub="Funds are held until the hospital confirms delivery. Pay the supplier from your bank, then record the reference here." />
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
            <div className="table-wrap payouts-queue__table-wrap">
              <table className="table payouts-queue__table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Supplier and bank account</th>
                    <th className="is-num">Order total</th>
                    <th className="is-num">Fee</th>
                    <th className="is-num">Pay supplier</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.payouts.map((p) => (
                    <tr key={p.id}>
                      <td className="payouts-queue__order">
                        <Link to={`/admin/orders/${p.order_id}`}>{p.order_number}</Link>
                      </td>
                      <td className="payouts-queue__supplier">
                        <span className="payouts-queue__company">{p.company_name}</span>
                        <span className="muted small payouts-queue__bank">{p.account_holder_name}, {p.account_number}, {p.ifsc}</span>
                      </td>
                      <td className="is-num payouts-queue__amount">{inr(p.gross_amount)}</td>
                      <td className="is-num payouts-queue__amount">{inr(p.platform_fee)}</td>
                      <td className="is-num payouts-queue__amount payouts-queue__amount--net"><strong>{inr(p.net_amount)}</strong></td>
                      <td className="is-num payouts-queue__action">
                        {p.status === 'eligible' ? (
                          <button className="btn btn--small" onClick={() => { setSel(p); setRef(''); setErr(''); }}>Release</button>
                        ) : (
                          <span className="muted small payouts-queue__status" data-status={p.status}>{p.bank_reference || label(p.status)}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="payouts-queue__pagination">
              <Pagination page={data.page} pages={data.pages} total={data.total} limit={data.limit} busy={isPlaceholderData || isFetching} onPage={setPage} />
            </div>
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
    </div>
  );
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
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  async function go(e) {
    if (outcome.held) return;
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const r = await api(`/admin/disputes/${sel.id}/resolve`, { method: 'POST', body: { resolution, note } });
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
        <PageHead title="Disputes" sub="A dispute holds the supplier payout until you decide." />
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
              <h2 className="disputes-card__title">Disputes &amp; Escalations</h2>
              <span className="disputes-card__count num">{data.total} {data.total === 1 ? 'dispute' : 'disputes'}</span>
            </div>
            <div className="disputes-table-wrap">
              <table className="disputes-table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Parties</th>
                    <th>Reason &amp; Refunds</th>
                    <th>Status</th>
                    <th className="is-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {data.disputes.map((d) => {
                    const refunds = d.refunds || [];
                    const refunded = refunds.reduce((sum, r) => sum + (r.status === 'processed' ? Number(r.amount) : 0), 0);
                    return (
                      <tr key={d.id}>
                        <td>
                          <Link className="disputes-order-link" to={`/admin/orders/${d.order_id}`}>{d.order_number}</Link>
                          <div className="disputes-meta num">{inr(d.total_amount)} · {dateText(d.created_at)}</div>
                        </td>
                        <td>
                          <div className="disputes-parties">
                            <span>{d.hospital_name}</span>
                            <span className="disputes-parties__sep" aria-hidden="true">↔</span>
                            <span>{d.company_name}</span>
                          </div>
                        </td>
                        <td>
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
                        <td>
                          <StateBadge status={d.status} />
                        </td>
                        <td className="is-right">
                          {d.status === 'open' && (
                            <div className="disputes-actions">
                              <button type="button" className="btn btn--quiet btn--small" onClick={() => reconcile(d)}>Check refund status</button>
                              <button type="button" className="btn btn--small" onClick={() => { setSel(d); setResolution(refunds.length ? 'refund' : 'release'); setNote(d.resolution_note || ''); setErr(''); }}>{refunded > 0 ? 'Refund remaining balance' : refunds.some((r) => r.status === 'failed') ? 'Retry refund' : 'Decide'}</button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="disputes-card__foot">
              <Pagination page={data.page} pages={data.pages} total={data.total} limit={data.limit} busy={isPlaceholderData || isFetching} onPage={setPage} />
            </div>
          </section>
        )}
      </div>
      <Dialog open={Boolean(sel)} onClose={() => setSel(null)} title={`Decide ${sel?.order_number || ''}`}>
        <ValidatedForm className="stack" onSubmit={go}>
          {outcome.notice}
          <Alert>{err}</Alert>
          <p className="muted">“{sel?.reason}”</p>
          <SelectField rule="resolution" field="resolution" label="Outcome" value={resolution} onChange={(e) => setResolution(e.target.value)}>
            <option value="release">Supplier is right: complete the order and make the payout ready</option>
            <option value="refund">Hospital is right: refund the payment and cancel the order</option>
            <option value="close">Close with no change: the order continues as it was</option>
          </SelectField>
          <AreaField rule="decision" field="note" label="Note for both sides" value={note} onChange={(e) => setNote(e.target.value)} error={err} />
          <div className="dialog__actions"><button type="button" className="btn btn--quiet" onClick={() => setSel(null)}>Back</button><button className={`btn${resolution === 'refund' ? ' btn--danger' : ''}`} disabled={busy || outcome.held}>Save decision</button></div>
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
      <PageHead title="Settings" sub="Business rules. Changes apply within a few seconds, no restart needed." />
      <section className="ps-card" aria-labelledby="ps-card-title">
        <div className="ps-card__head">
          <h2 id="ps-card-title" className="ps-card__title">Platform Settings (Admin Only)</h2>
        </div>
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
                Save
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

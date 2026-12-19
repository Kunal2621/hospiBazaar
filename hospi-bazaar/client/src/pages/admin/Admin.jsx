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
    <>
      {failure && <ReadError compact failure={failure} reload={reload} />}
      <PageHead title="Overview" sub="What needs a decision today." />
      <div className="stats">
        {can('verifier', 'support') && <Stat to="/admin/suppliers" value={data.suppliers_pending} label="Suppliers to verify" hot />}
        {can('verifier', 'support') && <Stat to="/admin/hospitals" value={data.hospitals_pending} label="Hospitals to verify" hot />}
        {can('catalog_manager') && <Stat to="/admin/products" value={data.products_pending} label="Products to approve" hot />}
        {can('support') && <Stat to="/admin/manual" value={data.manual_requests_open} label="Manual order requests" hot />}
        {can('support') && <Stat to="/admin/disputes" value={data.disputes_open} label="Open disputes" hot />}
        {can('support') && <Stat to="/admin/payouts" value={data.payouts_ready} label={`Payouts ready (${inr(data.payouts_ready_amount)})`} hot />}
        <Stat to="/admin/orders" value={data.orders_in_progress} label="Orders in progress" />
        {can('support') && data.completed_value !== undefined && <Stat value={inr(data.completed_value)} label="Completed order value" />}
      </div>
      <div className="row" style={{ marginTop: '1.25rem' }}>
        {can('support') && <Link to="/admin/analytics" className="btn btn--quiet btn--small">View analytics</Link>}
        {can('support') && <Link to="/admin/supplier-performance" className="btn btn--quiet btn--small">Supplier performance</Link>}
        {can('catalog_manager') && <Link to="/admin/categories" className="btn btn--quiet btn--small">Manage categories</Link>}
        {role === 'super_admin' && <Link to="/admin/audit-logs" className="btn btn--quiet btn--small">Audit logs</Link>}
      </div>
    </>
  );
}

/* ---------------- Product approval ---------------- */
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
      <div className="queue">
        <div className="queue__toolbar stack" style={{ gap: '0.75rem' }}>
          <div className="toolbar">
            <div className="segmented" role="group" aria-label="Filter">{[['pending_approval', 'Waiting'], ['approved', 'Approved'], ['rejected', 'Sent back'], ['draft', 'Draft'], ['inactive', 'Inactive']].map(([v, t]) => <button key={v} className="segmented__item" aria-pressed={status === v} onClick={() => { setStatus(v); setPage(1); setSel(null); }}>{t}</button>)}</div>
            <div className="usearch" style={{ margin: 0, flex: '1 1 15rem' }}>
              <Search size={18} aria-hidden />
              <input className="input" type="search" aria-label="Search products" placeholder="Search product, model, supplier or brand" value={search} onChange={(e) => setSearch(e.target.value)} />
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
        <ReadError compact failure={failure} reload={reload} />
        <div>
          {!data && !error && <Loading />}
          {data && data.products.length === 0 && <Empty title="Nothing here" />}
          {data && data.products.length > 0 && (
            <>
              <ul className="queue__list">{data.products.map((p) => (
                <li key={p.id} className={bulkAllowed ? 'queue__row' : undefined}>
                  {bulkAllowed && (
                    <input
                      type="checkbox"
                      className="queue__check"
                      aria-label={`Select ${p.name}`}
                      checked={checked.includes(p.id)}
                      onChange={() => toggleChecked(p.id)}
                    />
                  )}
                  <button type="button" className="queue__item" aria-current={sel === p.id} onClick={() => setSel(p.id)}>
                    <span className="queue__name">{p.name}</span>
                    <span className="queue__meta">{p.company_name} · {p.category}{typeof p.age_days === 'number' && status === 'pending_approval' ? ` · ${p.age_days === 0 ? 'today' : `${p.age_days}d waiting`}` : ''}</span>
                    <span className="queue__meta">{inr(p.unit_price)}</span>
                  </button>
                </li>))}</ul>
              <Pagination page={data.page} pages={data.pages} total={data.total} limit={data.limit} busy={isPlaceholderData || isFetching} onPage={(p) => { setPage(p); setSel(null); }} />
            </>
          )}
        </div>
        {sel ? <ProductReview key={sel} id={sel} onDone={() => { setSel(null); reload(); }} /> : <div className="review__empty">Select a product to review.</div>}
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
    <div className="panel review">
      {failure && <ReadError compact failure={failure} reload={reload} detail />}
      <div className="review__block"><h2 style={{ fontSize: '1.3rem' }}>{p.name}</h2><StateBadge status={p.status} /></div>
      {data.images.length > 0 && <div className="tag-list">{data.images.map((i) => <a key={i.image_url} href={i.image_url} target="_blank" rel="noreferrer"><img src={i.image_url} alt="" style={{ width: 96, height: 72, objectFit: 'cover', borderRadius: 6 }} /></a>)}</div>}
      <Facts rows={[['Supplier', p.company_name], ['Category', p.category], ['Model', p.model_number], ['Price', `${inr(p.unit_price)} + ${p.gst_rate}% GST`], ['HSN', p.hsn_code], ['Stock', label(p.stock_status)], ['Warranty', p.warranty_months ? `${p.warranty_months} months` : ''], ['Summary', p.short_description], ['Description', p.description],
        ...Object.entries(specs)]} />
      {data.documents.length > 0 && <div className="doc-list">{data.documents.map((d) => <div key={d.file_url} className="doc-list__item"><a className="doc-list__link" href={d.file_url} target="_blank" rel="noreferrer">{label(d.document_type)}</a></div>)}</div>}
      {p.status === 'pending_approval' && (
        <div className="review__actions">
          <button className="btn" onClick={() => api(`/admin/products/${id}/approve`, { method: 'POST' }).then(() => { toast('Product approved'); onDone(); }).catch((e) => toast(e.message, 'bad'))}>Approve</button>
          <button className="btn btn--quiet" onClick={() => setReject(true)}>Send back</button>
        </div>
      )}
      <ReasonDialog open={reject} onClose={() => setReject(false)} title="Send back to the supplier" prompt="What should they fix?" confirmText="Send back" onSubmit={(r) => api(`/admin/products/${id}/reject`, { method: 'POST', body: { reason: r } }).then(() => { toast('Sent back'); onDone(); })} />
    </div>
  );
}

/* ---------------- Manual orders ---------------- */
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
    <>
      <PageHead title="Manual orders" sub="Orders above the online limit, and anything you arrange on a hospital's behalf."><button className="btn btn--small" onClick={() => setCustom(true)}><Plus size={16} aria-hidden /> Create an order</button></PageHead>
      <div className="segmented" role="group" aria-label="Filter">{[['', 'All'], ['new', 'New'], ['contacted', 'Contacted'], ['converted', 'Converted'], ['closed', 'Closed']].map(([v, t]) => <button key={v} className="segmented__item" aria-pressed={status === v} onClick={() => { setStatus(v); setPage(1); }}>{t}</button>)}</div>
      <ReadError compact failure={failure} reload={reload} />
      {!data && !error && <Loading />}
      {data && data.requests.length === 0 && <Empty title="No requests">Requests appear when a cart or an accepted quotation is above the online limit.</Empty>}
      {data && data.requests.length > 0 && (
        <>
          <div className="rowlist">{data.requests.map((r) => (
            <div key={r.id} className="rowlist__item">
              <span className="rowlist__title">{r.hospital_name}: {r.source === 'rfq' ? `from RFQ ${r.rfq_number}` : 'from a cart'}</span>
              <span className="rowlist__meta">{inr(r.total_amount)} · asked by {r.requested_by_name} · {dateText(r.created_at)}{r.admin_notes ? ` · ${r.admin_notes}` : ''}</span>
              <span className="rowlist__side"><StateBadge status={r.status} />
                {['new', 'contacted'].includes(r.status) && <span className="row" style={{ justifyContent: 'flex-end' }}>
                  {r.status === 'new' && <button className="btn btn--quiet btn--small" onClick={() => mark(r, 'contacted')}>Mark contacted</button>}
                  <button className="btn btn--small" onClick={() => setConvert(r)}>Create order</button>
                  <button className="btn btn--quiet btn--small" onClick={() => mark(r, 'closed')}>Close</button></span>}
                {r.converted_order_id && <Link to={`/admin/orders/${r.converted_order_id}`} className="small">Open order</Link>}
              </span>
            </div>))}</div>
          <Pagination page={data.page} pages={data.pages} total={data.total} limit={data.limit} busy={isPlaceholderData || isFetching} onPage={setPage} />
        </>
      )}
      <ConvertDialog request={convert} onClose={() => setConvert(null)} onDone={() => { setConvert(null); reload(); }} />
      <CustomOrder open={custom} onClose={() => setCustom(false)} onDone={() => { setCustom(false); reload(); }} />
    </>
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
      <ValidatedForm className="stack" onSubmit={go}>
          {outcome.notice}
        <Alert>{err}</Alert>
        <p className="muted">{rfq ? 'The accepted quotation becomes the order, with its own charges and terms.' : 'One order is created for each supplier in the cart. Add any charges to include.'} The supplier confirms first, then you record the offline payment once received.</p>
        {!rfq && <div className="form-grid"><TextField rule="charge" field="freight" label="Freight (₹)" inputMode="decimal" value={f.freight} onChange={(e) => setF({ ...f, freight: e.target.value })} /><TextField rule="charge" field="installation" label="Installation (₹)" inputMode="decimal" value={f.installation} onChange={(e) => setF({ ...f, installation: e.target.value })} /><TextField rule="charge" field="service" label="Service (₹)" inputMode="decimal" value={f.service} onChange={(e) => setF({ ...f, service: e.target.value })} /></div>}
        {!rfq && <TextField rule="payment_terms" field="payment_terms" label="Payment terms" optional value={f.payment_terms} onChange={(e) => setF({ ...f, payment_terms: e.target.value })} />}
        <div className="dialog__actions"><button type="button" className="btn btn--quiet" onClick={onClose}>Back</button><button className="btn" disabled={busy || outcome.held}>Create order</button></div>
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
      <ValidatedForm serverErrors={errs} className="stack" onSubmit={go} noValidate>
          {outcome.notice}
        <Alert>{errs.form}</Alert>
        <ReadError compact {...hospitals} />
        <ReadError compact {...suppliers} />
        {!h || !s ? (hospitals.failure || suppliers.failure ? null : <Loading rows={2} />) : (
          <>
            <SelectField rule="id" field="hospital_id" label="Hospital" value={f.hospital_id} onChange={set('hospital_id')} error={errs.hospital_id}><option value="">Choose</option>{h.hospitals.map((x) => <option key={x.id} value={x.id}>{x.hospital_name}, {x.city}</option>)}</SelectField>
            <SelectField rule="id" field="supplier_id" label="Supplier" value={f.supplier_id} onChange={set('supplier_id')} error={errs.supplier_id}><option value="">Choose</option>{s.suppliers.map((x) => <option key={x.id} value={x.id}>{x.company_name}, {x.city}</option>)}</SelectField>
            {items.map((it, idx) => (
              <div key={it.key} className="item-card">
                <TextField rule="item_name" field={`items.${idx}.item_name`} label="Item" value={it.item_name} onChange={(e) => setItem(it.key, 'item_name', e.target.value)} />
                <div className="form-grid"><TextField rule="quantity" field={`items.${idx}.quantity`} label="Quantity" inputMode="numeric" value={it.quantity} onChange={(e) => setItem(it.key, 'quantity', e.target.value)} /><TextField rule="unit_price" field={`items.${idx}.unit_price`} label="Unit price (₹)" inputMode="decimal" value={it.unit_price} onChange={(e) => setItem(it.key, 'unit_price', e.target.value)} /><TextField rule="gst_rate" field={`items.${idx}.gst_rate`} label="GST (%)" inputMode="decimal" value={it.gst_rate} onChange={(e) => setItem(it.key, 'gst_rate', e.target.value)} /><TextField rule="months" field={`items.${idx}.warranty_months`} label="Warranty (months)" inputMode="numeric" value={it.warranty_months} onChange={(e) => setItem(it.key, 'warranty_months', e.target.value)} /></div>
                {items.length > 1 && <div><button type="button" className="text-button small" onClick={() => setItems(items.filter((x) => x.key !== it.key))}><Trash2 size={14} aria-hidden style={{ display: 'inline', verticalAlign: '-2px' }} /> Remove</button></div>}
              </div>))}
            <div><button type="button" className="btn btn--quiet btn--small" onClick={() => setItems([...items, blankItem()])}><Plus size={16} aria-hidden /> Add an item</button></div>
            <TextField rule="delivery_address" field="delivery_address" label="Delivery address" value={f.delivery_address} onChange={set('delivery_address')} />
            <div className="form-grid"><TextField rule="delivery_city" field="delivery_city" label="City" value={f.delivery_city} onChange={set('delivery_city')} /><TextField rule="delivery_state" field="delivery_state" label="State" value={f.delivery_state} onChange={set('delivery_state')} /><TextField rule="delivery_pincode" field="delivery_pincode" label="Pincode" inputMode="numeric" value={f.delivery_pincode} onChange={set('delivery_pincode')} error={errs.delivery_pincode} /></div>
            <div className="form-grid"><TextField rule="charge" field="freight" label="Freight (₹)" inputMode="decimal" value={f.freight} onChange={set('freight')} /><TextField rule="charge" field="installation" label="Installation (₹)" inputMode="decimal" value={f.installation} onChange={set('installation')} /><TextField rule="charge" field="service" label="Service (₹)" inputMode="decimal" value={f.service} onChange={set('service')} /></div>
            <label className="check"><input type="checkbox" checked={f.installation_required} onChange={(e) => setF({ ...f, installation_required: e.target.checked })} /><span>Installation needed</span></label>
          </>
        )}
        <div className="dialog__actions"><button type="button" className="btn btn--quiet" onClick={onClose}>Back</button><button className="btn" disabled={busy || outcome.held || !h || !s}>Create order</button></div>
      </ValidatedForm>
    </Dialog>
  );
}

/* ---------------- Payouts ---------------- */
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
    <>
      <PageHead title="Supplier payouts" sub="Funds are held until the hospital confirms delivery. Pay the supplier from your bank, then record the reference here." />
      <div className="segmented" role="group" aria-label="Filter">{[['eligible', 'Ready to release'], ['held', 'On hold'], ['released', 'Released'], ['reversed', 'Reversed']].map(([v, t]) => <button key={v} className="segmented__item" aria-pressed={status === v} onClick={() => { setStatus(v); setPage(1); }}>{t}</button>)}</div>
      <ReadError compact failure={failure} reload={reload} />
      {!data && !error && <Loading />}
      {data && data.payouts.length === 0 && <Empty title="Nothing here" />}
      {data && data.payouts.length > 0 && (
        <>
          <div className="table-wrap"><table className="table"><thead><tr><th>Order</th><th>Supplier and bank account</th><th className="is-num">Order total</th><th className="is-num">Fee</th><th className="is-num">Pay supplier</th><th /></tr></thead>
            <tbody>{data.payouts.map((p) => (
              <tr key={p.id}><td><Link to={`/admin/orders/${p.order_id}`}>{p.order_number}</Link></td>
                <td>{p.company_name}<span className="muted small"><br />{p.account_holder_name}, {p.account_number}, {p.ifsc}</span></td>
                <td className="is-num">{inr(p.gross_amount)}</td><td className="is-num">{inr(p.platform_fee)}</td><td className="is-num"><strong>{inr(p.net_amount)}</strong></td>
                <td className="is-num">{p.status === 'eligible' ? <button className="btn btn--small" onClick={() => { setSel(p); setRef(''); setErr(''); }}>Release</button> : <span className="muted small">{p.bank_reference || label(p.status)}</span>}</td></tr>))}</tbody></table></div>
          <Pagination page={data.page} pages={data.pages} total={data.total} limit={data.limit} busy={isPlaceholderData || isFetching} onPage={setPage} />
        </>
      )}
      <Dialog open={Boolean(sel)} onClose={() => setSel(null)} title="Release payout">
        <ValidatedForm className="stack" onSubmit={release}>
          {outcome.notice}
          <p>Pay <strong className="num">{inr(sel?.net_amount)}</strong> to {sel?.company_name}, then enter the bank reference.</p>
          <TextField rule="bank_reference" field="bank_reference" label="Bank reference (UTR)" value={ref} onChange={(e) => setRef(e.target.value)} error={err} autoFocus />
          <div className="dialog__actions"><button type="button" className="btn btn--quiet" onClick={() => setSel(null)}>Back</button><button className="btn" disabled={outcome.held}>Mark as released</button></div>
        </ValidatedForm>
      </Dialog>
    </>
  );
}

/* ---------------- Disputes ---------------- */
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
      <PageHead title="Disputes" sub="A dispute holds the supplier payout until you decide." />
      <div className="segmented" role="group" aria-label="Filter">{[['open', 'Open'], ['resolved_release', 'Released'], ['resolved_refund', 'Refunded'], ['closed', 'Closed']].map(([v, t]) => <button key={v} className="segmented__item" aria-pressed={status === v} onClick={() => { setStatus(v); setPage(1); }}>{t}</button>)}</div>
      <ReadError compact failure={failure} reload={reload} />
      {!data && !error && <Loading />}
      {data && data.disputes.length === 0 && <Empty title="No disputes here" />}
      {data && data.disputes.length > 0 && (
        <>
          <div className="rowlist">{data.disputes.map((d) => {
            const refunds = d.refunds || [];
            const refunded = refunds.reduce((sum, r) => sum + (r.status === 'processed' ? Number(r.amount) : 0), 0);
            return (
              <div key={d.id} className="rowlist__item">
                <span className="rowlist__title"><Link to={`/admin/orders/${d.order_id}`}>{d.order_number}</Link>: {d.hospital_name} and {d.company_name}</span>
                <span className="rowlist__meta">{inr(d.total_amount)} · {dateText(d.created_at)} · “{d.reason}”{d.resolution_note ? ` Decision: ${d.resolution_note}` : ''}</span>
                {refunds.length > 0 && (
                  <div className="stack" style={{ gap: '0.25rem', gridColumn: '1 / -1' }}>
                      <strong>Refunded {inr(refunded)}</strong>
                      {refunds.map((r) => (
                      <div key={r.id} className="small" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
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
                <span className="rowlist__side"><StateBadge status={d.status} />
                  {d.status === 'open' && <button className="btn btn--quiet btn--small" onClick={() => reconcile(d)}>Check refund status</button>}
                  {d.status === 'open' && <button className="btn btn--small" onClick={() => { setSel(d); setResolution(refunds.length ? 'refund' : 'release'); setNote(d.resolution_note || ''); setErr(''); }}>{refunded > 0 ? 'Refund remaining balance' : refunds.some((r) => r.status === 'failed') ? 'Retry refund' : 'Decide'}</button>}
                </span>
              </div>
            );
          })}</div>
          <Pagination page={data.page} pages={data.pages} total={data.total} limit={data.limit} busy={isPlaceholderData || isFetching} onPage={setPage} />
        </>
      )}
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

/* ---------------- Settings ---------------- */
export function PlatformSettings() {
  const { data, error, failure, reload } = useLoad('/admin/settings');
  const toast = useToast();
  const [vals, setVals] = useState({});
  const [errs, setErrs] = useState({});
  if (failure && !data) return <ReadError failure={failure} reload={reload} />;
  if (!data) return <Loading />;
  async function save(k) {
    const problem = validate(settingRule(k), vals[k]);
    if (problem) { setErrs(old => ({ ...old, [k]: problem }));
      requestAnimationFrame(() => document.querySelector('[data-field="value"][aria-invalid="true"]')?.focus());
      return; }
    setErrs({ ...errs, [k]: '' });
    try { await api(`/admin/settings/${k}`, { method: 'PUT', body: { value: vals[k] } }); toast('Saved'); setVals((v) => { const { [k]: _, ...rest } = v; return rest; }); reload(); }
    catch (e) { setErrs((x) => ({ ...x, [k]: e.message })); }
  }
  return (
    <>
      {failure && <ReadError compact failure={failure} reload={reload} />}
      <PageHead title="Settings" sub="Business rules. Changes apply within a few seconds, no restart needed." />
      <div className="rowlist">{data.settings.map((s) => (
        <div key={s.setting_key} className="rowlist__item" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(10rem, 16rem) auto', alignItems: 'end' }}>
          <div><div className="rowlist__title">{label(s.setting_key)}</div><div className="rowlist__meta">{s.description}</div></div>
          <TextField rule={settingRule(s.setting_key)} field="value" label={`${label(s.setting_key)} value`} value={vals[s.setting_key] ?? s.setting_value} onChange={(e) => setVals({ ...vals, [s.setting_key]: e.target.value })} error={errs[s.setting_key]} />
          <button className="btn btn--small" disabled={vals[s.setting_key] === undefined || vals[s.setting_key] === s.setting_value} onClick={() => save(s.setting_key)}>Save</button>
        </div>))}</div>
    </>
  );
}

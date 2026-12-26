import '../../styles/supplier-products.css';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { ValidatedForm } from '../../components/ValidatedForm.jsx';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ImageOff, Plus, Trash2 } from 'lucide-react';
import { api, ApiError } from '../../api.js';
import { inr, label, parseSpecs, useLoad, usePageClamp } from '../../lib.js';
import { withPageParams } from '../../query.js';
import { Alert, AreaField, CheckField, Loading, SelectField, TextField, focusFirstError, useToast } from '../../components/ui.jsx';
import { Empty, FileField, Pagination, StateBadge } from '../../components/common.jsx';

export function ProductList() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const { data, error, failure, reload, isPlaceholderData, isFetching } = useLoad(
    withPageParams('/supplier/products', { page, limit: 20 }),
    { keepPrevious: true }
  );
  usePageClamp(data, page, setPage, isPlaceholderData);
  const toast = useToast();
  const term = search.trim().toLowerCase();
  const rows = (data?.products || []).filter(product => [product.name, product.model_number, product.sku]
    .some(value => String(value || '').toLowerCase().includes(term)));
  const hasSku = data?.products.some(product => product.sku);
  const act = (id, path, msg) => api(`/supplier/products/${id}${path}`, { method: 'POST' }).then(() => { toast(msg); reload(); }).catch((e) => toast(e.message, 'bad'));

  return (
    <div className="sup-prod-page">
      <div className="hospital-list-toolbar sup-prod-list-toolbar">
        <h1 className="sr-only">Products</h1>
        <div className="hospital-page-filters"><label>Search this page
          <input className="input" type="search" placeholder={hasSku ? 'Product, model or SKU' : 'Product or model'} value={search}
            onChange={event => setSearch(event.target.value)} />
        </label></div>
        {typeof data?.total === 'number' && <span className="sup-prod-count">{data.total} total</span>}
        <Link className="btn btn--small sup-prod-add-btn" to="/supplier/products/new"><Plus size={16} aria-hidden /> Add Product</Link>
      </div>
      <ReadError compact failure={failure} reload={reload} />
      {!data && !error && <Loading />}
      {data && data.products.length === 0 && (
        <div className="sup-prod-card sup-prod-card--empty">
          <Empty title="No products yet">Add your first product. Saving keeps it as a draft until you send it for approval.</Empty>
        </div>
      )}
      {data && data.products.length > 0 && (
        <div className="sup-prod-card">
          <div className="sup-prod-table-wrap" role="region" aria-label="Products table" tabIndex={0}>
            <table role="table" className="sup-prod-table hb-record-table">
              <thead>
                <tr>
                  <th>Product Name</th>
                  <th>{hasSku ? 'SKU' : 'Model'}</th>
                  <th>Unit Price</th>
                  <th>Stock</th>
                  <th>Approval</th>
                  <th className="sup-prod-th-right">Action</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {rows.length === 0 && <tr role="row"><td role="cell" colSpan={6}>No matching products on this page.</td></tr>}
                {rows.map((p) => (
                  <tr role="row" key={p.id}>
                    <td role="cell" className="sup-prod-td-name hb-record-wide">
                      <div className="sup-prod-product-cell">
                        <div className="cart-line__img sup-prod-thumb">
                          {p.image_url ? <img src={p.image_url} alt="" /> : <ImageOff size={18} aria-hidden />}
                        </div>
                        <div className="sup-prod-product-info">
                          <Link className="sup-prod-name-link" to={`/supplier/products/${p.id}`}>{p.name}</Link>
                          <span className="sup-prod-meta">{p.category_name}</span>
                          {p.status === 'rejected' && p.rejection_reason && (
                            <span className="field__error sup-prod-rejection">Not approved: {p.rejection_reason}</span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td role="cell" className="sup-prod-td-sku"><span className="hb-record-label">{hasSku ? 'SKU' : 'Model'}</span>{(hasSku ? p.sku : p.model_number) || '—'}</td>
                    <td role="cell" className="sup-prod-td-price"><span className="hb-record-label">Price</span>{inr(p.unit_price)}</td>
                    <td role="cell" className={`sup-prod-td-stock${p.stock_status === 'out_of_stock' ? ' sup-prod-td-stock--out' : p.stock_status === 'made_to_order' ? ' sup-prod-td-stock--mto' : ''}`}>
                      <span className="hb-record-label">Stock</span>{label(p.available_units === 0 ? 'out_of_stock' : p.stock_status)}{p.available_units != null && <div className="small">{p.available_units} available</div>}
                    </td>
                    <td role="cell" className="sup-prod-td-status">
                      <StateBadge status={p.status} />
                    </td>
                    <td role="cell" className="sup-prod-td-action hb-record-wide hb-record-action">
                      <div className="sup-prod-row-actions">
                        {['draft', 'rejected'].includes(p.status) && (
                          <button type="button" className="btn btn--small" onClick={() => act(p.id, '/submit', 'Sent for approval')}>Send for approval</button>
                        )}
                        {p.status === 'approved' && (
                          <button type="button" className="btn btn--quiet btn--small" onClick={() => act(p.id, '/deactivate', 'Taken offline')}>Take offline</button>
                        )}
                        {p.status === 'inactive' && (
                          <button type="button" className="btn btn--quiet btn--small" onClick={() => act(p.id, '/activate', 'Back online')}>Put online</button>
                        )}
                        <Link className="sup-prod-edit-link" to={`/supplier/products/${p.id}`}>Edit</Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} pages={data.pages} total={data.total} limit={data.limit} busy={isPlaceholderData || isFetching} onPage={setPage} />
        </div>
      )}
    </div>
  );
}

const BLANK = { category_id: '', brand: '', name: '', model_number: '', sku: '', short_description: '', description: '', unit_price: '', gst_rate: '12', hsn_code: '', min_order_qty: '1', stock_status: 'in_stock', stock_quantity: '', production_capacity: '', default_transport_percent: '', lead_time_days: '', warranty_months: '', installation_available: false, logistics_type: 'large_equipment' };

export function ProductForm() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();
  const detail = useLoad(editing ? `/supplier/products/${id}` : null, { refresh: false });
  const { data: meta, failure, reload } = useLoad('/supplier/products/categories');
  const [f, setF] = useState(BLANK);
  const [specs, setSpecs] = useState([{ key: Math.random(), k: '', v: '' }]);
  const [images, setImages] = useState([]);
  const [docs, setDocs] = useState([]);
  const [status, setStatus] = useState('');
  const [loaded, setLoaded] = useState(null);
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!editing || !detail.data || loaded === id) return;
    const { product: p } = detail.data;
    setF({ ...BLANK, ...Object.fromEntries(Object.keys(BLANK).map((k) => [k, p[k] === null || p[k] === undefined ? BLANK[k] : (typeof BLANK[k] === 'boolean' ? Boolean(p[k]) : String(p[k]))])) });
    const sp = parseSpecs(p.specifications);
    setSpecs(Object.keys(sp).length ? Object.entries(sp).map(([k, v]) => ({ key: Math.random(), k, v })) : [{ key: Math.random(), k: '', v: '' }]);
    setImages(p.images); setDocs(p.documents); setStatus(p.status); setLoaded(id);
  }, [id, editing, detail.data, loaded]);

  if (detail.failure && !detail.data) return <ReadError detail {...detail} />;
  if (failure && !meta) return <ReadError failure={failure} reload={reload} />;
  if (!meta || (editing && loaded !== id)) return <Loading />;
  const reviewDefaults = Boolean(detail.data?.product?.catalog_defaults_need_review);
  const requireCatalog = !editing || reviewDefaults;
  const locked = status === 'pending_approval';
  const warrantyChoices = meta.categories.find((c) => String(c.id) === f.category_id)?.warranty_options || [];
  const set = (k) => (e) => {
    const value = e.target.value;
    if (k === 'category_id' && requireCatalog) {
      const choices = meta.categories.find((c) => String(c.id) === value)?.warranty_options || [];
      setF({ ...f, category_id: value, warranty_months: choices.includes(Number(f.warranty_months)) ? f.warranty_months : '' });
    } else setF({ ...f, [k]: value });
  };

  async function save(e) {
    e.preventDefault(); setErrs({}); setBusy(true);
    const body = {
      ...f, installation_available: f.installation_available,
      specifications: Object.fromEntries(specs.filter((s) => s.k.trim() && s.v.trim()).map((s) => [s.k.trim(), s.v.trim()])),
      images, documents: docs,
    };
    try {
      const r = await api(editing ? `/supplier/products/${id}` : '/supplier/products', { method: editing ? 'PUT' : 'POST', body });
      toast(editing && r.status === 'pending_approval' ? 'Saved. It goes back for approval before buyers see it' : 'Saved'); navigate('/supplier/products');
    } catch (err) { setErrs(err instanceof ApiError && Object.keys(err.fields).length ? err.fields : { form: err.message }); focusFirstError(); } finally { setBusy(false); }
  }

  return (
    <div className="sup-prod-page">
      <h1 className="sr-only">{editing ? 'Edit Product' : 'Add Product'}</h1>
      {editing && <header className="sup-prod-record"><h2>{detail.data?.product?.name}</h2><StateBadge status={status} /></header>}
      <div className="sup-prod-form-stack">
        {editing && status === 'approved' && (
          <Alert kind="warn">This product is live. Editing the details sends it back for approval and it leaves the marketplace until approved. For a price or stock change only, use Quick update.</Alert>
        )}
        {reviewDefaults && <Alert kind="warn">Review the suggested stock, transport, dispatch and warranty values and complete the required fields before this product can join a new checkout.</Alert>}
        {locked && (
          <Alert kind="info">This product is being reviewed and cannot be edited until the decision.</Alert>
        )}
        <div className="sup-prod-editor">
        {editing && !reviewDefaults && ['approved', 'inactive'].includes(status) && (
          <QuickUpdate id={id} price={f.unit_price} stock={f.stock_status} quantity={f.stock_quantity} capacity={f.production_capacity}
            onSaved={(values) => setF({ ...f, ...values })} />
        )}
        <div className="sup-prod-form-card">
          <ValidatedForm serverErrors={errs} className="sup-prod-form" onSubmit={save} noValidate>
            <Alert>{errs.form}</Alert>
            <fieldset disabled={locked} className="sup-prod-fieldset"><div className="sup-prod-main-fields">
              <section className="sup-prod-section">
                <h2 className="sup-prod-section-title">Basics</h2>
                <div className="sup-prod-grid-3">
                  <div className="sup-prod-col-span-2">
                    <TextField rule="name" field="name" label="Product name" value={f.name} onChange={set('name')} error={errs.name} />
                  </div>
                  <SelectField rule="category_id" field="category_id" label="Category" value={f.category_id} onChange={set('category_id')} error={errs.category_id}>
                    <option value="">Choose</option>
                    {meta.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </SelectField>
                  <TextField rule={!requireCatalog ? "brand" : "new_brand"} field="brand" label="Brand" optional={!requireCatalog} required={requireCatalog} value={f.brand} onChange={set('brand')} error={errs.brand} />
                  <TextField rule={!requireCatalog ? "model_number" : "new_model_number"} field="model_number" label="Model number" optional={!requireCatalog} required={requireCatalog} value={f.model_number} onChange={set('model_number')} />
                  <TextField rule={!requireCatalog ? "sku" : "new_sku"} field="sku" label="SKU ID" optional={!requireCatalog} required={requireCatalog} value={f.sku} onChange={set('sku')} />
                  <div className="sup-prod-col-span-full">
                    <TextField rule={!requireCatalog ? "short_description" : "new_short_description"} field="short_description" label="Short summary" optional={!requireCatalog} required={requireCatalog} value={f.short_description} onChange={set('short_description')} error={errs.short_description} />
                  </div>
                  <div className="sup-prod-col-span-full">
                    <AreaField rule={!requireCatalog ? "description" : "new_description"} field="description" label="Description" optional={!requireCatalog} required={requireCatalog} value={f.description} onChange={set('description')} />
                  </div>
                </div>
              </section>

              <section className="sup-prod-section">
                <h2 className="sup-prod-section-title">Price and availability</h2>
                <div className="sup-prod-grid-3">
                  <TextField rule="unit_price" field="unit_price" label="Unit price (INR, excl. GST)" inputMode="decimal" value={f.unit_price} onChange={set('unit_price')} error={errs.unit_price} />
                  {!requireCatalog ? <TextField rule="gst_rate" field="gst_rate" label="GST rate (%)" inputMode="decimal" value={f.gst_rate} onChange={set('gst_rate')} error={errs.gst_rate} /> :
                    <SelectField rule="new_gst_rate" field="gst_rate" label="GST rate" required value={f.gst_rate} onChange={set('gst_rate')} error={errs.gst_rate}>
                      <option value="12">12%</option><option value="18">18%</option>
                    </SelectField>}
                  <TextField rule={!requireCatalog ? 'optional_transport_percent' : 'transport_percent'} field="default_transport_percent" label="Default transport (%)" required={requireCatalog} optional={!requireCatalog} inputMode="decimal" value={f.default_transport_percent} onChange={set('default_transport_percent')} error={errs.default_transport_percent} />
                  <TextField rule={!requireCatalog ? "hsn_code" : "new_hsn_code"} field="hsn_code" label="HSN code" optional={!requireCatalog} required={requireCatalog} value={f.hsn_code} onChange={set('hsn_code')} />
                  <TextField rule="min_order_qty" field="min_order_qty" label="Minimum order quantity" inputMode="numeric" value={f.min_order_qty} onChange={set('min_order_qty')} error={errs.min_order_qty} />
                  <SelectField rule="stock_status" field="stock_status" label="Stock" value={f.stock_status} onChange={set('stock_status')}>
                    <option value="in_stock">In stock</option>
                    <option value="made_to_order">Made to order</option>
                    <option value="out_of_stock">Out of stock</option>
                  </SelectField>
                  <TextField rule={!requireCatalog ? 'optional_stock_quantity' : 'stock_quantity'} field="stock_quantity" label="Available stock quantity" required={requireCatalog} optional={!requireCatalog} inputMode="numeric" value={f.stock_quantity} onChange={set('stock_quantity')} error={errs.stock_quantity} />
                  {f.stock_status === 'made_to_order' && <TextField rule={!requireCatalog ? 'optional_stock_quantity' : 'stock_quantity'} field="production_capacity" label="Units you can make within dispatch time" required={requireCatalog} optional={!requireCatalog} inputMode="numeric" value={f.production_capacity} onChange={set('production_capacity')} error={errs.production_capacity} />}
                  {!requireCatalog ? <TextField rule="lead_time_days" field="lead_time_days" label="Dispatch time (days)" optional inputMode="numeric" value={f.lead_time_days} onChange={set('lead_time_days')} error={errs.lead_time_days} /> :
                    <SelectField rule="dispatch_days" field="lead_time_days" label="Dispatch time (days)" required value={f.lead_time_days} onChange={set('lead_time_days')} error={errs.lead_time_days}>
                      <option value="">Choose</option>
                      {Array.from({ length: 13 }, (_, i) => i + 3).map((days) => <option key={days} value={days}>{days} days</option>)}
                    </SelectField>}
                  {!requireCatalog ? <TextField rule="warranty_months" field="warranty_months" label="Warranty (months)" optional inputMode="numeric" value={f.warranty_months} onChange={set('warranty_months')} error={errs.warranty_months} /> :
                    <SelectField rule="product_warranty" field="warranty_months" label="Warranty" required value={f.warranty_months} onChange={set('warranty_months')} error={errs.warranty_months} disabled={!warrantyChoices.length}>
                      <option value="">{warrantyChoices.length ? 'Choose' : 'Choose a category first'}</option>
                      {warrantyChoices.map((months) => <option key={months} value={months}>{months === 6 ? '6 months' : months === 12 ? '1 year' : `${months / 12} years`}</option>)}
                    </SelectField>}
                  <SelectField rule="logistics_type" field="logistics_type" label="Shipping" value={f.logistics_type} onChange={set('logistics_type')}>
                    <option value="large_equipment">Large equipment or furniture</option>
                    <option value="small_parcel">Small parcel</option>
                  </SelectField>
                </div>
                <div className="sup-prod-check-wrap">
                  <CheckField checked={f.installation_available} onChange={(e) => setF({ ...f, installation_available: e.target.checked })}>I can install this product</CheckField>
                </div>
              </section>

              </div>
              <section className="sup-prod-section">
                <div className="sup-prod-section-bar"><h2 className="sup-prod-section-title">Specifications</h2>
                  <button type="button" className="btn btn--quiet btn--small" onClick={() => setSpecs([...specs, { key: Math.random(), k: '', v: '' }])}><Plus size={16} aria-hidden /> Add a row</button>
                </div>
                <div className="sup-prod-spec-list">
                  {specs.map((s, i) => (
                    <div key={s.key} className="sup-prod-spec-row">
                      <TextField rule="key" field="specifications.key" label={i === 0 ? 'Name' : 'Name '} value={s.k} onChange={(e) => setSpecs(specs.map((x, j) => (j === i ? { ...x, k: e.target.value } : x)))} placeholder="Motors" />
                      <TextField rule="spec" field={`specifications.${s.k.trim()}`} data-spec-name={s.k} label={i === 0 ? 'Value' : 'Value '} value={s.v} onChange={(e) => setSpecs(specs.map((x, j) => (j === i ? { ...x, v: e.target.value } : x)))} placeholder="5" />
                      <button type="button" className="btn btn--quiet btn--small sup-prod-spec-remove" aria-label="Remove this row" onClick={() => setSpecs(specs.length > 1 ? specs.filter((_, j) => j !== i) : [{ key: Math.random(), k: '', v: '' }])}><Trash2 size={16} aria-hidden /></button>
                    </div>
                  ))}
                </div>
              </section>

              <section className="sup-prod-section">
                <h2 className="sup-prod-section-title">Photos and documents</h2>
                {images.length > 0 && (
                  <div className="tag-list sup-prod-media-list">
                    {images.map((u) => (
                      <span key={u} className="tag sup-prod-media-tag">
                        <img src={u} alt="" className="sup-prod-media-thumb" />
                        <a href={u} target="_blank" rel="noreferrer">Photo</a>
                        <button type="button" className="text-button small" onClick={() => setImages(images.filter((x) => x !== u))}>Remove</button>
                      </span>
                    ))}
                  </div>
                )}
                {images.length < 8 && (
                  <FileField label="Add a photo" value="" visibility="public" accept=".jpg,.jpeg,.png,.webp" onChange={(url) => setImages((old) => [...old, url])} hint="Up to 8 photos. The first is the cover." error={errs.images} />
                )}
                {docs.length > 0 && (
                  <div className="tag-list sup-prod-media-list">
                    {docs.map((d) => (
                      <span key={d.file_url} className="tag sup-prod-media-tag">
                        <a href={d.file_url} target="_blank" rel="noreferrer">{label(d.document_type)}</a>
                        <button type="button" className="text-button small" onClick={() => setDocs(docs.filter((x) => x !== d))}>Remove</button>
                      </span>
                    ))}
                  </div>
                )}
                {docs.length < 10 ? <DocAdder onAdd={(d) => setDocs((old) => [...old, d])} /> : <p className="sup-prod-limit-note">Maximum 10 documents.</p>}
              </section>
            </fieldset>
            {locked && <div className="sup-prod-submit-bar"><Link to="/supplier/products" className="btn btn--quiet">Cancel</Link></div>}
            {!locked && (
              <div className="sup-prod-submit-bar">
                <Link to="/supplier/products" className="btn btn--quiet">Cancel</Link>
                <button className="btn sup-prod-submit-btn" disabled={busy}>{busy ? 'Saving…' : 'Save product'}</button>
                <span className="muted small">
                  {editing && !reviewDefaults && ['approved', 'inactive'].includes(status)
                    ? 'Saving sends this product for approval and takes it offline until approved.'
                    : editing && status === 'rejected'
                      ? 'Saved changes stay rejected until you send the product for approval from the product list.'
                      : 'Saved as a draft. Send it for approval from the product list.'}
                </span>
              </div>
            )}
          </ValidatedForm>
        </div>
        </div>
      </div>
    </div>
  );
}

function DocAdder({ onAdd }) {
  const [type, setType] = useState('brochure');
  return (
    <div className="sup-prod-doc-adder">
      <SelectField rule="document_type" field="document_type" label="Document type" value={type} onChange={(e) => setType(e.target.value)}>
        {['brochure', 'datasheet', 'certificate', 'manual', 'other'].map((t) => <option key={t} value={t}>{label(t)}</option>)}
      </SelectField>
      <FileField label="Add a document" value="" visibility="public" onChange={(url) => onAdd({ document_type: type, file_url: url })} accept=".pdf,.jpg,.jpeg,.png" />
    </div>
  );
}

function QuickUpdate({ id, price, stock, quantity, capacity, onSaved }) {
  const toast = useToast();
  const [v, setV] = useState({ unit_price: price, stock_status: stock, stock_quantity: quantity, production_capacity: capacity });
  const [err, setErr] = useState('');
  async function go(e) {
    e.preventDefault(); setErr('');
    try { await api(`/supplier/products/${id}/price-stock`, { method: 'PATCH', body: v }); toast('Price and stock updated. It stays live'); onSaved(v); }
    catch (er) { setErr(er.fields?.unit_price || er.message); }
  }
  return (
    <ValidatedForm className="sup-prod-quick-card" onSubmit={go}>
      <div className="sup-prod-quick-head">
        <h2 className="sup-prod-section-title">Quick update</h2>
        <span className="muted small">Price and stock changes stay live</span>
      </div>
      <Alert>{err}</Alert>
      <div className="sup-prod-quick-grid">
        <TextField rule="unit_price" field="unit_price" label="Unit price (INR, excl. GST)" inputMode="decimal" value={v.unit_price} onChange={(e) => setV({ ...v, unit_price: e.target.value })} />
        <SelectField rule="stock_status" field="stock_status" label="Stock" value={v.stock_status} onChange={(e) => setV({ ...v, stock_status: e.target.value })}>
          <option value="in_stock">In stock</option>
          <option value="made_to_order">Made to order</option>
          <option value="out_of_stock">Out of stock</option>
        </SelectField>
        {v.stock_status === 'made_to_order' ?
          <TextField rule="optional_stock_quantity" field="production_capacity" label="Production capacity for new orders" inputMode="numeric" value={v.production_capacity} onChange={(e) => setV({ ...v, production_capacity: e.target.value })} /> :
          <TextField rule="optional_stock_quantity" field="stock_quantity" label="Units available for new orders" inputMode="numeric" value={v.stock_quantity} onChange={(e) => setV({ ...v, stock_quantity: e.target.value })} />}
        <div className="sup-prod-quick-action">
          <button className="btn btn--quiet">Update price and stock</button>
        </div>
      </div>
    </ValidatedForm>
  );
}

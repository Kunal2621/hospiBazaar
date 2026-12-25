import { useTableSort, SortHeader, numericCell } from "../../components/TableSort.jsx";
import '../../styles/hospital-rfqs.css';
import VerifiedSupplierBadge from '../../components/VerifiedSupplierBadge.jsx';
import { HOSPITAL_BUYERS } from '../../components/layouts.jsx';
import { useAuth } from '../../auth.jsx';
import { useOutcome } from '../../components/errors/useOutcome.jsx';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { ValidatedForm } from '../../components/ValidatedForm.jsx';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Plus, Search, Trash2 } from 'lucide-react';
import { api, ApiError } from '../../api.js';
import { dateText, inr, label, useLoad, usePageClamp } from '../../lib.js';
import { withPageParams } from '../../query.js';
import { Alert, AreaField, CheckField, Loading, SelectField, TextField, focusFirstError, useToast } from '../../components/ui.jsx';
import { Empty, Facts, PageHead, Pagination, ReasonDialog, StateBadge } from '../../components/common.jsx';

const LIST_COLUMNS = [
  ['id', 'RFQ No.'], ['title', 'Requirement'], ['items', 'Items'],
  ['suppliers', 'Suppliers'], ['quotes', 'Quotes'], ['status', 'Status'],
];

export function RfqList() {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, failure, reload, isPlaceholderData, isFetching } = useLoad(
    withPageParams('/rfqs', { page, limit: 20 }),
    { keepPrevious: true }
  );
  usePageClamp(data, page, setPage, isPlaceholderData);
  const term = search.trim().toLowerCase();
  const rows = (data?.rfqs || []).filter(r => (!status || r.status === status) &&
    [r.rfq_number, r.title].some(value => value?.toLowerCase().includes(term)));
  const statuses = [...new Set([status, ...(data?.rfqs || []).map(r => r.status)].filter(Boolean))];
  const sort = useTableSort({
    id: r => r.rfq_number, title: r => r.title, status: r => r.status,
    items: r => numericCell(r.item_count), suppliers: r => numericCell(r.recipient_count),
    quotes: r => numericCell(r.quotation_count),
  }, { busy: isPlaceholderData });
  return (
    <div className="hrfq-page hrfq-list">
      <h1 className="sr-only">Hospital RFQs</h1>
      <div className="hrfq-list__toolbar">
        <span className="hrfq-card__count">
          {data && <>{data.total} {data.total === 1 ? 'RFQ' : 'RFQs'}</>}
        </span>
        <label className="hrfq-list__search">
          <Search size={16} aria-hidden />
          <input className="input" type="search" aria-label="Search this page"
            placeholder="RFQ number or requirement" value={search} onChange={e => setSearch(e.target.value)} />
        </label>
        <select className="input" aria-label="Status on this page" value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {statuses.map(value => <option key={value} value={value}>{label(value)}</option>)}
        </select>
        <span className="hrfq-list__scope small muted">Filter and sort this page</span>
        <select className="input hrfq-list__sort" aria-label="Sort this page" disabled={isPlaceholderData}
          value={sort.order ? sort.order.key + (sort.order.descending ? '-desc' : '-asc') : ''}
          onChange={e => {
            const [key, direction] = e.target.value.split('-');
            sort.setOrder(key ? { key, descending: direction === 'desc' } : null);
          }}>
          <option value="">Sort this page</option>
          {LIST_COLUMNS.flatMap(([key, name]) => [
            <option key={key + '-asc'} value={key + '-asc'}>{name} ↑</option>,
            <option key={key + '-desc'} value={key + '-desc'}>{name} ↓</option>,
          ])}
        </select>
        <div className="hrfq-list__actions">
          <Link className="btn btn--quiet btn--small" to="/hospital">Back</Link>
          {HOSPITAL_BUYERS.includes(user?.hospitalRole) &&
            <Link className="btn btn--small hrfq-btn-primary" to="/hospital/rfqs/new"><Plus size={16} aria-hidden /> New RFQ</Link>}
        </div>
      </div>
      <ReadError compact failure={failure} reload={reload} />
      {!data && !error && <Loading />}
      {data && data.rfqs.length === 0 && (
        <Empty title="No RFQs yet">Use an RFQ for bulk or custom needs. For a single catalogue item, the marketplace is quicker.</Empty>
      )}
      {data && data.rfqs.length > 0 && (
        <>
          <div className="hrfq-table-wrap table-wrap" tabIndex={0} role="region" aria-label="Rfqs table">
            <table className="hrfq-table table hospital-data-table">
              <thead>
                <tr>
                  {LIST_COLUMNS.map(([key, name]) => (
                    <SortHeader key={key} sort={sort} column={key}
                      className={['items', 'suppliers', 'quotes'].includes(key) ? 'hrfq-th hrfq-list__number' : 'hrfq-th'}>
                      {name}
                    </SortHeader>
                  ))}
                  <th className="hrfq-th hrfq-th--right">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={7} className="hrfq-td">No matching RFQs on this page.</td></tr>}
                {sort.rows(rows).map((r) => (
                  <tr key={r.id} className="hrfq-row">
                    <td className="hrfq-td hrfq-td--nowrap">
                      <Link to={`/hospital/rfqs/${r.id}`} className="hrfq-num-link">{r.rfq_number}</Link>
                    </td>
                    <td className="hrfq-td hrfq-req-title">{r.title}</td>
                    <td className="hrfq-td hrfq-list__number">{r.item_count}<span> {r.item_count === 1 ? 'item' : 'items'}</span></td>
                    <td className="hrfq-td hrfq-list__number">{r.recipient_count}<span> {r.recipient_count === 1 ? 'supplier' : 'suppliers'}</span></td>
                    <td className="hrfq-td hrfq-list__number">{r.quotation_count}<span> {r.quotation_count === 1 ? 'quote' : 'quotes'}</span></td>
                    <td className="hrfq-td hrfq-list__status" data-status={r.status}>
                      <StateBadge status={r.status} />
                    </td>
                    <td className="hrfq-td hrfq-td--right hrfq-td--nowrap">
                      <Link to={`/hospital/rfqs/${r.id}`} className="hrfq-action-link">
                        Open detail<span className="sr-only"> for {r.rfq_number}</span>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} pages={data.pages} total={data.total} limit={data.limit} busy={isPlaceholderData || isFetching} onPage={setPage} itemLabel={['RFQ', 'RFQs']} />
        </>
      )}
    </div>
  );
}

const newItem = (over = {}) => ({ key: Math.random(), category_id: '', product_id: '', item_name: '', quantity: '1', specifications: '', ...over });

export function RfqNew() {
  const [params] = useSearchParams();
  const { data: cats, failure, reload } = useLoad('/categories');
  const navigate = useNavigate();
  const toast = useToast();
  const [f, setF] = useState({ title: '', delivery_address: '', delivery_city: '', delivery_state: '', delivery_pincode: '', required_within_days: '', warranty_years_required: '', installation_required: false, notes: '', quotes_due_days: '' });
  const [items, setItems] = useState([newItem(params.get('product') ? { product_id: params.get('product'), category_id: params.get('category') || '', item_name: params.get('name') || '', quantity: params.get('qty') || '1' } : {})]);
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  if (failure && !cats) return <ReadError failure={failure} reload={reload} />;
  if (!cats) return <Loading />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setItem = (key, k, v) => setItems(items.map((i) => (i.key === key ? { ...i, [k]: v } : i)));

  async function submit(e) {
    e.preventDefault(); setErrs({}); setBusy(true);
    try {
      const body = { ...f, items: items.map(({ key, groupId, ...i }) => ({ ...i, product_id: i.product_id || undefined })) };
      const r = await api('/rfqs', { method: 'POST', body });
      toast(`RFQ sent to ${r.recipients ?? 'matching'} suppliers`); navigate(`/hospital/rfqs/${r.id}`);
    } catch (err) { setErrs(err instanceof ApiError && Object.keys(err.fields).length ? err.fields : { form: err.message }); focusFirstError(); } finally { setBusy(false); }
  }

  return (
    <div className="hrfq-page hrfq-page--narrow">
      <ValidatedForm serverErrors={errs} className="hrfq-form" onSubmit={submit} noValidate>
        <Alert>{errs.form}</Alert>
        <section className="panel hrfq-card hrfq-form-card">
          <div className="hrfq-items-head">
            <div><h1 className="hrfq-section-title">Create Request for Quotation</h1>
              <p className="hrfq-section-sub">Broadcast to verified suppliers matching each item category.</p></div>
            <Link className="btn btn--quiet btn--small" to="/hospital/rfqs">Cancel</Link>
          </div>
          <TextField rule="title" field="title" label="Title" value={f.title} onChange={set('title')} error={errs.title} placeholder="ICU beds for the new wing" />
          <div className="hrfq-items-section">
            <div className="hrfq-items-head">
              <span className="hrfq-items-label">Requested items</span>
              <button type="button" className="btn btn--quiet btn--small hrfq-items-add" disabled={items.length >= 30} onClick={() => setItems([...items, newItem()])}>
                <Plus size={16} aria-hidden /> Add another item
              </button>
            </div>
            <div className="hrfq-items-list">
              {items.map((it, idx) => {
                const group = cats.categories.find(g => it.groupId != null ? String(g.id) === it.groupId :
                  g.children.some(c => String(c.id) === String(it.category_id)));
                return (
                <div key={it.key} className="hrfq-item-card">
                  <div className="hrfq-item-grid">
                    <SelectField label="Category" value={group?.id ?? ''} onChange={e => {
                      const groupId = e.target.value;
                      setItems(rows => rows.map(row => row.key === it.key ? { ...row, groupId, category_id: '' } : row));
                    }}>
                      <option value="">Choose category</option>
                      {cats.categories.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                    </SelectField>
                    <SelectField rule="category_id" field={`items.${idx}.category_id`} label="Subcategory" value={it.category_id} onChange={(e) => setItem(it.key, 'category_id', e.target.value)}>
                      <option value="">Choose</option>
                      {group?.children.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </SelectField>
                    <TextField rule="item_name" field={`items.${idx}.item_name`} label="Item" value={it.item_name} onChange={(e) => setItem(it.key, 'item_name', e.target.value)} />
                    <TextField rule="quantity" field={`items.${idx}.quantity`} label="Quantity" inputMode="numeric" value={it.quantity} onChange={(e) => setItem(it.key, 'quantity', e.target.value)} />
                  </div>
                  <AreaField rule="specifications" field={`items.${idx}.specifications`} label="Specifications" optional value={it.specifications} onChange={(e) => setItem(it.key, 'specifications', e.target.value)} hint="Size, features, standards, brand preferences" />
                  {items.length > 1 && (
                    <div className="hrfq-item-foot">
                      <button type="button" className="text-button small hrfq-remove-btn" onClick={() => setItems(items.filter((x) => x.key !== it.key))}>
                        <Trash2 size={14} aria-hidden className="hrfq-remove-icon" /> Remove item
                      </button>
                    </div>
                  )}
                </div>
                );
              })}
            </div>
            {errs.items && <span className="field__error">{errs.items}</span>}
            {items.length >= 30 && <span className="field__hint">Maximum 30 items per RFQ.</span>}
          </div>
        </section>

        <section className="panel hrfq-card hrfq-form-card">
          <div className="hrfq-card__head">
            <h2 className="hrfq-section-title">Delivery and terms</h2>
          </div>
          <div className="hrfq-delivery-grid">
            <div className="hrfq-span-full">
              <TextField rule="delivery_address" field="delivery_address" label="Delivery address" value={f.delivery_address} onChange={set('delivery_address')} error={errs.delivery_address} />
            </div>
            <TextField rule="delivery_city" field="delivery_city" label="City" value={f.delivery_city} onChange={set('delivery_city')} error={errs.delivery_city} />
            <TextField rule="delivery_state" field="delivery_state" label="State" value={f.delivery_state} onChange={set('delivery_state')} error={errs.delivery_state} />
            <TextField rule="delivery_pincode" field="delivery_pincode" label="Pincode" inputMode="numeric" value={f.delivery_pincode} onChange={set('delivery_pincode')} error={errs.delivery_pincode} />
            <TextField rule="required_within_days" field="required_within_days" label="Needed within (days)" optional inputMode="numeric" value={f.required_within_days} onChange={set('required_within_days')} error={errs.required_within_days} />
            <TextField rule="warranty_years_required" field="warranty_years_required" label="Warranty needed (years)" optional inputMode="decimal" value={f.warranty_years_required} onChange={set('warranty_years_required')} error={errs.warranty_years_required} />
            <TextField rule="quotes_due_days" field="quotes_due_days" label="Quotes due in (days)" optional inputMode="numeric" value={f.quotes_due_days} onChange={set('quotes_due_days')} error={errs.quotes_due_days} hint="Default is 7 days" />
          </div>
          <CheckField checked={f.installation_required} onChange={(e) => setF({ ...f, installation_required: e.target.checked })}>Installation needed</CheckField>
          <AreaField rule="notes" field="notes" label="Notes for suppliers" optional hint="Please do not share phone numbers, emails or links. Contact details are shared after the order." value={f.notes} onChange={set('notes')} />
        </section>
        <div className="hrfq-form-actions">
          <Link className="btn btn--quiet hrfq-btn-quiet" to="/hospital/rfqs">Cancel</Link>
          <button className="btn hrfq-btn-primary" disabled={busy}>{busy ? 'Publishing…' : 'Publish RFQ'}</button>
        </div>
      </ValidatedForm>
    </div>
  );
}

export function RfqDetail() {
  const { user } = useAuth();
  const { id } = useParams();
  const { data, error, failure, reload } = useLoad(`/rfqs/${id}`);
  const toast = useToast();
  const outcome = useOutcome(reload, '/hospital/orders');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [cancel, setCancel] = useState(false);
  const [manual, setManual] = useState('');
  const sortQuotes = useTableSort({
    supplier: q => q.company_name, total: q => numericCell(q.total_amount),
    delivery: q => numericCell(q.delivery_days), unit: q => numericCell(q.items?.[0]?.unit_price),
  });
  const navigate = useNavigate();
  if (failure && !data) return <ReadError failure={failure} reload={reload} detail />;
  if (!data) return <Loading />;
  const { rfq, items, quotations, recipients } = data;
  const canAward = HOSPITAL_BUYERS.includes(user?.hospitalRole) && ['open', 'quotes_received'].includes(rfq.status);

  async function accept(q) {
    setBusy(true); setProblem('');
    try {
      const r = await api(`/rfqs/${id}/accept`, { method: 'POST', body: { quotation_id: q.id } });
      if (r.manual) { setManual(r.message); await reload(); return; }
      toast('Order placed'); navigate(`/hospital/orders/${r.order.id}`);
    } catch (e) { if (!outcome.uncertain(e)) setProblem(e.message); } finally { setBusy(false); }
  }

  const cell = (q, i) => q.items.find((x) => x.rfq_item_id === i.id);
  const colClass = (q) => [q.status === 'accepted' && 'hrfq-col--accepted', q.expired && 'hrfq-col--expired'].filter(Boolean).join(' ');

  return (
    <div className="hrfq-page">
      {failure && <ReadError compact failure={failure} reload={reload} detail />}
      <PageHead title={rfq.rfq_number} sub={rfq.title}>
        <Link to="/hospital/rfqs" className="btn btn--quiet btn--small hrfq-back-link">Back to RFQs</Link>
        <StateBadge status={rfq.status} />
      </PageHead>
      <div className="hrfq-alerts">
        <Alert>{problem}</Alert>
        {outcome.notice}
        {manual && <Alert kind="info">{manual}</Alert>}
        {data.manual_request && !manual && <Alert kind="info">This quotation is above the online order limit. Our team is arranging the order with you.</Alert>}
        {data.order && <Alert kind="info">An order was placed from this RFQ. <Link to={`/hospital/orders/${data.order.id}`}>Open {data.order.order_number}</Link></Alert>}
      </div>

      <details className="panel hrfq-card hrfq-summary-card">
        <summary>Delivery requirements and requested items</summary>
        <Facts rows={[['Sent to', `${recipients.sent} ${recipients.sent === 1 ? 'supplier' : 'suppliers'} (${recipients.viewed} viewed, ${recipients.quoted} quoted, ${recipients.declined} declined)`], ['Quotes due', dateText(rfq.quotes_due_by)], ['Deliver to', `${rfq.delivery_address || ''}, ${rfq.delivery_city}, ${rfq.delivery_state} ${rfq.delivery_pincode}`],
          ['Needed within', rfq.required_within_days ? `${rfq.required_within_days} days` : ''], ['Warranty', rfq.warranty_years_required ? `${rfq.warranty_years_required} years` : ''], ['Installation', rfq.installation_required ? 'Needed' : 'Not needed'], ['Notes', rfq.notes]]} />
        <div className="hrfq-subtable-wrap">
          <h3 className="hrfq-subtable-title">Requested items</h3>
          <div className="hrfq-table-wrap">
            <table className="hrfq-table">
              <thead>
                <tr>
                  <th className="hrfq-th">Item</th>
                  <th className="hrfq-th">Category</th>
                  <th className="hrfq-th hrfq-th--right">Quantity</th>
                </tr>
              </thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.id} className="hrfq-row">
                    <td className="hrfq-td">
                      <div className="hrfq-req-title">{i.item_name}</div>
                      {i.specifications && <div className="hrfq-item-spec">{i.specifications}</div>}
                    </td>
                    <td className="hrfq-td hrfq-muted-cell">{i.category_name}</td>
                    <td className="hrfq-td hrfq-td--right hrfq-cell-num">{i.quantity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </details>

      <section className="hrfq-card">
        <div className="hrfq-card__head hrfq-card__head--split">
          <h2 className="hrfq-section-title">Supplier Quotations Comparison</h2>
          {quotations.length > 0 && (
            <span className="hrfq-deadline">Quotes due: {dateText(rfq.quotes_due_by)}</span>
          )}
        </div>
        {quotations.length === 0 ? (
          <Empty title="No quotations yet">Suppliers have until {dateText(rfq.quotes_due_by)} to respond. You will be notified for each one.</Empty>
        ) : (
          <div className="hrfq-compare-wrap">
            <table className="hrfq-table hospital-quotation-table">
              <thead>
                <tr>
                  <SortHeader sort={sortQuotes} column="supplier">Supplier</SortHeader>
                  <SortHeader sort={sortQuotes} column={items.length === 1 ? "unit" : undefined}>Unit price</SortHeader>
                  <SortHeader sort={sortQuotes} column="total">Total with GST</SortHeader>
                  <th scope="col">Warranty</th>
                  <SortHeader sort={sortQuotes} column="delivery">Delivery</SortHeader>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {sortQuotes.rows(quotations).map((q) => (
                  <tr key={q.id} className={colClass(q)}>
                    <th scope="row">
                      <div className="hrfq-supplier-name">
                        {q.company_name}
                        {Boolean(q.supplier_verified) && <VerifiedSupplierBadge />}
                      </div>
                      <span className="hrfq-supplier-meta">{q.supplier_city}</span>
                      {q.status !== 'submitted' && <StateBadge status={q.status} />}
                    </th>
                    <td>
                      {items.map((i) => {
                        const quoteItem = cell(q, i);
                        return <div key={i.id}>
                          {items.length > 1 && <small>{i.item_name} × {i.quantity}<br /></small>}
                          {quoteItem ? inr(quoteItem.unit_price) : '—'}
                        </div>;
                      })}
                    </td>
                    <td className="num">
                      <strong>{inr(q.total_amount)}</strong>
                      <details>
                        <summary>Breakdown</summary>
                        <Facts rows={[
                          ['Goods subtotal', inr(q.subtotal)], ['GST', inr(q.gst_total)],
                          ['Freight', inr(q.freight_charge)], ['Installation', inr(q.installation_charge)],
                          ['Service', inr(q.service_charge)], ['Payment terms', q.payment_terms],
                          ['Valid until', dateText(q.valid_until)],
                          ...items.flatMap(i => {
                            const quoteItem = cell(q, i);
                            return quoteItem ? [[i.item_name, [quoteItem.brand_model, `${quoteItem.gst_rate}% GST`, quoteItem.warranty_months && `Warranty ${quoteItem.warranty_months} months`].filter(Boolean).join(' · ')]] : [];
                          }),
                        ]} />
                      </details>
                    </td>
                    <td>{q.warranty_months ? `${q.warranty_months} months` : '—'}</td>
                    <td>{q.delivery_days} days
                      {q.items?.some((item) => item.dispatch_days) && <div className="small">Dispatch within {Math.max(...q.items.map((item) => Number(item.dispatch_days || 0)))} days after the hold</div>}
                    </td>
                    <td>
                      {q.expired ? 'Expired' : canAward && q.status === 'submitted' ? (
                        <button className="btn btn--small hrfq-btn-primary" disabled={busy || outcome.held} aria-label={`Accept quotation from ${q.company_name}`} onClick={() => accept(q)}>Accept</button>
                      ) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {quotations.some((q) => q.notes || q.service_terms) && (
          <div className="hrfq-notes-list">
            {quotations.filter((q) => q.notes || q.service_terms).map((q) => (
              <p key={q.id} className="hrfq-note-item">
                <strong>{q.company_name}:</strong> {[q.notes, q.service_terms && `Service terms: ${q.service_terms}`].filter(Boolean).join(' ')}
              </p>
            ))}
          </div>
        )}
        {canAward && (
          <p className="hrfq-footnote">Orders above {inr(data.online_order_cap)} are arranged with our team instead of being paid online.</p>
        )}
      </section>

      {canAward && (
        <div className="hrfq-footer-actions">
          <button className="btn btn--quiet hrfq-btn-danger-ghost" onClick={() => setCancel(true)}>Cancel this RFQ</button>
        </div>
      )}
      <ReasonDialog open={cancel} onClose={() => setCancel(false)} title="Cancel this RFQ" prompt="Reason (optional)" minLength={0} confirmText="Cancel RFQ" danger onSubmit={() => api(`/rfqs/${id}/cancel`, { method: 'POST' }).then(() => { toast('RFQ cancelled'); reload(); })} />
    </div>
  );
}

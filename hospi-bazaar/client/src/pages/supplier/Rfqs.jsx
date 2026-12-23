import '../../styles/supplier-rfqs.css';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { ValidatedForm } from '../../components/ValidatedForm.jsx';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError } from '../../api.js';
import { dateText, inr, useLoad, usePageClamp } from '../../lib.js';
import { withPageParams } from '../../query.js';
import { Alert, AreaField, Loading, SelectField, TextField, focusFirstError, useToast } from '../../components/ui.jsx';
import { Empty, Facts, PageHead, Pagination, ReasonDialog, StateBadge } from '../../components/common.jsx';

const dueOpen = (due) => !due || new Date(due) >= new Date();
const isRfqOpen = (r) => (typeof r.quote_open === 'boolean' ? r.quote_open : ['open', 'quotes_received'].includes(r.status) && dueOpen(r.quotes_due_by));

export function SupplierRfqList() {
  const [page, setPage] = useState(1);
  const { data, error, failure, reload, isPlaceholderData, isFetching } = useLoad(
    withPageParams('/supplier/rfqs', { page, limit: 20 }),
    { keepPrevious: true }
  );
  usePageClamp(data, page, setPage, isPlaceholderData);

  return (
    <div className="srfq-page">
      <h1 className="sr-only">Incoming Hospital RFQs</h1>
      <ReadError compact failure={failure} reload={reload} />
      {!data && !error && <Loading />}
      {data && data.rfqs.length === 0 && (
        <Empty title="No RFQs yet">RFQs for your categories appear here as soon as hospitals send them.</Empty>
      )}
      {data && data.rfqs.length > 0 && (
        <section className="srfq-card srfq-card--flush">
          <div className="srfq-card__head">
            <h2 className="srfq-card__title">Incoming Hospital RFQs</h2>
            <span className="srfq-card__count num">
              {data.total} {data.total === 1 ? 'RFQ' : 'RFQs'}
            </span>
            <Link to="/supplier" className="btn btn--quiet btn--small">Back</Link>
          </div>
          <div className="srfq-table-wrap">
            <table className="srfq-table">
              <thead>
                <tr>
                  <th>RFQ No.</th>
                  <th>Hospital</th>
                  <th>Requirement</th>
                  <th className="srfq-num-col">Your quoted total</th>
                  <th>Status</th>
                  <th className="srfq-action-col">Action</th>
                </tr>
              </thead>
              <tbody>
                {data.rfqs.map((r) => {
                  const open = isRfqOpen(r);
                  const canEditQuote = open && r.my_status !== 'declined' && (!r.quotation_id || r.quotation_status === 'submitted' || r.quotation_status === 'withdrawn');
                  const statusValue = r.quotation_id
                    ? r.quotation_status
                    : r.my_status === 'declined'
                      ? 'declined'
                      : open
                        ? 'new'
                        : ['open', 'quotes_received'].includes(r.status)
                          ? 'closed'
                          : r.status;
                  const actionLabel = r.quotation_id
                    ? (canEditQuote ? 'View / Edit Quote' : 'View Quote')
                    : (canEditQuote ? 'Submit Quote' : 'View RFQ');

                  return (
                    <tr key={r.id}>
                      <td>
                        <Link to={`/supplier/rfqs/${r.id}`} className="srfq-rfq-no">
                          {r.rfq_number}
                        </Link>
                      </td>
                      <td>
                        <div className="srfq-cell-primary">{r.hospital_name}</div>
                        <div className="srfq-cell-meta">Deliver to {r.delivery_city}</div>
                      </td>
                      <td>
                        <div className="srfq-cell-primary">{r.title}</div>
                        <div className="srfq-cell-meta">
                          {r.item_count} {r.item_count === 1 ? 'item' : 'items'}
                          {r.quotes_due_by ? ` · quotes due ${dateText(r.quotes_due_by)}` : ''}
                        </div>
                      </td>
                      <td className="srfq-num-col">
                        {r.quotation_id
                          ? <span className="num srfq-amount">{inr(r.total_amount)}</span>
                          : <span className="srfq-dash">—</span>}
                      </td>
                      <td>
                        <StateBadge status={statusValue} />
                      </td>
                      <td className="srfq-action-col">
                        <Link
                          to={`/supplier/rfqs/${r.id}`}
                          className={`srfq-action-link${r.quotation_id ? ' srfq-action-link--strong' : ''}`}
                        >
                          {actionLabel}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination
            page={data.page}
            pages={data.pages}
            total={data.total}
            limit={data.limit}
            busy={isPlaceholderData || isFetching}
            onPage={setPage}
          />
        </section>
      )}
    </div>
  );
}

export function SupplierRfqDetail() {
  const { id } = useParams();
  const { data, error, failure, reload } = useLoad(`/supplier/rfqs/${id}`);
  const toast = useToast();
  const [decline, setDecline] = useState(false);
  if (failure && !data) return <ReadError failure={failure} reload={reload} detail />;
  if (!data) return <Loading />;
  const { rfq, items, quotation } = data;
  const open = isRfqOpen(rfq);
  const editable = open && rfq.my_status !== 'declined' && (!quotation || quotation.status === 'submitted' || quotation.status === 'withdrawn');

  return (
    <div className="srfq-page srfq-detail">
      {failure && <ReadError compact failure={failure} reload={reload} detail />}
      <PageHead title={rfq.rfq_number} sub={rfq.title}>
        <StateBadge status={rfq.status} />
      </PageHead>
      {!open && (
        <Alert kind="info">
          This RFQ is {['open', 'quotes_received'].includes(rfq.status) ? 'past its quotation deadline' : rfq.status.replace('_', ' ')}. You can no longer send a quotation.
        </Alert>
      )}
      {quotation && quotation.status === 'accepted' && (
        <Alert kind="info">Your quotation was accepted. Look for the new order under Orders.</Alert>
      )}
      {quotation && quotation.status === 'rejected' && (
        <Alert kind="warn">The hospital chose another supplier.</Alert>
      )}
      <section className="srfq-card srfq-detail-card">
        <div className="srfq-detail-card__head">
          <div className="srfq-detail-card__heading">
            <h2 className="srfq-card__title">
              {rfq.rfq_number} · {rfq.hospital_name}{rfq.delivery_city ? ` (${rfq.delivery_city})` : ''}
            </h2>
            <p className="srfq-card__sub">
              {rfq.title}{items.length > 0 ? ` · ${items.length} ${items.length === 1 ? 'item' : 'items'}` : ''}
            </p>
          </div>
          <Link to="/supplier/rfqs" className="srfq-btn-outline">Back to RFQs</Link>
        </div>
        <div className="srfq-detail-card__facts">
          <Facts
            rows={[
              ['Hospital', `${rfq.hospital_name}`],
              ['Deliver to', `${rfq.delivery_address || ''}, ${rfq.delivery_city}, ${rfq.delivery_state} ${rfq.delivery_pincode}`],
              ['Quotes due', dateText(rfq.quotes_due_by)],
              ['Needed within', rfq.required_within_days ? `${rfq.required_within_days} days` : ''],
              ['Warranty wanted', rfq.warranty_years_required ? `${rfq.warranty_years_required} years` : ''],
              ['Installation', rfq.installation_required ? 'Needed' : 'Not needed'],
              ['Notes', rfq.notes],
            ]}
          />
        </div>
      </section>
      {editable ? (
        <QuoteForm
          rfqId={id}
          items={items}
          existing={quotation && quotation.status === 'submitted' ? quotation : null}
          onDone={() => { toast('Quotation sent'); reload(); }}
          onDecline={() => setDecline(true)}
          canDecline={!quotation || quotation.status !== 'submitted'}
        />
      ) : quotation && (
        <QuoteView q={quotation} items={items} />
      )}
      {quotation && quotation.status === 'submitted' && open && (
        <div className="srfq-withdraw-bar">
          <button
            type="button"
            className="btn btn--quiet srfq-btn-quiet"
            onClick={() => api(`/supplier/rfqs/${id}/withdraw`, { method: 'POST' }).then(() => { toast('Quotation withdrawn'); reload(); }).catch((e) => toast(e.message, 'bad'))}
          >
            Withdraw my quotation
          </button>
        </div>
      )}
      <ReasonDialog
        open={decline}
        onClose={() => setDecline(false)}
        title="Decline this RFQ"
        prompt="Reason (optional)"
        minLength={0}
        confirmText="Decline RFQ"
        onSubmit={() => api(`/supplier/rfqs/${id}/decline`, { method: 'POST' }).then(() => { toast('RFQ declined'); reload(); })}
      />
    </div>
  );
}

function QuoteView({ q, items }) {
  return (
    <section className="srfq-card srfq-card--flush">
      <div className="srfq-card__head">
        <h2 className="srfq-card__title">Your quotation</h2>
        {q.status && <StateBadge status={q.status} />}
      </div>
      <div className="srfq-table-wrap">
        <table className="srfq-table">
          <thead>
            <tr>
              <th>Item</th>
              <th className="srfq-num-col">Unit price</th>
              <th className="srfq-num-col">GST</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => {
              const c = q.items?.find((x) => x.rfq_item_id === i.id);
              return (
                <tr key={i.id}>
                  <td className="srfq-cell-primary">{i.item_name} × {i.quantity}</td>
                  <td className="srfq-num-col num">{c ? inr(c.unit_price) : '—'}</td>
                  <td className="srfq-num-col num">{c ? `${c.gst_rate}%` : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="srfq-view-total">
        <span className="srfq-view-total__label">Total</span>
        <strong className="srfq-view-total__value num">{inr(q.total_amount)}</strong>
      </div>
    </section>
  );
}

function QuoteForm({ rfqId, items, existing, onDone, onDecline, canDecline }) {
  const { data: catalog } = useLoad('/supplier/products?limit=100');
  const plus7 = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  const [f, setF] = useState({
    freight_charge: existing ? String(existing.freight_charge) : '0',
    installation_charge: existing ? String(existing.installation_charge) : '0',
    service_charge: existing ? String(existing.service_charge) : '0',
    warranty_months: existing?.warranty_months != null ? String(existing.warranty_months) : '12',
    delivery_days: existing ? String(existing.delivery_days) : '',
    valid_until: existing ? String(existing.valid_until).slice(0, 10) : plus7,
    payment_terms: existing?.payment_terms || '',
    service_terms: existing?.service_terms || '',
    notes: existing?.notes || '',
  });
  const [rows, setRows] = useState(items.map((i) => {
    const c = existing?.items?.find((x) => x.rfq_item_id === i.id);
    return { rfq_item_id: i.id, product_id: c?.product_id == null ? '' : String(c.product_id),
      dispatch_days: c?.dispatch_days == null ? '' : String(c.dispatch_days), warranty_months: c?.warranty_months == null ? '' : String(c.warranty_months),
      unit_price: c ? String(c.unit_price) : '', gst_rate: c ? String(c.gst_rate) : '12', brand_model: c?.brand_model || '' };
  }));
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setRow = (i, k, v) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

  const selectedProduct = (row) => catalog?.products.find((p) => String(p.id) === row.product_id);
  const longest = Math.max(0, ...rows.map((row) => Number(selectedProduct(row)?.lead_time_days ?? row.dispatch_days)));
  const goods = rows.reduce((s, r, i) => s + (Number(r.unit_price) || 0) * items[i].quantity, 0);
  const gst = rows.reduce((s, r, i) => s + ((Number(r.unit_price) || 0) * items[i].quantity * (Number(r.gst_rate) || 0)) / 100, 0);
  const extras = (Number(f.freight_charge) || 0) + (Number(f.installation_charge) || 0) + (Number(f.service_charge) || 0);

  async function submit(e) {
    e.preventDefault(); setErrs({}); setBusy(true);
    try {
      await api(`/supplier/rfqs/${rfqId}/quote`, {
        method: 'POST',
        body: { ...f, items: rows.map((r) => ({ ...r, brand_model: r.brand_model || undefined })) },
      });
      onDone();
    } catch (err) {
      setErrs(err instanceof ApiError && Object.keys(err.fields).length ? err.fields : { form: err.message });
      focusFirstError();
    } finally {
      setBusy(false);
    }
  }

  return (
    <ValidatedForm serverErrors={errs} className="srfq-form" onSubmit={submit} noValidate>
      <Alert>{errs.form}</Alert>
      <section className="srfq-card">
        <div className="srfq-section-head">
          <h2 className="srfq-card__title">{existing ? 'Update your quotation' : 'Your quotation'}</h2>
          <p className="srfq-card__sub">Price every item, per unit, before GST.</p>
        </div>
        <div className="srfq-items">
          {items.map((i, idx) => {
            const lineGoods = (Number(rows[idx].unit_price) || 0) * i.quantity;
            return (
              <div key={i.id} className="srfq-item-card">
                <div className="srfq-item-card__head">
                  <div>
                    <strong className="srfq-item-card__name">{i.item_name}</strong>
                    <span className="srfq-item-card__qty"> × {i.quantity}</span>
                    {i.specifications && <div className="srfq-item-card__specs">{i.specifications}</div>}
                  </div>
                  <div className="srfq-line-total">
                    <span className="srfq-line-total__label">Total for {i.quantity} {i.quantity === 1 ? 'unit' : 'units'}</span>
                    <span className="srfq-line-total__value num">{inr(lineGoods)}</span>
                  </div>
                </div>
                <div className="srfq-grid">
                  <TextField rule="unit_price" field={`items.${idx}.unit_price`} label="Unit price (₹)" inputMode="decimal" value={rows[idx].unit_price} onChange={(e) => setRow(idx, 'unit_price', e.target.value)} />
                  <TextField rule="gst_rate" field={`items.${idx}.gst_rate`} label="GST rate (%)" inputMode="decimal" value={rows[idx].gst_rate} onChange={(e) => setRow(idx, 'gst_rate', e.target.value)} />
                  <SelectField label="Catalog product" value={rows[idx].product_id} onChange={(e) => setRow(idx, 'product_id', e.target.value)}>
                    <option value="">Quote by description</option>
                    {catalog?.products.filter(p => p.status === 'approved' && p.category_id === i.category_id).map((p) =>
                      <option key={p.id} value={p.id}>{p.name}{p.model_number ? ` · ${p.model_number}` : ''}</option>)}
                  </SelectField>
                  {selectedProduct(rows[idx]) ? <p>Dispatch in {selectedProduct(rows[idx]).lead_time_days ?? '—'} days · Warranty {selectedProduct(rows[idx]).warranty_months ?? '—'} months</p> : <>
                    <SelectField label="Dispatch time (days)" field={`items.${idx}.dispatch_days`} value={rows[idx].dispatch_days} onChange={(e) => setRow(idx, 'dispatch_days', e.target.value)}>
                      <option value="">Choose</option>
                      {Array.from({ length: 13 }, (_, i) => i + 3).map((day) => <option key={day} value={day}>{day} days</option>)}
                    </SelectField>
                    <TextField rule="optionalMonths" field={`items.${idx}.warranty_months`} label="Item warranty (months)" inputMode="numeric" value={rows[idx].warranty_months} onChange={(e) => setRow(idx, 'warranty_months', e.target.value)} />
                  </>}
                  <div className="srfq-span-2">
                    <TextField rule="brand_model" field={`items.${idx}.brand_model`} label="Brand and model" optional value={rows[idx].brand_model} onChange={(e) => setRow(idx, 'brand_model', e.target.value)} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {errs.items && <span className="field__error">{errs.items}</span>}
      </section>
      <section className="srfq-card">
        <div className="srfq-section-head">
          <h2 className="srfq-card__title">Charges and terms</h2>
        </div>
        <div className="srfq-grid">
          <TextField rule="quoteCharge" field="freight_charge" label="Freight (₹, GST included)" inputMode="decimal" value={f.freight_charge} onChange={set('freight_charge')} error={errs.freight_charge} />
          <TextField rule="quoteCharge" field="installation_charge" label="Installation (₹, GST included)" inputMode="decimal" value={f.installation_charge} onChange={set('installation_charge')} error={errs.installation_charge} />
          <TextField rule="quoteCharge" field="service_charge" label="Service (₹, GST included)" inputMode="decimal" value={f.service_charge} onChange={set('service_charge')} error={errs.service_charge} />
          <TextField rule="delivery_days" field="delivery_days" label="Estimated delivery time including transit (days)" inputMode="numeric" value={f.delivery_days} onChange={set('delivery_days')} error={errs.delivery_days} />
          {longest > 0 && <p>Order dispatch within {longest} days after the 24-hour hold.</p>}
          <TextField rule="valid_until" field="valid_until" label="Quotation valid until" type="date" value={f.valid_until} onChange={set('valid_until')} error={errs.valid_until} />
          <div className="srfq-span-2">
            <TextField rule="payment_terms" field="payment_terms" label="Payment terms" optional value={f.payment_terms} onChange={set('payment_terms')} />
          </div>
          <div className="srfq-span-2">
            <AreaField rule="service_terms" field="service_terms" label="Service terms" optional value={f.service_terms} onChange={set('service_terms')} />
          </div>
          <div className="srfq-span-2">
            <AreaField rule="notes" field="notes" label="Notes for the hospital" optional hint="Please do not share phone numbers, emails or links. Contact details are shared after the order." value={f.notes} onChange={set('notes')} />
          </div>
        </div>
        <div className="srfq-totals num">
          <div className="srfq-totals__row"><span>Goods</span><span>{inr(goods)}</span></div>
          <div className="srfq-totals__row"><span>GST on goods</span><span>{inr(gst)}</span></div>
          <div className="srfq-totals__row"><span>Charges</span><span>{inr(extras)}</span></div>
          <div className="srfq-totals__row srfq-totals__row--grand"><span>Total</span><span>{inr(goods + gst + extras)}</span></div>
        </div>
        <div className="srfq-form-actions">
          <Link to="/supplier/rfqs" className="srfq-btn-outline">Cancel</Link>
          {canDecline && (
            <button type="button" className="btn btn--quiet srfq-btn-quiet" onClick={onDecline}>Not for us</button>
          )}
          <button type="submit" className="btn srfq-btn-primary" disabled={busy}>
            {busy ? 'Sending…' : existing ? 'Update quotation' : 'Send quotation'}
          </button>
        </div>
      </section>
    </ValidatedForm>
  );
}

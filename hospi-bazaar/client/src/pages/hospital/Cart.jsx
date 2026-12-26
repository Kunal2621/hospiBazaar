import '../../styles/hospital-cart.css';
import VerifiedSupplierBadge from '../../components/VerifiedSupplierBadge.jsx';
import { validate } from '../../validation.js';
import { useOutcome } from '../../components/errors/useOutcome.jsx';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { ValidatedForm } from '../../components/ValidatedForm.jsx';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ImageOff, Trash2 } from 'lucide-react';
import { api, ApiError } from '../../api.js';
import { dateTimeText, inr, useLoad } from '../../lib.js';
import { Alert, CheckField, Loading, TextField, focusFirstError, useToast } from '../../components/ui.jsx';
import { Empty, PageHead } from '../../components/common.jsx';

const BLANK = { delivery_address: '', delivery_city: '', delivery_state: '', delivery_pincode: '', installation_required: false };

export default function Cart() {
  const { data, error, failure, reload } = useLoad('/cart');
  const [params, setParams] = useSearchParams();
  const transportId = params.get('transport');
  const transport = useLoad(/^\d+$/.test(transportId || '') ? `/transport/${transportId}` : null);
  const toast = useToast();
  const navigate = useNavigate();
  const [f, setF] = useState(BLANK);
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState(null);
  const outcome = useOutcome(null, '/hospital/orders');
  const [quantities, setQuantities] = useState({});
  const [gate, setGate] = useState(false);
  const [selected, setSelected] = useState(null);

  if (failure && !data) return <ReadError failure={failure} reload={reload} />;
  if (!data) return <Loading />;
  const supplierNames = new Map(data.items.map((item) => [String(item.supplier_id), item.supplier_name]));
  const thread = transport.data?.thread;
  const quote = transport.data?.quote;
  const supplierId = selected && supplierNames.has(selected) ? selected
    : supplierNames.has(String(thread?.supplier_id)) ? String(thread.supplier_id) : supplierNames.keys().next().value;
  const items = data.items.filter((item) => String(item.supplier_id) === supplierId);
  const itemQuantities = new Map();
  for (const item of items) {
    const productId = String(item.product_id);
    itemQuantities.set(productId, (itemQuantities.get(productId) || 0) + Number(item.quantity));
  }
  const matchesQuote = Boolean(quote?.accepted_at) && String(thread.supplier_id) === supplierId
    && thread.items.length === itemQuantities.size
    && thread.items.every((item) => itemQuantities.get(String(item.product_id)) === Number(item.quantity));
  const defaultTransport = data.default_freight_by_supplier?.[supplierId];
  const normalize = (value) => String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  const addressMatches = (address) => ['address', 'city', 'state', 'pincode'].every((part) =>
    normalize(address?.[part]) === normalize(f[`delivery_${part}`]));
  const matchingOffer = data.transport_offers?.find((offer) => String(offer.supplier_id) === supplierId && addressMatches(offer.destination));
  const selectedOffer = matchesQuote && addressMatches(thread.destination)
    ? { id: quote.id, amount: Number(quote.amount_paise) / 100 } : matchingOffer;
  const hasTransport = Boolean(selectedOffer || defaultTransport);
  const freight = selectedOffer?.amount ?? defaultTransport?.amount ?? 0;
  const subtotal = items.reduce((sum, item) => sum + Number(item.line_subtotal), 0);
  const gst = items.reduce((sum, item) => sum + Number(item.line_gst), 0);
  const total = Math.round((subtotal + gst + freight) * 100) / 100;
  const overCap = total > data.online_order_cap;
  const dispatchDays = Math.max(0, ...items.map((item) => Number(item.lead_time_days || 0)));

  function applyQuoteAddress() {
    const { address, city, state, pincode } = thread.destination;
    setF({ ...f, delivery_address: address, delivery_city: city, delivery_state: state, delivery_pincode: pincode });
  }

  async function setQty(line, quantity) {
    const key = line.id;
    setQuantities(old => ({ ...old, [key]: 'Updating quantity…' }));
    try {
      await api(`/cart/items/${key}`, { method: 'PATCH', body: { quantity } });
      const fresh = await reload();
      setQuantities(old => ({ ...old, [key]: fresh ? '' : 'Check your cart before continuing.' }));
    } catch (e) {
      setQuantities(old => ({ ...old, [key]: e.message }));
    }
  }
  async function remove(line) { try { await api(`/cart/items/${line.id}`, { method: 'DELETE' }); await reload(); } catch (error) { toast(error.message, 'bad'); } }

  async function checkout(e) {
    e.preventDefault();
    if (outcome.held || !hasTransport) return;
    const invalid = items.find(i => quantities[i.id]);
    if (invalid) { document.getElementById('qty-' + invalid.id)?.focus(); return; }
    setErrs({}); setGate(false); setBusy(true);
    try {
      const r = await api('/cart/checkout', { method: 'POST', body: {
        ...f, supplier_id: supplierId, transport_quote_id: selectedOffer?.id, expected_total: total,
        expected_dispatch_days: dispatchDays >= 3 && dispatchDays <= 15 ? dispatchDays : undefined,
      } });
      if (r.manual) { setManual(r); await reload(); return; }
      toast('Order placed');
      navigate(`/hospital/orders/${r.orders[0].id}`);
    } catch (err) {
      if (outcome.uncertain(err)) return;
      if (err instanceof ApiError && err.details?.code === 'HOSPITAL_NOT_VERIFIED') setGate(true);
      else if (err instanceof ApiError && ['CART_PRICE_CHANGED', 'CART_DISPATCH_CHANGED'].includes(err.details?.code)) {
        await reload();
        setErrs({ form: err.message });
      }
      else setErrs(err instanceof ApiError && Object.keys(err.fields).length ? err.fields : { form: err.message });
      focusFirstError();
    } finally { setBusy(false); }
  }

  if (manual) {
    return (
      <div className="hc-cart">
        <PageHead title="We have your request" />
        <div className="hc-cart__card hc-cart__manual">
          <Alert kind="info">{manual.message}</Alert>
          <p className="hc-cart__manual-copy">Our team will contact you to arrange the order and payment. You can follow updates under Orders once it is created.</p>
          <div className="hc-cart__manual-actions">
            <button type="button" className="btn btn--quiet" onClick={() => { setManual(null); setParams({}); }}>Back to cart</button>
            <Link className="btn" to="/marketplace">Keep browsing</Link>
          </div>
        </div>
      </div>
    );
  }

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  if (data.items.length === 0) {
    return (
      <div className="hc-cart">
        <h1 className="sr-only">Cart</h1>
        <div className="hc-cart__card hc-cart__empty">
          <Empty title="Your cart is empty" action={<Link className="btn btn--small" to="/marketplace">Browse products</Link>}>Add products from the marketplace, or negotiate a price first.</Empty>
        </div>
      </div>
    );
  }

  return (
    <div className="hc-cart">
      {failure && <ReadError compact failure={failure} reload={reload} />}
      <h1 className="sr-only">Cart</h1>
      <div className="hc-cart__alerts">
        {gate && <Alert kind="warn">Your hospital needs to be verified before the first order. <Link to="/hospital">Request verification</Link>. You can keep this cart.</Alert>}
        {data.items.some((i) => i.price_reverted) && <Alert kind="warn">The price hold on a negotiated item ended, so it is back at the listed price.</Alert>}
        {data.items.some((i) => i.price_changed) && <Alert kind="warn">A product price changed since you added it. Review the updated total before placing your order.</Alert>}
        {overCap && <Alert kind="warn">{data.cap_message} This supplier’s total is above {inr(data.online_order_cap)}.</Alert>}
      </div>

      <div className="hospital-cart-layout">
      <section className="hc-cart__card hospital-cart-items" aria-labelledby="cart-items-heading">
        <div className="hc-cart__card-head hc-cart__items-head">
          <div className="hc-cart__card-title-group">
            <h2 id="cart-items-heading" className="hc-cart__card-title">Procurement Cart</h2>
            <span className="hc-cart__count">{items.length} {items.length === 1 ? 'item' : 'items'}</span>
          </div>
          <div className="hc-cart__tools">
            <label>Supplier for this order <select className="input" value={supplierId} onChange={(event) => setSelected(event.target.value)}>
              {[...supplierNames].map(([id, name]) => <option value={id} key={id}>{name}</option>)}
            </select></label>
            <Link className="hc-cart__browse-link" to="/hospital/favorites">Add from Favorites</Link>
          </div>
        </div>
        <div className="hc-cart__table-wrap" role="region" aria-label="Cart items" tabIndex={0}>
          <table role="table" className="hc-cart__table">
            <thead>
              <tr>
                <th scope="col" className="hc-cart__th hc-cart__th--item">Item &amp; Supplier</th>
                <th scope="col" className="hc-cart__th">Unit Price</th>
                <th scope="col" className="hc-cart__th">Qty / MOQ</th>
                <th scope="col" className="hc-cart__th hc-cart__th--right">Goods</th>
                <th scope="col" className="hc-cart__th hc-cart__th--right hc-cart__th--action">Action</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {items.map((i) => {
                const hasIssue = !i.available || i.out_of_stock;
                return (
                  <tr role="row" key={i.id} className={`hc-cart__row${hasIssue ? ' hc-cart__row--issue' : ''}`}>
                    <td role="cell" className="hc-cart__td hc-cart__td--item">
                      <div className="hc-cart__item">
                        <div className="hc-cart__thumb">
                          {i.image_url ? <img src={i.image_url} alt="" /> : <ImageOff size={20} aria-hidden />}
                        </div>
                        <div className="hc-cart__item-meta">
                          <Link to={`/products/${i.slug}`} className="hc-cart__item-title">{i.name}</Link>
                          <span className="hc-cart__supplier">
                            <span>{i.supplier_name}</span>
                            {Boolean(i.supplier_verified) && <VerifiedSupplierBadge />}
                          </span>
                          {i.negotiation_id && (
                            <span className="hc-cart__badge hc-cart__badge--ok">
                              Negotiated price{i.price_locked_until ? `, held until ${dateTimeText(i.price_locked_until)}` : ''}
                            </span>
                          )}
                          {!i.available && <span className="field__error hc-cart__item-error">No longer available. Remove it to continue.</span>}
                          {i.available && i.out_of_stock && <span className="field__error hc-cart__item-error">Out of stock. Remove it to continue.</span>}
                        </div>
                      </div>
                    </td>
                    <td role="cell" className="hc-cart__td hc-cart__td--price num">
                      <span className="hc-cart__phone-label">Unit price</span>
                      <div className="hc-cart__price">{inr(i.unit_price)}</div>
                      <div className="hc-cart__gst">+{i.gst_rate}% GST</div>
                    </td>
                    <td role="cell" className="hc-cart__td hc-cart__td--qty">
                      <span className="hc-cart__phone-label">Quantity</span>
                      {i.negotiation_id ? (
                        <span className="hc-cart__qty-fixed">Quantity {i.quantity}, fixed</span>
                      ) : (
                        <div className="hc-cart__qty-wrap">
                          <input
                            className="input hc-cart__qty-input"
                            inputMode="numeric"
                            defaultValue={i.quantity}
                            key={i.quantity}
                            id={`qty-${i.id}`}
                            aria-label={`Quantity for ${i.name}`}
                            aria-describedby={`qty-error-${i.id}`}
                            aria-invalid={!!quantities[i.id]}
                            readOnly={quantities[i.id] === 'Updating quantity…'}
                            onChange={e => {
                              const value = e.target.value;
                              if (quantities[i.id]) setQuantities(old => ({ ...old, [i.id]: validate('quantity', value, { minimum: i.min_order_qty }) }));
                            }}
                            onBlur={e => {
                              const value = e.target.value;
                              const problem = validate('quantity', value, { minimum: i.min_order_qty });
                              if (problem || Number(value) === Number(i.quantity)) setQuantities(old => ({ ...old, [i.id]: problem }));
                              else setQty(i, Number(value));
                            }}
                          />
                          {Boolean(i.min_order_qty) && <span className="hc-cart__moq">MOQ {i.min_order_qty}</span>}
                          <span className="field__error hc-cart__qty-error" role="status" id={`qty-error-${i.id}`}>{quantities[i.id]}</span>
                        </div>
                      )}
                    </td>
                    <td role="cell" className="hc-cart__td hc-cart__td--right hc-cart__td--total num">
                      <span className="hc-cart__phone-label">Goods</span>
                      <strong className="hc-cart__line-total">{inr(i.line_subtotal)}</strong>
                    </td>
                    <td role="cell" className="hc-cart__td hc-cart__td--right hc-cart__td--action">
                      <button type="button" className="text-button small hc-cart__remove" onClick={() => remove(i)}>
                        <Trash2 size={14} aria-hidden />
                        <span>Remove</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <ValidatedForm serverErrors={errs} className="hc-cart__checkout-grid" onSubmit={checkout}>
        <section className="hc-cart__card hc-cart__delivery" aria-labelledby="cart-delivery-heading">
          <div className="hc-cart__card-head">
            <h2 id="cart-delivery-heading" className="hc-cart__card-title">Delivery Address</h2>
          </div>
          <div className="hc-cart__card-body">
            <Alert>{errs.form}</Alert>
            {outcome.notice}
            {matchesQuote && !addressMatches(thread.destination) && <button type="button" className="btn btn--quiet" onClick={applyQuoteAddress}>Use address from transport quote</button>}
            <div className="hc-cart__form-grid">
              <div className="hc-cart__field-full">
                <TextField rule="delivery_address" field="delivery_address" label="Address" value={f.delivery_address} onChange={set('delivery_address')} error={errs.delivery_address} autoComplete="street-address" />
              </div>
              <TextField rule="delivery_city" field="delivery_city" label="City" value={f.delivery_city} onChange={set('delivery_city')} error={errs.delivery_city} />
              <TextField rule="delivery_state" field="delivery_state" label="State" value={f.delivery_state} onChange={set('delivery_state')} error={errs.delivery_state} hint="Decides whether CGST and SGST or IGST applies" />
              <TextField rule="delivery_pincode" field="delivery_pincode" label="Pincode" inputMode="numeric" value={f.delivery_pincode} onChange={set('delivery_pincode')} error={errs.delivery_pincode} />
            </div>
            <div className="hc-cart__install">
              <CheckField checked={f.installation_required} onChange={(e) => setF({ ...f, installation_required: e.target.checked })}>Installation needed</CheckField>
            </div>
          </div>
        </section>

        <aside className="hc-cart__card hc-cart__summary" aria-labelledby="cart-summary-heading">
          <div className="hc-cart__card-head">
            <h2 id="cart-summary-heading" className="hc-cart__card-title">Order Summary</h2>
          </div>
          <div className="hc-cart__card-body hc-cart__summary-body">
            <div className="hc-cart__totals num">
              <div className="hc-cart__total-row">
                <span>Goods</span>
                <span>{inr(subtotal)}</span>
              </div>
              <div className="hc-cart__total-row">
                <span>GST</span>
                <span>{inr(gst)}</span>
              </div>
              <div className="hc-cart__total-row">
                <span>Transport</span>
                <span>{hasTransport ? inr(freight) : 'Awaiting quote'}</span>
              </div>
              <div className="hc-cart__total-row hc-cart__total-row--grand">
                <span>{hasTransport ? 'Total' : 'Total before transport'}</span>
                <span>{inr(total)}</span>
              </div>
            </div>
            {dispatchDays > 0 && <p>Dispatch within {dispatchDays} days after the 24-hour cancellation window ends.</p>}
            <div className="hc-cart__summary-note">
              <Link to="/hospital/transport/new" state={{ items }}>Discuss transport</Link>
              {' · '}<Link to="/hospital/transport">View transport conversations</Link>
            </div>
            <button type="submit" className="btn hc-cart__submit" disabled={busy || outcome.held || !hasTransport}>
              {overCap ? 'Send request to our team' : 'Place order'}
            </button>
          </div>
        </aside>
      </ValidatedForm>
      </div>
    </div>
  );
}

import VerifiedSupplierBadge from '../../components/VerifiedSupplierBadge.jsx';
import { validate } from '../../validation.js';
import { useOutcome } from '../../components/errors/useOutcome.jsx';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { ValidatedForm } from '../../components/ValidatedForm.jsx';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ImageOff, Trash2 } from 'lucide-react';
import { api, ApiError } from '../../api.js';
import { dateTimeText, inr, useLoad } from '../../lib.js';
import { Alert, CheckField, Loading, TextField, focusFirstError, useToast } from '../../components/ui.jsx';
import { Empty, PageHead } from '../../components/common.jsx';

const BLANK = { delivery_address: '', delivery_city: '', delivery_state: '', delivery_pincode: '', installation_required: false };

export default function Cart() {
  const { data, error, failure, reload } = useLoad('/cart');
  const toast = useToast();
  const navigate = useNavigate();
  const [f, setF] = useState(BLANK);
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState(null);
  const outcome = useOutcome(null, '/hospital/orders');
  const [quantities, setQuantities] = useState({});
  const [gate, setGate] = useState(false);

  if (failure && !data) return <ReadError failure={failure} reload={reload} />;
  if (!data) return <Loading />;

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
    if (outcome.held) return;
    const invalid = data.items.find(i => quantities[i.id]);
    if (invalid) { document.getElementById('qty-' + invalid.id)?.focus(); return; }
    setErrs({}); setGate(false); setBusy(true);
    try {
      const r = await api('/cart/checkout', { method: 'POST', body: { ...f, expected_total: data.total } });
      if (r.manual) { setManual(r); await reload(); return; }
      toast(r.orders.length > 1 ? `${r.orders.length} orders placed, one for each supplier` : 'Order placed');
      navigate(r.orders.length === 1 ? `/hospital/orders/${r.orders[0].id}` : '/hospital/orders');
    } catch (err) {
      if (outcome.uncertain(err)) return;
      if (err instanceof ApiError && err.details?.code === 'HOSPITAL_NOT_VERIFIED') setGate(true);
      else if (err instanceof ApiError && err.details?.code === 'CART_PRICE_CHANGED') {
        await reload();
        setErrs({ form: err.message });
      }
      else setErrs(err instanceof ApiError && Object.keys(err.fields).length ? err.fields : { form: err.message });
      focusFirstError();
    } finally { setBusy(false); }
  }

  if (manual) {
    return (
      <>
        <PageHead title="We have your request" />
        <Alert kind="info">{manual.message}</Alert>
        <p>Our team will contact you to arrange the order and payment. You can follow updates under Orders once it is created.</p>
        <div><Link className="btn" to="/marketplace">Keep browsing</Link></div>
      </>
    );
  }

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  if (data.items.length === 0) {
    return (
      <>
        <PageHead title="Cart" />
        <Empty title="Your cart is empty" action={<Link className="btn btn--small" to="/marketplace">Browse products</Link>}>Add products from the marketplace, or negotiate a price first.</Empty>
      </>
    );
  }

  return (
    <>
      {failure && <ReadError compact failure={failure} reload={reload} />}
      <PageHead title="Cart" sub="Orders are split by supplier. Each supplier confirms its own order." />
      {data.items.some((i) => i.price_reverted) && <Alert kind="warn">The price hold on a negotiated item ended, so it is back at the listed price.</Alert>}
      {data.items.some((i) => i.price_changed) && <Alert kind="warn">A product price changed since you added it. Review the updated total before placing your order.</Alert>}
      <div className="rowlist">
        {data.items.map((i) => (
          <div key={i.id} className="cart-line">
            <div className="cart-line__img">{i.image_url ? <img src={i.image_url} alt="" /> : <ImageOff size={20} aria-hidden />}</div>
            <div className="stack" style={{ gap: '0.15rem' }}>
              <Link to={`/products/${i.slug}`} className="rowlist__title">{i.name}</Link>
              <span className="muted small">{i.supplier_name} {Boolean(i.supplier_verified) && <VerifiedSupplierBadge />} · {inr(i.unit_price)} + {i.gst_rate}% GST</span>
              {i.negotiation_id && <span className="badge badge--ok" style={{ justifySelf: 'start' }}>Negotiated price{i.price_locked_until ? `, held until ${dateTimeText(i.price_locked_until)}` : ''}</span>}
              {!i.available && <span className="field__error">No longer available. Remove it to continue.</span>}
              {i.available && i.out_of_stock && <span className="field__error">Out of stock. Remove it to continue.</span>}
            </div>
            <div className="stack" style={{ justifyItems: 'end', gap: '0.4rem' }}>
              <div className="qty">
                {i.negotiation_id ? <span className="muted small">Quantity {i.quantity}, fixed</span> : (
                  <div>
                    <input className="input" inputMode="numeric" defaultValue={i.quantity} key={i.quantity}
                      id={`qty-${i.id}`} aria-label={`Quantity for ${i.name}`}
                      aria-describedby={`qty-error-${i.id}`} aria-invalid={!!quantities[i.id]}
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
                      }} />
                    <span className="field__error" role="status" id={`qty-error-${i.id}`}>{quantities[i.id]}</span>
                  </div>
                )}
              </div>
              <strong className="num">{inr(i.line_subtotal)}</strong>
              <button className="text-button small" onClick={() => remove(i)}><Trash2 size={14} aria-hidden style={{ display: 'inline', verticalAlign: '-2px' }} /> Remove</button>
            </div>
          </div>
        ))}
      </div>
      <div className="totals num">
        <div className="totals__row"><span>Goods</span><span>{inr(data.subtotal)}</span></div>
        <div className="totals__row"><span>GST</span><span>{inr(data.gst_total)}</span></div>
        <div className="totals__row totals__row--grand"><span>Total</span><span>{inr(data.total)}</span></div>
      </div>

      {data.over_cap && <Alert kind="warn">{data.cap_message} Your total is above {inr(data.online_order_cap)}, so our team will arrange this order with you after you send the request.</Alert>}
      {gate && <Alert kind="warn">Your hospital needs to be verified before the first order. <Link to="/hospital">Request verification</Link>. You can keep this cart.</Alert>}

      <ValidatedForm serverErrors={errs} className="panel" onSubmit={checkout}>
        <h2 style={{ fontSize: '1.2rem' }}>Delivery</h2>
        <Alert>{errs.form}</Alert>
        {outcome.notice}
        <div className="form-grid">
          <div style={{ gridColumn: '1 / -1' }}><TextField rule="delivery_address" field="delivery_address" label="Address" value={f.delivery_address} onChange={set('delivery_address')} error={errs.delivery_address} autoComplete="street-address" /></div>
          <TextField rule="delivery_city" field="delivery_city" label="City" value={f.delivery_city} onChange={set('delivery_city')} error={errs.delivery_city} />
          <TextField rule="delivery_state" field="delivery_state" label="State" value={f.delivery_state} onChange={set('delivery_state')} error={errs.delivery_state} hint="Decides whether CGST and SGST or IGST applies" />
          <TextField rule="delivery_pincode" field="delivery_pincode" label="Pincode" inputMode="numeric" value={f.delivery_pincode} onChange={set('delivery_pincode')} error={errs.delivery_pincode} />
        </div>
        <CheckField checked={f.installation_required} onChange={(e) => setF({ ...f, installation_required: e.target.checked })}>Installation needed. The supplier is paid only after you confirm it.</CheckField>
        <div><button className="btn" disabled={busy || outcome.held}>{data.over_cap ? 'Send request to our team' : 'Place order'}</button></div>
      </ValidatedForm>
    </>
  );
}

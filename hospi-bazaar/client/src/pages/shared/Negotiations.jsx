import { useTableSort, SortHeader, PageSortNote, numericCell } from "../../components/TableSort.jsx";
import '../../styles/shared-negotiations.css';
import VerifiedSupplierBadge from '../../components/VerifiedSupplierBadge.jsx';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { ValidatedForm } from '../../components/ValidatedForm.jsx';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../../api.js';
import { dateText, dateTimeText, inr, useLoad, usePageClamp } from '../../lib.js';
import { withPageParams } from '../../query.js';
import { Alert, AreaField, Loading, TextField, useToast } from '../../components/ui.jsx';
import { Empty, PageHead, Pagination, StateBadge } from '../../components/common.jsx';

export function NegotiationsList({ base, party }) {
  const [page, setPage] = useState(1);
  const { data, error, failure, reload, isPlaceholderData, isFetching } = useLoad(
    withPageParams('/negotiations', { page, limit: 20 }),
    { keepPrevious: true }
  );
  usePageClamp(data, page, setPage, isPlaceholderData);
  const sort = useTableSort({ product: n => n.product_name, supplier: n => n.counterparty, listed: n => numericCell(n.listed_price), offer: n => numericCell(n.latest_offer || null), status: n => n.status }, { enabled: party === 'hospital', busy: isPlaceholderData });
  return (
    <div className="neg-page">
      <h1 className="sr-only">Negotiations</h1>
      <ReadError compact failure={failure} reload={reload} />
      {!data && !error && <Loading />}
      {data && data.negotiations.length === 0 && (
        <Empty title="No negotiations yet">
          {party === 'hospital'
            ? 'Open a product above ₹5,000 and choose Make an offer.'
            : 'Offers appear here when a hospital negotiates a product price.'}
        </Empty>
      )}
      {data && data.negotiations.length > 0 && (
        <section className="neg-card">
          <div className="neg-card__header">
            <h2 className="neg-card__title">
              {party === 'hospital' ? 'Active Price Negotiations' : 'Hospital Negotiations'}
            </h2>
            <Link to={base} className="neg-btn-outline">Back</Link>
          </div>
          {party === 'hospital' && <PageSortNote />}
          <div className="neg-table-wrap table-wrap" {...(sort.enabled ? { tabIndex: 0, role: "region", "aria-label": "Negotiations table" } : {})}>
            <table className={"neg-table" + (party === "hospital" ? " table hospital-data-table" : "")}>
              <thead>
                <tr>
                  <SortHeader sort={sort} column="product" className="neg-th neg-th--pad-left">Product</SortHeader>
                  <SortHeader sort={sort} column="supplier" className="neg-th">{party === 'hospital' ? 'Supplier' : 'Hospital'}</SortHeader>
                  <SortHeader sort={sort} column="listed" className="neg-th">Listed Price</SortHeader>
                  <SortHeader sort={sort} column="offer" className="neg-th">Latest Offer</SortHeader>
                  <SortHeader sort={sort} column="status" className="neg-th">Status</SortHeader>
                  <th scope="col" className="neg-th neg-th--right">Action</th>
                </tr>
              </thead>
              <tbody>
                {sort.rows(data.negotiations).map((n) => (
                  <tr key={n.id} className="neg-tr">
                    <td className="neg-td neg-td--pad-left">
                      <div className="neg-product-name">{n.product_name}</div>
                      <div className="neg-cell-meta">#{n.id} · {n.quantity} units</div>
                    </td>
                    <td className="neg-td">
                      <span className="neg-counterparty">
                        <span>{n.counterparty}</span>
                        {party === 'hospital' && Boolean(n.supplier_verified) && <VerifiedSupplierBadge />}
                      </span>
                    </td>
                    <td className="neg-td neg-num">
                      <span>{inr(n.listed_price)}</span>
                      <span className="neg-unit"> / unit</span>
                    </td>
                    <td className="neg-td neg-num">
                      {n.latest_offer ? (
                        <span className="neg-offer-value">{inr(n.latest_offer)}</span>
                      ) : (
                        <span className="neg-muted">—</span>
                      )}
                    </td>
                    <td className="neg-td">
                      <div className="neg-status-stack">
                        <div className="neg-status-pills">
                          <StateBadge status={n.status} />
                          {n.awaiting_me && <span className="badge badge--wait neg-turn-badge">Your turn</span>}
                        </div>
                        {n.status === 'agreed' && (
                          <span className="muted small neg-agreed-note">{inr(n.agreed_price)} per unit</span>
                        )}
                      </div>
                    </td>
                    <td className="neg-td neg-td--right">
                      <Link to={`${base}/negotiations/${n.id}`} className="neg-action-link">
                        {n.awaiting_me ? 'Respond' : 'Open Thread'}
                      </Link>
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
            onPage={setPage}
          />
        </section>
      )}
    </div>
  );
}

export function NegotiationDetail({ base }) {
  const { id } = useParams();
  const { data, error, failure, reload } = useLoad(`/negotiations/${id}`);
  const navigate = useNavigate();
  const toast = useToast();
  const [offer, setOffer] = useState('');
  const [note, setNote] = useState('');
  const [fieldErr, setFieldErr] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  if (failure && !data) return <ReadError failure={failure} reload={reload} detail />;
  if (!data) return <Loading />;
  const n = data.negotiation;
  const open = n.status === 'open';
  const latestOfferMsg = [...(data.messages || [])].reverse().find((m) => m.offer_amount !== null && m.offer_amount !== undefined);
  const latestOfferTotal = latestOfferMsg ? Number(latestOfferMsg.offer_amount) * Number(n.quantity) : NaN;

  async function post(body, message) {
    setBusy(true); setProblem(''); setFieldErr('');
    try { await api(`/negotiations/${id}/messages`, { method: 'POST', body }); if (message) toast(message); setOffer(''); setNote(''); await reload(); }
    catch (e) { if (e instanceof ApiError && e.fields.offer_amount) setFieldErr(e.fields.offer_amount); else setProblem(e.message); } finally { setBusy(false); }
  }
  async function toCart() {
    setBusy(true); setProblem('');
    try { await api('/cart/items/negotiated', { method: 'POST', body: { negotiation_id: Number(id) } }); toast('Added to your cart at the agreed price'); navigate(`${base}/cart`); }
    catch (e) { setProblem(e.message); } finally { setBusy(false); }
  }
  async function close() {
    setBusy(true);
    try { await api(`/negotiations/${id}/close`, { method: 'POST' }); toast('Negotiation closed'); await reload(); } catch (e) { setProblem(e.message); } finally { setBusy(false); }
  }

  return (
    <div className="neg-page neg-page--detail">
      {failure && <ReadError compact failure={failure} reload={reload} detail />}
      <PageHead
        title={n.product.name}
        sub={
          <>
            {n.side === 'buyer' ? n.product.company_name : n.product.hospital_name}{' '}
            {n.side === 'buyer' && Boolean(n.product.supplier_verified) && <VerifiedSupplierBadge />}
            {' '}· {n.quantity} units · listed {inr(n.listed_price)} per unit
          </>
        }
      >
        <StateBadge status={n.status} />
      </PageHead>

      <div className={base === '/admin' ? 'neg-detail-stack' : 'neg-detail-stack hospital-negotiation-layout'}>
        <Alert>{problem}</Alert>
        {open && (
          <Alert kind="info">
            The quantity is fixed at {n.quantity}. This negotiation closes automatically on {dateText(n.expires_at)} if nobody replies.
          </Alert>
        )}
        {n.status === 'agreed' && (
          <Alert kind="info">
            Agreed at {inr(n.agreed_price)} per unit.{' '}
            {n.side === 'buyer'
              ? (n.ordered
                  ? 'This price has been ordered.'
                  : n.in_cart
                    ? 'It is in your cart.'
                    : n.can_add_to_cart
                      ? `Add it to your cart within ${n.lock_hours} hours (by ${dateTimeText(n.lock_expires_at)}) to keep the price.`
                      : 'The price hold has ended.')
              : 'The hospital has a limited time to order at this price.'}
          </Alert>
        )}
        {n.status === 'closed_no_deal' && (
          <Alert kind="warn">
            This negotiation ended without a deal{n.close_reason === 'expired' ? ' because nobody replied in time' : ''}.
          </Alert>
        )}

        <section className="neg-card neg-detail-card">
          <div className="neg-detail-card__header">
            <div className="neg-detail-card__heading">
              <h2 className="neg-card__title">
                #{id} · {n.side === 'buyer' ? n.product.company_name : n.product.hospital_name}
              </h2>
              <p className="neg-detail-card__sub">
                {n.quantity} × {n.product.name} ({inr(n.listed_price)} each)
              </p>
            </div>
            <Link to={`${base}/negotiations`} className="neg-btn-outline">Back to negotiations</Link>
          </div>

          {latestOfferMsg && (
            <div className="neg-summary-box">
              <p className="neg-summary-box__title">
                {latestOfferMsg.sender === n.side
                  ? 'Your latest offer'
                  : latestOfferMsg.sender === 'buyer'
                    ? 'Hospital offer'
                    : 'Supplier offer'}
                : {inr(latestOfferMsg.offer_amount)}/unit
                {Number.isFinite(latestOfferTotal) ? ` (${inr(latestOfferTotal)} total)` : ''}
              </p>
              {latestOfferMsg.note && <p className="neg-summary-box__note">{latestOfferMsg.note}</p>}
              <p className="neg-summary-box__meta">{dateTimeText(latestOfferMsg.sent_at)}</p>
            </div>
          )}

          <section className="panel chat neg-chat" aria-label="Conversation">
            {data.messages.map((m) => (
              <div
                key={m.id}
                className={`bubble neg-bubble${m.sender === n.side ? ' bubble--me neg-bubble--me' : ''}`}
              >
                {m.offer_amount !== null && (
                  <span className="bubble__offer neg-bubble__offer">
                    {inr(m.offer_amount)}{' '}
                    <span className="muted small neg-bubble__unit">per unit</span>
                  </span>
                )}
                {m.is_acceptance ? <span className="neg-bubble__accept">Accepted the offer</span> : null}
                {m.note && <span className="neg-bubble__note">{m.note}</span>}
                <span className="bubble__meta neg-bubble__meta">
                  {m.sender === n.side ? 'You' : m.sender === 'buyer' ? 'Hospital' : 'Supplier'} · {dateTimeText(m.sent_at)}
                </span>
              </div>
            ))}
          </section>

          {n.side === 'buyer' && n.in_cart && !n.ordered && <Link className="btn" to={`${base}/cart`}>View Cart</Link>}
          {n.can_add_to_cart && (
            <div className="neg-cart-bar">
              <button type="button" className="btn neg-btn-primary" onClick={toCart} disabled={busy}>
                Add to cart at {inr(n.agreed_price)}
              </button>
            </div>
          )}
        </section>

        {open && (
          <section className="panel neg-card neg-reply-card">
            <div className="neg-reply-card__header">
              <h2 className="neg-card__title">{base === '/supplier' ? 'Respond to Hospital' : 'Your reply'}</h2>
              {n.can_accept && (
                <button
                  type="button"
                  className="btn neg-btn-accept"
                  onClick={() => post({ accept: true }, 'Offer accepted')}
                  disabled={busy}
                >
                  Accept the latest offer
                </button>
              )}
            </div>
            <ValidatedForm
              className="stack neg-form"
              onSubmit={(e) => {
                e.preventDefault();
                return post({ offer_amount: offer || undefined, note: note || undefined }, 'Sent');
              }}
            >
              <TextField
                rule="counter"
                field="offer_amount"
                data-listed={n.listed_price}
                label="Counter offer per unit"
                optional
                inputMode="decimal"
                value={offer}
                onChange={(e) => setOffer(e.target.value)}
                error={fieldErr}
              />
              <AreaField
                rule="note"
                field="note"
                label="Message"
                optional
                hint="Please do not share phone numbers, emails or links. Contact details are shared after the order."
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <div className="row neg-form__footer">
                <button type="button" className="btn btn--quiet neg-btn-quiet" onClick={close} disabled={busy}>
                  Walk away
                </button>
                <button className="btn neg-btn-primary" disabled={busy || (!offer && !note)}>
                  Send
                </button>
              </div>
            </ValidatedForm>
          </section>
        )}
      </div>
    </div>
  );
}

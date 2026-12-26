import { useTableSort, SortHeader, PageSortNote, numericCell } from "../../components/TableSort.jsx";
import '../../styles/shared-orders.css';
import VerifiedSupplierBadge from '../../components/VerifiedSupplierBadge.jsx';
import { useCheckout } from './useCheckout.js';
import { useOutcome } from '../../components/errors/useOutcome.jsx';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { ValidatedForm } from '../../components/ValidatedForm.jsx';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { api, ApiError,openPdf } from '../../api.js';
import { dateText, dateTimeText, inr, label, useLoad, usePageClamp } from '../../lib.js';
import { withPageParams } from '../../query.js';
import { Alert, Dialog, Loading, SelectField, TextField, Timeline, useToast } from '../../components/ui.jsx';
import { Empty, Facts, FileField,FileLink, PageHead, Pagination, ReasonDialog, StateBadge } from '../../components/common.jsx';

const FILTERS = [['', 'All'], ['pending_supplier_confirmation', 'Waiting for supplier'], ['payment_pending', 'Payment due'], ['paid', 'Paid'], ['dispatched', 'Dispatched'], ['delivered', 'Delivered'], ['completed', 'Completed'], ['cancelled', 'Cancelled']];
const SORT_COLUMNS = [['id', 'Order ID'], ['supplier', 'Supplier'], ['amount', 'Amount'], ['status', 'Status']];

export function OrdersList({ base, party }) {
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState(params.get('status') || '');
  const [search, setSearch] = useState(params.get('q') || '');
  const [q, setQ] = useState(params.get('q') || '');
  const [page, setPage] = useState(1);
  const supplierId = party === 'admin' ? (params.get('supplier_id') || '') : '';
  const hospitalId = party === 'admin' ? (params.get('hospital_id') || '') : '';

  useEffect(() => {
    const t = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const { data, error, failure, reload, isPlaceholderData, isFetching } = useLoad(
    withPageParams('/orders', {
      page, limit: 20, status,
      ...(q && { q }),
      ...(supplierId && { supplier_id: supplierId }),
      ...(hospitalId && { hospital_id: hospitalId }),
    }),
    { keepPrevious: true }
  );
  usePageClamp(data, page, setPage, isPlaceholderData);

  const admin = party === 'admin';
  const sort = useTableSort({ id: o => o.order_number, supplier: o => o.company_name, amount: o => numericCell(o.total_amount), status: o => o.status }, { enabled: party === 'hospital', busy: isPlaceholderData });
  const statusFilter = (
    <select className="input hospital-order-status" aria-label="Filter by order status" value={status}
            onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            {FILTERS.map(([value, caption]) => <option key={value} value={value}>{value ? caption : 'All Orders'}</option>)}
          </select>
  );
  const filtered = Boolean(q || status || supplierId || hospitalId);
  const partyLabel = party === 'hospital' ? 'Supplier' : 'Hospital';

  return (
    <>
      {party === 'supplier' && <h1 className="sr-only">Orders &amp; Dispatch</h1>}
      {party === 'hospital' && <h1 className="sr-only">Orders</h1>}
      <ReadError compact failure={failure} reload={reload} />
      <div className={admin ? "ol-card ol-card--admin" : "ol-card"}>
        <div className="toolbar ol-toolbar">
          {party !== "hospital" && statusFilter}
          <div className="usearch ol-search">
            <Search size={18} aria-hidden />
            <input className="input" type="search" aria-label="Search orders" placeholder={party === "hospital" ? "Search orders" : "Search order no., hospital or supplier"} value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {party === "hospital" && statusFilter}
          {party === "hospital" && (
            <select
              className="input ol-list-sort"
              aria-label="Sort this page"
              disabled={isPlaceholderData}
              value={sort.order ? `${sort.order.key}-${sort.order.descending ? 'desc' : 'asc'}` : ''}
              onChange={(e) => {
                const [key, direction] = e.target.value.split('-');
                sort.setOrder(key ? { key, descending: direction === 'desc' } : null);
              }}
            >
              <option value="">Sort this page</option>
              {SORT_COLUMNS.flatMap(([key, name]) => [
                <option key={`${key}-asc`} value={`${key}-asc`}>{name} ↑</option>,
                <option key={`${key}-desc`} value={`${key}-desc`}>{name} ↓</option>,
              ])}
            </select>
          )}
          {sort.enabled && data?.orders.length > 0 && <PageSortNote />}
          {admin && (supplierId || hospitalId) && (
            <button type="button" className="btn btn--quiet btn--small" onClick={() => { setParams({}); setPage(1); }}>
              Clear {supplierId ? 'supplier' : 'hospital'} filter
            </button>
          )}
        </div>
        {!data && !error && <div className="ol-state"><Loading /></div>}
        {data && data.orders.length === 0 && (
          <div className="ol-state">
            {filtered ?
              <Empty title="No matching orders">Change the search or status to see more orders.</Empty> :
              <Empty title="No orders here">{!admin && (party === 'hospital' ? 'Orders appear here after you check out your cart or accept a quotation.' : 'Orders show up when a hospital buys from you.')}</Empty>}
          </div>
        )}
        {data && data.orders.length > 0 && (
          <>
            <div className="ol-table-wrap table-wrap" {...(sort.enabled ? { tabIndex: 0, role: "region", "aria-label": "Orders table" } : {})}>
              <table className={"ol-table" + (party === "hospital" ? " table hospital-data-table" : "")} role="table">
                <thead role="rowgroup">
                  <tr role="row">
                    <SortHeader sort={sort} column="id">Order ID</SortHeader>
                    {!admin && <th>Equipment</th>}
                    <SortHeader sort={sort} column="supplier">{partyLabel}</SortHeader>
                    {admin && <th>Supplier</th>}
                    <SortHeader sort={sort} column="amount">Amount</SortHeader>
                    <SortHeader sort={sort} column="status">Status</SortHeader>
                    <th className="ol-th-right">Action</th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {sort.rows(data.orders).map((o) => (
                    <tr key={o.id} role="row">
                      <td className="ol-cell-id" role="cell">
                        <Link to={`${base}/orders/${o.id}`} className="ol-id">{o.order_number}</Link>
                      </td>
                      {!admin && <td className="ol-cell-equip" role="cell">
                        <div className="ol-equip">{o.first_item}{o.item_count > 1 ? ` and ${o.item_count - 1} more` : ''}</div>
                        <div className="ol-meta">{dateText(o.created_at)}{o.created_via === 'manual_admin' ? ' · Arranged by our team' : ''}</div>
                      </td>}
                      <td className="ol-cell-supplier" role="cell">
                        <span className="ol-phone-label">{partyLabel}</span>
                        <div className="ol-party">
                          <span>{party === 'hospital' ? o.company_name : o.hospital_name}</span>
                          {party === 'hospital' && Boolean(o.supplier_verified) && <VerifiedSupplierBadge />}
                        </div>
                      </td>
                      {admin && <td className="ol-cell-counterparty" role="cell">
                        <span className="ol-phone-label">Supplier</span>
                        <div className="ol-party">{o.company_name}{Boolean(o.supplier_verified) && <VerifiedSupplierBadge />}</div>
                      </td>}
                      <td className="ol-cell-amount" role="cell">
                        <span className="ol-phone-label">Amount</span>
                        <strong className="num ol-amount">{admin && o.total_amount == null ? '—' : inr(o.total_amount)}</strong>
                      </td>
                      <td className="ol-cell-status" role="cell">
                        <StateBadge status={o.status} />
                      </td>
                      <td className="ol-cell-action" role="cell">
                        <Link to={`${base}/orders/${o.id}`} className="ol-action">View Detail</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} pages={data.pages} total={data.total} limit={data.limit} busy={isPlaceholderData || isFetching} onPage={setPage} />
          </>
        )}
      </div>
    </>
  );
}

function steps(o, installRequired) {
  const order = ['pending_supplier_confirmation', 'payment_pending', 'paid', 'dispatched', 'delivered', ...(installRequired ? ['installed'] : []), 'completed'];
  const names = { pending_supplier_confirmation: 'Placed', payment_pending: 'Confirmed', paid: 'Paid', dispatched: 'Dispatched', delivered: 'Delivered', installed: 'Installed', completed: 'Completed' };
  if (o.status === 'cancelled') return [{ label: 'Placed', state: 'done' }, { label: 'Cancelled', state: 'bad' }];
  const at = order.indexOf(o.status);
  return order.map((s, i) => ({ label: names[s], state: i < at ? 'done' : i === at ? (s === 'completed' ? 'done' : 'current') : 'todo' }));
}

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = resolve; s.onerror = () => reject(new Error('Could not load the payment window. Check your connection.'));
    document.body.appendChild(s);
  });
}

export function OrderDetail({ base }) {
  const { id } = useParams();
  return <OrderView key={base + id} id={id} base={base} />;
}

function OrderView({ base, id }) {
  const { data, error, failure, reload } = useLoad(`/orders/${id}`);
  const toast = useToast();
  const [dialog, setDialog] = useState('');
  const [busy, setBusy] = useState(false);
  const outcome = useOutcome(reload);
  const [problem, setProblem] = useState('');
  const checkout = useCheckout(id, data, reload, toast, setProblem);
  const pay = checkout.mock;
  const [ship, setShip] = useState({ carrier_name: '', tracking_reference: '', supplier_invoice_number: '', supplier_invoice_url: '' });
  const [shipErr, setShipErr] = useState({});
  const [quality, setQuality] = useState({ order_item_id: '', specification: '', evidence_url: '', reason: '' });
  const [qualityError, setQualityError] = useState('');
  const [rec, setRec] = useState({ amount: '', reference: '', method: 'bank_transfer' });
  const [recErr, setRecErr] = useState({});
  const [remaining, setRemaining] = useState(0);
  const cutoff = data?.order.status === 'paid' ? data.order.cancellation_closes_at : null;
  const serverTime = data?.server_time;
  useEffect(() => {
    if (!cutoff || !serverTime) return;
    const deadline = +new Date(cutoff);
    const offset = +new Date(serverTime) - Date.now();
    let refreshed = false;
    const tick = () => {
      const ms = Math.max(0, deadline - Date.now() - offset);
      setRemaining(ms);
      if (ms === 0 && !refreshed && +new Date(serverTime) < deadline) { refreshed = true; void reload(); }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [cutoff, serverTime, reload]);

  if (failure && !data) return <ReadError failure={failure} reload={reload} detail />;
  if (!data) return <Loading />;
  const { order: o, items, hospital, supplier, history, delivery, payments, refunds = [], payout, dispute, actions, side } = data;
  const newOrder = o.order_policy_version === 2;
  const needsDispatchEvidence = Boolean(newOrder || o.dispatch_payout_policy);
  const has = (a) => actions.includes(a);
  const refundTotal = refunds.filter((r) => r.status === 'processed').reduce((sum, r) => sum + Number(r.amount), 0);
  const paidSoFar = payments.filter((p) => ['captured', 'partially_refunded', 'refunded'].includes(p.status)).reduce((s, p) => s + Number(p.amount), 0);
  const balance = Math.round((o.total_amount - paidSoFar) * 100) / 100;

  async function run(path, body, message) {
    setBusy(true); setProblem('');
    try { await api(`/orders/${id}/${path}`, { method: 'POST', body: body || {} }); toast(message); await reload(); setDialog(''); }
    catch (e) {
      if (path === 'dispatch' && !e.uncertain) {
        setShipErr(Object.keys(e.fields || {}).length ? e.fields : { form: e.message });
        return;
      }
      if (!outcome.uncertain(e)) setProblem(e.message);
      setDialog('');
    } finally { setBusy(false); }
  }

  function startPayment(preferEmi = false) {
    return checkout.start(preferEmi, async (p, active, current, handler, dismiss) => {
      await loadRazorpay();
      if (!current()) return;
      const opts = {
        key: p.key_id, amount: p.amount_paise, currency: p.currency, order_id: p.razorpay_order_id, name: 'Hospi Bazaar', description: p.order_number, prefill: p.prefill,
        image: new URL('/hospi-icon.png', window.location.origin).href,
        theme: { color: '#4A4A4A' },
        handler, modal: { ondismiss: dismiss },
      };
      if (preferEmi && p.emi_eligible) {
        opts.config = {
          display: {
            blocks: { emi: { name: 'Pay via EMI', instruments: [{ method: 'emi' }] } },
            sequence: ['block.emi'],
            preferences: { show_default_blocks: true },
          },
        };
      }
      active.checkout = new window.Razorpay(opts);
      active.checkout.open();
    });
  }
  async function dispatch(e) {
    e.preventDefault(); setShipErr({});
    const errs = {};
    if (!ship.carrier_name.trim()) errs.carrier_name = 'Enter the carrier';
    if (!ship.supplier_invoice_number.trim()) errs.supplier_invoice_number = 'Enter your invoice number';
    if (needsDispatchEvidence && !ship.tracking_reference.trim()) errs.tracking_reference = 'Enter the tracking or consignment reference';
    if (needsDispatchEvidence && !ship.dispatch_evidence_url) errs.form = 'Upload dispatch evidence';
    if (Object.keys(errs).length) { setShipErr(errs); return; }
    await run('dispatch', { ...ship }, 'Marked as dispatched');
  }
  async function sendQualityClaim(event) {
    event.preventDefault();
    setBusy(true);
    setQualityError('');
    try {
      await api(`/orders/${id}/dispute`, { method: 'POST', body: quality });
      toast('Your quality claim was sent for review');
      setDialog('');
      await reload();
    } catch (error) {
      if (!outcome.uncertain(error)) setQualityError(error.message);
    } finally {
      setBusy(false);
    }
  }
  async function recordPayment(e) {
    e.preventDefault(); setRecErr({}); setBusy(true);
    try {
      const r = await api(`/admin/orders/${id}/payments`, { method: 'POST', body: { ...rec, amount: Number(rec.amount) } });
      toast(r.paid ? 'Payment recorded. The order is now paid' : `Payment recorded. Balance ${inr(r.balance)}`); setDialog(''); await reload();
    } catch (err) { if (outcome.uncertain(err)) { setDialog(''); return; } setRecErr(err instanceof ApiError && Object.keys(err.fields).length ? err.fields : { form: err.message }); } finally { setBusy(false); }
  }

  const showActions = !checkout.review && !outcome.held && (actions.length > 0 || (side === 'admin' && ['pending_supplier_confirmation', 'payment_pending'].includes(o.status)));

  return (
    <div className={base === "/hospital" ? "od-page" : "od-page od-page--compact"}>
      {failure && <ReadError compact failure={failure} reload={reload} detail />}

      <header className="od-card od-header">
        <PageHead
          title={side === 'supplier' || side === 'admin' ? `Order ${o.order_number}` : o.order_number}
          heading={side === 'admin' ? 'h2' : 'h1'}
          sub={
            <span className="od-header__sub">
              <span>{side === 'supplier' || side === 'admin' ? hospital.hospital_name : supplier.company_name}</span>
              {side === 'admin' && <><span className="od-sep" aria-hidden="true">·</span><span>{supplier.company_name}</span></>}
              {side !== 'supplier' && Boolean(supplier.supplier_verified) && <VerifiedSupplierBadge />}
              <span className="od-sep" aria-hidden="true">·</span>
              <span>placed {dateText(o.created_at)}</span>
              <span className="od-sep" aria-hidden="true">·</span>
              <span className="num">Total <strong className="od-strong">{inr(o.total_amount)}</strong></span>
            </span>
          }
        >
          <StateBadge status={o.status} />
          {o.created_via === 'manual_admin' && <span className="badge">Arranged by our team</span>}
        </PageHead>
      </header>

      <Alert>{problem}</Alert>
      {outcome.notice}
      {checkout.review && (
        <div className="alert alert--warn" role="alert">
          <div>
            <p>{checkout.busy ? 'Checking payment status…' : 'We couldn’t confirm your payment yet. Check its status before paying again.'}</p>
            <button type="button" className="btn btn--quiet" disabled={checkout.busy} onClick={checkout.check}>
              {checkout.busy ? 'Checking…' : 'Refresh and review'}
            </button>
          </div>
        </div>
      )}
      {dispute && dispute.status === 'open' && <Alert kind="warn">A dispute is open on this order: {dispute.reason}. Our team will decide the outcome.</Alert>}
      {dispute && dispute.status !== 'open' && <Alert kind="info">{{ resolved_release: 'Dispute resolved in the supplier\'s favour', resolved_refund: 'Dispute resolved with a refund', closed: 'Dispute closed' }[dispute.status]}: {dispute.resolution_note}</Alert>}
      {data.manual_payment_note && ['pending_supplier_confirmation', 'payment_pending'].includes(o.status) && <Alert kind="info">{data.manual_payment_note}</Alert>}

      <div className="od-grid">
        <section className="od-card od-fulfilment">
          <h2 className="od-title">{side === 'admin' ? 'Order Progress' : 'Fulfilment timeline'}</h2>
          <div className="od-timeline">
            <Timeline label="Order progress" steps={steps(o, o.installation_required)} />
          </div>
          <div className="od-delivery">
            <h3 className="od-subtitle">Delivery</h3>
            <Facts rows={[['Address', `${o.delivery_address}, ${o.delivery_city}, ${o.delivery_state} ${o.delivery_pincode}`], ['Installation', o.installation_required ? 'Needed' : 'Not needed'],
              ['Carrier', delivery?.carrier_name], ['Tracking', delivery?.tracking_reference], ['Dispatched', dateText(delivery?.dispatched_at)], ['Delivered', dateText(delivery?.delivered_at)],
              ['Installed', dateText(delivery?.installed_at)], ['Supplier invoice', o.supplier_invoice_number], ['Payment terms', o.payment_terms]]} />
            {o.supplier_invoice_url && <div className="od-delivery__link"><FileLink url={o.supplier_invoice_url}>View supplier invoice</FileLink></div>}
          </div>
        </section>

        <div className="od-side">
          {newOrder && o.status === 'paid' && cutoff && <section className="od-card">
            <h2 className="od-title">Cancellation window</h2>
            <p>{remaining > 0 ? (side === 'supplier' ? 'Wait before starting work.' : 'You can cancel without a charge during this window.') : 'The cancellation window has closed.'}</p>
            {remaining > 0 && <p>{Math.floor(remaining / 3600000)}h {Math.ceil((remaining % 3600000) / 60000)}m remaining · Ends {dateTimeText(cutoff)}</p>}
            {o.dispatch_due_at && <p>Dispatch due {dateTimeText(o.dispatch_due_at)}</p>}
          </section>}
          {newOrder && side === 'hospital' && o.status === 'cancelled' && paidSoFar > 0 && <section className="od-card">
            <h2 className="od-title">Refund</h2>
            <p>Amount paid {inr(paidSoFar)} · Refunded {inr(refundTotal)} · Outstanding {inr(paidSoFar - refundTotal)}</p>
            {refunds.some((r) => r.status === 'failed') && <Alert kind="warn">A refund needs attention from HospiBazaar support.</Alert>}
          </section>}
          {showActions && (
            <section className="od-card od-actions" aria-label="What to do next">
              <h2 className="od-title">What to do next</h2>
              <div className="row od-actions__row">
                {has('confirm') && <button className="btn" onClick={() => run('confirm', {}, 'Order confirmed')} disabled={busy}>Confirm order</button>}
                {has('reject') && <button className="btn btn--quiet" onClick={() => setDialog('reject')}>Decline order</button>}
                {checkout.busy && <p role="status" className="small od-status-msg">Payment in progress. Please wait.</p>}
                {!checkout.busy && has('pay') && payments.some(p => ['created', 'failed'].includes(p.status)) &&
                  <button className="btn btn--quiet" disabled={busy} onClick={checkout.check}>Check payment status</button>}
                {!checkout.busy && has('pay') && <button className="btn" onClick={() => startPayment(false)} disabled={busy}>Pay {inr(balance)}</button>}
                {!checkout.busy && has('pay') && data.emi_eligible && <button className="btn btn--quiet" onClick={() => startPayment(true)} disabled={busy}>Pay via EMI</button>}
                {has('dispatch') && <button className="btn" onClick={() => setDialog('dispatch')}>Save Dispatch Details</button>}
                {has('mark_delivered') && <button className="btn" onClick={() => run('mark-delivered', {}, 'Marked as delivered')} disabled={busy}>Mark as delivered</button>}
                {has('mark_installed') && <button className="btn" onClick={() => run('mark-installed', {}, 'Marked as installed')} disabled={busy}>Mark as installed</button>}
                {has('confirm_delivery') && <button className="btn" onClick={() => run('confirm-delivery', {}, 'Delivery confirmed')} disabled={busy}>Confirm delivery</button>}
                {has('confirm_installation') && <button className="btn" onClick={() => run('confirm-installation', {}, 'Installation confirmed')} disabled={busy}>Confirm installation</button>}
                {has('dispute') && <button className="btn btn--quiet" onClick={() => setDialog('dispute')}>{o.dispatch_payout_policy ? 'Report a quality issue' : 'Report a problem'}</button>}
                {!checkout.busy && has('cancel') && <button className="btn btn--quiet" onClick={() => setDialog('cancel')}>Cancel order</button>}
                {side === 'admin' && o.status === 'payment_pending' && <button className="btn" onClick={() => { setRec({ amount: String(balance), reference: '', method: 'bank_transfer' }); setRecErr({}); setDialog('record'); }}>Record a payment</button>}
              </div>
              {side === 'admin' && o.status === 'pending_supplier_confirmation' && <p className="muted small od-note">Waiting for the supplier to confirm this order before offline payment can be recorded.</p>}
              {!checkout.busy && has('pay') && <p className="muted small od-note">{data.emi_eligible ? `EMI via Razorpay is available on eligible cards (subject to bank/Razorpay minimum, typically ${inr(data.emi_min_amount || 3000)}+). Hospi Bazaar receives the full amount.` : `Online EMI options generally start at ${inr(data.emi_min_amount || 3000)} per bank/Razorpay eligibility.`}</p>}
              {has('confirm_delivery') && <p className="muted small od-note">{data.dispute_note} {delivery?.auto_confirm_at && `If you do nothing, delivery is confirmed on ${dateText(delivery.auto_confirm_at)}.`}</p>}
              {has('confirm_installation') && delivery?.auto_confirm_at && <p className="muted small od-note">If you do nothing, installation is confirmed on {dateText(delivery.auto_confirm_at)}.</p>}
            </section>
          )}

          <section className="od-card od-payment">
            <h2 className="od-title">Payment</h2>
            {payments.length === 0 ? <p className="muted od-empty">No payment yet.</p> : (
              <div className="doc-list od-doc-list">{payments.map((p) => <div key={p.id} className="doc-list__item"><span>{inr(p.amount)} {p.refunded_amount > 0 && <span>· Refunded {inr(p.refunded_amount)} </span>}<span className="muted small">{label(p.method || 'online')}{p.is_emi && p.method !== 'emi' ? ' (EMI)' : ''} · {dateText(p.captured_at || p.created_at)}</span></span><StateBadge status={p.status} /></div>)}</div>
            )}
            {o.status !== 'cancelled' && balance > 0 && payments.some((p) => p.status === 'captured') && <p className="small od-balance">Balance due <strong className="num">{inr(balance)}</strong></p>}
            {side === 'admin' && refunds.length > 0 && (
              <div className="od-refunds">
                <h3 className="od-subtitle">Refunds{refunds.some((refund) => refund.status === 'requested') ? ' · Pending' : ''}</h3>
                <div className="doc-list od-doc-list">{refunds.map((rf) => (
                  <div key={rf.id} className="doc-list__item">
                    <span>
                      {inr(rf.amount)}{' '}
                      <span className="muted small">
                        {rf.refund_channel === 'offline' ? 'Offline refund' : `Razorpay${rf.razorpay_refund_id ? ` · ${rf.razorpay_refund_id}` : ''}`}
                        {rf.gateway_status === 'ambiguous' ? ' · unconfirmed timeout' : ''}
                      </span>
                      {rf.failure_reason && <span className="field__error od-block-err">{rf.failure_reason}</span>}
                    </span>
                    <StateBadge status={rf.status} />
                  </div>
                ))}</div>
              </div>
            )}
            {['paid', 'dispatched', 'delivered', 'installed', 'completed'].includes(o.status) && (
              <button type="button" className="btn btn--quiet od-invoice-btn" onClick={() => openPdf(`/orders/${o.id}/invoice`).catch((e) => toast(e.message, 'bad'))}>Download invoice</button>
            )}
            {payout && (
              <div className="od-payout">
                <Facts rows={[['Platform fee', `${inr(payout.platform_fee)} (${payout.platform_fee_rate}% of goods)`], [side === 'supplier' ? 'Your payout' : 'Supplier payout', `${inr(payout.net_amount)}, ${label(payout.status).toLowerCase()}`], ['Bank reference', payout.bank_reference]]} />
                {payout.instalments?.length > 0 && <div className="stack">
                  <h3>Supplier payment schedule</h3>
                  {delivery?.bank_credit_target_on && <div>Bank-credit target {dateText(delivery.bank_credit_target_on)}</div>}
                  {delivery?.dispatch_evidence_url && <FileLink url={delivery.dispatch_evidence_url}>Dispatch evidence</FileLink>}
                  {payout.instalments.map((line) => <div key={line.id}>
                    <strong>{inr(line.amount)}</strong> · {line.instalment_no === 1 ? 'At dispatch' : 'After verified dispatch'} · {
                      line.credited_at ? 'Credited' : line.submitted_at ? 'Bank transfer submitted' : dispute?.status === 'open' ? 'On hold for review' :
                        (line.instalment_no === 1 ? delivery?.dispatched_at : delivery?.dispatch_verified_at) ? 'Eligible for transfer' : 'Pending'
                    }
                    {line.bank_reference && <> · {line.bank_reference}</>}
                  </div>)}
                </div>}
              </div>
            )}
          </section>
        </div>
      </div>

      <section className="od-card od-card--flush">
        <div className="od-card__head">
          <h2 className="od-title">{side === 'hospital' ? 'Line Items' : 'Items'}</h2>
        </div>
        <div className="table-wrap od-table-wrap" role="region" aria-label="Order line items" tabIndex={0}><table role="table" className="table od-table hb-record-table">
          <thead><tr><th>Item</th><th className="is-num">Quantity</th><th className="is-num">Unit price</th><th className="is-num">GST</th><th className="is-num">{side === 'hospital' ? 'Goods total' : 'Amount'}</th></tr></thead>
          <tbody role="rowgroup">{items.map((i) => (
            <tr role="row" key={i.id}>
              <td role="cell" className="hb-record-wide">
                <span className="od-item-name">{i.item_name}</span>
                {i.model_number && <span className="muted small"><br />Model {i.model_number}</span>}
              </td>
              <td role="cell" className="is-num"><span className="hb-record-label">Quantity</span>{i.quantity}</td>
              <td role="cell" className="is-num"><span className="hb-record-label">Unit price</span>{inr(i.unit_price)}</td>
              <td role="cell" className="is-num"><span className="hb-record-label">GST</span>{i.gst_rate}%</td>
              <td role="cell" className="is-num od-strong">
                <span className="hb-record-label">{side === 'hospital' ? 'Goods total' : 'Amount'}</span>
                {inr(side === 'hospital' ? i.line_subtotal : i.line_subtotal + i.line_gst)}
              </td>
            </tr>
          ))}</tbody>
        </table></div>
        <div className="od-totals-wrap">
          <div className="totals num od-totals">
            <div className="totals__row"><span>Goods</span><span>{inr(o.subtotal)}</span></div>
            {o.freight_charge > 0 && <div className="totals__row"><span>Freight</span><span>{inr(o.freight_charge)}</span></div>}
            {o.installation_charge > 0 && <div className="totals__row"><span>Installation</span><span>{inr(o.installation_charge)}</span></div>}
            {o.service_charge > 0 && <div className="totals__row"><span>Service</span><span>{inr(o.service_charge)}</span></div>}
            {o.gst_type === 'intra_state' ? (
              <>
                <div className="totals__row"><span>CGST</span><span>{inr(o.cgst_total)}</span></div>
                <div className="totals__row"><span>SGST</span><span>{inr(o.sgst_total)}</span></div>
              </>
            ) : <div className="totals__row"><span>IGST</span><span>{inr(o.igst_total)}</span></div>}
            <div className="totals__row totals__row--grand"><span>Total</span><span>{inr(o.total_amount)}</span></div>
          </div>
        </div>
      </section>

      <section className="od-card od-card--flush">
        <div className="od-card__head">
          <h2 className="od-title">History</h2>
        </div>
        <div className="od-history-wrap">
          <div className="history">{history.map((h, i) => <div key={i} className="history__item"><span className="history__when">{dateTimeText(h.changed_at)}</span><span>{h.note || label(h.to_status)}</span></div>)}</div>
        </div>
      </section>

      <ReasonDialog open={dialog === 'reject'} onClose={() => setDialog('')} title="Decline this order" prompt="Why are you declining?" confirmText="Decline order" danger onSubmit={(r) => api(`/orders/${id}/reject`, { method: 'POST', body: { reason: r } }).then(() => { toast('Order declined'); reload(); })} />
      <ReasonDialog rule="cancel" open={dialog === 'cancel'} onClose={() => setDialog('')} title={data.supplier_cancel_fee_paise ? `Cancel order and pay ${inr(data.supplier_cancel_fee_paise / 100)}` : 'Cancel this order'} prompt="Reason (optional)" minLength={0} confirmText="Cancel order" danger onSubmit={async (r) => {
        try {
          await api(`/orders/${id}/cancel`, { method: 'POST', body: { reason: r, accepted_fee_paise: data.supplier_cancel_fee_paise ?? 0 } });
          toast('Order cancelled'); await reload();
        } catch (err) {
          if (err instanceof ApiError && err.details?.code === 'CANCEL_FEE_CHANGED') await reload();
          throw err;
        }
      }} />
      {!o.dispatch_payout_policy && <ReasonDialog open={dialog === 'dispute'} onClose={() => setDialog('')} title="Report a problem" prompt="What is wrong with this order?" minLength={10} confirmText="Send to our team" onSubmit={(r) => api(`/orders/${id}/dispute`, { method: 'POST', body: { reason: r } }).then(() => { toast('Your report was sent. The supplier payout is on hold'); reload(); })} />}
      {o.dispatch_payout_policy && <Dialog open={dialog === 'dispute'} onClose={() => setDialog('')} title="Report a quality issue">
        <form className="stack" onSubmit={sendQualityClaim}>
          <Alert>{qualityError}</Alert>
          <p>Use this form when a delivered product does not meet its stated specifications.</p>
          <SelectField label="Purchased item" required value={quality.order_item_id}
            onChange={(event) => setQuality({ ...quality, order_item_id: event.target.value })}>
            <option value="">Choose an item</option>
            {items.map((item) => <option key={item.id} value={item.id}>{item.item_name}</option>)}
          </SelectField>
          <TextField label="Promised specification" maxLength={500} required value={quality.specification}
            onChange={(event) => setQuality({ ...quality, specification: event.target.value })} />
          <AreaField label="Describe the mismatch" maxLength={2000} required value={quality.reason}
            onChange={(event) => setQuality({ ...quality, reason: event.target.value })} />
          <FileField label="Private evidence" value={quality.evidence_url} onChange={(url) => setQuality({ ...quality, evidence_url: url })} />
          <div className="dialog__actions"><button type="submit" className="btn"
            disabled={busy || outcome.held || !quality.evidence_url || quality.reason.trim().length < 10}>Send for review</button></div>
        </form>
      </Dialog>}

      <Dialog open={dialog === 'dispatch'} onClose={() => setDialog('')} title="Dispatch details">
        <ValidatedForm serverErrors={shipErr} onSubmit={dispatch} className="stack">
          <Alert>{shipErr.form}</Alert>
          <TextField rule="carrier_name" field="carrier_name" label="Carrier or transporter" value={ship.carrier_name} onChange={(e) => setShip({ ...ship, carrier_name: e.target.value })} error={shipErr.carrier_name} autoFocus />
          <TextField rule="tracking_reference" field="tracking_reference" label="Tracking / AWB number" optional value={ship.tracking_reference} onChange={(e) => setShip({ ...ship, tracking_reference: e.target.value })} />
          <TextField rule="supplier_invoice_number" field="supplier_invoice_number" label="Your invoice number" value={ship.supplier_invoice_number} onChange={(e) => setShip({ ...ship, supplier_invoice_number: e.target.value })} error={shipErr.supplier_invoice_number} />
          <FileField label="Invoice copy (optional)" value={ship.supplier_invoice_url} onChange={(url) => setShip({ ...ship, supplier_invoice_url: url })} />
          {needsDispatchEvidence && <FileField label="Dispatch evidence" value={ship.dispatch_evidence_url} onChange={(url) => setShip({ ...ship, dispatch_evidence_url: url })} />}
          <div className="dialog__actions"><button type="button" className="btn btn--quiet" onClick={() => setDialog('')}>Back</button><button className="btn" disabled={busy}>Save Dispatch Details</button></div>
        </ValidatedForm>
      </Dialog>

      <Dialog open={!!pay} onClose={checkout.dismiss} title={pay?.preferEmi ? 'Test EMI payment' : 'Test payment'}>
        <div className="stack">
          <Alert kind="info">Razorpay keys are not set, so this runs in test mode. No money moves. Add live/Test Mode Razorpay keys to verify real cards and bank EMI tenures.</Alert>
          <p>Simulate {pay?.preferEmi ? 'EMI ' : ''}payment of <strong className="num">{inr(pay?.amount)}</strong> for {o.order_number}?</p>
          <div className="dialog__actions"><button className="btn btn--quiet" onClick={checkout.dismiss}>Back</button><button className="btn" onClick={checkout.simulate} disabled={busy}>Simulate{pay?.preferEmi ? ' EMI' : ''} payment</button></div>
        </div>
      </Dialog>

      <Dialog open={dialog === 'record'} onClose={() => setDialog('')} title="Record a payment">
        <ValidatedForm serverErrors={recErr} onSubmit={recordPayment} className="stack">
          <Alert>{recErr.form}</Alert>
          <p className="muted">Balance due {inr(balance)}. You can record a part payment and add the rest later.</p>
          <TextField rule="amount" field="amount" data-balance={balance} label="Amount received" inputMode="decimal" value={rec.amount} onChange={(e) => setRec({ ...rec, amount: e.target.value })} error={recErr.amount} autoFocus />
          <TextField rule="reference" field="reference" label="Bank reference or cheque number" value={rec.reference} onChange={(e) => setRec({ ...rec, reference: e.target.value })} error={recErr.reference} />
          <SelectField rule="method" field="method" label="Method" value={rec.method} onChange={(e) => setRec({ ...rec, method: e.target.value })}><option value="bank_transfer">Bank transfer</option><option value="cheque">Cheque</option><option value="cash">Cash</option></SelectField>
          <div className="dialog__actions"><button type="button" className="btn btn--quiet" onClick={() => setDialog('')}>Back</button><button className="btn" disabled={busy}>Record payment</button></div>
        </ValidatedForm>
      </Dialog>
    </div>
  );
}

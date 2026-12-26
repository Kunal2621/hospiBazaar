import { createPortal } from 'react-dom';
import '../styles/hospital-dashboard.css';
import { ReadError } from '../components/errors/ReadError.jsx';
import VerificationEvidence from './hospital/VerificationEvidence.jsx';
import { Link } from 'react-router-dom';
import { Alert, Loading, StatusBadge } from '../components/ui.jsx';

import { useLoad } from '../lib.js';

const STATUS_COPY = {
  unverified: 'You can browse, request quotes and negotiate now. Ask for verification before you place your first order.',
  under_review: 'Our team is reviewing your hospital details. You will be able to place orders once this is approved.',
  verified: 'Your hospital is verified and can place orders.',
  rejected: 'Verification was not approved. Read the reason below, then request verification again.',
};

export default function HospitalDashboard() {
  const profile = useLoad('/hospitals/me');
  const data = profile.data;
  const summaryQuery = useLoad('/summary');
  const summary = summaryQuery.data;

  const load = profile.reload;

  if (!data) return profile.failure ? <ReadError {...profile} /> : <Loading />;
  const h = data.hospital;
  const isBuyer = ['hospital_admin', 'purchase_manager', 'purchase_executive'].includes(data.role);
  const canAsk = ['unverified', 'rejected'].includes(h.verification_status) && ['hospital_admin', 'purchase_manager'].includes(data.role);

  const cartSlot = document.getElementById('hospital-cart-action');
  const cartCount = summaryQuery.failure ? null : summary?.cart_items;
  const hasCartItems = cartCount != null && Number(cartCount) > 0;
  const metrics = [
    ['Open RFQs', summary?.open_rfqs, 'View RFQs', '/hospital/rfqs'],
    ['Active Orders', summary?.orders_in_progress, 'View orders', '/hospital/orders'],
    ['Expiring Warranties', summary?.warranties_expiring, 'Within 60 days', '/hospital/warranty'],
    ['Service Tickets', summary?.open_tickets, 'Open requests', '/hospital/service'],
  ];

  return (
    <div className="hospital-overview">
      <h1 className="overview-mobile-title">Hospital Overview</h1>
      <ReadError compact {...profile} />
      <ReadError compact {...summaryQuery} />
      {cartSlot && isBuyer && hasCartItems && createPortal(
        <Link className="btn btn--small" to="/hospital/cart">Checkout</Link>, cartSlot)}
      <section className="overview-metrics" aria-label="Hospital activity summary">
        {metrics.map(([title, value, caption, to]) => (
          <Link key={to} to={to}><span>{title}</span><strong>{value ?? '—'}</strong><small>{caption}</small></Link>
        ))}
      </section>

      <div className="overview-columns">
        <section className="overview-panel">
          <header><h2>Active RFQs &amp; Recent Orders</h2>
            <nav aria-label="View activity"><Link to="/hospital/rfqs">All RFQs</Link><Link to="/hospital/orders">All Orders</Link></nav>
          </header>
          <table className="overview-table">
            <thead><tr><th>Activity</th><th>Count</th><th>Action</th></tr></thead>
            <tbody>
              <tr><th scope="row">Quotations to compare</th><td>{summary?.new_quotations ?? '—'}</td><td><Link to="/hospital/rfqs">Review RFQs</Link></td></tr>
              <tr><th scope="row">Orders needing you</th><td>{summary?.orders_need_action ?? '—'}</td><td><Link to="/hospital/orders">View orders</Link></td></tr>
              {isBuyer && <tr><th scope="row">Offers awaiting reply</th><td>{summary?.negotiations_awaiting_you ?? '—'}</td><td><Link to="/hospital/negotiations">View offers</Link></td></tr>}
            </tbody>
          </table>
        </section>
        <aside className="overview-side">
          {isBuyer && <section className="overview-panel overview-box">
            <header><h2>Ready in Cart</h2>{cartCount != null && <span className="overview-chip">{cartCount} {Number(cartCount) === 1 ? 'item' : 'items'}</span>}</header>
            {cartCount == null ? <p role="status">{summaryQuery.isFetching ? 'Loading cart summary…' : 'Cart summary unavailable.'}</p> :
              hasCartItems ? <Link className="btn btn--block" to="/hospital/cart">Proceed to Checkout</Link> :
                <div className="overview-cart"><strong>Your cart is empty</strong><Link to="/marketplace">Browse marketplace</Link></div>}
          </section>}
          <section className="overview-panel overview-box"><h2>Quick Links</h2>
            <nav className="overview-links" aria-label="Hospital shortcuts">
              <Link to="/hospital/favorites">Saved Favorites <span>View →</span></Link>
              <Link to="/hospital/service">Service Tickets <span>View →</span></Link>
              <Link to="/hospital/warranty">Warranty Registry <span>View →</span></Link>
              {isBuyer && <Link to="/hospital/rfqs/new">New RFQ <span>Create →</span></Link>}
            </nav>
          </section>
        </aside>
      </div>
      <section className="overview-panel">
        <header><div><h2>Private Hospital Licence and Establishment Documents</h2>
          <p>{h.hospital_name} · {h.city}, {h.state}</p></div><StatusBadge status={h.verification_status} /></header>
        <div className="overview-evidence">
          <p>{STATUS_COPY[h.verification_status]}</p>
          {h.rejection_reason && <Alert>Reason from our team: {h.rejection_reason}</Alert>}
          {canAsk && <VerificationEvidence hospital={h} evidence={data.evidence} reload={load} />}
        </div>
      </section>
    </div>
  );
}

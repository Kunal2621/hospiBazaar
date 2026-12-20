import '../styles/hospital-dashboard.css';
import { ReadError } from '../components/errors/ReadError.jsx';
import VerificationEvidence from './hospital/VerificationEvidence.jsx';
import { Link } from 'react-router-dom';
import { Alert, Loading, StatusBadge, Timeline } from '../components/ui.jsx';
import { Stat } from '../components/common.jsx';
import { useLoad } from '../lib.js';

const STATUS_COPY = {
  unverified: 'You can browse, request quotes and negotiate now. Ask for verification before you place your first order.',
  under_review: 'Our team is reviewing your hospital details. You will be able to place orders once this is approved.',
  verified: 'Your hospital is verified and can place orders.',
  rejected: 'Verification was not approved. Read the reason below, then request verification again.',
};

function timeline(status) {
  const bad = status === 'rejected';
  return [
    { label: 'Registered', state: 'done' },
    { label: 'Verification requested', state: status === 'unverified' ? 'current' : 'done' },
    { label: bad ? 'Not approved' : 'Verified', state: status === 'verified' ? 'done' : bad ? 'bad' : status === 'under_review' ? 'current' : 'todo' },
  ];
}

export default function HospitalDashboard() {
  const profile = useLoad('/hospitals/me');
  const data = profile.data;
  const { data: summary } = useLoad('/summary');

  const load = profile.reload;

  if (!data) return profile.failure ? <ReadError {...profile} /> : <Loading />;
  const h = data.hospital;
  const isBuyer = ['hospital_admin', 'purchase_manager', 'purchase_executive'].includes(data.role);
  const canAsk = ['unverified', 'rejected'].includes(h.verification_status) && ['hospital_admin', 'purchase_manager'].includes(data.role);

  return (
    <div className="hd-overview">
      <header className="hd-header">
        <div className="hd-header__row">
          <h1 className="hd-header__title">{h.hospital_name}</h1>
          <StatusBadge status={h.verification_status} />
        </div>
        <p className="hd-header__sub">{h.city}, {h.state}</p>
      </header>

      <ReadError compact {...profile} />

      {summary && (
        <section aria-labelledby="today" className="hd-section">
          <div className="hd-section__head">
            <h2 id="today" className="hd-section__title">Where things stand</h2>
            <div className="hd-section__links">
              <Link className="hd-link" to="/hospital/rfqs">All RFQs</Link>
              <Link className="hd-link" to="/hospital/orders">All Orders</Link>
            </div>
          </div>
          <div className="hd-stats">
            <Stat to="/hospital/orders" value={summary.orders_need_action} label="Orders needing you" hot />
            {isBuyer && <Stat to="/hospital/negotiations" value={summary.negotiations_awaiting_you} label="Offers waiting for your reply" hot />}
            <Stat to="/hospital/rfqs" value={summary.new_quotations} label="Quotations to compare" hot />
            <Stat to="/hospital/rfqs" value={summary.open_rfqs} label="Open RFQs" />
            <Stat to="/hospital/orders" value={summary.orders_in_progress} label="Orders in progress" />
            {isBuyer && <Stat to="/hospital/cart" value={summary.cart_items} label="Items in your cart" />}
            <Stat to="/hospital/warranty" value={summary.warranties_expiring} label="Warranties ending in 60 days" />
            <Stat to="/hospital/service" value={summary.open_tickets} label="Open service requests" />
          </div>
        </section>
      )}

      <div className="hd-grid">
        <section className="hd-card hd-card--main" aria-labelledby="verif">
          <div className="hd-card__head">
            <h2 id="verif" className="hd-card__title">Hospital verification</h2>
          </div>
          <div className="hd-card__body">
            <Timeline label="Verification progress" steps={timeline(h.verification_status)} />
            <p className="hd-copy">{STATUS_COPY[h.verification_status]}</p>
            {h.rejection_reason && <Alert>Reason from our team: {h.rejection_reason}</Alert>}
            {canAsk && <VerificationEvidence hospital={h} evidence={data.evidence} reload={load} />}
          </div>
        </section>

        <aside className="hd-card hd-card--side" aria-labelledby="quick-actions">
          <div className="hd-card__head">
            <h2 id="quick-actions" className="hd-card__title">Quick actions</h2>
          </div>
          <div className="hd-card__body">
            <div className="hd-actions">
              <Link className="btn" to="/marketplace">Browse products</Link>
              {isBuyer && <Link className="btn btn--quiet" to="/hospital/rfqs/new">New RFQ</Link>}
            </div>
            <nav className="hd-list" aria-label="Hospital shortcuts">
              <Link className="hd-list__item" to="/hospital/rfqs">
                <span className="hd-list__label">RFQs &amp; quotations</span>
                <span className="hd-list__action">Open</span>
              </Link>
              <Link className="hd-list__item" to="/hospital/orders">
                <span className="hd-list__label">Orders</span>
                <span className="hd-list__action">View</span>
              </Link>
              {isBuyer && (
                <Link className="hd-list__item" to="/hospital/negotiations">
                  <span className="hd-list__label">Negotiations</span>
                  <span className="hd-list__action">Review</span>
                </Link>
              )}
              <Link className="hd-list__item" to="/hospital/warranty">
                <span className="hd-list__label">Warranties</span>
                <span className="hd-list__action">Check</span>
              </Link>
              <Link className="hd-list__item" to="/hospital/service">
                <span className="hd-list__label">Service requests</span>
                <span className="hd-list__action">Track</span>
              </Link>
            </nav>
          </div>
        </aside>
      </div>
    </div>
  );
}

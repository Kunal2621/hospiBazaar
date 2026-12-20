import '../styles/public-home.css';
import { Link } from 'react-router-dom';
import { BadgeCheck, Handshake, PackageCheck, Scale, ShieldCheck, Wrench } from 'lucide-react';
import { useAuth, homeFor } from '../auth.jsx';

const inr = (n) => (n === 0 ? 'Included' : `₹${n.toLocaleString('en-IN')}`);

// Illustration only: three fictional suppliers quoting the same RFQ.
const QUOTES = [
  { name: 'Supplier A', kind: 'Manufacturer', unit: 82000, freight: 25000, install: 30000, warranty: '3 years', days: 28 },
  { name: 'Supplier B', kind: 'Authorised dealer', unit: 78500, freight: 42000, install: null, warranty: '2 years', days: 21 },
  { name: 'Supplier C', kind: 'Distributor', unit: 85000, freight: 0, install: 0, warranty: '5 years', days: 35 },
].map((q) => {
  const sub = q.unit * 20;
  const gst = Math.round(sub * 0.12);
  return { ...q, total: sub + gst + q.freight + (q.install || 0) };
});

const ROWS = [
  { label: 'Unit price', get: (q) => inr(q.unit) },
  { label: 'Freight', get: (q) => inr(q.freight) },
  { label: 'Installation', get: (q) => (q.install === null ? 'Not offered' : inr(q.install)) },
  { label: 'Warranty', get: (q) => q.warranty },
  { label: 'Delivery', get: (q) => `${q.days} days` },
];

const STAGES = [
  { name: 'Find and compare', text: 'Browse verified suppliers and products across hospital furniture and medical equipment.' },
  { name: 'Request quotes', text: 'Send one requirement to every relevant supplier instead of calling each of them.' },
  { name: 'Negotiate', text: 'Make a counter offer on a product page and agree the price in the same place.' },
  { name: 'Order and pay', text: 'Place the order and pay online. Orders above ₹5 lakh are confirmed with our team.' },
  { name: 'Delivery and installation', text: 'Follow the order to your door, then confirm delivery and installation.' },
  { name: 'Warranty and service', text: 'Keep warranty details with the order and raise service requests to the supplier.' },
];

const CATEGORY_GROUPS = [
  { name: 'Hospital furniture', items: ['Hospital beds: ICU, Fowler, electric', 'Examination couches', 'OT tables', 'Stretchers and trolleys', 'Bedside lockers and patient furniture'] },
  { name: 'Medical equipment', items: ['Patient monitors and ECG', 'Defibrillators and suction', 'Infusion and syringe pumps', 'Autoclaves and OT equipment', 'Anaesthesia and neonatal', 'Laboratory, physiotherapy and emergency'] },
];

export default function Landing() {
  const { user } = useAuth();
  return (
    <div className="hb-landing">
      <section className="hb-landing__hero">
        <div className="hb-landing__hero-copy">
          <span className="hb-landing__eyebrow">B2B Healthcare Procurement • India</span>
          <h1 className="hb-landing__title">Structured hospital equipment procurement, from RFQ to warranty.</h1>
          <p className="hb-landing__lede">
            Describe what your hospital needs once. Verified suppliers reply with structured quotations, so price, installation, warranty and delivery line up in one table.
          </p>
          <div className="hb-landing__actions">
            <Link to="/marketplace" className="btn">Browse marketplace</Link>
            {user ? (
              <Link to={homeFor(user)} className="btn">Open your workspace</Link>
            ) : (
              <>
                <Link to="/register/hospital" className="btn">Register your hospital</Link>
                <Link to="/register/supplier" className="btn btn--quiet">Apply as a supplier</Link>
              </>
            )}
          </div>
          <p className="hb-landing__fine">
            Phase 1 covers hospital furniture and medical equipment. Every supplier is checked against GST, PAN, business and bank records before they can quote.
          </p>
        </div>

        <figure className="rfq hb-landing__rfq" aria-label="Sample quotation comparison">
          <div className="rfq__head hb-landing__rfq-head">
            <div className="rfq__top hb-landing__rfq-top">
              <span className="rfq__number hb-landing__rfq-number">HB-RFQ-000128</span>
              <span className="badge badge--wait">3 quotations received</span>
            </div>
            <div className="rfq__title hb-landing__rfq-title">20 electric ICU beds</div>
            <div className="rfq__needs hb-landing__rfq-needs">
              <span>Deliver to Bhopal</span>
              <span>Within 30 days</span>
              <span>Installation needed</span>
            </div>
          </div>
          <div className="table-wrap hb-landing__table-wrap">
            <table className="rfq__table hb-landing__table">
              <thead>
                <tr>
                  <th scope="col"><span className="sr-only">Term</span></th>
                  {QUOTES.map((q) => (
                    <th key={q.name} scope="col">
                      {q.name}
                      <span className="rfq__who hb-landing__who">{q.kind}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ROWS.map((r, i) => (
                  <tr key={r.label} className="rfq__row hb-landing__row" style={{ '--i': i }}>
                    <th scope="row">{r.label}</th>
                    {QUOTES.map((q) => <td key={q.name}>{r.get(q)}</td>)}
                  </tr>
                ))}
                <tr className="rfq__row rfq__row--total hb-landing__row hb-landing__row--total" style={{ '--i': ROWS.length }}>
                  <th scope="row">Total with 12% GST</th>
                  {QUOTES.map((q) => <td key={q.name}>{inr(q.total)}</td>)}
                </tr>
              </tbody>
            </table>
          </div>
          <figcaption className="small muted hb-landing__rfq-caption">
            Sample figures for illustration. Hospi Bazaar shows every quotation and never ranks one as best.
          </figcaption>
        </figure>
      </section>

      <section className="hb-landing__section" aria-labelledby="hb-landing-lifecycle-heading">
        <div className="hb-landing__section-head">
          <h2 id="hb-landing-lifecycle-heading" className="hb-landing__h2">From first search to service call</h2>
          <p className="hb-landing__section-sub">Everything that happens after you choose a supplier stays attached to the same record.</p>
        </div>
        <ol className="hb-landing__lifecycle">
          {STAGES.map((s, idx) => (
            <li key={s.name} className="hb-landing__card hb-landing__stage">
              <span className="hb-landing__stage-index" aria-hidden="true">{String(idx + 1).padStart(2, '0')}</span>
              <span className="hb-landing__stage-name">{s.name}</span>
              <span className="hb-landing__stage-text">{s.text}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="hb-landing__section" aria-label="For hospitals and suppliers">
        <div className="hb-landing__audience">
          <div className="hb-landing__card hb-landing__audience-card hb-landing__audience-card--hospital">
            <h2 className="hb-landing__h2">For hospitals</h2>
            <ul className="hb-landing__audience-list">
              <li className="hb-landing__audience-point"><Scale size={20} aria-hidden className="hb-landing__audience-icon" /><span>Compare price, installation, warranty and delivery without reading three different quotation formats.</span></li>
              <li className="hb-landing__audience-point"><BadgeCheck size={20} aria-hidden className="hb-landing__audience-icon" /><span>Only suppliers whose documents have been checked can respond to your requests.</span></li>
              <li className="hb-landing__audience-point"><Wrench size={20} aria-hidden className="hb-landing__audience-icon" /><span>Raise service requests against the order when something needs attention.</span></li>
            </ul>
            <Link to="/register/hospital" className="btn hb-landing__audience-cta">Register your hospital</Link>
          </div>
          <div className="hb-landing__card hb-landing__audience-card">
            <h2 className="hb-landing__h2">For suppliers</h2>
            <ul className="hb-landing__audience-list">
              <li className="hb-landing__audience-point"><ShieldCheck size={20} aria-hidden className="hb-landing__audience-icon" /><span>Manufacturers, brand owners, authorised dealers and distributors each get a checklist that fits them.</span></li>
              <li className="hb-landing__audience-point"><Handshake size={20} aria-hidden className="hb-landing__audience-icon" /><span>Receive requirements from verified hospitals and answer with one structured quotation.</span></li>
              <li className="hb-landing__audience-point"><PackageCheck size={20} aria-hidden className="hb-landing__audience-icon" /><span>Orders and delivery confirmations are tracked in one place.</span></li>
            </ul>
            <Link to="/register/supplier" className="btn btn--quiet hb-landing__audience-cta">Apply as a supplier</Link>
          </div>
        </div>
      </section>

      <section className="hb-landing__section" aria-labelledby="hb-landing-categories-heading">
        <div className="hb-landing__section-head">
          <h2 id="hb-landing-categories-heading" className="hb-landing__h2">What you can source</h2>
        </div>
        <div className="hb-landing__categories">
          {CATEGORY_GROUPS.map((g) => (
            <div key={g.name} className="hb-landing__card hb-landing__category-card">
              <h3 className="hb-landing__h3">{g.name}</h3>
              <ul className="hb-landing__category-list">
                {g.items.map((i) => <li key={i} className="hb-landing__category-item">{i}</li>)}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {!user && (
        <section className="hb-landing__band">
          <div className="hb-landing__band-copy">
            <p className="hb-landing__band-line">Have a requirement open right now?</p>
            <p className="hb-landing__band-sub">Register your hospital, then browse and request quotes straight away. We verify your hospital before your first order.</p>
          </div>
          <Link to="/register/hospital" className="btn">Register your hospital</Link>
        </section>
      )}
    </div>
  );
}

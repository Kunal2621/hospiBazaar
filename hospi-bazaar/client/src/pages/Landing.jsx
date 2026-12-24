import '../styles/public-home.css';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown } from 'lucide-react';
import { useAuth, homeFor } from '../auth.jsx';
import bed from '../assets/landing/hospital-bed.jpg';
import monitor from '../assets/landing/patient-monitor.jpg';
import operatingTable from '../assets/landing/operating-table.jpg';
import warehouse from '../assets/landing/supplier-warehouse.jpg';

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
      <LandingSections user={user} />
    </div>
  );
}
const CATEGORY_CARDS = [
  { title: 'Hospital Furniture', slug: 'hospital-furniture', image: bed, alt: 'Electric ICU bed with side rails', description: 'ICU beds, stretchers, OT tables, bedside lockers, and ward trolleys.' },
  { title: 'Medical Equipment', slug: 'medical-equipment', image: monitor, alt: 'Multiparameter patient monitor', description: 'Patient monitors, infusion pumps, autoclaves, and emergency care units.' },
];

const HOSPITAL_BENEFITS = [
  ['Source from verified suppliers', 'Supplier documents are reviewed before products can be listed.'],
  ['Compare GST, transport, dispatch time, and warranty', 'Review itemised costs and order terms before you commit.'],
  ['Keep order and service records together', 'Find invoices, dispatch updates, warranty details, and service requests in one account.'],
];

const SUPPLIER_WORKFLOW = [
  ['Discovery', 'Find matching hospital quotation requests'],
  ['Quote', 'Send price, GST, freight, and lead time'],
  ['Dispatch', 'Record shipment and upload the invoice'],
  ['Wallet', 'View earnings and request a withdrawal'],
];

const BUYING_STEPS = [
  ['Browse or request a quote', 'Browse verified listings or submit a request for quotation for your requirements.'],
  ['Compare and order', 'Compare landed costs, dispatch estimates, and warranty terms before ordering.'],
  ['Track dispatch and service', 'Follow shipment updates and raise warranty service requests when needed.'],
];

const SELLING_STEPS = [
  ['Apply and get verified', 'Submit business documents, tax details, and service coverage for review.'],
  ['List products and respond to requests', 'Publish your catalog and reply to relevant hospital quotation requests.'],
  ['Manage orders and earnings', 'Record dispatch, upload invoices, and request withdrawals from your available balance.'],
];

const SUPPORT = [
  ['Hospital registration verification', 'Use your official hospital registration number or hospital ID when applying. We use that identifier to verify your facility.'],
  ['Supplier document checks', 'Suppliers submit tax details, business proof, bank details, and service coverage for review.'],
  ['Product warranties', 'Review warranty duration and installation terms on listings and quotes before ordering.'],
  ['Service requests', 'Raise a warranty request on an eligible order, or request an on-site inspection for equipment bought elsewhere.'],
];

const HOSPITAL_FAQS = [
  ['Can I browse products before registering?', 'Yes. Anyone can browse the marketplace, filter by category, and view product specifications. Sign in with a verified hospital account to request quotes or place orders.'],
  ['What hospital ID or registration number do I need to sign up?', 'Enter the hospital registration number or hospital ID shown on your official facility record. This is the identifier used to verify your hospital.'],
  ['What is a request for quotation, and when should I use one?', 'A request for quotation (RFQ) lets you describe what you need and ask suppliers for itemised prices and terms. Use it for custom quantities or when you want to compare supplier quotes.'],
  ['Where can I see GST, transport, dispatch time, and warranty?', 'Review GST and warranty on product listings, transport and the dispatch estimate in the order summary, and any agreed terms on your quotation before ordering.'],
  ['When can my hospital cancel a paid order?', 'For orders covered by the new order policy, hospitals can cancel within 24 hours of full payment, before dispatch. Check your order details for the terms that apply.'],
  ['Can I request service for equipment bought elsewhere?', 'Yes. Select the option for equipment purchased elsewhere when raising a service request. The ₹2,500 on-site inspection fee is collected during the visit. Parts and repair work are quoted separately.'],
];

const SUPPLIER_FAQS = [
  ['Who can apply to sell, and what checks are involved?', 'Manufacturers, authorised distributors, and dealers can apply. HospiBazaar reviews tax details, business proof, bank details, and service coverage.'],
  ['How will hospital buyers discover my products?', 'Approved listings appear in marketplace search and category filters. Keep specifications, stock, and dispatch times up to date so hospitals can evaluate your listings.'],
  ['How do I receive and respond to quotation requests?', 'Check the requests in your supplier workspace. For a matching request, enter your price, GST, transport, lead time, and terms before sending your quote.'],
  ['How is the platform commission calculated?', 'Under the new order policy, the supplier fee is 5% of the order value excluding transport. A supplier cancellation in the first 24 hours is fee-free. Check the terms on your order.'],
  ['When are earnings credited, and how can I withdraw them?', 'For orders covered by the new policy, earnings are credited to your wallet when dispatch is recorded. Request a withdrawal from your available balance for review and transfer to your verified bank account.'],
  ['When should I start work after the hospital pays?', 'For orders covered by the new policy, wait until the 24-hour cancellation window after full payment has ended before starting fulfilment. Check the order status in your workspace.'],
];

const GST_RATE = 12;
const SAMPLE_QUOTES = [
  { supplier: 'Supplier A', price: 24000, transport: 600, warranty: '24 months comprehensive', dispatch: '3–5 business days', installation: 'On-site commissioning included' },
  { supplier: 'Supplier B', price: 23500, transport: 1500, warranty: '12 months standard', dispatch: '5–7 business days', installation: 'Remote guide only' },
].map((quote) => {
  const gst = quote.price * GST_RATE / 100;
  return { ...quote, gst, landedCost: quote.price + gst + quote.transport };
});

const SAMPLE_ROWS = [
  { label: 'Base price (1 infusion pump)', get: (quote) => inr(quote.price) },
  { label: `GST (${GST_RATE}%)`, get: (quote) => inr(quote.gst) },
  { label: 'Transport & handling', get: (quote) => inr(quote.transport) },
  { label: 'Total landed cost', total: true, get: (quote) => inr(quote.landedCost) },
  { label: 'Warranty', get: (quote) => quote.warranty },
  { label: 'Dispatch time', get: (quote) => quote.dispatch },
  { label: 'Installation', get: (quote) => quote.installation },
];

function SectionHeading({ id, label, title, description }) {
  return (
    <div className="hb-home-heading">
      {label && <p className="hb-home-label">{label}</p>}
      <h2 id={id}>{title}</h2>
      {description && <p>{description}</p>}
    </div>
  );
}

function ProcessCard({ label, title, steps, supplier }) {
  return (
    <div className={`hb-home-card hb-home-process${supplier ? ' hb-home-process--supplier' : ''}`}>
      <span className="hb-home-tag">{label}</span>
      <h3>{title}</h3>
      <ol>
        {steps.map(([step, description]) => (
          <li key={step}>
            <strong>{step}</strong>
            <p>{description}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

function FaqGroup({ id, title, items, openFirst = false }) {
  return (
    <div id={id} className="hb-home-faq">
      <h3>{title}</h3>
      {items.map(([question, answer], index) => (
        <details key={question} open={openFirst && index === 0}>
          <summary>{question}<ChevronDown aria-hidden="true" size={17} /></summary>
          <p>{answer}</p>
        </details>
      ))}
    </div>
  );
}

function LandingSections({ user }) {
  const hospitalAction = user ? homeFor(user) : '/register/hospital';
  const supplierAction = user ? homeFor(user) : '/register/supplier';

  return (
    <>
      <section className="hb-home-section hb-home-section--subtle" aria-labelledby="categories-heading">
        <div className="hb-home-wrap">
          <SectionHeading id="categories-heading" label="Marketplace catalog" title="Browse categories" description="Explore verified listings across hospital furniture and medical equipment." />
          <div className="hb-home-grid">
            {CATEGORY_CARDS.map(({ title, slug, image, alt, description }) => (
              <Link key={slug} to={`/marketplace?category=${slug}`} className="hb-home-card hb-home-category">
                <img src={image} alt={alt} loading="lazy" />
                <div className="hb-home-category-copy">
                  <h3>{title}</h3>
                  <p>{description}</p>
                  <span>Browse {title} <ArrowRight aria-hidden="true" size={16} /></span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section id="for-hospitals" className="hb-home-section" aria-labelledby="hospitals-heading">
        <div className="hb-home-wrap hb-home-grid hb-home-split">
          <div>
            <SectionHeading id="hospitals-heading" label="For hospitals" title="Compare the full cost before you order." description="Buy hospital furniture and medical equipment from verified suppliers. Register with your official hospital registration number or hospital ID to request quotes and compare the full cost before ordering." />
            <ul className="hb-home-benefits">
              {HOSPITAL_BENEFITS.map(([title, description]) => (
                <li key={title}>
                  <Check aria-hidden="true" size={24} />
                  <div><strong>{title}</strong><p>{description}</p></div>
                </li>
              ))}
            </ul>
            <Link className="btn" to={hospitalAction}>{user ? 'Open your workspace' : 'Register your hospital'}</Link>
          </div>
          <img className="hb-home-photo" src={operatingTable} alt="Adjustable operating theatre table" loading="lazy" />
        </div>
      </section>

      <section id="compare-quotes" className="hb-home-section hb-home-section--warm" aria-labelledby="quotes-heading">
        <div className="hb-home-wrap">
          <SectionHeading id="quotes-heading" label="Illustrative comparison" title="Side-by-side quotes for one volumetric infusion pump" description="Supplier B has a lower base price, but higher transport costs change the final total. Use these sample figures to see how landed cost and order terms compare." />
          <div className="hb-home-card hb-home-comparison">
            <table aria-labelledby="quotes-heading">
              <thead>
                <tr>
                  <th scope="col">Quote line item</th>
                  {SAMPLE_QUOTES.map(({ supplier }) => <th scope="col" key={supplier}>{supplier} <span>(sample)</span></th>)}
                </tr>
              </thead>
              <tbody>
                {SAMPLE_ROWS.map(({ label, total, get }) => (
                  <tr key={label} className={total ? 'hb-home-comparison-total' : undefined}>
                    <th scope="row">{label}</th>
                    {SAMPLE_QUOTES.map((quote) => <td key={quote.supplier}>{get(quote)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section id="for-suppliers" className="hb-home-section" aria-labelledby="suppliers-heading">
        <div className="hb-home-wrap hb-home-grid hb-home-split hb-home-split--supplier">
          <div>
            <SectionHeading id="suppliers-heading" label="For suppliers" title="Put your catalog in front of hospital buyers." description="Manufacturers, authorised distributors, and medical equipment dealers can apply. Once verified, approved products appear in marketplace search and category filters." />
            <p className="hb-home-supplier-copy">Receive matching requests for quotation (RFQs) from hospitals and respond with itemised pricing. Track orders from quote through dispatch and manage earnings from your supplier workspace.</p>
            <div className="hb-home-card hb-home-workflow">
              <h3>Supplier workflow</h3>
              <ol>
                {SUPPLIER_WORKFLOW.map(([step, description]) => (
                  <li key={step}><strong>{step}</strong><p>{description}</p></li>
                ))}
              </ol>
            </div>
            <Link className="btn" to={supplierAction}>{user ? 'Open your workspace' : 'Apply as a supplier'}</Link>
          </div>
          <img className="hb-home-photo" src={warehouse} alt="Hospital equipment warehouse preparing stretchers for dispatch" loading="lazy" />
        </div>
      </section>

      <section className="hb-home-section hb-home-section--subtle" aria-labelledby="process-heading">
        <div className="hb-home-wrap">
          <SectionHeading id="process-heading" title="How it works" description="From product discovery to dispatch and after-sales service." />
          <div className="hb-home-grid">
            <ProcessCard label="Hospital path" title="Buying for your facility" steps={BUYING_STEPS} />
            <ProcessCard label="Supplier path" title="Selling on HospiBazaar" steps={SELLING_STEPS} supplier />
          </div>
        </div>
      </section>

      <section className="hb-home-section" aria-labelledby="support-heading">
        <div className="hb-home-wrap">
          <SectionHeading id="support-heading" title="Verification and after-sales support" />
          <div className="hb-home-grid hb-home-support">
            {SUPPORT.map(([title, description]) => (
              <div key={title} className="hb-home-card"><h3>{title}</h3><p>{description}</p></div>
            ))}
          </div>
        </div>
      </section>

      <section id="faqs" className="hb-home-section hb-home-section--subtle" aria-labelledby="faq-heading">
        <div className="hb-home-wrap">
          <SectionHeading id="faq-heading" title="Frequently asked questions" />
          <div className="hb-home-grid">
            <FaqGroup title="Hospitals" items={HOSPITAL_FAQS} openFirst />
            <FaqGroup id="supplier-faqs" title="Suppliers" items={SUPPLIER_FAQS} />
          </div>
        </div>
      </section>

      {!user && (
        <section className="hb-home-section hb-home-section--cta" aria-labelledby="cta-heading">
          <div className="hb-home-wrap hb-home-cta">
            <div>
              <h2 id="cta-heading">Ready to buy for your hospital or reach hospital buyers?</h2>
              <p>Register your hospital to start comparing quotes, or apply as a supplier to list your medical catalog.</p>
            </div>
            <div className="hb-home-actions">
              <Link className="btn" to={hospitalAction}>Register your hospital</Link>
              <Link className="btn btn--quiet" to={supplierAction}>Apply as a supplier</Link>
            </div>
          </div>
        </section>
      )}
    </>
  );
}

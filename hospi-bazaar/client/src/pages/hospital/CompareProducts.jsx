import '../../styles/shared-service.css';
import '../../styles/hospital-comparison.css';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Empty, Pagination } from '../../components/common.jsx';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { Loading, TextField } from '../../components/ui.jsx';
import { inr, label, parseSpecs, useLoad } from '../../lib.js';

const FIELDS = [
  ['Supplier', (p) => p.company_name],
  ['Location', (p) => [p.supplier_city, p.supplier_state].filter(Boolean).join(', ')],
  ['Model', (p) => p.model_number],
  ['Unit price before GST', (p) => inr(p.unit_price)],
  ['GST', (p) => p.gst_rate == null ? '' : `${p.gst_rate}%`],
  ['Minimum quantity', (p) => p.min_order_qty],
  ['Availability', (p) => label(p.stock_status)],
  ['Warranty', (p) => p.warranty_months ? `${p.warranty_months} months` : ''],
];

export default function CompareProducts() {
  const [params, setParams] = useSearchParams();
  const ids = params.get('ids') || '';
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [page, setPage] = useState(1);
  const [deliveryDraft, setDeliveryDraft] = useState({ quantity: '1', address: '', city: '', state: '', pincode: '' });
  const [delivery, setDelivery] = useState(null);
  const valid = /^[1-9]\d*(,[1-9]\d*){0,2}$/.test(ids);
  const query = new URLSearchParams({ ids, page, q: search, ...delivery });
  const result = useLoad(valid ? `/products/compare?${query}` : null);
  const data = result.data;

  function select(next) {
    setPage(1);
    setSearch('');
    setDraft('');
    setParams({ ids: next.join(',') });
  }

  return (
    <div className="hb-ws-page hospital-comparison">
      <h1 className="sr-only">Compare products</h1>
      {!valid && <Empty title="Select a product to compare">
        Open a product in the Marketplace and select Compare.
      </Empty>}
      {valid && <details className="hb-ws-card">
        <summary className="hospital-comparison__disclosure">Compare delivered prices</summary>
        <form className="hb-ws-card__body hospital-comparison__freight" onSubmit={(event) => { event.preventDefault(); setDelivery({ ...deliveryDraft }); }}>
            {Object.entries({ quantity: 'Quantity per product', address: 'Delivery address', city: 'City', state: 'State', pincode: 'Pincode' }).map(([field, name]) => (
              <div className={field === 'address' ? 'hospital-comparison__address' : undefined} key={field}>
                <TextField label={name} required value={deliveryDraft[field]}
                type={field === 'quantity' ? 'number' : 'text'} min={field === 'quantity' ? 1 : undefined} max={field === 'quantity' ? 100000 : undefined}
                pattern={field === 'pincode' ? '[0-9]{6}' : undefined}
                  onChange={(event) => setDeliveryDraft({ ...deliveryDraft, [field]: event.target.value })} />
              </div>
            ))}
          <button className="btn btn--small" type="submit">Check accepted freight</button>
        </form>
      </details>}
      <ReadError {...result} />
      {valid && !data && !result.failure && <Loading />}
      {data && (
        <section className="hb-ws-card" aria-labelledby="comparison-category">
          <div className="hb-ws-card__head">
            <h2 className="hb-ws-card__title" id="comparison-category">{data.products[0].category_name}</h2>
            <span className="hb-ws-meta-pill">{data.products.length} of 3 products</span>
          </div>
          <div className="hb-ws-table-scroll" role="region" aria-labelledby="comparison-category" tabIndex={0}>
            <table className="hb-ws-table hospital-comparison__matrix">
              <thead><tr className="hb-ws-thead-row">
                <th className="hb-ws-th" scope="col">Product details</th>
                {data.products.map((p) => (
                  <th className="hb-ws-td" scope="col" key={p.id}>
                    <Link className="hb-ws-cell-strong" to={`/products/${p.slug}`}>{p.name}</Link>
                    {data.products.length > 1 && (
                      <div><button
                        type="button" className="hb-ws-action-link" aria-label={`Remove ${p.name}`}
                        onClick={() => select(data.products.filter((other) => other.id !== p.id).map((other) => other.id))}
                      >Remove</button></div>
                    )}
                  </th>
                ))}
              </tr></thead>
              <tbody>
                {FIELDS.map(([name, get]) => <tr className="hb-ws-tr" key={name}>
                  <th className="hb-ws-td" scope="row">{name}</th>
                  {data.products.map((p) => <td className="hb-ws-td" key={p.id}>{get(p) || 'Unavailable'}</td>)}
                </tr>)}
                {delivery && <tr className="hb-ws-tr">
                  <th className="hb-ws-td" scope="row">Delivered price for {delivery.quantity}</th>
                  {data.products.map((p) => <td className="hb-ws-td" key={p.id}>
                    {p.delivered_total != null
                      ? <>{inr(p.delivered_total)} <span className="muted small">({inr(p.freight)} freight)</span></>
                      : Number(delivery.quantity) < Number(p.min_order_qty) ? 'Below minimum quantity'
                        : <Link to="/hospital/transport/new" state={{
                          items: [{ product_id: p.id, quantity: Number(delivery.quantity), name: p.name }],
                          destination: { address: delivery.address, city: delivery.city, state: delivery.state, pincode: delivery.pincode },
                        }}>Request freight for this quantity</Link>}
                  </td>)}
                </tr>}
                {[...new Set(data.products.flatMap((p) => Object.keys(parseSpecs(p.specifications))))].map((key) => (
                  <tr className="hb-ws-tr" key={key}>
                    <th className="hb-ws-td" scope="row">{label(key)}</th>
                    {data.products.map((p) => <td className="hb-ws-td" key={p.id}>{parseSpecs(p.specifications)[key] || 'Unavailable'}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {valid && ids.split(',').length < 3 && (
        <section className="hb-ws-card" aria-labelledby="comparison-add-product">
          <div className="hb-ws-card__head">
            <h2 className="hb-ws-card__title" id="comparison-add-product">Add a product</h2>
          </div>
          <form className="hb-ws-card__body hospital-comparison__search" onSubmit={(event) => { event.preventDefault(); setPage(1); setSearch(draft.trim()); }}>
            <TextField type="search" label="Search this subcategory" value={draft} maxLength={100} onChange={(event) => setDraft(event.target.value)} />
            <button type="submit" className="btn btn--small">Search</button>
          </form>
          {data && <>
            <div className="hospital-comparison__candidates">
              {data.candidates.length === 0 && <p className="muted small">No other matching products.</p>}
              {data.candidates.map((p) => (
                <div className="hospital-comparison__candidate" key={p.id}>
                  <div>
                    <div className="hb-ws-cell-strong">{p.name}</div>
                    <div className="muted small">{p.company_name}</div>
                  </div>
                  <button type="button" className="btn btn--quiet btn--small" aria-label={`Add ${p.name} to comparison`}
                    onClick={() => select([...data.products.map((item) => item.id), p.id])}>Add</button>
                </div>
              ))}
            </div>
            <Pagination {...data} onPage={setPage} label="Product pages" />
          </>}
        </section>
      )}
    </div>
  );
}

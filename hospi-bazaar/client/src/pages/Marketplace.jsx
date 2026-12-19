import { ReadError } from '../components/errors/ReadError.jsx';
import { validate } from '../validation.js';
import { ValidatedForm } from '../components/ValidatedForm.jsx';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ImageOff, Search } from 'lucide-react';
import { inr, useLoad, usePageClamp, label } from '../lib.js';
import { Alert, Loading, SelectField, TextField } from '../components/ui.jsx';
import { Empty, Pagination } from '../components/common.jsx';
import FavoriteButton, { useFavoriteMembership } from '../components/FavoriteButton.jsx';
import { useAuth } from '../auth.jsx';
import VerifiedSupplierBadge from '../components/VerifiedSupplierBadge.jsx';

export default function Marketplace() {
  const [params, setParams] = useSearchParams();
  const categoryLoad = useLoad('/categories');
  const cats = categoryLoad.data;
  const urlQ = params.get('q') || '';
  const [q, setQ] = useState(urlQ);

  const rawPage = Number(params.get('page') || 1);
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const key = params.toString();
  useEffect(() => {
    setQ(urlQ);
  }, [urlQ]);
  const invalidPrice = ['min_price', 'max_price'].some(k => validate('filter', params.get(k)));
  const { data: result, error, failure, reload, isPlaceholderData, isFetching } = useLoad(invalidPrice ? null : `/products?${key}`, { refresh: false, keepPrevious: true });
  const { user } = useAuth();
  const favorite = useFavoriteMembership(result?.products.map(p => p.id) || []);

  const set = (name, value, { replace = false } = {}) => {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value); else next.delete(name);
    if (name !== 'page') next.delete('page');
    setParams(next, { replace });
  };
  usePageClamp(result, page, (last) => set('page', last > 1 ? String(last) : '', { replace: true }), isPlaceholderData);

  return (
    <div className="wrap market">
      <aside className="market__filters" aria-label="Filters">
        <ReadError compact {...categoryLoad} />
        <ValidatedForm onSubmit={(e) => { e.preventDefault(); set('q', q.trim()); }} role="search">
          <TextField rule="q" field="q" label="Search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Bed, monitor, model…" />
        </ValidatedForm>
        <SelectField rule="category" field="category" label="Category" value={params.get('category') || ''} onChange={(e) => set('category', e.target.value)}>
          <option value="">All categories</option>
          {(cats?.categories || []).map((g) => (
            <optgroup key={g.id} label={g.name}>
              <option value={g.slug}>All {g.name.toLowerCase()}</option>
              {g.children.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
            </optgroup>
          ))}
        </SelectField>
        <SelectField rule="supplier_type" field="supplier_type" label="Supplier type" value={params.get('supplier_type') || ''} onChange={(e) => set('supplier_type', e.target.value)}>
          <option value="">Any</option>
          {['manufacturer', 'brand_oem', 'authorised_dealer', 'distributor'].map((t) => <option key={t} value={t}>{label(t)}</option>)}
        </SelectField>
        <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <TextField rule="filter" field="min_price" label="Min price" inputMode="decimal" value={params.get('min_price') || ''} onChange={(e) => set('min_price', e.target.value)} />
          <TextField rule="filter" field="max_price" label="Max price" inputMode="decimal" value={params.get('max_price') || ''} onChange={(e) => set('max_price', e.target.value)} />
        </div>
        <label className="check"><input type="checkbox" checked={params.get('negotiable') === '1'} onChange={(e) => set('negotiable', e.target.checked ? '1' : '')} /><span>Open to price negotiation</span></label>
        <SelectField rule="sort" field="sort" label="Sort by" value={params.get('sort') || 'newest'} onChange={(e) => set('sort', e.target.value)}>
          <option value="newest">Newest</option><option value="price_asc">Price, low to high</option><option value="price_desc">Price, high to low</option><option value="name">Name</option>
        </SelectField>
      </aside>

      <section aria-labelledby="mp-title" className="stack">
        <div>
          <h1 id="mp-title" style={{ fontSize: '1.9rem' }}>Hospital furniture and medical equipment</h1>
          <p className="muted" style={{ marginTop: '0.4rem' }}>{result ? `${result.total} ${result.total === 1 ? 'product' : 'products'} from verified suppliers` : invalidPrice ? 'Check the price filters' : 'Loading products'}</p>
        </div>
        <ReadError compact failure={failure} reload={reload} />
        <ReadError compact {...favorite} />
        {!invalidPrice && !result && !error && <Loading />}
        {result && result.products.length === 0 && (
          <Empty title="No products match these filters" action={<button className="btn btn--quiet btn--small" onClick={() => { setQ(''); setParams({}); }}>Clear filters</button>}>
            Try a broader search, or send an RFQ and let suppliers come to you.
          </Empty>
        )}
        {result && result.products.length > 0 && (
          <>
            <div className="market__grid">
              {result.products.map((p) => (
                <div key={p.id} className="pcard-frame">
                <Link to={`/products/${p.slug}`} className="pcard">
                  <div className="pcard__img">{p.image_url ? <img src={p.image_url} alt="" loading="lazy" /> : <ImageOff size={28} aria-hidden />}</div>
                  <div className="pcard__body">
                    <span className="muted small">{p.brand_name || p.category_name}</span>
                    <span className="pcard__name">{p.name}</span>
                    <span className="pcard__price num">{inr(p.unit_price)} <span className="muted small" style={{ fontWeight: 400 }}>+ {p.gst_rate}% GST</span></span>
                    <span className="muted small">{p.company_name}, {p.supplier_city} {Boolean(p.supplier_verified) && <VerifiedSupplierBadge />}</span>
                    {p.negotiable && <span className="badge badge--ok" style={{ justifySelf: 'start' }}>Negotiable</span>}
                  </div>
                </Link>
                {user?.type === 'hospital_user' && <FavoriteButton id={p.id} name={p.name} saved={favorite.data?.ids.includes(p.id)} />}
                </div>
              ))}
            </div>
            <Pagination page={result.page} pages={result.pages} total={result.total} limit={result.limit || 12} busy={isPlaceholderData || isFetching} onPage={(p) => set('page', p > 1 ? String(p) : '')} />
          </>
        )}
        <p className="muted small"><Search size={14} style={{ display: 'inline', verticalAlign: '-2px' }} aria-hidden /> Cannot find it? <Link to="/hospital/rfqs/new">Send an RFQ</Link> and verified suppliers will quote.</p>
      </section>
    </div>
  );
}

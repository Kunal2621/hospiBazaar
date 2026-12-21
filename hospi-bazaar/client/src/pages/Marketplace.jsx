import '../styles/marketplace.css';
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
    <div className="wrap market mp-page">
      <section aria-labelledby="mp-title" className="mp-content">
        <header className="mp-header">
          <h1 id="mp-title" className="mp-title">Hospital furniture and medical equipment</h1>
          <p className="muted mp-subtitle">{result ? `${result.total} ${result.total === 1 ? 'product' : 'products'} from verified suppliers` : invalidPrice ? 'Check the price filters' : 'Loading products'}</p>
        </header>

        <aside className="market__filters mp-toolbar" aria-label="Filters">
          <ReadError compact {...categoryLoad} />
          <div className="mp-toolbar__primary">
            <ValidatedForm onSubmit={(e) => { e.preventDefault(); set('q', q.trim()); }} role="search" className="mp-search-form">
              <div className="mp-search-form__field">
                <TextField rule="q" field="q" label="Search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Bed, monitor, model…" />
              </div>
              <button type="submit" className="btn mp-search-btn">
                <Search size={15} aria-hidden />
                <span>Search</span>
              </button>
            </ValidatedForm>
            <div className="mp-toolbar__category">
              <SelectField rule="category" field="category" label="Category" value={params.get('category') || ''} onChange={(e) => set('category', e.target.value)}>
                <option value="">All categories</option>
                {(cats?.categories || []).map((g) => (
                  <optgroup key={g.id} label={g.name}>
                    <option value={g.slug}>All {g.name.toLowerCase()}</option>
                    {g.children.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
                  </optgroup>
                ))}
              </SelectField>
            </div>
          </div>
          <div className="mp-toolbar__secondary">
            <div className="mp-toolbar__field">
              <SelectField rule="supplier_type" field="supplier_type" label="Supplier type" value={params.get('supplier_type') || ''} onChange={(e) => set('supplier_type', e.target.value)}>
                <option value="">Any</option>
                {['manufacturer', 'brand_oem', 'authorised_dealer', 'distributor'].map((t) => <option key={t} value={t}>{label(t)}</option>)}
              </SelectField>
            </div>
            <div className="form-grid mp-price-grid">
              <TextField rule="filter" field="min_price" label="Min price" inputMode="decimal" value={params.get('min_price') || ''} onChange={(e) => set('min_price', e.target.value)} />
              <TextField rule="filter" field="max_price" label="Max price" inputMode="decimal" value={params.get('max_price') || ''} onChange={(e) => set('max_price', e.target.value)} />
            </div>
            <div className="mp-toolbar__field">
              <SelectField rule="sort" field="sort" label="Sort by" value={params.get('sort') || 'newest'} onChange={(e) => set('sort', e.target.value)}>
                <option value="newest">Newest</option><option value="price_asc">Price, low to high</option><option value="price_desc">Price, high to low</option><option value="name">Name</option>
              </SelectField>
            </div>
            <label className="check mp-check"><input type="checkbox" checked={params.get('negotiable') === '1'} onChange={(e) => set('negotiable', e.target.checked ? '1' : '')} /><span>Open to price negotiation</span></label>
          </div>
        </aside>

        <ReadError compact failure={failure} reload={reload} />
        <ReadError compact {...favorite} />
        {!invalidPrice && !result && !error && <Loading />}
        {result && result.products.length === 0 && (
          <Empty title="No products match these filters" action={<button type="button" className="btn btn--quiet btn--small" onClick={() => { setQ(''); setParams({}); }}>Clear filters</button>}>
            Try a broader search, or send an RFQ and let suppliers come to you.
          </Empty>
        )}
        {result && result.products.length > 0 && (
          <>
            <div className={`market__grid mp-grid${isPlaceholderData || isFetching ? ' mp-grid--busy' : ''}`}>
              {result.products.map((p) => (
                <article key={p.id} className="pcard-frame mp-card">
                  <Link to={`/products/${p.slug}`} className="pcard mp-card__link">
                    <div className="pcard__img mp-card__img">{p.image_url ? <img src={p.image_url} alt="" loading="lazy" /> : <ImageOff size={28} aria-hidden />}</div>
                    <div className="pcard__body mp-card__body">
                      <div className="mp-card__top">
                        <div className="mp-card__meta">
                          <span className="muted small mp-card__eyebrow">{p.brand_name || p.category_name}</span>
                          {p.negotiable && <span className="badge badge--ok mp-card__badge">Negotiable</span>}
                        </div>
                        <h2 className="pcard__name mp-card__name">{p.name}</h2>
                        <span className="muted small mp-card__supplier">{p.company_name}, {p.supplier_city} {Boolean(p.supplier_verified) && <VerifiedSupplierBadge />}</span>
                      </div>
                      <div className="mp-card__footer">
                        <span className="pcard__price num mp-card__price">{inr(p.unit_price)} <span className="muted small mp-card__gst">+ {p.gst_rate}% GST</span></span>
                        <span className="mp-card__details" aria-hidden="true">Details</span>
                      </div>
                    </div>
                  </Link>
                  {user?.type === 'hospital_user' && <FavoriteButton id={p.id} name={p.name} saved={favorite.data?.ids.includes(p.id)} />}
                </article>
              ))}
            </div>
            <Pagination page={result.page} pages={result.pages} total={result.total} limit={result.limit || 12} busy={isPlaceholderData || isFetching} onPage={(p) => set('page', p > 1 ? String(p) : '')} />
          </>
        )}
        <p className="muted small mp-rfq-note"><Search size={14} className="mp-rfq-note__icon" aria-hidden /> Cannot find it? <Link to="/hospital/rfqs/new">Send an RFQ</Link> and verified suppliers will quote.</p>
      </section>
    </div>
  );
}

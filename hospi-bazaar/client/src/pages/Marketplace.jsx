import '../styles/marketplace.css';
import { ReadError } from '../components/errors/ReadError.jsx';
import { validate } from '../validation.js';
import { ValidatedForm } from '../components/ValidatedForm.jsx';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ImageOff, Search } from 'lucide-react';
import { inr, useLoad, usePageClamp, label } from '../lib.js';
import { Dialog, Loading, SelectField, TextField } from '../components/ui.jsx';
import { Empty, Pagination } from '../components/common.jsx';
import FavoriteButton, { useFavoriteMembership } from '../components/FavoriteButton.jsx';
import { useAuth } from '../auth.jsx';
import VerifiedSupplierBadge from '../components/VerifiedSupplierBadge.jsx';

export default function Marketplace() {
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 800px)').matches);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 800px)');
    const resize = event => { setCompact(event.matches); setOpen(false); };
    query.addEventListener('change', resize);
    return () => query.removeEventListener('change', resize);
  }, []);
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

  const groups = cats?.categories || [];
  const category = params.get('category') || '';
  const supplierType = params.get('supplier_type') || '';
  const categoryName = groups.flatMap(group => [group, ...group.children]).find(item => item.slug === category)?.name;
  const active = [
    ['category', category && (categoryName || category)],
    ['supplier_type', supplierType && label(supplierType)],
    ['min_price', params.has('min_price') && 'Min ₹' + params.get('min_price')],
    ['max_price', params.has('max_price') && 'Max ₹' + params.get('max_price')],
    ['negotiable', params.get('negotiable') === '1' && 'Open to negotiation'],
  ].filter(([, caption]) => caption);
  const clearFilters = () => {
    const next = new URLSearchParams(params);
    active.forEach(([key]) => next.delete(key));
    next.delete('page');
    setParams(next);
  };
  const filters = <div className="mp-filter-controls">
    <ReadError compact {...categoryLoad} />
    <fieldset>
      <legend>Category</legend>
      <label><input type="radio" name="market-category" checked={!category} onChange={() => set('category', '')} />All categories</label>
      {groups.map(group => <div key={group.id} className="mp-category-group">
        <label><input type="radio" name="market-category" checked={category === group.slug}
          onChange={() => set('category', group.slug)} />All {group.name.toLowerCase()}</label>
        {group.children.map(item => <label key={item.id} className="mp-category-child">
          <input type="radio" name="market-category" checked={category === item.slug}
            onChange={() => set('category', item.slug)} />{item.name}
        </label>)}
      </div>)}
    </fieldset>
    <fieldset>
      <legend>Supplier type</legend>
      <label><input type="radio" name="market-supplier" checked={!supplierType} onChange={() => set('supplier_type', '')} />Any supplier</label>
      {['manufacturer', 'brand_oem', 'authorised_dealer', 'distributor'].map(type => <label key={type}><input type="radio" name="market-supplier" checked={supplierType === type}
        onChange={() => set('supplier_type', type)} />{label(type)}</label>)}
    </fieldset>
    <fieldset><legend>Price</legend><div className="form-grid mp-price-grid">
              <TextField rule="filter" field="min_price" label="Min price" inputMode="decimal" value={params.get('min_price') || ''} onChange={(e) => set('min_price', e.target.value)} />
              <TextField rule="filter" field="max_price" label="Max price" inputMode="decimal" value={params.get('max_price') || ''} onChange={(e) => set('max_price', e.target.value)} />
            </div></fieldset>
    <label className="mp-check">
      <input type="checkbox" checked={params.get('negotiable') === '1'}
        onChange={event => set('negotiable', event.target.checked ? '1' : '')} />Open to price negotiation
    </label>
    {active.length > 0 && <button type="button" className="btn btn--quiet btn--small" onClick={clearFilters}>Clear filters</button>}
  </div>;

  return (
    <div className="wrap market mp-page">
      <section aria-labelledby="mp-title" className="mp-content">
        <header className="mp-header">
          <h1 id="mp-title" className="mp-title">Hospital furniture and medical equipment</h1>
          <p className="muted mp-subtitle">{result ? `${result.total} ${result.total === 1 ? 'product' : 'products'} from verified suppliers` : invalidPrice ? 'Check the price filters' : 'Loading products'}</p>
        </header>

        <div className="mp-results-toolbar">
          <ValidatedForm onSubmit={(e) => { e.preventDefault(); set('q', q.trim()); }} role="search" className="mp-search-form">
              <div className="mp-search-form__field">
                <TextField rule="q" field="q" label="Search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Bed, monitor, model…" />
              </div>
              <button type="submit" className="btn">
                <Search size={15} aria-hidden />
                <span>Search</span>
              </button>
            </ValidatedForm>
          <SelectField rule="sort" field="sort" label="Sort by" value={params.get('sort') || 'newest'} onChange={(e) => set('sort', e.target.value)}>
                <option value="newest">Newest</option><option value="price_asc">Price, low to high</option><option value="price_desc">Price, high to low</option><option value="name">Name</option>
              </SelectField>
          {compact && <button type="button" className="btn btn--quiet" onClick={() => setOpen(true)}>Filters{active.length ? ' (' + active.length + ')' : ''}</button>}
        </div>
        {active.length > 0 && <div className="mp-active" aria-label="Active filters">
          {active.map(([key, caption]) => <button key={key} type="button" className="btn btn--quiet btn--small"
            aria-label={'Remove filter: ' + caption} onClick={() => set(key, '')}>{caption} <span aria-hidden>×</span></button>)}
          <button type="button" className="btn btn--quiet btn--small" onClick={clearFilters}>Clear filters</button>
        </div>}

        <div className="mp-listing">
          {compact ? <Dialog open={open} className="mp-filter-drawer" title="Filters" onClose={() => setOpen(false)}>
            {filters}
            <button type="button" className="btn" onClick={() => setOpen(false)}>View results</button>
          </Dialog> : <aside className="mp-filter-panel" aria-label="Filters">
            <h2>Filters</h2>
            {filters}
          </aside>}
          <div className="mp-results">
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
          </div>
        </div>
      </section>
    </div>
  );
}

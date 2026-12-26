import { useTableSort, SortHeader, PageSortNote, PageSortSelect } from "../../components/TableSort.jsx";
import '../../styles/hospital-favorites.css';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api.js';
import FavoriteButton from '../../components/FavoriteButton.jsx';
import { useAuth } from '../../auth.jsx';
import { Empty, Pagination } from '../../components/common.jsx';
import { HOSPITAL_BUYERS } from '../../components/layouts.jsx';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { Alert, Dialog, Loading } from '../../components/ui.jsx';
import { useLoad, usePageClamp } from '../../lib.js';

const FAVORITES_SORT_COLUMNS = [['product', 'Product'], ['availability', 'Availability']];

export default function Favorites() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canViewCart = HOSPITAL_BUYERS.includes(user?.hospitalRole);
  const [page, setPage] = useState(1);
  const [removing, setRemoving] = useState({});
  const [feedback, setFeedback] = useState('');
  const [product, setProduct] = useState(null);
  const [quantity, setQuantity] = useState('1');
  const [cartError, setCartError] = useState('');
  const [adding, setAdding] = useState(false);
  const query = useLoad('/favorites?page=' + page);
  const { data, failure, isFetching, isPlaceholderData } = query;
  usePageClamp(data, page, setPage, isPlaceholderData);
  async function addToCart(event) {
    event.preventDefault();
    if (adding || !product) return;
    setAdding(true);
    setCartError('');
    try {
      await api('/cart/items', { method: 'POST', body: { product_id: product.id, quantity: Number(quantity) } });
      setFeedback(`Added ${product.name} to your cart.`);
      setProduct(null);
    } catch (error) {
      if (error.uncertain) navigate('/hospital/cart');
      else setCartError(error.message);
    } finally {
      setAdding(false);
    }
  }
  const sort = useTableSort({ product: p => p.name, availability: p => p.slug ? "Listed" : "Unavailable" }, { enabled: true, busy: query.isPlaceholderData });
  return (
    <div className="hf-page">
      <h1 id="hf-card-heading" className="sr-only">Saved Equipment Favorites</h1>
      <ReadError compact {...query} />
      {feedback && (
        <div className="hf-feedback" role="status" aria-live="polite">
          <span>{feedback}</span>
          <button
            type="button"
            className="hf-feedback-dismiss"
            onClick={() => setFeedback('')}
          >
            Dismiss
          </button>
        </div>
      )}
      {!data && !failure && <Loading />}
      {data?.total === 0 && (
        <Empty
          title="No favorites yet"
          action={<div className="hf-header-actions">
            <Link className="btn" to="/marketplace">Browse marketplace</Link>
            {canViewCart && <Link className="btn btn--quiet" to="/hospital/rfqs/new">New RFQ</Link>}
          </div>}
        />
      )}
      {data?.favorites?.length > 0 && (
        <section className="hf-card" aria-labelledby="hf-card-heading">
          <div className="hf-card-header">
            <div className="hf-card-heading-group">
              {typeof data.total === 'number' && <span className="hf-saved-count">{data.total} saved</span>}
              <PageSortNote />
              <PageSortSelect sort={sort} columns={FAVORITES_SORT_COLUMNS} className="hf-phone-sort" />
            </div>
            <div className="hf-header-actions">
              {canViewCart && <>
                <Link className="btn btn--quiet btn--small" to="/hospital/cart">View Cart</Link>
                <Link className="btn btn--small" to="/hospital/rfqs/new">New RFQ</Link>
              </>}
            </div>
          </div>
          <div className="hf-table-wrap table-wrap" tabIndex={0} role="region" aria-label="Favorites table">
            <table role="table" className="hf-table table hospital-data-table">
              <thead>
                <tr>
                  <SortHeader sort={sort} column="product" className="hf-th hf-th--product">Product</SortHeader>
                  <SortHeader sort={sort} column="availability" className="hf-th">Availability</SortHeader>
                  <th scope="col" className="hf-th hf-th--actions">Actions</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {sort.rows(data?.favorites || []).map(p => (
                  <tr
                    role="row"
                    className={p.slug ? 'hf-row' : 'hf-row hf-row--unavailable'}
                    key={p.id}
                    hidden={Boolean(removing[p.id])}
                  >
                    <td role="cell" className="hf-td hf-td--product">
                      {p.slug ? (
                        <Link className="hf-product-link" to={'/products/' + p.slug}>
                          {p.name}
                        </Link>
                      ) : (
                        <span className="hf-product-unavailable">
                          {p.name || 'Saved product'}
                        </span>
                      )}
                    </td>
                    <td role="cell" className="hf-td">
                      {p.slug ? (
                        <span className="hf-badge hf-badge--active">Listed</span>
                      ) : (
                        <span className="hf-badge hf-badge--unavailable">Unavailable</span>
                      )}
                    </td>
                    <td role="cell" className="hf-td hf-td--actions">
                      <div className="hf-actions">
                        {canViewCart && p.slug && <>
                          <button type="button" className="hf-add" onClick={() => {
                            setCartError('');
                            setQuantity('1');
                            setProduct(p);
                          }}>Add to Cart</button>
                          <Link className="hf-action-link" to={'/hospital/rfqs/new?' + new URLSearchParams({ product: p.id, name: p.name })}>
                            Request RFQ
                          </Link>
                        </>}
                        <FavoriteButton
                          id={p.id}
                          name={p.name || 'unavailable product'}
                          saved
                          removeOnly
                          onChange={saved => {
                            setRemoving(rows => ({ ...rows, [p.id]: !saved }));
                            if (!saved) {
                              setFeedback(`Removed ${p.name || 'Saved product'} from favorites.`);
                            } else {
                              setFeedback('');
                            }
                          }}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination {...data} busy={isFetching} onPage={setPage} />
        </section>
      )}
      <Dialog open={Boolean(product)} onClose={() => { if (!adding) setProduct(null); }} title="Add to Cart">
        <form className="stack" onSubmit={addToCart}>
          <strong>{product?.name}</strong>
          <label>Quantity
            <input type="number" className="input" min="1" max="100000" step="1" required
              value={quantity} onChange={event => setQuantity(event.target.value)} />
          </label>
          {cartError && <Alert>{cartError}</Alert>}
          <div className="row">
            <button type="button" className="btn btn--quiet" disabled={adding} onClick={() => setProduct(null)}>Cancel</button>
            <button className="btn" disabled={adding}>{adding ? 'Adding…' : 'Add to Cart'}</button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

import '../../styles/hospital-favorites.css';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import FavoriteButton from '../../components/FavoriteButton.jsx';
import { useAuth } from '../../auth.jsx';
import { Empty, PageHead, Pagination } from '../../components/common.jsx';
import { HOSPITAL_BUYERS } from '../../components/layouts.jsx';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { Loading } from '../../components/ui.jsx';
import { useLoad, usePageClamp } from '../../lib.js';

export default function Favorites() {
  const { user } = useAuth();
  const canViewCart = HOSPITAL_BUYERS.includes(user?.hospitalRole);
  const [page, setPage] = useState(1);
  const [removing, setRemoving] = useState({});
  const [feedback, setFeedback] = useState('');
  const query = useLoad('/favorites?page=' + page);
  const { data, failure, isFetching, isPlaceholderData } = query;
  usePageClamp(data, page, setPage, isPlaceholderData);
  return (
    <div className="hf-page">
      {!data?.favorites?.length && <PageHead title="Favorites" />}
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
          action={<Link className="btn" to="/marketplace">Browse marketplace</Link>}
        />
      )}
      {data?.favorites?.length > 0 && (
        <section className="hf-card" aria-labelledby="hf-card-heading">
          <div className="hf-card-header">
            <div className="hf-card-heading-group">
              <h1 id="hf-card-heading" className="hf-card-title">Saved Equipment Favorites</h1>
              <p className="hf-card-sub">Your personal shortlist</p>
            </div>
            <div className="hf-header-actions">
              <Link className="hf-btn-secondary" to="/hospital">Back to Overview</Link>
              {canViewCart && <Link className="btn btn--small" to="/hospital/cart">View Cart</Link>}
            </div>
          </div>
          <div className="hf-table-wrap">
            <table className="hf-table">
              <thead>
                <tr>
                  <th scope="col" className="hf-th hf-th--product">Product</th>
                  <th scope="col" className="hf-th">Availability</th>
                  <th scope="col" className="hf-th hf-th--actions">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data?.favorites.map(p => (
                  <tr
                    className={p.slug ? 'hf-row' : 'hf-row hf-row--unavailable'}
                    key={p.id}
                    hidden={Boolean(removing[p.id])}
                  >
                    <td className="hf-td hf-td--product">
                      {p.slug ? (
                        <Link className="hf-product-link" to={'/products/' + p.slug}>
                          {p.name}
                        </Link>
                      ) : (
                        <span className="hf-product-unavailable">
                          {p.name || 'Saved product'} · Unavailable
                        </span>
                      )}
                    </td>
                    <td className="hf-td">
                      {p.slug ? (
                        <span className="hf-badge hf-badge--active">Listed</span>
                      ) : (
                        <span className="hf-badge hf-badge--unavailable">Unavailable</span>
                      )}
                    </td>
                    <td className="hf-td hf-td--actions">
                      <div className="hf-actions">
                        {p.slug && (
                          <Link className="hf-action-link" to={'/products/' + p.slug}>
                            View product
                          </Link>
                        )}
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
        </section>
      )}
      {data?.total > 0 && (
        <div className="hf-pagination">
          <Pagination {...data} busy={isFetching} onPage={setPage} />
        </div>
      )}
    </div>
  );
}

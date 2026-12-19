import { useState } from 'react';
import { Link } from 'react-router-dom';
import FavoriteButton from '../../components/FavoriteButton.jsx';
import { Empty, PageHead, Pagination } from '../../components/common.jsx';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { Loading } from '../../components/ui.jsx';
import { useLoad, usePageClamp } from '../../lib.js';

export default function Favorites() {
  const [page, setPage] = useState(1);
  const [removing, setRemoving] = useState({});
  const query = useLoad('/favorites?page=' + page);
  const { data, failure, isFetching, isPlaceholderData } = query;
  usePageClamp(data, page, setPage, isPlaceholderData);
  return <>
    <PageHead title="Favorites" sub="Products saved to your account" />
    <ReadError compact {...query} />
    {!data && !failure && <Loading />}
    {data?.total === 0 && <Empty title="No favorites yet" action={<Link className="btn" to="/marketplace">Browse marketplace</Link>} />}
    {data?.favorites.map(p => (
      <div className="panel row" key={p.id} hidden={Boolean(removing[p.id])}>
        {p.slug ? <Link to={'/products/' + p.slug}>{p.name}</Link> : <span>{p.name || 'Saved product'} · Unavailable</span>}
        <FavoriteButton id={p.id} name={p.name || 'unavailable product'} saved removeOnly
          onChange={saved => setRemoving(rows => ({ ...rows, [p.id]: !saved }))} />
      </div>
    ))}
    {data?.total > 0 && <Pagination {...data} busy={isFetching} onPage={setPage} />}
  </>;
}

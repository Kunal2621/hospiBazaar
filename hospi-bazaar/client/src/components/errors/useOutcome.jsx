import { useState } from 'react';
import { Link } from 'react-router-dom';

// An ambiguous write is never a retry instruction. Keep the original draft mounted.
export function useOutcome(reload, statusPath, key = 'current', onReviewed) {
  const [unknown, setUnknown] = useState([]);
  const held = unknown.includes(key);
  const [checking, setChecking] = useState(false);
  function uncertain(error) {
    if (!error?.uncertain) return false;
    setUnknown(keys => keys.includes(key) ? keys : [...keys, key]);
    return true;
  }
  async function review() {
    setChecking(true);
    try {
      if (await reload()) {
        setUnknown(keys => keys.filter(item => item !== key));
        onReviewed?.(key);
      }
    } finally { setChecking(false); }
  }
  const notice = held && (
    <div className="alert alert--warn" role="alert">
      <div>
        <p>We couldn’t confirm the outcome. Check the current status before submitting again.</p>
        {statusPath && <Link className="btn btn--quiet" to={statusPath}>Check orders</Link>}
        {reload && <button className="btn btn--quiet" type="button" onClick={review} disabled={checking}>
          {checking ? 'Checking…' : 'Refresh and review'}
        </button>}
      </div>
    </div>
  );
  return { held, uncertain, notice };
}

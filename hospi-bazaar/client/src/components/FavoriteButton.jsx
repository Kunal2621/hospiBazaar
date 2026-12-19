import { useRef, useState } from 'react';
import { Heart } from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { invalidatePrefixes, queryClient } from '../query.js';
import { useLoad } from '../lib.js';
import { useToast } from './ui.jsx';

export function useFavoriteMembership(ids) {
  const { user } = useAuth();
  const key = ids.join(',');
  return useLoad(user?.type === 'hospital_user' && key ? '/favorites/membership?ids=' + key : null, { refresh: false });
}

export default function FavoriteButton({ id, name, saved, removeOnly = false, onChange }) {
  const toast = useToast();
  const busy = useRef(false);
  const [optimistic, setOptimistic] = useState(null);
  const active = optimistic ?? saved;

  async function toggle() {
    if (busy.current || saved === undefined) return;
    const next = !active;
    busy.current = true;
    setOptimistic(next);
    if (removeOnly) onChange?.(next);
    try {
      await api('/favorites/' + id, { method: next ? 'PUT' : 'DELETE' });
      await invalidatePrefixes(queryClient, ['/favorites']);
    } catch (error) {
      if (removeOnly) onChange?.(active);
      if (error.kind !== 'cancelled') toast(error.message, 'bad');
    } finally {
      busy.current = false;
      setOptimistic(null);
    }
  }

  return <button type="button" className="btn btn--quiet btn--small favorite-button"
    aria-label={removeOnly ? 'Remove ' + name + ' from favorites' : 'Favorite ' + name}
    aria-pressed={removeOnly ? undefined : Boolean(active)}
    disabled={saved === undefined || optimistic !== null} onClick={toggle}>
    <Heart size={18} fill={active ? 'currentColor' : 'none'} aria-hidden="true" />
    {removeOnly && 'Remove'}
  </button>;
}

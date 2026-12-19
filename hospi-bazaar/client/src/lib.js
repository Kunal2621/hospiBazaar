import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import { useAuth } from './auth.jsx';
import { buildQueryKey, scopeKeyFor, staleTimeFor } from './query.js';
import { isRealtimeConnected } from './realtime.js';

export const inr = (n) => (n === null || n === undefined || n === '' ? '' : `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`);
export const dateText = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
export const dateTimeText = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
const ACRONYMS = new Set(['oem', 'iso', 'cdsco', 'gst', 'gstin', 'pan', 'hsn', 'rfq', 'ifsc', 'utr', 'emi']);
export const label = (s) => {
  const words = String(s || '').replace(/_/g, ' ').trim().split(/\s+/).filter(Boolean);
  return words.map((w, i) => {
    const low = w.toLowerCase();
    if (ACRONYMS.has(low)) return low.toUpperCase();
    return i === 0 ? low.charAt(0).toUpperCase() + low.slice(1) : low;
  }).join(' ');
};

export function parseSpecs(val) {
  if (!val) return {};
  let obj = val;
  if (typeof obj === 'string') {
    try { obj = JSON.parse(obj); } catch { return {}; }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  return Object.fromEntries(
    Object.entries(obj)
      .filter(([k]) => String(k).trim())
      .map(([k, v]) => [String(k), v == null ? '' : String(v)])
  );
}

/** Run fn when the tab regains focus and periodically while visible (relaxed when SSE is connected). */
export function useAutoRefresh(fn, ms = 20000) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const run = () => { if (!document.hidden) ref.current(); };
    const t = setInterval(() => {
      if (!isRealtimeConnected()) run();
    }, ms);
    const safety = setInterval(run, Math.max(ms, 60000));
    document.addEventListener('visibilitychange', run);
    window.addEventListener('focus', run);
    return () => {
      clearInterval(t);
      clearInterval(safety);
      document.removeEventListener('visibilitychange', run);
      window.removeEventListener('focus', run);
    };
  }, [ms]);
}

/** A failed refresh retains drafts and stops background retries until manual recovery. */
export function useLoad(path, { refresh = true, keepPrevious = false } = {}) {
  const auth = useAuth();
  const scope = scopeKeyFor(auth?.user);
  const queryKey = useMemo(() => (path ? buildQueryKey(path, scope) : ['disabled', '', '']), [path, scope]);
  const staleTime = useMemo(() => (path ? staleTimeFor(path) : 0), [path]);
  const paused = useRef(false);

  const query = useQuery({
    queryKey,
    enabled: Boolean(path),
    staleTime,
    queryFn: ({ signal }) => api(path, { signal }),
    placeholderData: keepPrevious
      ? (previousData, previousQuery) => {
          if (!previousQuery) return undefined;
          const prevKey = previousQuery.queryKey;
          // Only retain previous rows within the same identity scope and list endpoint.
          return prevKey?.[0] === queryKey[0] && prevKey?.[1] === queryKey[1] ? previousData : undefined;
        }
      : undefined,
  });

  useEffect(() => {
    paused.current = false;
  }, [path, scope]);

  useEffect(() => {
    if (query.error) paused.current = true;
    else if (query.isSuccess) paused.current = false;
  }, [query.error, query.isSuccess, query.errorUpdatedAt, query.dataUpdatedAt]);

  const refetchRef = useRef(query.refetch);
  refetchRef.current = query.refetch;

  const load = useCallback(async () => {
    if (!path) return undefined;
    const result = await refetchRef.current();
    if (result.isSuccess) {
      paused.current = false;
      return result.data;
    }
    paused.current = true;
    return undefined;
  }, [path]);

  useAutoRefresh(() => {
    if (refresh && path && !paused.current && !query.isFetching) {
      refetchRef.current();
    }
  });

  const failure = path ? (query.error ?? null) : null;
  const hideData = Boolean(failure && [401, 403, 404, 410].includes(failure.status));
  const data = !path || hideData ? null : (query.data ?? null);
  return {
    data,
    error: failure?.message || '',
    failure,
    reload: load,
    isFetching: query.isFetching,
    isPlaceholderData: query.isPlaceholderData,
  };
}

/** Clamp local/URL page state back to the last valid page when rows are deleted or a link is out of range. */
export function usePageClamp(data, page, setPage, isPlaceholderData = false) {
  useEffect(() => {
    if (isPlaceholderData || !data || typeof data.pages !== 'number') return;
    const maxPage = Math.max(1, data.pages);
    if (page > maxPage) setPage(maxPage);
  }, [data, page, setPage, isPlaceholderData]);
}

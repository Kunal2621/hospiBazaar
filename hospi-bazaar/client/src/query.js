import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Task 01: failed reads pause until explicit manual recovery (no auto-retry).
      retry: false,
      retryOnMount: false,
      // Task 01: reconnect/focus/remount never silently retries failed cached reads.
      // Views that want live polling opt in via useLoad's refresh flag.
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      refetchOnMount: (query) => query.state.status !== 'error' || query.state.error?.kind === 'cancelled',
      staleTime: 30_000,
      gcTime: 5 * 60_000,
    },
    mutations: {
      // Never automatically retry writes (payment, checkout, approvals, edits).
      retry: false,
    },
  },
});

export function scopeKeyFor(user) {
  if (!user || !user.type) return 'anon';
  if (user.type === 'admin') return `admin:${user.id ?? ''}:${user.adminRole || ''}`;
  if (user.type === 'hospital_user') return `hospital:${user.hospitalId ?? ''}:${user.id ?? ''}:${user.hospitalRole || ''}`;
  if (user.type === 'supplier_user') return `supplier:${user.supplierId ?? ''}:${user.id ?? ''}:${user.supplierRole || ''}`;
  return `user:${user.id ?? ''}`;
}

export function splitPath(path) {
  const raw = String(path || '');
  const idx = raw.indexOf('?');
  if (idx === -1) return { pathname: raw, search: '' };
  const pathname = raw.slice(0, idx);
  const params = new URLSearchParams(raw.slice(idx + 1));
  params.sort();
  return { pathname, search: params.toString() };
}

export function isPublicPath(pathname) {
  return pathname === '/products' ||
    pathname.startsWith('/products/') ||
    pathname === '/categories' ||
    pathname === '/brands' ||
    pathname.startsWith('/terms/');
}

export function buildQueryKey(path, scope = 'anon') {
  const { pathname, search } = splitPath(path);
  const partition = isPublicPath(pathname) ? 'public' : (scope || 'anon');
  return [partition, pathname, search];
}

export function staleTimeFor(path) {
  const { pathname } = splitPath(path);
  if (pathname === '/categories' || pathname === '/brands' || pathname.startsWith('/terms/') || pathname === '/supplier/products/categories') {
    return 5 * 60_000;
  }
  if (pathname === '/products' || pathname.startsWith('/products/')) return 60_000;
  if (pathname === '/notifications' || pathname === '/notifications/unread-count') return 15_000;
  if (pathname === '/cart') return 10_000;
  return 30_000;
}

const ORDER_PAYMENT_PREFIXES = ['/orders', '/summary', '/admin/stats', '/admin/payouts', '/reports/summary'];

const INVALIDATION_RULES = [
  [/^\/favorites(?:\/|$)/, ['/favorites']],
  [/^\/cart(?:\/|$)/, ['/cart', '/summary', '/orders', '/admin/manual-requests', '/admin/stats', '/negotiations']],
  [/^\/orders\/\d+\/pay$/, (data) => (data?.status === 'captured' ? ORDER_PAYMENT_PREFIXES : [])],
  [/^\/orders\/\d+\/payment-status$/, ORDER_PAYMENT_PREFIXES],
  [/^\/orders(?:\/|$)/, ['/orders', '/summary', '/admin/stats', '/admin/payouts', '/admin/disputes', '/warranties', '/reports/summary']],
  [/^\/payments\/(?:verify|mock-capture)$/, ORDER_PAYMENT_PREFIXES],
  [/^\/rfqs(?:\/|$)/, ['/rfqs', '/supplier/rfqs', '/summary', '/orders', '/admin/manual-requests', '/admin/stats']],
  [/^\/supplier\/rfqs(?:\/|$)/, ['/supplier/rfqs', '/rfqs', '/summary']],
  [/^\/negotiations(?:\/|$)/, ['/negotiations', '/summary', '/cart']],
  [/^\/supplier\/products(?:\/|$)/, ['/supplier/products', '/products', '/admin/products', '/admin/stats', '/summary']],
  [/^\/admin\/products(?:\/|$)/, ['/admin/products', '/products', '/supplier/products', '/admin/stats', '/summary', '/admin/analytics', '/admin/audit-logs', '/admin/categories']],
  [/^\/admin\/categories(?:\/|$)/, ['/admin/categories', '/categories', '/supplier/products/categories', '/products', '/admin/audit-logs']],
  [/^\/admin\/suppliers(?:\/|$)/, ['/admin/suppliers', '/admin/stats', '/admin/lookup/suppliers', '/products', '/suppliers/me', '/suppliers/me/checklist', '/admin/analytics', '/admin/audit-logs']],
  [/^\/admin\/hospitals(?:\/|$)/, ['/admin/hospitals', '/admin/stats', '/admin/lookup/hospitals', '/hospitals/me', '/admin/analytics', '/admin/audit-logs']],
  [/^\/admin\/(?:manual-requests|orders)(?:\/|$)/, ['/admin/manual-requests', '/orders', '/admin/stats', '/summary', '/admin/payouts', '/reports/summary', '/admin/analytics', '/admin/suppliers/performance', '/admin/audit-logs']],
  [/^\/admin\/payouts(?:\/|$)/, ['/admin/payouts', '/orders', '/admin/stats', '/summary', '/reports/summary', '/admin/analytics', '/admin/audit-logs']],
  [/^\/admin\/disputes(?:\/|$)/, ['/admin/disputes', '/orders', '/admin/payouts', '/admin/stats', '/summary', '/reports/summary', '/admin/analytics', '/admin/suppliers/performance', '/admin/audit-logs']],
  [/^\/admin\/settings(?:\/|$)/, ['/admin/settings', '/products', '/admin/audit-logs']],
  [/^\/admin\/users(?:\/|$)/, ['/admin/users', '/admin/audit-logs']],
  [/^\/team(?:\/|$)/, ['/team']],
  [/^\/warranties(?:\/|$)/, ['/warranties', '/service-requests']],
  [/^\/service-requests(?:\/|$)/, ['/service-requests', '/warranties', '/summary']],
  [/^\/notifications(?:\/|$)/, ['/notifications']],
  [/^\/hospitals\/me(?:\/|$)/, ['/hospitals/me', '/admin/hospitals', '/admin/stats']],
  [/^\/suppliers\/me(?:\/|$)/, ['/suppliers/me', '/suppliers/me/checklist', '/admin/suppliers', '/admin/stats']],
];

export function invalidationPrefixesFor(path, data) {
  const { pathname } = splitPath(path);
  for (const [pattern, prefixes] of INVALIDATION_RULES) {
    if (pattern.test(pathname)) return typeof prefixes === 'function' ? prefixes(data) : prefixes;
  }
  return [];
}

function matchesPrefix(pathname, prefix) {
  return pathname === prefix || pathname.startsWith(prefix + '/');
}

function isPausedErrorQuery(query) {
  return query.state?.status === 'error' && query.state?.error?.kind !== 'cancelled';
}

export function invalidatePrefixes(client, prefixes) {
  if (!prefixes || prefixes.length === 0) return Promise.resolve();
  return client.invalidateQueries({
    predicate: (query) => {
      const pathname = query.queryKey?.[1];
      return typeof pathname === 'string' && prefixes.some((prefix) => matchesPrefix(pathname, prefix));
    },
  });
}

/**
 * Safe realtime invalidation:
 * - Refetches only active (mounted), non-errored matching queries.
 * - Marks inactive non-errored matching queries stale without bursting background requests.
 * - Never auto-retries failed reads paused by Task 01 error handling.
 */
export function invalidateActivePrefixes(client, prefixes) {
  if (!prefixes || prefixes.length === 0) return Promise.resolve();
  const matches = (query) => {
    const pathname = query.queryKey?.[1];
    return typeof pathname === 'string'
      && !isPausedErrorQuery(query)
      && prefixes.some((prefix) => matchesPrefix(pathname, prefix));
  };
  return Promise.all([
    client.invalidateQueries({ refetchType: 'active', predicate: matches }),
    client.invalidateQueries({ refetchType: 'none', predicate: matches }),
  ]);
}

/** Safe resync after a reconnect gap or server restart (never retries paused failed reads). */
export function resyncQueries(client) {
  const eligible = (query) => !isPausedErrorQuery(query);
  return Promise.all([
    client.invalidateQueries({ refetchType: 'active', predicate: eligible }),
    client.invalidateQueries({ refetchType: 'none', predicate: eligible }),
  ]);
}

export function invalidateForMutation(path, data) {
  return invalidatePrefixes(queryClient, invalidationPrefixesFor(path, data));
}

export function clearPrivateCache(client = queryClient) {
  client.cancelQueries({ predicate: (query) => query.queryKey?.[0] !== 'public' });
  client.removeQueries({ predicate: (query) => query.queryKey?.[0] !== 'public' });
}

export function withPageParams(basePath, { page = 1, limit = 20, ...filters } = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  if (page && page > 1) params.set('page', String(page));
  if (limit) params.set('limit', String(limit));
  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QueryClient } from '@tanstack/react-query';
import {
  queryClient,
  scopeKeyFor,
  buildQueryKey,
  staleTimeFor,
  invalidationPrefixesFor,
  invalidatePrefixes,
  clearPrivateCache,
  withPageParams,
} from '../../src/query.js';
import { api, setToken, onMutationSuccess } from '../../src/api.js';

function storageShim() {
  const map = new Map();
  globalThis.sessionStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  };
}

test('queryClient defaults disable automatic retry and silent reconnect refetch', () => {
  const opts = queryClient.getDefaultOptions();
  assert.equal(opts.queries.retry, false);
  assert.equal(opts.queries.retryOnMount, false);
  assert.equal(opts.queries.refetchOnWindowFocus, false);
  assert.equal(opts.queries.refetchOnReconnect, false);
  assert.equal(opts.mutations.retry, false);
  assert.equal(typeof opts.queries.refetchOnMount, 'function');
  assert.equal(opts.queries.refetchOnMount({ state: { status: 'error', error: { status: 503, kind: 'http' } } }), false);
  assert.equal(opts.queries.refetchOnMount({ state: { status: 'error', error: { status: 429, kind: 'http' } } }), false);
  assert.equal(opts.queries.refetchOnMount({ state: { status: 'error', error: { status: 0, kind: 'cancelled' } } }), true);
  assert.equal(opts.queries.refetchOnMount({ state: { status: 'success', error: null } }), true);
  assert.equal(opts.queries.refetchOnMount({ state: { status: 'pending', error: null } }), true);
});

test('scopeKeyFor isolates anon, roles, users and tenants', () => {
  assert.equal(scopeKeyFor(null), 'anon');
  assert.equal(scopeKeyFor({}), 'anon');
  const h1 = scopeKeyFor({ type: 'hospital_user', id: 10, hospitalId: 1, hospitalRole: 'hospital_admin' });
  const h2 = scopeKeyFor({ type: 'hospital_user', id: 10, hospitalId: 2, hospitalRole: 'hospital_admin' });
  const hRole = scopeKeyFor({ type: 'hospital_user', id: 10, hospitalId: 1, hospitalRole: 'doctor' });
  const s1 = scopeKeyFor({ type: 'supplier_user', id: 10, supplierId: 1, supplierRole: 'owner' });
  const a1 = scopeKeyFor({ type: 'admin', id: 10, adminRole: 'super_admin' });
  assert.equal(new Set([h1, h2, hRole, s1, a1, 'anon']).size, 6);
});

test('buildQueryKey normalizes query params and separates public vs private partitions', () => {
  const k1 = buildQueryKey('/products?page=2&q=bed', 'hospital:1:10:hospital_admin');
  const k2 = buildQueryKey('/products?q=bed&page=2', 'anon');
  assert.deepEqual(k1, k2);
  assert.equal(k1[0], 'public');

  const p1 = buildQueryKey('/orders?status=paid&page=1', 'hospital:1:10:hospital_admin');
  const p2 = buildQueryKey('/orders?page=1&status=paid', 'hospital:2:11:hospital_admin');
  assert.notDeepEqual(p1, p2);
  assert.equal(p1[1], '/orders');
  assert.equal(p1[2], 'page=1&status=paid');

  assert.equal(buildQueryKey('/categories', 'hospital:1:10:doctor')[0], 'public');
  assert.equal(buildQueryKey('/brands', 'supplier:1:20:owner')[0], 'public');
  assert.equal(buildQueryKey('/terms/buyer', 'anon')[0], 'public');
  assert.equal(buildQueryKey('/supplier/products', 'supplier:1:20:owner')[0], 'supplier:1:20:owner');
});

test('staleTimeFor distinguishes lookups, catalog, notifications, cart and default lists', () => {
  assert.equal(staleTimeFor('/categories'), 5 * 60_000);
  assert.equal(staleTimeFor('/supplier/products/categories'), 5 * 60_000);
  assert.equal(staleTimeFor('/products?page=1'), 60_000);
  assert.equal(staleTimeFor('/notifications/unread-count'), 15_000);
  assert.equal(staleTimeFor('/cart'), 10_000);
  assert.equal(staleTimeFor('/orders?page=1'), 30_000);
});

test('invalidationPrefixesFor maps commercial mutations accurately and keeps pay initiation clean', () => {
  assert.deepEqual(invalidationPrefixesFor('/orders/42/pay'), []);
  assert.deepEqual(invalidationPrefixesFor('/orders/42/pay', null), []);
  assert.deepEqual(invalidationPrefixesFor('/orders/42/pay', { razorpay_order_id: 'order_123', amount: 5000 }), []);
  assert.deepEqual(invalidationPrefixesFor('/orders/42/pay', { status: 'pending' }), []);
  assert.deepEqual(
    invalidationPrefixesFor('/orders/42/pay', { status: 'captured' }),
    ['/orders', '/summary', '/admin/stats', '/admin/payouts', '/reports/summary']
  );
  assert.ok(invalidationPrefixesFor('/orders/42/payment-status').includes('/orders'));
  assert.ok(invalidationPrefixesFor('/orders/42/confirm').includes('/summary'));
  assert.ok(invalidationPrefixesFor('/orders/42/dispute').includes('/admin/disputes'));
  assert.ok(invalidationPrefixesFor('/payments/verify').includes('/admin/payouts'));
  assert.ok(invalidationPrefixesFor('/cart/checkout').includes('/admin/manual-requests'));
  assert.ok(invalidationPrefixesFor('/cart/items/negotiated').includes('/negotiations'));
  assert.ok(invalidationPrefixesFor('/admin/products/9/approve').includes('/products'));
  assert.ok(invalidationPrefixesFor('/admin/suppliers/5/verify').includes('/admin/lookup/suppliers'));
  assert.ok(invalidationPrefixesFor('/admin/hospitals/5/verify').includes('/admin/lookup/hospitals'));
  assert.ok(invalidationPrefixesFor('/admin/users/7/suspend').includes('/admin/users'));
  assert.ok(invalidationPrefixesFor('/notifications/read-all').includes('/notifications'));
  assert.deepEqual(invalidationPrefixesFor('/auth/login'), []);
  assert.deepEqual(invalidationPrefixesFor('/uploads'), []);
});

test('invalidatePrefixes matches exact prefix and child paths without sibling leakage', async () => {
  const qc = new QueryClient();
  const kList = buildQueryKey('/orders?page=1', 'hospital:1:1:hospital_admin');
  const kDetail = buildQueryKey('/orders/5', 'hospital:1:1:hospital_admin');
  const kSibling = buildQueryKey('/orders-other', 'hospital:1:1:hospital_admin');
  qc.setQueryData(kList, { orders: [] });
  qc.setQueryData(kDetail, { order: { id: 5 } });
  qc.setQueryData(kSibling, { x: 1 });

  await invalidatePrefixes(qc, ['/orders']);
  assert.equal(qc.getQueryState(kList).isInvalidated, true);
  assert.equal(qc.getQueryState(kDetail).isInvalidated, true);
  assert.equal(qc.getQueryState(kSibling).isInvalidated, false);
});

test('clearPrivateCache removes all private tenant data and keeps only public cache', () => {
  const qc = new QueryClient();
  const pubKey = buildQueryKey('/categories', 'anon');
  const hKey = buildQueryKey('/orders?page=1', 'hospital:1:1:hospital_admin');
  const sKey = buildQueryKey('/supplier/products', 'supplier:2:5:owner');
  const aKey = buildQueryKey('/admin/users', 'admin:9:super_admin');
  qc.setQueryData(pubKey, { categories: [1] });
  qc.setQueryData(hKey, { orders: [1] });
  qc.setQueryData(sKey, { products: [1] });
  qc.setQueryData(aKey, { users: [1] });

  clearPrivateCache(qc);
  assert.deepEqual(qc.getQueryData(pubKey), { categories: [1] });
  assert.equal(qc.getQueryData(hKey), undefined);
  assert.equal(qc.getQueryData(sKey), undefined);
  assert.equal(qc.getQueryData(aKey), undefined);
});

test('concurrent fetchQuery calls with equivalent normalized keys deduplicate to one call', async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let calls = 0;
  const fetcher = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 15));
    return { products: [{ id: 1 }], total: 1, page: 1, pages: 1, limit: 12 };
  };
  const [a, b] = await Promise.all([
    qc.fetchQuery({ queryKey: buildQueryKey('/products?page=1&sort=newest', 'anon'), queryFn: fetcher }),
    qc.fetchQuery({ queryKey: buildQueryKey('/products?sort=newest&page=1', 'anon'), queryFn: fetcher }),
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(a, b);
});

test('withPageParams omits empty filters and page 1 while preserving active params', () => {
  assert.equal(withPageParams('/orders', { page: 1, limit: 20, status: '' }), '/orders?limit=20');
  assert.equal(withPageParams('/orders', { page: 3, limit: 20, status: 'paid' }), '/orders?status=paid&page=3&limit=20');
  assert.equal(withPageParams('/admin/users', { page: 2, limit: 20, type: 'admin', q: 'asha' }), '/admin/users?type=admin&q=asha&page=2&limit=20');
});

test('api onMutationSuccess fires only for successful same-session writes and forwards response data', async () => {
  storageShim();
  const originalFetch = globalThis.fetch;
  const events = [];
  const off = onMutationSuccess((path, method, data) => events.push([method, path, data]));
  try {
    setToken('tok-1');
    globalThis.fetch = async (_url, init) => {
      if (init.method === 'GET') {
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (_url.endsWith('/fail')) {
        return new Response(JSON.stringify({ error: 'Bad' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
      }
      if (_url.endsWith('/pay-init')) {
        return new Response(JSON.stringify({ razorpay_order_id: 'order_abc', amount: 5000 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (_url.endsWith('/pay-captured')) {
        return new Response(JSON.stringify({ status: 'captured' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (_url.endsWith('/stale')) {
        setToken('tok-2');
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };

    await api('/orders?page=1');
    assert.deepEqual(events, []);

    await assert.rejects(() => api('/fail', { method: 'POST', body: {} }));
    assert.deepEqual(events, []);

    await api('/orders/1/confirm', { method: 'POST', body: {} });
    await api('/pay-init', { method: 'POST', body: {} });
    await api('/pay-captured', { method: 'POST', body: {} });
    assert.deepEqual(events, [
      ['POST', '/orders/1/confirm', { ok: true }],
      ['POST', '/pay-init', { razorpay_order_id: 'order_abc', amount: 5000 }],
      ['POST', '/pay-captured', { status: 'captured' }],
    ]);

    await assert.rejects(() => api('/stale', { method: 'POST', body: {} }), (e) => e.kind === 'cancelled');
    assert.equal(events.length, 3);
  } finally {
    off();
    globalThis.fetch = originalFetch;
    setToken(null);
  }
});

test('POST /orders/:id/pay invalidates order/summary/payout/reports caches only when captured', async () => {
  const { invalidateForMutation } = await import('../../src/query.js');
  const scope = 'hospital:1:1:hospital_admin';
  const keys = [
    buildQueryKey('/orders?page=1', scope),
    buildQueryKey('/orders/42', scope),
    buildQueryKey('/summary', scope),
    buildQueryKey('/admin/stats', 'admin:9:super_admin'),
    buildQueryKey('/admin/payouts?status=eligible', 'admin:9:super_admin'),
    buildQueryKey('/reports/summary?from=2026-01-01&to=2026-12-31', scope),
  ];
  for (const k of keys) queryClient.setQueryData(k, { cached: true });

  await invalidateForMutation('/orders/42/pay', { razorpay_order_id: 'order_123', amount: 1000 });
  for (const k of keys) assert.equal(queryClient.getQueryState(k).isInvalidated, false);

  await invalidateForMutation('/orders/42/pay', { status: 'pending' });
  for (const k of keys) assert.equal(queryClient.getQueryState(k).isInvalidated, false);

  await invalidateForMutation('/orders/42/pay', { status: 'captured' });
  for (const k of keys) assert.equal(queryClient.getQueryState(k).isInvalidated, true);

  clearPrivateCache(queryClient);
});

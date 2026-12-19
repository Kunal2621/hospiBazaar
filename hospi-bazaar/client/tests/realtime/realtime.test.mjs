import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QueryClient } from '@tanstack/react-query';
import {
  buildQueryKey,
  invalidateActivePrefixes,
  resyncQueries,
} from '../../src/query.js';
import {
  backoffDelayMs,
  createRealtimeClient,
  createSseParser,
  isPublicCatalogRoute,
} from '../../src/realtime.js';

function makeStreamResponse(chunks, { status = 200 } = {}) {
  const enc = new TextEncoder();
  const body = new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(enc.encode(c));
      controller.close();
    },
  });
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

test('createSseParser handles split chunks, CRLF, comments, multiline data and malformed JSON', () => {
  const events = [];
  const parse = createSseParser((e) => events.push(e));

  parse(': connected\r\n');
  parse('id: ep1:1\r\nevent: invali');
  parse('date\r\ndata: {"prefixes":["/orders"]}\r\n\r\n');
  parse('id: bad\0id\nevent: notice\ndata: line1\ndata: line2\n\n');
  parse('event: empty\n\n');
  parse('data: {not-json}\n\n');

  assert.equal(events.length, 3);
  assert.deepEqual(events[0], { event: 'invalidate', id: 'ep1:1', data: { prefixes: ['/orders'] } });
  assert.deepEqual(events[1], { event: 'notice', id: null, data: 'line1\nline2' });
  assert.deepEqual(events[2], { event: 'message', id: null, data: '{not-json}' });
});

test('backoffDelayMs scales monotonically with jitter and caps at 15s base', () => {
  assert.equal(backoffDelayMs(0, () => 0), 1000);
  assert.equal(backoffDelayMs(1, () => 0), 2000);
  assert.equal(backoffDelayMs(2, () => 0), 4000);
  assert.equal(backoffDelayMs(3, () => 0), 8000);
  assert.equal(backoffDelayMs(4, () => 0), 15000);
  assert.equal(backoffDelayMs(99, () => 0), 15000);
  assert.equal(backoffDelayMs(99, () => 1), 18750);
});

test('isPublicCatalogRoute only allows marketplace and product detail routes', () => {
  assert.equal(isPublicCatalogRoute('/marketplace'), true);
  assert.equal(isPublicCatalogRoute('/products/icu-bed-1'), true);
  assert.equal(isPublicCatalogRoute('/'), false);
  assert.equal(isPublicCatalogRoute('/login'), false);
  assert.equal(isPublicCatalogRoute('/hospital'), false);
  assert.equal(isPublicCatalogRoute('/supplier/products'), false);
  assert.equal(isPublicCatalogRoute('/admin'), false);
});

test('invalidateActivePrefixes skips paused errors, avoids sibling leakage and marks inactive stale without refetch', async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const scope = 'hospital:1:1:hospital_admin';
  const kActive = buildQueryKey('/orders?page=1', scope);
  const kSibling = buildQueryKey('/orders-other', scope);
  const kInactive = buildQueryKey('/orders/99', scope);
  const kErrored = buildQueryKey('/orders/55', scope);
  const kCancelled = buildQueryKey('/orders/77', scope);

  let activeCalls = 0;
  let inactiveCalls = 0;
  let errorCalls = 0;
  let cancelledCalls = 0;

  const opts = (fn) => ({ queryFn: fn, staleTime: 60_000, gcTime: 60_000 });
  const unsubActive = qc.getQueryCache().build(qc, { queryKey: kActive, ...opts(async () => (++activeCalls, { ok: true })) });
  const obsActive = unsubActive;
  const sub = { onQueryUpdate: () => {}, options: {} };
  obsActive.addObserver(sub);
  await obsActive.fetch();

  const qSibling = qc.getQueryCache().build(qc, { queryKey: kSibling, ...opts(async () => ({ s: 1 })) });
  await qSibling.fetch();

  const qInactive = qc.getQueryCache().build(qc, { queryKey: kInactive, ...opts(async () => (++inactiveCalls, { i: 1 })) });
  await qInactive.fetch();

  const qErrored = qc.getQueryCache().build(qc, {
    queryKey: kErrored,
    ...opts(async () => {
      errorCalls += 1;
      const err = new Error('down');
      err.kind = 'http';
      err.status = 503;
      throw err;
    }),
  });
  qErrored.addObserver(sub);
  await assert.rejects(() => qErrored.fetch());

  const qCancelled = qc.getQueryCache().build(qc, {
    queryKey: kCancelled,
    ...opts(async () => {
      cancelledCalls += 1;
      if (cancelledCalls === 1) {
        const err = new Error('cancelled');
        err.kind = 'cancelled';
        throw err;
      }
      return { ok: true };
    }),
  });
  qCancelled.addObserver(sub);
  await assert.rejects(() => qCancelled.fetch());

  await invalidateActivePrefixes(qc, ['/orders']);
  await new Promise((r) => setTimeout(r, 20));

  assert.equal(activeCalls, 2, 'active non-errored query should refetch');
  assert.equal(inactiveCalls, 1, 'inactive query should only be marked stale');
  assert.equal(qInactive.state.isInvalidated, true);
  assert.equal(qSibling.state.isInvalidated, false, 'sibling prefix must not be invalidated');
  assert.equal(errorCalls, 1, 'paused Task 01 failed read must not auto-retry');
  assert.equal(cancelledCalls, 2, 'cancelled query may refetch');

  obsActive.removeObserver(sub);
  qErrored.removeObserver(sub);
  qCancelled.removeObserver(sub);
  qc.clear();
});

test('resyncQueries does not retry paused failed reads', async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const sub = { onQueryUpdate: () => {}, options: {} };
  let okCalls = 0;
  let errCalls = 0;

  const qOk = qc.getQueryCache().build(qc, {
    queryKey: buildQueryKey('/summary', 'hospital:1:1:hospital_admin'),
    queryFn: async () => (++okCalls, { ok: true }),
    staleTime: 60_000,
  });
  qOk.addObserver(sub);
  await qOk.fetch();

  const qErr = qc.getQueryCache().build(qc, {
    queryKey: buildQueryKey('/orders', 'hospital:1:1:hospital_admin'),
    queryFn: async () => {
      errCalls += 1;
      const e = new Error('boom');
      e.kind = 'http';
      e.status = 500;
      throw e;
    },
    staleTime: 60_000,
  });
  qErr.addObserver(sub);
  await assert.rejects(() => qErr.fetch());

  await resyncQueries(qc);
  await new Promise((r) => setTimeout(r, 20));

  assert.equal(okCalls, 2);
  assert.equal(errCalls, 1);

  qOk.removeObserver(sub);
  qErr.removeObserver(sub);
  qc.clear();
});

test('createRealtimeClient uses Bearer header, never URL token, coalesces bursts and replays Last-Event-ID', async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const sub = { onQueryUpdate: () => {}, options: {} };
  let fetchCount = 0;
  const q = qc.getQueryCache().build(qc, {
    queryKey: buildQueryKey('/orders', 'hospital:1:1:hospital_admin'),
    queryFn: async () => (++fetchCount, { orders: [] }),
    staleTime: 60_000,
  });
  q.addObserver(sub);
  await q.fetch();

  const seen = [];
  const rt = createRealtimeClient({
    client: qc,
    coalesceMs: 15,
    fetchImpl: async (url, init) => {
      seen.push({ url, method: init.method, headers: init.headers });
      if (seen.length === 1) {
        return makeStreamResponse([
          'event: ready\ndata: {"epoch":"e1","cursor":"e1:0"}\n\n',
          'id: e1:1\nevent: invalidate\ndata: {"prefixes":["/orders"]}\n\n',
          'id: e1:2\nevent: invalidate\ndata: {"prefixes":["/orders","/summary"]}\n\n',
        ]);
      }
      return makeStreamResponse([
        'event: ready\ndata: {"epoch":"e1","cursor":"e1:2"}\n\n',
        'event: auth_changed\ndata: {"reason":"updated"}\n\n',
      ]);
    },
    onAuthChanged: () => {},
  });

  rt.start({ nextMode: 'auth', nextToken: 'secret-jwt-value' });
  await new Promise((r) => setTimeout(r, 1450));
  rt.stop();
  q.removeObserver(sub);
  qc.clear();

  assert.ok(seen.length >= 2, `expected reconnect attempt, saw ${seen.length}`);
  assert.equal(seen[0].url, '/api/events');
  assert.equal(seen[0].method, 'GET');
  assert.equal(seen[0].url.includes('secret-jwt-value'), false);
  assert.equal(seen[0].headers.Authorization, 'Bearer secret-jwt-value');
  assert.equal(fetchCount, 2, 'burst of two events should coalesce to one refetch');
  assert.equal(seen[1].headers['Last-Event-ID'], 'e1:2');
  assert.equal(seen.every((r) => r.method === 'GET'), true, 'never replay writes');
});

test('createRealtimeClient stops on 401 and calls onUnauthorized, stops on 403', async () => {
  let unauth = 0;
  let calls = 0;
  const rt401 = createRealtimeClient({
    fetchImpl: async () => {
      calls += 1;
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
    },
    onUnauthorized: () => { unauth += 1; },
  });
  rt401.start({ nextMode: 'auth', nextToken: 'expired' });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(unauth, 1);
  assert.equal(calls, 1);
  assert.equal(rt401.isStopped(), true);

  let unauth403 = 0;
  const rt403 = createRealtimeClient({
    fetchImpl: async () => new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 }),
    onUnauthorized: () => { unauth403 += 1; },
  });
  rt403.start({ nextMode: 'auth', nextToken: 'forbidden' });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(unauth403, 0);
  assert.equal(rt403.isStopped(), true);
});

test('createRealtimeClient forwards auth_changed revoked and updated reasons and stops stream', async () => {
  const reasons = [];
  const rt = createRealtimeClient({
    fetchImpl: async () => makeStreamResponse([
      'event: ready\ndata: {"epoch":"e1","cursor":"e1:0"}\n\n',
      'event: auth_changed\ndata: {"reason":"revoked"}\n\n',
    ]),
    onAuthChanged: (r) => reasons.push(r),
  });
  rt.start({ nextMode: 'auth', nextToken: 'tok' });
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(reasons, ['revoked']);
  assert.equal(rt.isStopped(), true);
});

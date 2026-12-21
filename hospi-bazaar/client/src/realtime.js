import { queryClient, invalidateActivePrefixes, resyncQueries } from './query.js';

const BACKOFF_STEPS_MS = [1000, 2000, 4000, 8000, 15000];
const COALESCE_MS = 50;

let activeConnected = false;
const statusListeners = new Set();

export function isRealtimeConnected() {
  return activeConnected;
}

export function onRealtimeStatusChange(listener) {
  statusListeners.add(listener);
  return () => { statusListeners.delete(listener); };
}

function setGlobalConnected(value) {
  const next = Boolean(value);
  if (activeConnected === next) return;
  activeConnected = next;
  for (const listener of statusListeners) {
    try { listener(next); } catch { /* ignore listener errors */ }
  }
}

/**
 * Pure incremental SSE frame parser (zero dependencies, safe across arbitrary chunk boundaries).
 */
export function createSseParser(onEvent) {
  let buffer = '';
  let eventName = 'message';
  let eventId = null;
  let dataLines = [];

  function dispatch() {
    if (dataLines.length === 0) {
      eventName = 'message';
      eventId = null;
      return;
    }
    const rawData = dataLines.join('\n');
    const name = eventName || 'message';
    const id = eventId;
    eventName = 'message';
    eventId = null;
    dataLines = [];
    let data = rawData;
    try { data = JSON.parse(rawData); } catch { /* leave as string if non-JSON */ }
    onEvent({ event: name, id, data });
  }

  return function push(chunk) {
    if (!chunk) return;
    buffer += chunk;
    // Normalize CRLF / CR to LF while preserving a trailing CR until the next chunk arrives.
    const endsWithCr = buffer.endsWith('\r');
    const text = (endsWithCr ? buffer.slice(0, -1) : buffer).replace(/\r\n?/g, '\n');
    const lines = text.split('\n');
    buffer = lines.pop() + (endsWithCr ? '\r' : '');

    for (const line of lines) {
      if (line === '') {
        dispatch();
        continue;
      }
      if (line.startsWith(':')) continue;
      const colon = line.indexOf(':');
      const field = colon === -1 ? line : line.slice(0, colon);
      let value = colon === -1 ? '' : line.slice(colon + 1);
      if (value.startsWith(' ')) value = value.slice(1);
      if (field === 'event') eventName = value || 'message';
      else if (field === 'data') dataLines.push(value);
      else if (field === 'id') {
        if (!value.includes('\0')) eventId = value;
      }
    }
  };
}

export function backoffDelayMs(attempt, random = Math.random) {
  const idx = Math.min(Math.max(0, attempt), BACKOFF_STEPS_MS.length - 1);
  const base = BACKOFF_STEPS_MS[idx];
  // Add up to +25% jitter to prevent thundering herd reconnects.
  return Math.round(base * (1 + random() * 0.25));
}

export function isPublicCatalogRoute(pathname) {
  const p = String(pathname || '');
  return p === '/marketplace' || p.startsWith('/products/');
}

/**
 * Single fetch-based SSE client per tab:
 * - Authenticated stream uses Authorization: Bearer <token> (never JWT in URL).
 * - Public stream connects to /api/events/public only on catalog routes.
 * - Reconnects with Last-Event-ID, exponential backoff, online/visibility wakeups.
 * - Never replays writes; only invalidates safe non-errored TanStack Query caches.
 */
export function createRealtimeClient({
  client = queryClient,
  fetchImpl = (...args) => globalThis.fetch(...args),
  onUnauthorized,
  onAuthChanged,
  onStatus,
  coalesceMs = COALESCE_MS,
} = {}) {
  let controller = null;
  let reconnectTimer = null;
  let flushTimer = null;
  let stopped = true;
  let attempt = 0;
  let cursor = null;
  let mode = null; // 'auth' | 'public'
  let token = null;
  let hadConnectedOnce = false;
  let hadFailedAttempt = false;
  let pendingPrefixes = new Set();
  let pendingResync = false;
  let generation = 0;

  function setStatus(status) {
    const connected = status === 'connected';
    setGlobalConnected(connected);
    try { onStatus?.(status); } catch { /* ignore */ }
  }

  function scheduleFlush() {
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      if (pendingResync) {
        pendingResync = false;
        pendingPrefixes.clear();
        resyncQueries(client);
        return;
      }
      if (pendingPrefixes.size === 0) return;
      const list = [...pendingPrefixes];
      pendingPrefixes.clear();
      invalidateActivePrefixes(client, list);
    }, coalesceMs);
  }

  function queuePrefixes(prefixes) {
    if (!Array.isArray(prefixes) || !prefixes.length) return;
    for (const p of prefixes) {
      if (typeof p === 'string' && p.startsWith('/')) pendingPrefixes.add(p);
    }
    scheduleFlush();
  }

  function queueResync() {
    pendingResync = true;
    pendingPrefixes.clear();
    scheduleFlush();
  }

  function clearTimers() {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  }

  function scheduleReconnect(gen) {
    if (stopped || gen !== generation) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setStatus('reconnecting');
      return;
    }
    const delay = backoffDelayMs(attempt++);
    setStatus('reconnecting');
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (!stopped && gen === generation) connect(gen);
    }, delay);
  }

  function handleEvent(ev, gen) {
    if (stopped || gen !== generation) return;
    if (ev.id) cursor = ev.id;

    if (ev.event === 'ready') {
      attempt = 0;
      setStatus('connected');
      const recoveredFromFailure = hadFailedAttempt && !cursor;
      hadFailedAttempt = false;
      if (ev.data?.cursor && !cursor) cursor = ev.data.cursor;
      if (recoveredFromFailure) queueResync();
      return;
    }
    if (ev.event === 'invalidate') {
      queuePrefixes(ev.data?.prefixes);
      return;
    }
    if (ev.event === 'resync') {
      if (ev.data?.cursor) cursor = ev.data.cursor;
      queueResync();
      return;
    }
    if (ev.event === 'auth_changed') {
      const reason = ev.data?.reason === 'revoked' ? 'revoked' : 'updated';
      stop();
      if (reason === 'revoked') onAuthChanged?.('revoked');
      else onAuthChanged?.('updated');
    }
  }

  async function connect(gen) {
    if (stopped || gen !== generation) return;
    const isAuth = mode === 'auth';
    const url = isAuth ? '/api/events' : '/api/events/public';
    const headers = { Accept: 'text/event-stream' };
    if (isAuth && token) headers.Authorization = 'Bearer ' + token;
    if (cursor) headers['Last-Event-ID'] = cursor;

    const ac = new AbortController();
    controller = ac;
    setStatus(hadConnectedOnce ? 'reconnecting' : 'connecting');

    try {
      const res = await fetchImpl(url, {
        method: 'GET',
        headers,
        signal: ac.signal,
        cache: 'no-store',
      });
      if (stopped || gen !== generation || ac.signal.aborted) return;

      if (res.status === 401 && isAuth) {
        stop();
        onUnauthorized?.();
        return;
      }
      if (res.status === 403 && isAuth) {
        stop();
        return;
      }
      if (!res.ok || !res.body) {
        hadFailedAttempt = true;
        scheduleReconnect(gen);
        return;
      }

      hadConnectedOnce = true;
      const parse = createSseParser((ev) => handleEvent(ev, gen));
      const reader = res.body.getReader();
      const decoder = new TextDecoder();

      while (!stopped && gen === generation && !ac.signal.aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        parse(decoder.decode(value, { stream: true }));
      }
      parse(decoder.decode());
      if (!stopped && gen === generation) scheduleReconnect(gen);
    } catch {
      if (!stopped && gen === generation && !ac.signal.aborted) {
        hadFailedAttempt = true;
        scheduleReconnect(gen);
      }
    } finally {
      if (controller === ac) controller = null;
    }
  }

  function start({ nextMode, nextToken = null }) {
    const normalizedMode = nextMode === 'auth' ? 'auth' : 'public';
    const same = !stopped && mode === normalizedMode && (normalizedMode !== 'auth' || token === nextToken);
    if (same) return;

    stop({ resetCursor: true });
    stopped = false;
    mode = normalizedMode;
    token = normalizedMode === 'auth' ? nextToken : null;
    hadConnectedOnce = false;
    hadFailedAttempt = false;
    attempt = 0;
    const gen = ++generation;
    connect(gen);
  }

  function stop({ resetCursor = true } = {}) {
    stopped = true;
    generation += 1;
    clearTimers();
    if (controller) {
      controller.abort();
      controller = null;
    }
    pendingPrefixes.clear();
    pendingResync = false;
    if (resetCursor) cursor = null;
    setStatus('stopped');
  }

  function reconnectNow() {
    if (stopped) return;
    if (controller) {
      controller.abort();
      controller = null;
    }
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    attempt = 0;
    connect(generation);
  }

  return { start, stop, reconnectNow, isStopped: () => stopped };
}

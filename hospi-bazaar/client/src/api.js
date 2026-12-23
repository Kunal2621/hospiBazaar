const TOKEN_KEY = 'hb_token';
let generation = 0;
let expired;
let mutated;
let earliestDay;
// The server compares local calendar days but does not advertise its time zone.
// Only rule out dates already past even at UTC−12 at the last response.
export const earliestServerDay = () => earliestDay;
const pending = new Set();
export const getToken = () => sessionStorage.getItem(TOKEN_KEY);
export function setToken(value) {
  if (value !== getToken()) generation++;
  if (value) sessionStorage.setItem(TOKEN_KEY, value);
  else sessionStorage.removeItem(TOKEN_KEY);
}
export function onSessionExpired(handler) {
  expired = handler;
  return () => { if (expired === handler) expired = undefined; };
}
export function onMutationSuccess(handler) {
  mutated = handler;
  return () => { if (mutated === handler) mutated = undefined; };
}

export function retryDeadline(header, now = Date.now()) {
  const value = String(header ?? '').trim();
  if (/^\d+$/.test(value)) {
    const deadline = now + Number(value) * 1000;
    return deadline > now && Number.isFinite(new Date(deadline).getTime()) ? deadline : undefined;
  }
  const date = Date.parse(value);
  return date > now && new Date(date).toUTCString() === value ? date : undefined;
}

function publicText(value, fallback) {
  if (typeof value !== 'string' || value.length > 350 ||
    /[<>]|https?:|[/\\][\w.-]+[/\\]|(?:sql|exception|stack|trace|bearer|secret|password_hash|token|authorization|ER_|SELECT |INSERT |DELETE |UPDATE .+ SET)|[\r\n]|[\w-]{45,}/i.test(value)) return fallback;
  return value || fallback;
}

function fieldMessages(fields, prefix = '', result = {}) {
  if (!fields || typeof fields !== 'object' || prefix.length > 150) return result;
  for (const [key, value] of Object.entries(fields)) {
    const path = (prefix + key).replace(/\[(\d+)\]/g, '.$1');
    if (!/^[\w.-]+$/.test(path) || path === '__proto__') continue;
    if (value && typeof value === 'object') fieldMessages(value, path + '.', result);
    else result[path] = publicText(value, 'Check this value.');
  }
  return result;
}

export class ApiError extends Error {
  constructor(status, body, { headers, kind = 'http', write = false } = {}) {
    const uncertain = write && (status === 0 || status >= 500 || kind === 'malformed');
    let message = publicText(body?.error, 'The request could not be completed.');
    if (status >= 500) message = 'The service is temporarily unavailable.';
    if (status === 429) message = 'Too many requests. Please wait before trying again.';
    if (kind === 'malformed') message = 'We received an unreadable response.';
    if (kind === 'network') message = 'Cannot reach the server. Check your connection.';
    if (kind === 'cancelled') message = 'Request cancelled.';
    if (kind === 'pending') message = 'This request is already in progress.';
    if (uncertain && kind !== 'pending' && kind !== 'cancelled')
      message = 'We couldn’t confirm the outcome. Check the current status before submitting again.';
    super(message);
    this.status = status;
    this.kind = kind;
    this.uncertain = uncertain && kind !== 'pending' && kind !== 'cancelled';
    this.fields = status >= 400 && status < 500 ? fieldMessages(body?.fields) : {};
    this.details = body?.details;
    this.retryAt = retryDeadline(headers?.get('Retry-After') ?? body?.retry_after ?? body?.details?.retry_after);
    const ref = body?.referenceId ?? body?.reference_id ?? headers?.get('X-Request-ID');
    if (typeof ref === 'string' && /^[a-z0-9_-]{1,64}$/i.test(ref)) this.referenceId = ref;
  }
}

const publicAuth = /^\/auth\/(?:login|register|forgot-password|reset-password|verify-email)(?:\/|$)/;

async function request(path, { method = 'GET', body, signal, binary = false, filename, timeout = 30000 } = {}) {
  const token = getToken();
  const session = generation;
  const originPath = globalThis.location?.pathname;
  const write = method !== 'GET';
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  const multipart = body instanceof FormData;
  if (body !== undefined && !multipart) headers['Content-Type'] = 'application/json';
  const payload = multipart ? body : JSON.stringify(body);
  // Do not share a promise between handlers. Each success may trigger navigation or checkout.
  const lock = write && !multipart ? JSON.stringify([session, method, path, payload]) : null;
  if (lock && pending.has(lock)) throw new ApiError(0, null, { kind: 'pending' });
  if (lock) pending.add(lock);
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener('abort', cancel);
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; cancel(); }, timeout);
  const stale = () => session !== generation || token !== getToken() || signal?.aborted;
  try {
    const res = await fetch('/api' + path, { method, headers, body: payload, signal: controller.signal });
    let data;
    if (binary && res.ok) data = await res.blob();
    else if (res.status === 204) data = {};
    else {
      const text = await res.text();
      try { data = JSON.parse(text); } catch { data = null; }
    }
    if (stale()) throw new ApiError(0, null, { kind: 'cancelled' });
    const serverTime = Date.parse(res.headers.get('Date'));
    if (Number.isFinite(serverTime)) earliestDay = new Date(serverTime - 12 * 3600000).toISOString().slice(0, 10);
    if (!res.ok) {
      const error = new ApiError(res.status, data, { headers: res.headers, write });
      if (res.status === 401 && token && !publicAuth.test(path) && !path.startsWith('/uploads/registration')) expired?.();
      throw error;
    }
    // Server accepted the write under the current session; invalidate affected views
    // even if the user navigated away before the response returned.
    if (write) mutated?.(path, method, data);
    // A completed write belongs to its originating view. Do not open a late
    // payment prompt or follow a success redirect after the user leaves.
    if (write && originPath !== globalThis.location?.pathname)
      throw new ApiError(0, null, { kind: 'cancelled' });
    if (!data || typeof data !== 'object' || (binary && /json|text\/html/i.test(data.type)) ||
        (multipart && typeof data.url !== 'string')) {
      throw new ApiError(res.status, null, { kind: 'malformed', write });
    }
    if (filename) {
      const match = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '');
      if (match) filename(match[1]);
    }
    return data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (stale()) throw new ApiError(0, null, { kind: 'cancelled' });
    throw new ApiError(timedOut ? 504 : 0, null, { kind: timedOut ? 'timeout' : 'network', write });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
    if (lock) pending.delete(lock);
  }
}

export function api(path, options) {
  return request(path, options);
}

export function uploadFile(file, { visibility = 'private', registration = false, purpose, serviceMedia = false } = {}) {
  const body = new FormData();
  body.append('file', file);
  const path = serviceMedia ? '/uploads/service-media'
    : registration ? '/uploads/registration' : '/uploads?' + new URLSearchParams({ visibility, ...(purpose && { purpose }) });
  return request(path, { method: 'POST', body, timeout: 120000 });
}

export async function openPdf(path) {
  const tab = window.open('', '_blank');
  try {
    const url = URL.createObjectURL(await request(path, { binary: true }));
    if (tab) tab.location.href = url; else window.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  } catch (err) { tab?.close(); throw err; }
}

export async function downloadFile(path, fallbackName = 'download') {
  let name = fallbackName;
  const blob = await request(path, { binary: true, filename: value => { name = value; } });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

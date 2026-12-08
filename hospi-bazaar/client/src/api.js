const TOKEN_KEY = 'hb_token';

export const getToken = () => sessionStorage.getItem(TOKEN_KEY);
export const setToken = (t) => (t ? sessionStorage.setItem(TOKEN_KEY, t) : sessionStorage.removeItem(TOKEN_KEY));

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error || 'Request failed');
    this.status = status;
    this.fields = body?.fields || {};
    this.details = body?.details;
  }
}

export async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new ApiError(0, { error: 'Cannot reach the server. Please try again.' });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

/**
 * Upload one file (pdf, jpeg, png, webp up to 10 MB). Resolves to { url, name }.
 * Files are private by default. Pass visibility 'public' for product photos and brochures.
 * Pass registration: true while signing up, before there is an account.
 */
export async function uploadFile(file, { visibility = 'private', registration = false } = {}) {
  const form = new FormData();
  form.append('file', file);
  const token = getToken();
  const path = registration ? '/api/uploads/registration' : `/api/uploads?visibility=${visibility}`;
  let res;
  try {
    res = await fetch(path,  { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form });
  } catch {
    throw new ApiError(0, { error: 'Cannot reach the server. Please try again.' });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}


/** Opens a PDF from the API (needs the sign-in token, so it is fetched and shown from memory) in a new tab. */
export async function openPdf(path) {
  const tab = window.open('', '_blank'); // opened first, so the browser does not block it
  try {
    const res = await fetch(`/api${path}`, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || 'Could not open the file');
    }
    const url = URL.createObjectURL(await res.blob());
    if (tab) tab.location.href = url; else window.location.href = url;
  } catch (err) { tab?.close(); throw err; }
}


/** Downloads a file from the API (needs the sign-in token, so it is fetched and saved from memory). */
export async function downloadFile(path, fallbackName = 'download') {
  const res = await fetch(`/api${path}`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || 'Could not download the file');
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
import { ValidatedForm } from './ValidatedForm.jsx';
import { uploadProblem } from '../validation.js';
import { Fragment, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Paperclip, Upload } from 'lucide-react';
import { api, ApiError, uploadFile } from '../api.js';
import { useAuth } from '../auth.jsx';
import { buildQueryKey, scopeKeyFor, staleTimeFor } from '../query.js';
import { isRealtimeConnected } from '../realtime.js';
import { label, dateTimeText } from '../lib.js';
import { Alert, AreaField, Dialog, Loading, useToast } from './ui.jsx';

export function PageHead({ title, sub, children, heading: Heading = 'h1' }) {
  return (
    <header className="page-head">
      {(title || children) && <div className="page-head__row">
        {title && <Heading style={Heading === 'h1' ? { fontSize: '1.9rem' } : undefined}>{title}</Heading>}
        {children}
      </div>}
      {sub && <p className="page-head__sub">{sub}</p>}
    </header>
  );
}

export function Empty({ title, children, action }) {
  return (
    <div className="empty">
      <span className="empty__title">{title}</span>
      {children && <span className="muted">{children}</span>}
      {action}
    </div>
  );
}

/** Shared pagination for server-backed and local lists. */
export function Pagination({ page, pages, total, limit, onPage, label: ariaLabel = 'Pages', busy = false, itemLabel }) {
  if (!Number.isInteger(pages) || pages < 1 || !total) return null;
  const current = Math.min(Math.max(1, Number(page) || 1), pages);
  const start = limit ? (current - 1) * limit + 1 : null;
  const end = limit ? Math.min(total, current * limit) : null;
  const first = Math.max(2, Math.min(current - 1, pages - 4));
  const last = Math.min(pages - 1, Math.max(current + 1, 5));
  const numbers = pages <= 7
    ? Array.from({ length: pages }, (_, index) => index + 1)
    : [1, ...Array.from({ length: last - first + 1 }, (_, index) => first + index), pages];
  const noun = itemLabel?.[total === 1 ? 0 : 1] ?? (total === 1 ? 'item' : 'items');
  return (
    <nav className="pager" aria-label={ariaLabel} aria-busy={busy || undefined}>
      <span role="status">
        <span className="sr-only">Page {current} of {pages}</span>
        <span>{start && end ? `Showing ${start}–${end} of ${total} ${noun}` : `${total} ${noun}`}</span>
      </span>
      {pages > 1 && <div className="pager__controls">
        <button type="button" aria-label="Previous" disabled={busy || current === 1} onClick={() => onPage(current - 1)}>Prev</button>
        {numbers.map((number, index) => (
          <Fragment key={number}>
            {index > 0 && number - numbers[index - 1] > 1 && <span aria-hidden="true">…</span>}
            <button type="button" aria-label={`Page ${number}`} aria-current={number === current ? 'page' : undefined}
              aria-disabled={busy || undefined} onClick={() => {
                if (!busy && number !== current) onPage(number);
              }}>
              {number}
            </button>
          </Fragment>
        ))}
        <button type="button" disabled={busy || current === pages} onClick={() => onPage(current + 1)}>Next</button>
      </div>}
    </nav>
  );
}

/** One badge for every status in the app. Unknown values fall back to readable text. */
const TONES = {
  ok: ['completed', 'approved', 'agreed', 'accepted', 'resolved', 'closed', 'released', 'processed', 'verified', 'captured', 'resolved_release', 'live'],
  wait: ['pending_supplier_confirmation', 'payment_pending', 'pending_approval', 'open', 'submitted', 'new', 'contacted', 'eligible', 'held', 'dispatched', 'delivered', 'installed',
    'acknowledged', 'in_progress', 'quotes_received', 'paid', 'draft', 'sent', 'viewed', 'created', 'requested'],
  bad: ['cancelled', 'rejected', 'declined', 'closed_no_deal', 'expired', 'withdrawn', 'reversed', 'failed', 'refunded', 'resolved_refund'],
};
const TEXT = {
  pending_supplier_confirmation: 'Waiting for supplier', payment_pending: 'Payment due', paid: 'Paid', pending_approval: 'Waiting for approval',
  closed_no_deal: 'No deal', awarded: 'Awarded', quotes_received: 'Quotes received', eligible: 'Ready to release', held: 'On hold',
  resolved_release: 'Released to supplier', resolved_refund: 'Refunded', manual_admin: 'Arranged by our team', in_progress: 'In progress',
  requested: 'Pending',
};
export function StateBadge({ status }) {
  const tone = Object.keys(TONES).find((t) => TONES[t].includes(status));
  return <span className={`badge${tone ? ` badge--${tone}` : ''}`}>{TEXT[status] || label(status)}</span>;
}

export function Stat({ to, value, label: text, hot }) {
  const body = (<><span className="stat__value">{value}</span><span className="stat__label">{text}</span></>);
  const cls = `stat${hot && value > 0 ? ' is-hot' : ''}`;
  return to ? <Link to={to} className={cls}>{body}</Link> : <div className={cls}>{body}</div>;
}

/** Simple definition list. rows: [[label, value]] — empty values are skipped. */
export function Facts({ rows }) {
  return (
    <dl className="facts">
      {rows.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => (
        <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>
      ))}
    </dl>
  );
}

/** Ask for a reason, then run an action. */
export function ReasonDialog({ open, onClose, title, prompt, confirmText, danger, minLength = 5, rule = minLength === 10 ? 'dispute' : minLength === 0 ? undefined : 'reject', onSubmit }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setText(''); setError(''); } }, [open]);
  async function submit(e) {
    e.preventDefault();
    if (text.trim().length < minLength) { setError('Add a few more words'); return; }
    setBusy(true); setError('');
    try { await onSubmit(text.trim()); onClose(); } catch (err) { setError(err instanceof ApiError ? err.message : 'Something went wrong'); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <ValidatedForm onSubmit={submit} className="dialog__body" style={{ padding: 0 }}>
        <AreaField rule={rule} field="reason" label={prompt} value={text} onChange={(e) => setText(e.target.value)} error={error} autoFocus />
        <div className="dialog__actions">
          <button type="button" className="btn btn--quiet" onClick={onClose}>Back</button>
          <button className={`btn${danger ? ' btn--danger' : ''}`} disabled={busy}>{busy ? 'Working…' : confirmText}</button>
        </div>
      </ValidatedForm>
    </Dialog>
  );
}

/** File picker that uploads straight away and reports the stored URL. */
/**
 * Link to a stored file. Private files (/files/...) need a short-lived link from the server,
 * which is only given to people who may open them; public files and web links open directly.
 */
export function FileLink({ url, children, className }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!url || !url.startsWith('/files/')) return <a href={url} target="_blank" rel="noreferrer" className={className}>{children}</a>;
  async function open(e) {
    e.preventDefault();
    const tab = window.open('', '_blank'); // opened first, so the browser does not block it
    setBusy(true);
    try {
      const out = await api(`/uploads/link/${url.replace('/files/', '')}`);
      if (tab) tab.location.href = out.url; else window.location.href = out.url;
    } catch (err) { tab?.close(); toast(err.message, 'bad'); } finally { setBusy(false); }
  }
  return <a href={url} onClick={open} className={className} aria-busy={busy}>{children}</a>;
}

/**
 * File picker that uploads straight away and reports the stored URL.
 * visibility: 'private' (default) or 'public' for product photos and brochures.
 * registration: true on sign-up pages, where there is no account yet (the file cannot be previewed until the account exists).
 */
export function FileField({ label: text, value, onChange, hint, accept = '.pdf,.jpg,.jpeg,.png,.webp', error, visibility = 'private', registration = false }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const id = useId();
  const pending = useRef(false);
  async function pick(e) {
    const file = e.target.files?.[0];
    if (!file || pending.current) return;
    const problem = uploadProblem(file, !accept.includes('pdf'));
    if (problem) { setProblem(problem); e.target.value = ''; return; }
    pending.current = true;
    setBusy(true); setProblem('');
    try { const out = await uploadFile(file, { visibility, registration }); onChange(out.url, file.name); } catch (err) { setProblem(err.message); } finally { pending.current = false; setBusy(false); e.target.value = ''; }
  }
  return (
    <div className="field">
      <span className="field__label">{text}</span>
      <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" className="btn btn--quiet btn--small" data-uploading={busy} aria-invalid={!!(problem || error)} aria-describedby={[hint && id, (problem || error) && id + '-error'].filter(Boolean).join(' ') || undefined} aria-label={`${busy ? 'Uploading…' : value ? 'Replace file' : 'Choose file'}: ${text}`} onClick={() => ref.current?.click()} disabled={busy}>
          <Upload size={16} aria-hidden /> {busy ? 'Uploading…' : value ? 'Replace file' : 'Choose file'}
        </button>
               {value && registration && <span className="doc-list__link"><Paperclip size={16} aria-hidden /> File added</span>}
        {value && !registration && <FileLink url={value} className="doc-list__link"><Paperclip size={16} aria-hidden /> View file</FileLink>}
        <input ref={ref} type="file" accept={accept} onChange={pick} hidden />
      </div>
      {hint && <span id={id} className="field__hint">{hint}</span>}
      {(problem || error) && <span id={id + '-error'} role="alert" className="field__error">{problem || error}</span>}
    </div>
  );
}

/** Bell in the top bar with unread count and the latest notifications. */
export function NotificationBell({ homePath }) {
  const auth = useAuth();
  const scope = scopeKeyFor(auth?.user);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const triggerRef = useRef(null);
  const panelId = useId();

  const countKey = buildQueryKey('/notifications/unread-count', scope);
  const listKey = buildQueryKey('/notifications', scope);

  const countQuery = useQuery({
    queryKey: countKey,
    enabled: Boolean(auth?.user),
    staleTime: staleTimeFor('/notifications/unread-count'),
    refetchInterval: (query) => (query.state.error ? false : (isRealtimeConnected() ? 120000 : 20000)),
    queryFn: ({ signal }) => api('/notifications/unread-count', { signal }),
  });
  const listQuery = useQuery({
    queryKey: listKey,
    enabled: Boolean(open && auth?.user),
    staleTime: staleTimeFor('/notifications'),
    queryFn: ({ signal }) => api('/notifications', { signal }),
  });

  const unread = listQuery.data?.unread ?? countQuery.data?.unread ?? 0;
  const data = listQuery.isError ? null : (listQuery.data?.notifications ?? null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        requestAnimationFrame(() => triggerRef.current?.focus());
      }
    };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  const markAll = () => api('/notifications/read-all', { method: 'POST' }).then(() => {
    qc.setQueryData(countKey, { unread: 0 });
    qc.setQueryData(listKey, (old) => old ? { ...old, unread: 0, notifications: old.notifications.map((n) => ({ ...n, is_read: true })) } : old);
  }).catch(() => {});
  const target = (n) => {
    const base = homePath;
    const map = { order: `${base}/orders/${n.entity_id}`, rfq: `${base}/rfqs/${n.entity_id}`, negotiation: `${base}/negotiations/${n.entity_id}`, 
    service_request: `${base}/service/${n.entity_id}`, transport: `${base}/transport/${n.entity_id}`, product: `${base}/products`, dispute: `${base}/disputes`, manual_order_request: `${base}/manual`, supplier: `${base}/suppliers`, hospital: `${base}/hospitals`  };
    return map[n.entity_type] || base;
  };

  return (
    <div className="bell" ref={box}>
      <button ref={triggerRef} type="button" className="icon-button" onClick={() => setOpen((o) => !o)} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} aria-expanded={open} aria-controls={open ? panelId : undefined}>
        <Bell size={20} aria-hidden />
        {unread > 0 && <span className="bell__count">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div id={panelId} className="bell__panel" role="dialog" aria-label="Notifications">
          <div className="bell__head"><strong>Notifications</strong>{unread > 0 && <button type="button" className="text-button small" onClick={markAll}>Mark all as read</button>}</div>
          {listQuery.isError ? (
            <div style={{ padding: '1rem', display: 'grid', gap: '0.6rem' }}>
              <p className="field__error" role="alert">Couldn’t load notifications.</p>
              <div><button type="button" className="btn btn--quiet btn--small" onClick={() => listQuery.refetch()}>Try again</button></div>
            </div>
          ) : data === null ? <div style={{ padding: '1rem' }}><Loading rows={2} /></div> : data.length === 0 ? <p className="muted" style={{ padding: '1rem' }}>Nothing yet. Updates about your orders and requests show up here.</p> : (
            <ul className="bell__list">
              {data.map((n) => (
                <li key={n.id} className={n.is_read ? '' : 'is-unread'}>
                  <Link to={target(n)} onClick={() => { setOpen(false); if (!n.is_read) api(`/notifications/${n.id}/read`, { method: 'POST' }).then(() => { qc.setQueryData(countKey, (old) => ({ unread: Math.max(0, (old?.unread ?? unread) - 1) })); qc.setQueryData(listKey, (old) => old ? { ...old, unread: Math.max(0, old.unread - 1), notifications: old.notifications.map((x) => x.id === n.id ? { ...x, is_read: true } : x) } : old); }).catch(() => {}); }}>
                    <span className="bell__title">{n.title}</span>
                    {n.body && <span className="muted small">{n.body}</span>}
                    <span className="muted small">{dateTimeText(n.created_at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export { useToast };

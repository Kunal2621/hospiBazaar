import { useFieldError } from './ValidatedForm.jsx';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, Check, CheckCircle2, Eye, EyeOff, Info, TriangleAlert, X } from 'lucide-react';

/* ---------------- Toasts ---------------- */
const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const timers = useRef(new Map());
  const dismiss = useCallback((id) => {
    const t = timers.current.get(id);
    if (t) { clearTimeout(t); timers.current.delete(id); }
    setItems((list) => list.filter((x) => x.id !== id));
  }, []);
  const push = useCallback((text, kind = 'ok') => {
    const id = Math.random().toString(36).slice(2);
    setItems((list) => [...list, { id, text, kind }]);
    const timer = setTimeout(() => dismiss(id), kind === 'bad' ? 7000 : 4500);
    timers.current.set(id, timer);
  }, [dismiss]);
  useEffect(() => () => {
    for (const t of timers.current.values()) clearTimeout(t);
    timers.current.clear();
  }, []);
  return (
    <ToastContext.Provider value={push}>
      <div className="toast-content">{children}</div>
      <div className="toasts" role="region" aria-label="Notifications">
        {items.map((t) => (
          <div key={t.id} className={`toast${t.kind === 'bad' ? ' toast--bad' : ''}`} role={t.kind === 'bad' ? 'alert' : 'status'} aria-live={t.kind === 'bad' ? 'assertive' : 'polite'}>
            {t.kind === 'bad' ? <AlertCircle size={18} aria-hidden /> : <CheckCircle2 size={18} aria-hidden />}
            <span>{t.text}</span>
            <button type="button" className="toast__close" aria-label="Dismiss notification" onClick={() => dismiss(t.id)}>
              <X size={15} aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/* ---------------- Dialog (native modal, controlled cancel/close, restores opener focus) ---------------- */
// WebKit blurs clicked buttons to the nearest focusable ancestor (e.g. #main-content) on pointerdown
// before React's onClick opens a dialog. Track the recent interactive trigger for mouse/touch opens.
let lastPointerTrigger = { el: null, at: 0 };
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', (e) => {
    const el = e.target instanceof Element ? e.target.closest('button, a[href], [role="button"], summary') : null;
    lastPointerTrigger = el instanceof HTMLElement ? { el, at: Date.now() } : { el: null, at: 0 };
  }, true);
}

function captureDialogOpener() {
  const cur = document.activeElement;
  if (cur instanceof HTMLElement && cur !== document.body && cur.id !== 'main-content') return cur;
  if (lastPointerTrigger.el && lastPointerTrigger.el.isConnected && Date.now() - lastPointerTrigger.at < 1000) {
    return lastPointerTrigger.el;
  }
  return cur instanceof HTMLElement ? cur : null;
}

function restoreDialogFocus(opener, dialog) {
  const cur = document.activeElement;
  if (cur && cur !== document.body && cur.id !== 'main-content' && cur !== dialog) return;
  if (opener && opener.isConnected && !opener.matches(':disabled')) {
    opener.focus();
    return;
  }
  const fallback = document.getElementById('main-content');
  if (fallback instanceof HTMLElement) fallback.focus();
}

export function Dialog({ open, onClose, title, children, className = "", showClose = false }) {
  const ref = useRef(null);
  const openerRef = useRef(null);
  const lastOpenerRef = useRef(null);
  const openRef = useRef(open);
  const programCloseRef = useRef(false);
  const titleId = useId();

  openRef.current = open;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      openerRef.current = captureDialogOpener();
      lastOpenerRef.current = null;
      programCloseRef.current = false;
      d.showModal();
    }
    if (!open && d.open) {
      const target = openerRef.current;
      openerRef.current = null;
      lastOpenerRef.current = target;
      programCloseRef.current = true;
      d.close();
      restoreDialogFocus(target, d);
    } else if (!open && openerRef.current) {
      const target = openerRef.current;
      openerRef.current = null;
      lastOpenerRef.current = target;
      restoreDialogFocus(target, d);
    }
  }, [open]);

  function handleCancel(e) {
    e.preventDefault();
    onClose?.();
  }

  function handleClose() {
    if (programCloseRef.current) {
      programCloseRef.current = false;
      const target = lastOpenerRef.current;
      lastOpenerRef.current = null;
      if (target && !ref.current?.open) restoreDialogFocus(target, ref.current);
      return;
    }
    if (ref.current?.open) return;
    if (openRef.current) onClose?.();
    const target = openerRef.current;
    openerRef.current = null;
    if (target) restoreDialogFocus(target, ref.current);
  }

  return (
    <dialog ref={ref} className={className ? "dialog " + className : "dialog"} aria-labelledby={titleId} onCancel={handleCancel} onClose={handleClose}>
      {open && (
        <div className="dialog__body">
          {showClose ? (
            <div className="dialog__head">
              <h3 id={titleId}>{title}</h3>
              <button type="button" className="icon-button dialog__close" aria-label="Close" onClick={onClose} disabled={!onClose}>
                <X size={18} aria-hidden />
              </button>
            </div>
          ) : (
            <h3 id={titleId}>{title}</h3>
          )}
          {children}
        </div>
      )}
    </dialog>
  );
}

/* ---------------- Alerts ---------------- */
export function Alert({ kind = 'bad', children }) {
  if (!children) return null;
  const Icon = kind === 'bad' ? AlertCircle : kind === 'warn' ? TriangleAlert : Info;
  return (
    <div className={`alert alert--${kind}`} role={kind === 'bad' ? 'alert' : 'status'}>
      <Icon size={18} aria-hidden />
      <div>{children}</div>
    </div>
  );
}

/* ---------------- Fields ---------------- */
function FieldShell({ id, label, optional, hint, error, children }) {
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label} {optional && <span className="field__optional">(optional)</span>}
      </label>
      {children}
      {hint && <span className="field__hint" id={`${id}-hint`}>{hint}</span>}
      {error && <span className="field__error" id={`${id}-err`} role="alert">{error}</span>}
    </div>
  );
}

const aria = (id, hint, error) => ({
  'aria-invalid': error ? 'true' : undefined,
  'aria-describedby': [hint && `${id}-hint`, error && `${id}-err`].filter(Boolean).join(' ') || undefined,
});

function Field({ as: Tag, label, optional, hint, error, rule, field, onBlur, onChange, ...props }) {
  const id = useId();
  const state = useFieldError(id, rule, props.value, error);
  const password = Tag === "input" && props.type === "password";
  const [visible, setVisible] = useState(false);
  const input = useRef(null);
  useEffect(() => {
    if (!password) return undefined;
    const form = input.current?.form;
    const hide = () => setVisible(false);
    form?.addEventListener("reset", hide);
    return () => form?.removeEventListener("reset", hide);
  }, [password]);
  useEffect(() => { if (!props.value) setVisible(false); }, [props.value]);
  const control = (
    <Tag id={id} className="input" {...aria(id, hint, state.message)} {...props}
      ref={password ? input : undefined} type={password && visible ? "text" : props.type}
      data-rule={rule} data-field={field || props.name}
      onBlur={e => { state.onBlur(); onBlur?.(e); }}
      onChange={e => { state.onChange(); onChange?.(e); }} />
  );
  return (
    <FieldShell id={id} label={label} optional={optional} hint={hint} error={state.message}>
      {password ? <div className="password-field">
        {control}
        <button type="button" className="icon-button password-field__toggle" data-password-toggle
          aria-label={(visible ? "Hide " : "Show ") + label.toLowerCase()} aria-controls={id}
          onPointerDown={event => { if (document.activeElement === input.current) event.preventDefault(); }}
          onClick={() => setVisible(value => !value)}>
          {visible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
        </button>
      </div> : control}
    </FieldShell>
  );
}

export function TextField(props) { return <Field as="input" {...props} />; }
export function SelectField(props) { return <Field as="select" {...props} />; }
export function AreaField(props) { return <Field as="textarea" {...props} />; }

export function CheckField({ children, error, ...props }) {
  const id = useId();
  return (
    <div className="field">
      <label className="check" htmlFor={id}>
        <input type="checkbox" id={id} {...aria(id, null, error)} {...props} />
        <span>{children}</span>
      </label>
      {error && <span id={`${id}-err`} role="alert" className="field__error">{error}</span>}
    </div>
  );
}

/* ---------------- Status ---------------- */
const STATUS = {
  unverified: ['Not verified', 'plain'],
  under_review: ['Under review', 'wait'],
  pending: ['Waiting for review', 'wait'],
  under_verification: ['Under verification', 'wait'],
  verified: ['Verified', 'ok'],
  rejected: ['Not approved', 'bad'],
};

export function StatusBadge({ status }) {
  const [text, tone] = STATUS[status] || [status, 'plain'];
  return <span className={`badge${tone === 'plain' ? '' : ` badge--${tone}`}`}>{text}</span>;
}

/** steps: [{ label, state: 'done' | 'current' | 'todo' | 'bad' }] */
export function Timeline({ steps, label }) {
  return (
    <ol className="timeline" aria-label={label}>
      {steps.map((s, i) => (
        <li key={s.label} className={`timeline__step is-${s.state === 'todo' ? 'todo' : s.state}`} aria-current={s.state === 'current' ? 'step' : undefined}>
          <span className="timeline__dot" aria-hidden>
            {s.state === 'done' ? <Check size={14} strokeWidth={3} /> : s.state === 'bad' ? '!' : i + 1}
          </span>
          {s.label}
        </li>
      ))}
    </ol>
  );
}

export function Loading({ rows = 3 }) {
  return (
    <div style={{ display: 'grid', gap: '0.75rem' }} aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => <div key={i} className="skeleton" style={{ height: i === 0 ? 28 : 56 }} />)}
    </div>
  );
}

/** After a failed validation, bring the first problem into view and focus it. */
export function focusFirstError() {
  requestAnimationFrame(() => {
    const scope = document.querySelector('dialog[open]') || document;
    const el = scope.querySelector('[aria-invalid="true"]') || scope.querySelector('.field__error');
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (typeof el.focus === 'function' && el.matches('input, select, textarea, button')) el.focus({ preventScroll: true });
  });
}

/** Small controlled-form helper. */
export function useFields(initial) {
  const [values, setValues] = useState(initial);
  const bind = (name) => ({
    name,
    value: values[name],
    onChange: (e) => setValues((v) => ({ ...v, [name]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })),
  });
  return { values, setValues, bind };
}

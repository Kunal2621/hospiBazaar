import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { earliestServerDay } from '../api.js';
import { validate } from '../validation.js';

const FormContext = createContext(null);

function issues(form) {
  const problems = {};
  const fields = [...form.elements].filter(el => el.dataset.rule && !el.matches(':disabled'));
  const value = key => fields.find(el => el.dataset.rule === key)?.value;
  for (const el of fields) {
    const { rule, listed, balance, specName } = el.dataset;
    if (rule === 'spec' && !specName?.trim()) continue;
    const message = validate(rule, el.value, {
      password: value('new_password'), current: value('current_password'),
      today: earliestServerDay(), listed: Number(listed), balance: Number(balance),
    });
    if (message) problems[el.id] = message;
  }
  const offer = fields.find(el => el.dataset.rule === 'counter');
  if (offer && !offer.value.trim() && !value('note')?.trim()) problems[offer.id] = 'Write a message or make an offer.';
  return problems;
}

// Keep validation local to the active form. Stable React IDs follow keyed rows on removal.
export function ValidatedForm({ onSubmit, children, serverErrors, ...props }) {
  const pending = useRef(false);
  const ref = useRef(null);
  const [errors, setErrors] = useState({});
  const [summary, setSummary] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const summaryRef = useRef(null);

  function show(problems, unknown = false) {
    const count = Object.keys(problems).length;
    setErrors(problems);
    setSummary(unknown ? 'Some details could not be accepted. Review your entries and try again.'
      : count > 1 ? 'Check the ' + count + ' highlighted fields.' : '');
    requestAnimationFrame(() => {
      const first = [...(ref.current?.elements || [])].find(el => problems[el.id]);
      (first || summaryRef.current)?.focus();
    });
  }

  useEffect(() => {
    if (!serverErrors || !Object.keys(serverErrors).length) return;
    const problems = {};
    let unknown = false;
    for (const [name, message] of Object.entries(serverErrors)) {
      if (name === 'form' || !message) continue;
      const el = [...ref.current.elements].find(item => item.dataset.field === name || item.name === name);
      if (el) problems[el.id] = message;
      else unknown = true;
    }
    if (unknown || Object.keys(problems).length) show(problems, unknown);
  }, [serverErrors]);

  async function submit(event) {
    event.preventDefault();
    if (pending.current) return;
    const form = event.currentTarget;
    if (event.nativeEvent.submitter?.disabled) return;
    if (form.querySelector('[data-uploading="true"]')) {
      setSummary('Wait for uploads to finish before continuing.');
      return;
    }
    const problems = issues(form);
    if (Object.keys(problems).length) return show(problems);
    clearErrors();
    pending.current = true;
    setSubmitting(true);
    try { await onSubmit(event); }
    finally { pending.current = false; setSubmitting(false); }
  }
  function clearErrors() {
    setErrors({});
    setSummary('');
  }
  function update(el, blur) {
    if (!ref.current) return;
    if (!el.dataset.rule) {
      if (!blur && el.type === 'file') setSummary('');
      return;
    }
    const form = ref.current;
    const current = issues(form);
    setSummary('');
    setErrors(old => {
      const next = {};
      for (const key of Object.keys(old)) {
        if (key !== el.id && document.getElementById(key)) next[key] = old[key];
      }
      if ((blur || old[el.id]) && current[el.id]) next[el.id] = current[el.id];
      for (const other of form.elements) {
        if (other.id === el.id || !old[other.id]) continue;
        if ((el.dataset.rule === 'note' && other.dataset.rule === 'counter') ||
          (el.dataset.rule === 'new_password' && other.dataset.rule === 'confirm') ||
          (el.dataset.rule === 'current_password' && other.dataset.rule === 'new_password')) {
          if (current[other.id]) next[other.id] = current[other.id];
          else delete next[other.id];
        }
      }
      return next;
    });
  }
  return (
    <FormContext.Provider value={errors}>
      <form {...props} noValidate ref={ref} onSubmit={submit} aria-busy={submitting}
        onClick={e => {
          if (e.target.closest('button[type="button"]:not([data-password-toggle])')) setSummary('');
        }}
        onBlur={e => update(e.target, true)} onChange={e => update(e.target, false)}>
        {summary && <div className="field__error" role="alert" ref={summaryRef} tabIndex={-1}>{summary}</div>}
        {children}
      </form>
    </FormContext.Provider>
  );
}

export function useFieldError(id, rule, value, error) {
  const form = useContext(FormContext);
  const [touched, setTouched] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => { setDismissed(false); }, [error]);
  const local = !form && touched && rule ? validate(rule, value) : '';
  return {
    message: form?.[id] || local || ((!dismissed || !rule || rule === 'from' || rule === 'to') && error) || '',
    onBlur: () => setTouched(true),
    onChange: () => setDismissed(true),
  };
}

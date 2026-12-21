import { useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';

// Store only an order-scoped review flag. Never persist gateway data or replay a callback.
function hasFlag(key) {
  try { return !!localStorage.getItem(key); } catch { return false; }
}

export function useCheckout(id, data, reload, toast, setProblem) {
  const key = 'hb:payment:' + id;
  const owner = useRef(null);
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState(() => hasFlag(key));
  const [mock, setMock] = useState(null);
  const closed = data && data.order.status !== 'payment_pending';

  function flag(value, stage = 'review') {
    setReview(value);
    try {
      if (value) localStorage.setItem(key, stage);
      else localStorage.removeItem(key);
    } catch { /* Storage disabled. Server checks remain mandatory. */ }
  }

  useEffect(() => {
    const sync = event => {
      if (event.key !== key) return;
      setReview(hasFlag(key));
      if (!event.newValue) reload();
    };
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('storage', sync);
      const active = owner.current;
      owner.current = null;
      active?.release();
      active?.checkout?.close?.();
    };
  }, [key, reload]);
  useEffect(() => {
    if (closed && data.side === 'hospital') flag(false);
  }, [closed, key]);

  function finish(active) {
    if (owner.current !== active) return;
    owner.current = null;
    active.release();
    setBusy(false);
    setMock(null);
  }

  async function verify(active, path, body) {
    if (!active || owner.current !== active || active.verifying) return;
    active.verifying = true;
    setMock(null);
    flag(true, path === '/payments/mock-capture' ? 'review' : 'verifying');
    try {
      const result = await api(path, { method: 'POST', body });
      if (owner.current !== active) return;
      if (result.ok && !result.pending) toast('Payment received');
      await reload();
    } catch {
      // Even an invalid callback cannot establish whether a debit took place.
    } finally { finish(active); }
  }

  async function start(preferEmi, open) {
    if (owner.current || busy || review || hasFlag(key)) return;
    setProblem('');
    setBusy(true);
    const active = {};
    const done = new Promise(resolve => { active.release = resolve; });
    owner.current = active;
    const run = async lock => {
      if (owner.current !== active) return;
      if (!lock || hasFlag(key)) {
        setProblem('Check the payment in the other tab before continuing.');
        finish(active);
        return;
      }
      try {
        const p = await api('/orders/' + id + '/pay', { method: 'POST' });
        if (owner.current !== active) return;
        if (p.status === 'pending' || p.status === 'captured' || !p.razorpay_order_id) {
          flag(true, 'verifying');
          await reload();
          finish(active);
        } else if (p.mode === 'mock') {
          setMock({ ...p, preferEmi });
        } else {
          await open(p, active, () => owner.current === active,
            response => verify(active, '/payments/verify', response),
            () => { if (!active.verifying) finish(active); });
        }
        await done;
      } catch (error) {
        if (owner.current !== active) return;
        if (error.uncertain) flag(true);
        else setProblem(error.message);
        finish(active);
      }
    };
    try {
      if (navigator.locks) await navigator.locks.request(key, { ifAvailable: true }, run);
      else await run(true);
    } catch {
      finish(active);
      setProblem('Unable to open checkout. Check your order before continuing.');
    }
  }

  async function check() {
    if (busy) return;
    if (!navigator.locks) return refreshStatus();
    await navigator.locks.request(key, { ifAvailable: true }, lock => {
      if (lock) return refreshStatus();
      setProblem('Payment is in progress in another tab.');
    });
  }

  async function refreshStatus() {
    setBusy(true);
    setProblem('');
    try {
      const latest = await reload();
      if (!latest || latest.order.status !== 'payment_pending') return;
      if (!hasFlag(key)) flag(true);
      const result = await api('/orders/' + id + '/payment-status', { method: 'POST' });
      let submitted = true;
      try { submitted = localStorage.getItem(key) === 'verifying'; } catch { /* Stay on hold. */ }
      if (result.status === 'failed' || (result.status === 'empty' && !submitted)) {
        flag(false);
        setProblem('No completed payment was found. If you were debited, contact support before paying again.');
      } else {
        if (result.status === 'pending') flag(true, 'verifying');
        await reload();
        if (result.status === 'empty') setProblem('Payment is still unconfirmed. Please contact support if this continues.');
      }
    } catch { setProblem('Unable to check payment status. Please check again later.'); }
    finally { setBusy(false); }
  }

  return {
    busy, review: review && !closed && data?.side === 'hospital' && data.actions.includes('pay'), start, check, mock,
    dismiss: () => { if (owner.current && !owner.current.verifying) finish(owner.current); },
    simulate: () => verify(owner.current, '/payments/mock-capture', {
      razorpay_order_id: mock.razorpay_order_id, method: mock.preferEmi ? 'emi' : 'mock',
    }),
  };
}

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, AreaField, Dialog, useToast } from '../../components/ui.jsx';

export const BULK_MAX = 50;

/**
 * Reusable bounded bulk action bar + confirmation/reason dialog + per-record outcome report.
 * actions: [{ key, label, danger?, needsReason?, reasonPrompt?, confirmTitle?, confirmText?, help? }]
 */
export function BulkBar({ endpoint, rows, labelKey, selected, setSelected, actions, onDone }) {
  const { user } = useAuth();
  const toast = useToast();
  const [modal, setModal] = useState({ kind: 'none' });
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const pageIds = rows.map((r) => r.id);
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selected.includes(id));
  const selectedRowsCount = selected.length;
  const nameOf = (id) => {
    const row = rows.find((r) => r.id === id);
    return row ? (typeof labelKey === 'function' ? labelKey(row) : row[labelKey]) : `#${id}`;
  };

  function toggleAll() {
    if (allPageSelected) {
      setSelected((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelected((prev) => {
        const merged = [...new Set([...prev, ...pageIds])];
        if (merged.length > BULK_MAX) {
          toast(`You can select up to ${BULK_MAX} records at a time`, 'bad');
          return merged.slice(0, BULK_MAX);
        }
        return merged;
      });
    }
  }

  function openAction(act) {
    setError('');
    setReason('');
    setModal({ kind: 'confirm', action: act });
  }

  async function submitBulk(e) {
    e.preventDefault();
    const act = modal.action;
    if (act.needsReason && reason.trim().length < 5) {
      setError('Enter at least 5 characters explaining why.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const body = { action: act.key, ids: selected };
      if (act.needsReason) body.reason = reason.trim();
      const labels = Object.fromEntries(selected.map((id) => [id, nameOf(id)]));
      const result = await api(endpoint, { method: 'POST', body });
      const { updated, failed } = result.summary || { updated: 0, failed: 0 };
      toast(`${updated} updated${failed ? `, ${failed} skipped or failed` : ''}`, failed && !updated ? 'bad' : undefined);
      setModal({ kind: 'result', action: act, result, labels });
      setSelected([]);
      onDone?.();
    } catch (err) {
      setError(err.message || 'Bulk action failed');
    } finally {
      setBusy(false);
    }
  }

  if (!rows.length && !selectedRowsCount && modal.kind === 'none') return null;

  return (
    <>
      <div className="bulkbar" role="region" aria-label="Bulk actions">
        <label className="check bulkbar__check">
          <input type="checkbox" checked={allPageSelected} onChange={toggleAll} />
          <span>{selectedRowsCount ? `${selectedRowsCount} selected (max ${BULK_MAX})` : 'Select page'}</span>
        </label>
        {selectedRowsCount > 0 && (
          <div className="row">
            {actions.map((act) => (
              <button
                key={act.key}
                type="button"
                className={`btn btn--small${act.danger ? ' btn--danger' : act.quiet ? ' btn--quiet' : ''}`}
                disabled={busy}
                onClick={() => openAction(act)}
              >
                {act.label}
              </button>
            ))}
            <button type="button" className="text-button small" onClick={() => setSelected([])}>Clear</button>
          </div>
        )}
      </div>

      <Dialog
        open={modal.kind === 'confirm'}
        onClose={() => setModal((m) => (!busy && m.kind === 'confirm' ? { kind: 'none' } : m))}
        title={modal.action?.confirmTitle || `${modal.action?.label || 'Bulk action'} (${selectedRowsCount})`}
      >
        <form className="stack" onSubmit={submitBulk}>
          <Alert>{error}</Alert>
          <p className="muted">
            {modal.action?.help || `This will run "${modal.action?.label}" individually on ${selectedRowsCount} selected record${selectedRowsCount === 1 ? '' : 's'}. Records that are no longer eligible will be skipped and reported.`}
          </p>
          {modal.action?.needsReason && (
            <AreaField
              rule="reject"
              field="reason"
              label={modal.action.reasonPrompt || 'Reason'}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              hint="At least 5 characters"
              autoFocus
            />
          )}
          <div className="dialog__actions">
            <button type="button" className="btn btn--quiet" disabled={busy} onClick={() => setModal({ kind: 'none' })}>Cancel</button>
            <button type="submit" className={`btn${modal.action?.danger ? ' btn--danger' : ''}`} disabled={busy}>
              {busy ? 'Processing…' : (modal.action?.confirmText || modal.action?.label)}
            </button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={modal.kind === 'result'}
        onClose={() => setModal((m) => (m.kind === 'result' ? { kind: 'none' } : m))}
        title="Bulk action summary"
      >
        {modal.result && (
          <div className="stack">
            <p>
              <strong>{modal.result.summary.updated}</strong> updated · <strong>{modal.result.summary.failed}</strong> skipped/failed
              {' '}of <strong>{modal.result.summary.requested}</strong> requested.
            </p>
            <div className="table-wrap" style={{ maxHeight: '18rem' }}>
              <table className="table">
                <thead>
                  <tr><th>Record</th><th>Outcome</th><th>Details</th></tr>
                </thead>
                <tbody>
                  {modal.result.outcomes.map((o) => (
                    <tr key={o.id}>
                      <td>{modal.labels?.[o.id] || nameOf(o.id)} <span className="muted small">(#{o.id})</span></td>
                      <td>
                        <span className={`badge ${o.status === 'updated' ? 'badge--ok' : 'badge--bad'}`}>
                          {o.status === 'updated' ? 'Updated' : 'Skipped'}
                        </span>
                      </td>
                      <td className="small">{o.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted small">
              Audit batch: <code>{modal.result.batch_id}</code>
              {user?.adminRole === 'super_admin' && (
                <> · <Link to={`/admin/audit-logs?batch_id=${encodeURIComponent(modal.result.batch_id)}`} onClick={() => setModal({ kind: 'none' })}>View audit entries</Link></>
              )}
            </p>
            <div className="dialog__actions">
              <button type="button" className="btn" onClick={() => setModal({ kind: 'none' })}>Done</button>
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}

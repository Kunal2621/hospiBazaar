import '../../styles/hospital-team.css';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { ValidatedForm } from '../../components/ValidatedForm.jsx';
import { useState } from 'react';
import { Ban, Clock, KeyRound, Mail, Phone, RotateCcw, UserPlus } from 'lucide-react';
import { api, ApiError } from '../../api.js';
import { dateTimeText, label, useLoad } from '../../lib.js';
import { Alert, Dialog, Loading, SelectField, TextField, useFields, useToast } from '../../components/ui.jsx';
import { PageHead } from '../../components/common.jsx';

const ROLES = [
  ['hospital_admin', 'Hospital admin', 'Everything, including managing the team'],
  ['purchase_manager', 'Purchase manager', 'Places orders, negotiates prices, sees reports'],
  ['purchase_executive', 'Purchase executive', 'Places orders and negotiates prices'],
  ['biomedical_engineer', 'Biomedical engineer', 'Confirms delivery and installation, raises service requests'],
  ['doctor', 'Doctor', 'Browses products and follows orders, cannot place them'],
];
const initials = (name) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
const STATUS = { active: ['Active', 'badge--ok'], invited: ['Invited', 'badge--wait'], suspended: ['Removed', 'badge--bad'] };
const PAGE_SIZE = 8;

export default function Team() {
  const toast = useToast();
  const { data, error, failure, reload } = useLoad('/team');
  const [inviting, setInviting] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [page, setPage] = useState(1);

  async function call(path, options, done) {
    try {
      const out = await api(path, { method: 'POST', ...options });
      toast(typeof done === 'function' ? done(out) : done);
      reload();
    } catch (e) {
      toast(e.message, 'bad');
    }
  }

  async function setRole(m, role) {
    try {
      await api(`/team/${m.id}/role`, { method: 'PATCH', body: { role } });
      toast(`${m.full_name} is now ${label(role).toLowerCase()}`);
    } catch (e) {
      toast(e.message, 'bad');
    }
    reload();
  }

  const sent = (o) => (o.emailed ? 'Invitation emailed' : 'Link created, but email is not set up (see server console)');

  const members = data?.members || [];
  const counted = data ? members.filter((m) => m.status !== 'suspended').length : 0;
  const limit = Number(data?.limit) || 0;
  const seatPercent = limit > 0 ? Math.min(100, Math.round((counted / limit) * 100)) : 0;
  const totalPages = Math.max(1, Math.ceil(members.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIndex = (safePage - 1) * PAGE_SIZE;
  const visibleMembers = members.slice(startIndex, startIndex + PAGE_SIZE);
  const rangeStart = members.length === 0 ? 0 : startIndex + 1;
  const rangeEnd = Math.min(startIndex + PAGE_SIZE, members.length);
  const pageNumbers = Array.from({ length: totalPages }, (_, i) => i + 1);

  return (
    <div className="hospital-team">
      <PageHead title="Team" sub="People who can sign in for your hospital. Each person has their own login and role.">
        <button type="button" className="btn btn--small" onClick={() => setInviting(true)}>
          <UserPlus size={16} aria-hidden /> Invite someone
        </button>
      </PageHead>

      <ReadError compact failure={failure} reload={reload} />
      {!data && !error && <Loading />}
      {data && (
        <div className="hospital-team__layout">
          <section className="hospital-team__main" aria-label="Team members">
            <div className="hospital-team__card">
              <div className="hospital-team__card-head">
                <div className="hospital-team__card-title-group">
                  <h2 className="hospital-team__card-title">Team &amp; Roles</h2>
                  <p className="hospital-team__card-sub">{counted} of {data.limit} places used.</p>
                </div>
                <span className="hospital-team__count-pill">
                  {members.length} {members.length === 1 ? 'member' : 'members'}
                </span>
              </div>

              {members.length === 0 ? (
                <div className="hospital-team__empty">
                  <p>No team members yet.</p>
                </div>
              ) : (
                <>
                  <div className="hospital-team__table-wrap">
                    <table className="hospital-team__table">
                      <thead>
                        <tr>
                          <th className="hospital-team__th" scope="col">Name</th>
                          <th className="hospital-team__th" scope="col">Contact &amp; activity</th>
                          <th className="hospital-team__th" scope="col">Role</th>
                          <th className="hospital-team__th" scope="col">Status</th>
                          <th className="hospital-team__th hospital-team__th--right" scope="col">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleMembers.map((m) => {
                          const [statusText, statusTone] = STATUS[m.status] || [m.status, ''];
                          return (
                            <tr key={m.id} className={`hospital-team__row${m.status === 'suspended' ? ' is-suspended' : ''}`}>
                              <td className="hospital-team__td" data-label="Name">
                                <div className="hospital-team__member">
                                  <span className="hospital-team__avatar" aria-hidden>{initials(m.full_name)}</span>
                                  <div className="hospital-team__member-info">
                                    <span className="hospital-team__name">
                                      {m.full_name}
                                      {m.is_me && <span className="hospital-team__you"> (you)</span>}
                                    </span>
                                    <span className="hospital-team__subrole">{label(m.role)}</span>
                                  </div>
                                </div>
                              </td>
                              <td className="hospital-team__td" data-label="Contact & activity">
                                <div className="hospital-team__facts">
                                  <span className="hospital-team__fact"><Mail size={14} aria-hidden /> <span>{m.email}</span></span>
                                  <span className="hospital-team__fact"><Phone size={14} aria-hidden /> <span>{m.mobile}</span></span>
                                  <span className="hospital-team__fact">
                                    <Clock size={14} aria-hidden />
                                    <span>
                                      {m.status === 'invited'
                                        ? 'Has not joined yet'
                                        : m.last_login_at
                                          ? `Last signed in ${dateTimeText(m.last_login_at)}`
                                          : 'Has not signed in yet'}
                                    </span>
                                  </span>
                                </div>
                              </td>
                              <td className="hospital-team__td" data-label="Role">
                                {!m.is_me && m.status !== 'suspended' ? (
                                  <select
                                    className="input hospital-team__role-select"
                                    aria-label={`Role for ${m.full_name}`}
                                    value={m.role}
                                    onChange={(e) => setRole(m, e.target.value)}
                                  >
                                    {ROLES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                                  </select>
                                ) : (
                                  <span className="hospital-team__role-text">{label(m.role)}</span>
                                )}
                              </td>
                              <td className="hospital-team__td" data-label="Status">
                                <span className={`badge hospital-team__badge ${statusTone}`}>{statusText}</span>
                              </td>
                              <td className="hospital-team__td hospital-team__td--right" data-label="Actions">
                                {m.is_me ? (
                                  <span className="hospital-team__self-note" aria-label="Your account">—</span>
                                ) : (
                                  <div className="hospital-team__actions">
                                    {m.status === 'invited' && (
                                      <button
                                        type="button"
                                        className="btn btn--quiet btn--small hospital-team__action-btn"
                                        onClick={() => call(`/team/${m.id}/resend`, {}, sent)}
                                      >
                                        <KeyRound size={15} aria-hidden /> Send again
                                      </button>
                                    )}
                                    {m.status === 'suspended' ? (
                                      <button
                                        type="button"
                                        className="btn btn--quiet btn--small hospital-team__action-btn"
                                        onClick={() => call(`/team/${m.id}/reactivate`, {}, (o) => (o.emailed === null ? 'Added back' : sent(o)))}
                                      >
                                        <RotateCcw size={15} aria-hidden /> Add back
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        className="btn btn--quiet btn--small hospital-team__action-btn hospital-team__action-btn--danger"
                                        onClick={() => setConfirm(m)}
                                      >
                                        <Ban size={15} aria-hidden /> {m.status === 'invited' ? 'Cancel invite' : 'Remove'}
                                      </button>
                                    )}
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="hospital-team__pagination">
                    <span className="hospital-team__pagination-info">
                      Showing {rangeStart}–{rangeEnd} of {members.length} {members.length === 1 ? 'member' : 'members'}
                    </span>
                    {totalPages > 1 && (
                      <div className="hospital-team__pagination-controls" role="navigation" aria-label="Team pagination">
                        <button
                          type="button"
                          className="hospital-team__page-btn"
                          disabled={safePage <= 1}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                        >
                          Prev
                        </button>
                        {pageNumbers.map((n) => (
                          <button
                            key={n}
                            type="button"
                            className={`hospital-team__page-btn${n === safePage ? ' is-active' : ''}`}
                            aria-current={n === safePage ? 'page' : undefined}
                            onClick={() => setPage(n)}
                          >
                            {n}
                          </button>
                        ))}
                        <button
                          type="button"
                          className="hospital-team__page-btn"
                          disabled={safePage >= totalPages}
                          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        >
                          Next
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </section>

          <aside className="hospital-team__aside">
            <div className="hospital-team__card hospital-team__card--padded">
              <h2 className="hospital-team__aside-title">Seat usage</h2>
              <div className="hospital-team__seat-row">
                <span className="hospital-team__seat-value">{counted} of {data.limit}</span>
                <span className="hospital-team__seat-label">places used</span>
              </div>
              <div
                className="hospital-team__meter"
                role="progressbar"
                aria-label="Team places used"
                aria-valuemin={0}
                aria-valuemax={limit || counted || 1}
                aria-valuenow={counted}
              >
                <div
                  className={`hospital-team__meter-fill${limit > 0 && counted >= limit ? ' is-full' : ''}`}
                  style={{ width: `${seatPercent}%` }}
                />
              </div>
              <p className="hospital-team__aside-note">
                Each person has their own login and role. Removed members do not use a place.
              </p>
            </div>

            <section className="hospital-team__card hospital-team__card--padded" aria-label="What each role can do">
              <h2 className="hospital-team__aside-title">What each role can do</h2>
              <ul className="hospital-team__role-list">
                {ROLES.map(([v, t, d]) => (
                  <li key={v} className="hospital-team__role-item">
                    <strong className="hospital-team__role-name">{t}</strong>
                    <span className="hospital-team__role-desc">{d}.</span>
                  </li>
                ))}
              </ul>
            </section>
          </aside>
        </div>
      )}

      <Dialog open={Boolean(confirm)} onClose={() => setConfirm(null)} title={confirm?.status === 'invited' ? 'Cancel this invitation?' : `Remove ${confirm?.full_name || ''}?`}>
        <div className="dialog__body" style={{ padding: 0 }}>
          <p>{confirm?.status === 'invited' ? 'The link in their email will stop working.' : 'They are signed out at once and cannot sign in until you add them back. Their past work stays on record.'}</p>
          <div className="dialog__actions">
            <button type="button" className="btn btn--quiet" onClick={() => setConfirm(null)}>Back</button>
            <button
              type="button"
              className="btn btn--danger"
              onClick={async () => {
                const m = confirm;
                setConfirm(null);
                await call(`/team/${m.id}/deactivate`, {}, m.status === 'invited' ? 'Invitation cancelled' : 'Removed from the team');
              }}
            >
              {confirm?.status === 'invited' ? 'Cancel invite' : 'Remove'}
            </button>
          </div>
        </div>
      </Dialog>
      <Invite open={inviting} onClose={() => setInviting(false)} onDone={(out) => { setInviting(false); toast(sent(out)); reload(); }} />
    </div>
  );
}

function Invite({ open, onClose, onDone }) {
  const empty = { full_name: '', email: '', mobile: '', role: 'purchase_executive' };
  const { values, setValues, bind } = useFields(empty);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const about = ROLES.find((r) => r[0] === values.role)?.[2];

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setError('');
    try {
      const out = await api('/team/invite', { method: 'POST', body: values });
      setValues(empty);
      onDone(out);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields);
      else setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Invite someone">
      <ValidatedForm serverErrors={errors} onSubmit={submit} className="dialog__body" style={{ padding: 0 }} noValidate>
        <p className="muted small">They get an email with a link to choose a password. The link works for 3 days.</p>
        <Alert>{error}</Alert>
        <TextField rule="full_name" field="full_name" label="Full name" error={errors.full_name} {...bind('full_name')} />
        <TextField rule="email" field="email" label="Email" type="email" error={errors.email} {...bind('email')} />
        <TextField rule="mobile" field="mobile" label="Mobile" inputMode="numeric" error={errors.mobile} {...bind('mobile')} />
        <SelectField rule="role" field="role" label="Role" hint={about} error={errors.role} {...bind('role')}>
          {ROLES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </SelectField>
        <div className="dialog__actions">
          <button type="button" className="btn btn--quiet" onClick={onClose}>Back</button>
          <button className="btn" disabled={busy}>{busy ? 'Sending…' : 'Send invitation'}</button>
        </div>
      </ValidatedForm>
    </Dialog>
  );
}

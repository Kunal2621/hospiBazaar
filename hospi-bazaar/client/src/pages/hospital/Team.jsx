import { Link } from 'react-router-dom';
import { SortHeader, useTableSort } from '../../components/TableSort.jsx';
import { Pagination } from '../../components/common.jsx';
import '../../styles/hospital-team.css';
import { ReadError } from '../../components/errors/ReadError.jsx';
import { ValidatedForm } from '../../components/ValidatedForm.jsx';
import { useId, useRef, useState } from 'react';
import { Ban, Clock, KeyRound, Mail, Phone, RotateCcw } from 'lucide-react';
import { api, ApiError } from '../../api.js';
import { dateTimeText, label, useLoad } from '../../lib.js';
import { Alert, Dialog, Loading, SelectField, TextField, useFields, useToast } from '../../components/ui.jsx';

const ROLES = [
  ['hospital_admin', 'Hospital admin', 'Everything, including managing the team'],
  ['purchase_manager', 'Purchase manager', 'Places orders, negotiates prices, sees reports'],
  ['purchase_executive', 'Purchase executive', 'Places orders and negotiates prices'],
  ['biomedical_engineer', 'Biomedical engineer', 'Confirms delivery and installation, raises service requests'],
  ['doctor', 'Doctor', 'Browses products and follows orders, cannot place them'],
];
const initials = (name) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
const STATUS = { active: ['Active', 'badge--ok'], invited: ['Invited', 'badge--wait'], suspended: ['Removed', 'badge--bad'] };
const SEATED_STATUSES = new Set(['active', 'invited']);
const PAGE_SIZE = 8;

export default function Team() {
  const toast = useToast();
  const capacityReasonId = useId();
  const { data, error, failure, reload } = useLoad('/team');
  const [inviting, setInviting] = useState(false);
  const [inviteBusy, setInviteBusy] = useState(false);
  const invitePending = useRef(false);
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const sort = useTableSort({ name: m => m.full_name, role: m => m.role, status: m => STATUS[m.status]?.[0] });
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

  function closeInvite() {
    if (!invitePending.current) setInviting(false);
  }

  async function sendInvite(values) {
    if (invitePending.current) return;
    invitePending.current = true;
    setInviteBusy(true);
    try {
      const out = await api('/team/invite', { method: 'POST', body: values });
      setInviting(false);
      toast(sent(out));
      reload();
    } finally {
      invitePending.current = false;
      setInviteBusy(false);
    }
  }

  const members = data?.members || [];
  const counted = data ? members.filter((m) => SEATED_STATUSES.has(m.status)).length : 0;
  const limit = Number(data?.limit) || 0;
  const seatPercent = limit > 0 ? Math.min(100, Math.round((counted / limit) * 100)) : 0;
  const atCapacity = counted >= limit;
  const capacityReason = limit > 0
    ? `All ${limit} seats are in use. Remove a member or cancel a pending invite to invite someone new.`
    : 'No team seats are available to send invitations right now.';
  const matches = members.filter(m => (!roleFilter || m.role === roleFilter) && (!statusFilter || m.status === statusFilter));
  const totalPages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIndex = (safePage - 1) * PAGE_SIZE;
  const visibleMembers = sort.rows(matches).slice(startIndex, startIndex + PAGE_SIZE);

  return (
    <div className="hospital-team">
      <h1 className="sr-only">Hospital Team</h1>

      <ReadError compact failure={failure} reload={reload} />
      {!data && !error && <Loading />}
      {data && (
        <>
          <section className="hospital-team__card hospital-team__top" aria-label="Seat usage and invitations">
            <div className="hospital-team__top-seats">
              <div className="hospital-team__seat-head">
                <h2 className="hospital-team__seat-title">Seat usage</h2>
                <span className="hospital-team__seat-value">{counted} of {limit} seats used</span>
              </div>
              <div
                className="hospital-team__meter"
                role="progressbar"
                aria-label="Seat usage"
                aria-valuemin={0}
                aria-valuemax={limit || counted || 1}
                aria-valuenow={counted}
              >
                <div
                  className={`hospital-team__meter-fill${atCapacity ? ' is-full' : ''}`}
                  style={{ width: `${seatPercent}%` }}
                />
              </div>
              <p className="hospital-team__aside-note">
                Active and invited members use seats. Removed or suspended members do not.
              </p>
              {atCapacity && (
                <p id={capacityReasonId} className="hospital-team__capacity-note" role="status">
                  {capacityReason}
                </p>
              )}
            </div>
            <div className="hospital-team__top-actions">
              <button
                type="button"
                className="btn"
                disabled={atCapacity}
                aria-describedby={atCapacity ? capacityReasonId : undefined}
                onClick={() => setInviting(true)}
              >
                Invite team member
              </button>
            </div>
          </section>

          <div className="hospital-team__layout">
            <section className="hospital-team__main" aria-label="Team members">
              <div className="hospital-team__card">
                <div className="hospital-team__card-head">
                  <div className="hospital-team__card-title-group">
                    <h2 className="hospital-team__card-title">Team &amp; Roles</h2>
                  </div>
                  <div className="hospital-team__card-meta">
                    <span className="hospital-team__count-pill">
                      {members.length} {members.length === 1 ? 'member' : 'members'}
                    </span>
                    <Link to="/hospital" className="btn btn--quiet btn--small">Back</Link>
                  </div>
                </div>


              {members.length > 0 && <div className="team-list-controls">
                <label className="team-mobile-sort">Sort by
                  <select className="input" value={sort.order ? sort.order.key + ':' + sort.order.descending : ''}
                    onChange={event => {
                      const [key, direction] = event.target.value.split(':');
                      sort.setOrder(key ? { key, descending: direction === 'true' } : null);
                    }}>
                    <option value="">Default order</option>
                    {['name', 'role', 'status'].flatMap(key => [false, true].map(descending =>
                      <option key={key + ':' + descending} value={key + ':' + descending}>
                        {key[0].toUpperCase() + key.slice(1)} {descending ? 'descending' : 'ascending'}
                      </option>))}
                  </select>
                </label>
                <label>Filter by role
                  <select className="input" value={roleFilter} onChange={event => { setRoleFilter(event.target.value); setPage(1); }}>
                    <option value="">All roles</option>
                    {[...new Set(members.map(m => m.role))].map(role => <option key={role} value={role}>{label(role)}</option>)}
                  </select>
                </label>
                <label>Filter by status
                  <select className="input" value={statusFilter} onChange={event => { setStatusFilter(event.target.value); setPage(1); }}>
                    <option value="">All statuses</option>
                    {Object.entries(STATUS).map(([value, [name]]) => <option key={value} value={value}>{name}</option>)}
                  </select>
                </label>
                {(roleFilter || statusFilter) && <button type="button" className="btn btn--quiet btn--small"
                  onClick={() => { setRoleFilter(''); setStatusFilter(''); setPage(1); }}>Clear filters</button>}
              </div>}
              {matches.length === 0 ? (
                <div className="hospital-team__empty">
                  <p>{members.length ? 'No team members match these filters.' : 'No team members yet.'}</p>
                </div>
              ) : (
                <>
                  <div className="hospital-team__table-wrap">
                    <table className="hospital-team__table table hospital-data-table">
                      <thead>
                        <tr>
                          <SortHeader sort={sort} column="name" className="hospital-team__th">Name</SortHeader>
                          <th className="hospital-team__th" scope="col">Contact &amp; activity</th>
                          <SortHeader sort={sort} column="role" className="hospital-team__th">Role</SortHeader>
                          <SortHeader sort={sort} column="status" className="hospital-team__th">Status</SortHeader>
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

                  <Pagination page={safePage} pages={totalPages} total={matches.length} limit={PAGE_SIZE}
                    onPage={setPage} label="Team pagination" itemLabel={['member', 'members']} />
                </>
              )}
            </div>
          </section>

          <aside className="hospital-team__aside">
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
        </>
      )}

      <Dialog open={inviting} onClose={inviteBusy ? undefined : closeInvite} title="Invite team member" showClose>
        {inviting && <Invite busy={inviteBusy} onCancel={closeInvite} onSend={sendInvite} />}
      </Dialog>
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
    </div>
  );
}

function Invite({ busy, onCancel, onSend }) {
  const empty = { full_name: '', email: '', mobile: '', role: 'purchase_executive' };
  const { values, bind } = useFields(empty);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const about = ROLES.find((r) => r[0] === values.role)?.[2];

  async function submit(e) {
    e.preventDefault();
    setErrors({});
    setError('');
    try {
      await onSend(values);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields);
      else setError(err.message);
    }
  }

  return (
    <div>
      <ValidatedForm serverErrors={errors} onSubmit={submit} className="stack" noValidate>
        <p className="muted small">They get an email with a link to choose a password. The link works for 3 days.</p>
        <Alert>{error}</Alert>
        <TextField rule="full_name" field="full_name" label="Full name" autoFocus error={errors.full_name} {...bind('full_name')} />
        <TextField rule="email" field="email" label="Email" type="email" error={errors.email} {...bind('email')} />
        <TextField rule="mobile" field="mobile" label="Mobile" inputMode="numeric" error={errors.mobile} {...bind('mobile')} />
        <SelectField rule="role" field="role" label="Role" hint={about} error={errors.role} {...bind('role')}>
          {ROLES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </SelectField>
        <div className="dialog__actions">
          <button type="button" className="btn btn--quiet" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="submit" className="btn" disabled={busy}>{busy ? 'Sending…' : 'Send invitation'}</button>
        </div>
      </ValidatedForm>
    </div>
  );
}

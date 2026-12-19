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

export default function Team() {
  const toast = useToast();
  const { data, error, failure, reload } = useLoad('/team');
  const [inviting, setInviting] = useState(false);
  const [confirm, setConfirm] = useState(null);

  async function call(path, options, done) {
    try { const out = await api(path, { method: 'POST', ...options }); toast(typeof done === 'function' ? done(out) : done); reload(); }
    catch (e) { toast(e.message, 'bad'); }
  }
  async function setRole(m, role) {
    try { await api(`/team/${m.id}/role`, { method: 'PATCH', body: { role } }); toast(`${m.full_name} is now ${label(role).toLowerCase()}`); }
    catch (e) { toast(e.message, 'bad'); }
    reload();
  }
  const sent = (o) => (o.emailed ? 'Invitation emailed' : 'Link created, but email is not set up (see server console)');

  const counted = data ? data.members.filter((m) => m.status !== 'suspended').length : 0;

  return (
    <>
      <PageHead title="Team" sub="People who can sign in for your hospital. Each person has their own login and role.">
        <button className="btn btn--small" onClick={() => setInviting(true)}><UserPlus size={16} aria-hidden /> Invite someone</button>
      </PageHead>

      <ReadError compact failure={failure} reload={reload} />
      {!data && !error && <Loading />}
      {data && (
        <>
          <p className="muted small" style={{ marginBottom: '1rem' }}>{counted} of {data.limit} places used.</p>
          <div className="ugrid">
            {data.members.map((m) => {
              const [statusText, statusTone] = STATUS[m.status] || [m.status, ''];
              return (
                <article key={m.id} className={`ucard${m.status === 'suspended' ? ' is-suspended' : ''}`}>
                  <div className="ucard__top">
                    <span className="uavatar uavatar--hospital" aria-hidden>{initials(m.full_name)}</span>
                    <div className="ucard__who">
                      <span className="ucard__name">{m.full_name}{m.is_me && <span className="muted"> (you)</span>}</span>
                      <span className="ucard__org">{label(m.role)}</span>
                    </div>
                  </div>
                  <div className="ucard__tags"><span className={`badge ${statusTone}`}>{statusText}</span></div>
                  <div className="ucard__facts">
                    <span><Mail size={15} aria-hidden /> {m.email}</span>
                    <span><Phone size={15} aria-hidden /> {m.mobile}</span>
                    <span><Clock size={15} aria-hidden /> {m.status === 'invited' ? 'Has not joined yet' : m.last_login_at ? `Last signed in ${dateTimeText(m.last_login_at)}` : 'Has not signed in yet'}</span>
                  </div>
                  {!m.is_me && (
                    <div className="ucard__foot">
                      {m.status !== 'suspended' && (
                        <select className="input" aria-label={`Role for ${m.full_name}`} value={m.role} onChange={(e) => setRole(m, e.target.value)}>
                          {ROLES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                        </select>
                      )}
                      {m.status === 'invited' && <button className="btn btn--quiet btn--small" onClick={() => call(`/team/${m.id}/resend`, {}, sent)}><KeyRound size={15} aria-hidden /> Send again</button>}
                      {m.status === 'suspended'
                        ? <button className="btn btn--quiet btn--small" onClick={() => call(`/team/${m.id}/reactivate`, {}, (o) => (o.emailed === null ? 'Added back' : sent(o)))}><RotateCcw size={15} aria-hidden /> Add back</button>
                        : <button className="btn btn--quiet btn--small is-end" onClick={() => setConfirm(m)}><Ban size={15} aria-hidden /> {m.status === 'invited' ? 'Cancel invite' : 'Remove'}</button>}
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          <section className="panel" style={{ marginTop: '1.5rem' }} aria-label="What each role can do">
            <h2 style={{ fontSize: '1.1rem' }}>What each role can do</h2>
            <ul className="stack" style={{ gap: '0.5rem', paddingLeft: '1.1rem' }}>
              {ROLES.map(([v, t, d]) => <li key={v}><strong>{t}.</strong> <span className="muted">{d}.</span></li>)}
            </ul>
          </section>
        </>
      )}

      <Dialog open={Boolean(confirm)} onClose={() => setConfirm(null)} title={confirm?.status === 'invited' ? 'Cancel this invitation?' : `Remove ${confirm?.full_name || ''}?`}>
        <div className="dialog__body" style={{ padding: 0 }}>
          <p>{confirm?.status === 'invited' ? 'The link in their email will stop working.' : 'They are signed out at once and cannot sign in until you add them back. Their past work stays on record.'}</p>
          <div className="dialog__actions">
            <button type="button" className="btn btn--quiet" onClick={() => setConfirm(null)}>Back</button>
            <button type="button" className="btn btn--danger" onClick={async () => { const m = confirm; setConfirm(null); await call(`/team/${m.id}/deactivate`, {}, m.status === 'invited' ? 'Invitation cancelled' : 'Removed from the team'); }}>{confirm?.status === 'invited' ? 'Cancel invite' : 'Remove'}</button>
          </div>
        </div>
      </Dialog>
      <Invite open={inviting} onClose={() => setInviting(false)} onDone={(out) => { setInviting(false); toast(sent(out)); reload(); }} />
    </>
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
    e.preventDefault(); setBusy(true); setErrors({}); setError('');
    try { const out = await api('/team/invite', { method: 'POST', body: values }); setValues(empty); onDone(out); }
    catch (err) { if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields); else setError(err.message); }
    finally { setBusy(false); }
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
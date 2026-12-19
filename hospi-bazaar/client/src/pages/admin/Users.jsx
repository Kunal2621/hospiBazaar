import { ReadError } from '../../components/errors/ReadError.jsx';
import { ValidatedForm } from '../../components/ValidatedForm.jsx';
import { useEffect, useState } from 'react';
import { Ban, Clock, KeyRound, Mail, MailWarning, Phone, Plus, RotateCcw, Search } from 'lucide-react';
import { api, ApiError } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { dateTimeText, label, useLoad, usePageClamp } from '../../lib.js';
import { withPageParams } from '../../query.js';
import { Alert, Dialog, Loading, SelectField, TextField, useFields, useToast } from '../../components/ui.jsx';
import { Empty, PageHead, Pagination, ReasonDialog } from '../../components/common.jsx';

const TABS = [
  { key: 'everyone', text: 'Everyone', filter: {}, tone: '' },
  { key: 'hospitals', text: 'Hospitals', filter: { type: 'hospital_user' }, tone: 'hospital' },
  { key: 'suppliers', text: 'Suppliers', filter: { type: 'supplier_user' }, tone: 'supplier' },
  { key: 'admins', text: 'Admins', filter: { type: 'admin' }, tone: 'admin' },
  { key: 'suspended', text: 'Suspended', filter: { status: 'suspended' }, tone: 'suspended' },
];
const ADMIN_ROLES = ['super_admin', 'verifier', 'catalog_manager', 'support'];
const TONE = { hospital_user: 'hospital', supplier_user: 'supplier', admin: 'admin' };
const TYPE_TEXT = { hospital_user: 'Hospital', supplier_user: 'Supplier', admin: 'Admin' };
const initials = (name) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

export default function Users() {
  const { user: me } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('everyone');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [suspend, setSuspend] = useState(null);
  const [adding, setAdding] = useState(false);

  // Search as you type, after a short pause.
  useEffect(() => { const t = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [search]);

  const filter = TABS.find((t) => t.key === tab).filter;
  const { data, error, failure, reload, isPlaceholderData, isFetching } = useLoad(
    withPageParams('/admin/users', { page, limit: 20, ...filter, ...(q && { q }) }),
    { keepPrevious: true }
  );
  usePageClamp(data, page, setPage, isPlaceholderData);

  async function act(path, done) {
    try { const out = await api(path, { method: 'POST' }); toast(typeof done === 'function' ? done(out) : done); reload(); }
    catch (e) { toast(e.message, 'bad'); }
  }
  async function setRole(u, role) {
    try { await api(`/admin/users/${u.id}/role`, { method: 'PATCH', body: { admin_role: role } }); toast(`${u.full_name} is now ${label(role).toLowerCase()}`); }
    catch (e) { toast(e.message, 'bad'); }
    reload();
  }

  return (
    <>
      <PageHead title="Users" sub="Everyone who can sign in. Suspending a person signs them out at once.">
        <button className="btn btn--small" onClick={() => setAdding(true)}><Plus size={16} aria-hidden /> Add admin</button>
      </PageHead>

      <div className="utabs" role="group" aria-label="Show">
        {TABS.map((t) => (
          <button key={t.key} className={`utab${t.tone ? ` utab--${t.tone}` : ''}`} aria-pressed={tab === t.key} onClick={() => { setTab(t.key); setPage(1); }}>
            <span className="utab__n">{data ? data.counts[t.key] : '–'}</span>
            <span className="utab__t">{t.text}</span>
          </button>
        ))}
      </div>

      <div className="usearch">
        <Search size={18} aria-hidden />
        <input className="input" type="search" aria-label="Search users" aria-describedby={search.trim().length > 100 ? "search-hint" : undefined} placeholder="Search by name, email, mobile or company" value={search} onChange={(e) => setSearch(e.target.value)} />
        {search.trim().length > 100 && <span id="search-hint" role="status" className="field__hint">Only the first 100 characters are searched.</span>}
      </div>

      <ReadError compact failure={failure} reload={reload} />
      {!data && !error && <Loading />}
      {data && data.users.length === 0 && <Empty title="No users match">Try another tab or a different search.</Empty>}
      {data && data.users.length > 0 && (
        <div className="ugrid">
          {data.users.map((u) => {
            const self = u.id === me.id;
            const suspended = u.status === 'suspended';
            const role = u.admin_role || u.org_role;
            return (
              <article key={u.id} className={`ucard${suspended ? ' is-suspended' : ''}`}>
                <div className="ucard__top">
                  <span className={`uavatar uavatar--${TONE[u.user_type]}`} aria-hidden>{initials(u.full_name)}</span>
                  <div className="ucard__who">
                    <span className="ucard__name">{u.full_name}{self && <span className="muted"> (you)</span>}</span>
                    {u.organisation && <span className="ucard__org">{u.organisation}</span>}
                  </div>
                </div>
                <div className="ucard__tags">
                  <span className="badge">{TYPE_TEXT[u.user_type]}</span>
                  {role && <span className="badge badge--ok">{label(role)}</span>}
                  {suspended && <span className="badge badge--bad">Suspended</span>}
                </div>
                <div className="ucard__facts">
                  <span><Mail size={15} aria-hidden /> {u.email}</span>
                  {!u.email_verified && <span className="is-warn"><MailWarning size={15} aria-hidden /> Email not confirmed</span>}
                  <span><Phone size={15} aria-hidden /> {u.mobile}</span>
                  <span><Clock size={15} aria-hidden /> {u.last_login_at ? `Last signed in ${dateTimeText(u.last_login_at)}` : 'Has not signed in yet'}</span>
                </div>
                {!self && (
                  <div className="ucard__foot">
                    {u.user_type === 'admin' && (
                      <select className="input" aria-label={`Role for ${u.full_name}`} value={u.admin_role} onChange={(e) => setRole(u, e.target.value)}>
                        {ADMIN_ROLES.map((r) => <option key={r} value={r}>{label(r)}</option>)}
                      </select>
                    )}
                    {suspended ? (
                      <button className="btn btn--quiet btn--small" onClick={() => act(`/admin/users/${u.id}/activate`, 'Account is active again')}><RotateCcw size={15} aria-hidden /> Reactivate</button>
                    ) : (
                      <>
                        <button className="btn btn--quiet btn--small" onClick={() => act(`/admin/users/${u.id}/send-reset`, (o) => (o.emailed ? 'Reset link emailed' : 'Link created, but email is not set up (see server console)'))}><KeyRound size={15} aria-hidden /> Reset link</button>
                        <button className="btn btn--quiet btn--small is-end" onClick={() => setSuspend(u)}><Ban size={15} aria-hidden /> Suspend</button>
                      </>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
      {data && data.users.length > 0 && (
        <Pagination page={data.page} pages={data.pages} total={data.total} limit={data.limit} busy={isPlaceholderData || isFetching} onPage={setPage} />
      )}

      <ReasonDialog rule="suspend" open={Boolean(suspend)} onClose={() => setSuspend(null)} danger
        title={`Suspend ${suspend?.full_name || ''}?`} prompt="Reason (the person is emailed this)" confirmText="Suspend account"
        onSubmit={async (reason) => { await api(`/admin/users/${suspend.id}/suspend`, { method: 'POST', body: { reason } }); toast('Account suspended'); reload(); }} />
      <AddAdmin open={adding} onClose={() => setAdding(false)} onDone={(out) => { setAdding(false); toast(out.emailed ? 'Invitation emailed' : 'Admin created, but email is not set up (see server console)'); reload(); }} />
    </>
  );
}

function AddAdmin({ open, onClose, onDone }) {
  const { values, setValues, bind } = useFields({ full_name: '', email: '', mobile: '', admin_role: 'verifier' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault(); setBusy(true); setErrors({}); setError('');
    try {
      const out = await api('/admin/users', { method: 'POST', body: values });
      setValues({ full_name: '', email: '', mobile: '', admin_role: 'verifier' });
      onDone(out);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields); else setError(err.message);
    } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Add an admin">
      <ValidatedForm serverErrors={errors} onSubmit={submit} className="dialog__body" style={{ padding: 0 }} noValidate>
        <p className="muted small">They get an email with a link to choose their own password.</p>
        <Alert>{error}</Alert>
        <TextField rule="full_name" field="full_name" label="Full name" error={errors.full_name} {...bind('full_name')} />
        <TextField rule="email" field="email" label="Email" type="email" error={errors.email} {...bind('email')} />
        <TextField rule="mobile" field="mobile" label="Mobile" inputMode="numeric" error={errors.mobile} {...bind('mobile')} />
        <SelectField rule="admin_role" field="admin_role" label="Role" error={errors.admin_role} {...bind('admin_role')}>
          {ADMIN_ROLES.map((r) => <option key={r} value={r}>{label(r)}</option>)}
        </SelectField>
        <div className="dialog__actions">
          <button type="button" className="btn btn--quiet" onClick={onClose}>Back</button>
          <button className="btn" disabled={busy}>{busy ? 'Adding…' : 'Add admin'}</button>
        </div>
      </ValidatedForm>
    </Dialog>
  );
}
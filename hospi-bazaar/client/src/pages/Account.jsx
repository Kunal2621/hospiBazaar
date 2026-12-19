import { ValidatedForm } from '../components/ValidatedForm.jsx';
import { useState } from 'react';
import { api, ApiError } from '../api.js';
import { useAuth } from '../auth.jsx';
import { label } from '../lib.js';
import { Alert, TextField, useFields, useToast } from '../components/ui.jsx';
import { Facts, PageHead } from '../components/common.jsx';

export default function Account() {
  return (
    <>
      <PageHead title="Account" sub="Your sign-in details and password." />
      <div className="stack stack--lg" style={{ maxWidth: '38rem' }}>
        <ProfileForm />
        <PasswordForm />
      </div>
    </>
  );
}

function roleText(user) {
  const role = user.type === 'admin' ? user.adminRole : user.type === 'supplier_user' ? user.supplierRole : user.hospitalRole;
  return role ? label(role) : '';
}

function ProfileForm() {
  const { user, signIn } = useAuth();
  const toast = useToast();
  const { values, bind } = useFields({ full_name: user.fullName, mobile: user.mobile || '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault(); setBusy(true); setErrors({}); setError('');
    try {
      const out = await api('/auth/profile', { method: 'PATCH', body: values });
      signIn({ token: sessionStorage.getItem('hb_token'), user: out.user });
      toast('Details saved');
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) { setErrors(err.fields); setError(Object.keys(err.fields).length ? '' : err.message); } else setError(err.message);
    } finally { setBusy(false); }
  }

  return (
    <ValidatedForm serverErrors={errors} onSubmit={submit} className="stack" noValidate>
      <h2 style={{ fontSize: '1.2rem' }}>Your details</h2>
      <Alert>{error}</Alert>
      <Facts rows={[['Email', `${user.email}${user.emailVerified ? '' : ' (not confirmed)'}`], ['Role', roleText(user)]]} />
      <div className="form-grid">
        <TextField rule="full_name" field="full_name" label="Full name" autoComplete="name" error={errors.full_name} {...bind('full_name')} />
        <TextField rule="mobile" field="mobile" label="Mobile" inputMode="numeric" autoComplete="tel" error={errors.mobile} {...bind('mobile')} />
      </div>
      <p className="muted small">To change your email address, contact support.</p>
      <div><button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save details'}</button></div>
    </ValidatedForm>
  );
}

function PasswordForm() {
  const { signIn } = useAuth();
  const toast = useToast();
  const { values, setValues, bind } = useFields({ current_password: '', new_password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault(); setError('');
    if (values.new_password !== values.confirm) { setErrors({ confirm: 'The two passwords do not match' }); return; }
    setBusy(true); setErrors({});
    try {
      const out = await api('/auth/change-password', { method: 'POST', body: { current_password: values.current_password, new_password: values.new_password } });
      signIn(out); // new token: this device stays signed in, every other one is signed out
      setValues({ current_password: '', new_password: '', confirm: '' });
      toast('Password changed. Other devices were signed out.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 400 && Object.keys(err.fields).length) setErrors(err.fields); else setError(err.message);
    } finally { setBusy(false); }
  }

  return (
    <ValidatedForm serverErrors={errors} onSubmit={submit} className="stack" noValidate>
      <h2 style={{ fontSize: '1.2rem' }}>Change password</h2>
      <Alert>{error}</Alert>
      <TextField rule="current_password" field="current_password" label="Current password" type="password" autoComplete="current-password" error={errors.current_password} {...bind('current_password')} />
      <div className="form-grid">
        <TextField rule="new_password" field="new_password" label="New password" type="password" autoComplete="new-password" hint="At least 8 characters, with a letter and a number" error={errors.new_password} {...bind('new_password')} />
        <TextField rule="confirm" field="confirm" label="Repeat new password" type="password" autoComplete="new-password" error={errors.confirm} {...bind('confirm')} />
      </div>
      <div><button className="btn" disabled={busy}>{busy ? 'Changing…' : 'Change password'}</button></div>
    </ValidatedForm>
  );
}
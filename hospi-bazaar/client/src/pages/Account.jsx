import '../styles/account.css';
import { ValidatedForm } from '../components/ValidatedForm.jsx';
import { useState } from 'react';
import { api, ApiError } from '../api.js';
import { useAuth } from '../auth.jsx';
import { label } from '../lib.js';
import { Alert, TextField, useFields, useToast } from '../components/ui.jsx';
import { Facts, PageHead } from '../components/common.jsx';

export default function Account() {
  return (
    <div className="hb-account">
      <div className="hb-account__head">
        <PageHead title="Account" sub="Your sign-in details and password." />
      </div>
      <div className="hb-account__sections">
        <ProfileForm />
        <PasswordForm />
      </div>
    </div>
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
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault(); setBusy(true); setErrors({}); setError(''); setSaved('');
    try {
      const out = await api('/auth/profile', { method: 'PATCH', body: values });
      signIn({ token: sessionStorage.getItem('hb_token'), user: out.user });
      setSaved('Details saved');
      toast('Details saved');
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) { setErrors(err.fields); setError(Object.keys(err.fields).length ? '' : err.message); } else setError(err.message);
    } finally { setBusy(false); }
  }

  return (
    <section className="hb-account__card" aria-labelledby="hb-account-details-title">
      <div className="hb-account__card-head">
        <h2 id="hb-account-details-title" className="hb-account__card-title">Your details</h2>
        <p className="hb-account__card-sub">Email, role, and contact details for your account.</p>
      </div>
      <ValidatedForm serverErrors={errors} onSubmit={submit} className="stack hb-account__form" noValidate>
        {saved ? <div className="hb-account__status" role="status" aria-live="polite">{saved}</div> : null}
        <Alert>{error}</Alert>
        <div className="hb-account__facts">
          <Facts rows={[['Email', `${user.email}${user.emailVerified ? '' : ' (not confirmed)'}`], ['Role', roleText(user)]]} />
        </div>
        <div className="form-grid hb-account__grid">
          <TextField rule="full_name" field="full_name" label="Full name" autoComplete="name" error={errors.full_name} {...bind('full_name')} />
          <TextField rule="mobile" field="mobile" label="Mobile" inputMode="numeric" autoComplete="tel" error={errors.mobile} {...bind('mobile')} />
        </div>
        <div className="hb-account__footer">
          <p className="muted small hb-account__note">To change your email address, contact support.</p>
          <button type="submit" className="btn hb-account__submit" disabled={busy}>{busy ? 'Saving…' : 'Save details'}</button>
        </div>
      </ValidatedForm>
    </section>
  );
}

function PasswordForm() {
  const { signIn } = useAuth();
  const toast = useToast();
  const { values, setValues, bind } = useFields({ current_password: '', new_password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault(); setError(''); setSaved('');
    if (values.new_password !== values.confirm) { setErrors({ confirm: 'The two passwords do not match' }); return; }
    setBusy(true); setErrors({});
    try {
      const out = await api('/auth/change-password', { method: 'POST', body: { current_password: values.current_password, new_password: values.new_password } });
      signIn(out); // new token: this device stays signed in, every other one is signed out
      setValues({ current_password: '', new_password: '', confirm: '' });
      setSaved('Password changed. Other devices were signed out.');
      toast('Password changed. Other devices were signed out.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 400 && Object.keys(err.fields).length) setErrors(err.fields); else setError(err.message);
    } finally { setBusy(false); }
  }

  return (
    <section className="hb-account__card" aria-labelledby="hb-account-password-title">
      <div className="hb-account__card-head">
        <h2 id="hb-account-password-title" className="hb-account__card-title">Change password</h2>
        <p className="hb-account__card-sub">Updating your password keeps this device signed in and signs out other devices.</p>
      </div>
      <ValidatedForm serverErrors={errors} onSubmit={submit} className="stack hb-account__form" noValidate>
        {saved ? <div className="hb-account__status" role="status" aria-live="polite">{saved}</div> : null}
        <Alert>{error}</Alert>
        <div className="hb-account__single-field">
          <TextField rule="current_password" field="current_password" label="Current password" type="password" autoComplete="current-password" error={errors.current_password} {...bind('current_password')} />
        </div>
        <div className="form-grid hb-account__grid">
          <TextField rule="new_password" field="new_password" label="New password" type="password" autoComplete="new-password" hint="At least 8 characters, with a letter and a number" error={errors.new_password} {...bind('new_password')} />
          <TextField rule="confirm" field="confirm" label="Repeat new password" type="password" autoComplete="new-password" error={errors.confirm} {...bind('confirm')} />
        </div>
        <div className="hb-account__footer hb-account__footer--end">
          <button type="submit" className="btn hb-account__submit" disabled={busy}>{busy ? 'Changing…' : 'Change password'}</button>
        </div>
      </ValidatedForm>
    </section>
  );
}

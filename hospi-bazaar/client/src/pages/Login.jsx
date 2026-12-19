import { ValidatedForm } from '../components/ValidatedForm.jsx';
import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { api, ApiError } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Brand, useRouteTitle } from '../components/layouts.jsx';
import { Alert, TextField, useFields } from '../components/ui.jsx';

export default function Login({ destination }) {
  const { state, pathname } = useLocation();
  useRouteTitle(pathname);
  const { user, signIn } = useAuth();
  const { values, bind } = useFields({ email: '', password: '' });
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={destination(user, state?.returnTo)} replace />;

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(''); setFieldErrors({});
    try {
      const data = await api('/auth/login', { method: 'POST', body: values });
      signIn(data);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.status === 401 ? 'Incorrect email or password' : err.status === 400 ? 'Enter your email and password.' : err.message);
        setFieldErrors(err.fields || {});
      } else setError('Something went wrong. Try again.');
    } finally { setBusy(false); }
  }

  return (
    <div className="auth">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <aside className="auth__aside">
        <Brand />
        <div className="auth__pitch">
          <h2>Quotes, orders and service for hospital purchasing</h2>
          <p>Sign in to see your requests, supplier responses and order progress.</p>
        </div>
        <p className="small" style={{ color: '#b9d3ca' }}>Hospital furniture and medical equipment.</p>
      </aside>
      <main id="main-content" tabIndex={-1} className="auth__main">
        <ValidatedForm serverErrors={fieldErrors} className="auth__form" onSubmit={submit} noValidate>
          <div style={{ display: 'grid', gap: '0.4rem' }}>
            <h1 style={{ fontSize: '1.9rem' }}>Sign in</h1>
            <p className="muted">Use the email you registered with.</p>
          </div>
          <Alert>{error}</Alert>
          <TextField rule="email" field="email" label="Email" type="email" autoComplete="email" error={fieldErrors.email} {...bind('email')} />
          <TextField rule="current_password" field="password" label="Password" type="password" autoComplete="current-password" error={fieldErrors.password} {...bind('password')} />
          <p className="small" style={{ marginTop: '-0.5rem' }}><Link to="/forgot-password" className="text-link">Forgot your password?</Link></p>
          <button className="btn btn--block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          <p className="muted small">
            New to Hospi Bazaar? <Link to="/register/hospital" className="text-link">Register your hospital</Link> or <Link to="/register/supplier" className="text-link">apply as a supplier</Link>.
          </p>
        </ValidatedForm>
      </main>
    </div>
  );
}

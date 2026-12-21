import { ValidatedForm } from '../components/ValidatedForm.jsx';
import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { api, ApiError } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useRouteTitle } from '../components/layouts.jsx';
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
    <div className="auth-card-page">
      <section className="auth-card" aria-labelledby="login-heading">
        <header>
          <h1 id="login-heading">Sign in to HospiBazaar</h1>
          <p className="muted small">Access your hospital, supplier, or admin workspace.</p>
        </header>

        <ValidatedForm
          serverErrors={fieldErrors}
          onSubmit={submit}
          noValidate
          className="stack"
        >
          <Alert>{error}</Alert>
          <TextField
            rule="email"
            field="email"
            label="Work Email"
            type="email"
            autoComplete="email"
            error={fieldErrors.email}
            {...bind('email')}
          />
          <TextField
            rule="current_password"
            field="password"
            label="Password"
            type="password"
            autoComplete="current-password"
            error={fieldErrors.password}
            {...bind('password')}
          />
          <button type="submit" className="btn btn--block" disabled={busy} aria-busy={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </ValidatedForm>

        <div className="auth-card__links small">
          <Link to="/forgot-password" className="text-link">Forgot password?</Link>
          <Link to="/register" className="text-link">Register organization →</Link>
        </div>
      </section>
    </div>
  );
}

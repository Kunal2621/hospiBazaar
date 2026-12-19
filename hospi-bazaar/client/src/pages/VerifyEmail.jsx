import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth, homeFor } from '../auth.jsx';
import { Alert, Loading } from '../components/ui.jsx';
import { Frame } from './PasswordReset.jsx';

// Opened from the link in the email. It confirms the address; it does not sign anyone in.
export default function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const { user, refresh } = useAuth();
  const [state, setState] = useState(token ? 'working' : 'missing');
  const [error, setError] = useState('');
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    if (token.length < 20 || token.length > 200) {
      setError('This verification link is invalid. Request a new one.');
      setState('failed');
      return;
    }
    started.current = true;
    api('/auth/verify-email', { method: 'POST', body: { token } })
      .then(() => { setState('done'); if (user) refresh(); })
      .catch((e) => { setError(e.message); setState('failed'); });
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  const wrap = (title, sub, body) => (
    <Frame
      title={title}
      sub={sub}
      pitchTitle="Confirm your email address"
      pitchBody="Verifying your email lets our team activate and verify your organisation."
    >
      {body}
    </Frame>
  );

  if (state === 'working') return wrap('Confirming your email', undefined, <Loading />);
  if (state === 'done') {
    return wrap(
      'Email confirmed',
      'Thank you. Your email address is now verified.',
      <Link to={user ? homeFor(user) : '/login'} className="btn btn--block">{user ? 'Open your workspace' : 'Sign in'}</Link>
    );
  }
  return wrap(
    state === 'missing' ? 'This link is incomplete' : 'We could not confirm your email',
    undefined,
    <>
      <Alert>{state === 'missing' ? 'The link is missing its code. Open the link from your email again.' : error}</Alert>
      <Link to={user ? homeFor(user) : '/login'} className="text-link">{user ? 'Go to your workspace to ask for a new link' : 'Sign in to ask for a new link'}</Link>
    </>
  );
}
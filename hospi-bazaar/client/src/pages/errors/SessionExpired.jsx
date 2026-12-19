import { ErrorState } from '../../components/errors/ErrorState.jsx';

export function safePath(returnTo) {
  // Only resume internal paths without queries, encoded separators or traversal.
  return typeof returnTo === 'string' && !/(?:^|\/)(?:login|register|reset-password|verify-email|forgot-password|token|auth)(?:\/|$)/i.test(returnTo) &&
    /^\/(account|hospital|supplier|admin|marketplace|products)(\/[a-z0-9_-]+)*\/?$/i.test(returnTo);
}

export default function SessionExpired({ returnTo }) {
  return <ErrorState fullPage statusCode={401}
    primaryAction={{ label: 'Sign in', to: '/login', state: safePath(returnTo) ? { returnTo } : undefined }} />;
}

import { useAuth, homeFor } from '../../auth.jsx';
import { ErrorState, ResourceNotFound } from './ErrorState.jsx';
import ServiceUnavailable from '../../pages/errors/ServiceUnavailable.jsx';

export function ReadError({ failure, reload, back, compact = false, detail = false }) {
  const { user } = useAuth();
  if (!failure) return null;
  const statusCode = failure.status >= 400 ? failure.status : undefined;
  const primaryAction = back || (user ? { label: 'Return to dashboard', to: homeFor(user) }
    : { label: 'Go to homepage', to: '/' });
  const props = { compact, primaryAction, referenceId: failure.referenceId };
  if (detail && statusCode === 404) return <ResourceNotFound {...props} />;
  if ([429, 502, 503, 504].includes(statusCode)) {
    return <ServiceUnavailable embedded compact={compact} statusCode={statusCode} readOnly
      retryAt={failure.retryAt} onRetry={reload} recoveryAction={primaryAction} referenceId={failure.referenceId} />;
  }
  return <ErrorState {...props} readOnly statusCode={statusCode}
    title={!statusCode ? 'We couldn’t load this information' : statusCode === 404 ? 'Information unavailable' : undefined}
    description={!statusCode || statusCode === 404 ? failure.message : undefined}
    onRetry={[403, 410].includes(statusCode) ? undefined : reload} />;
}

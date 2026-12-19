import { ErrorState } from '../../components/errors/ErrorState.jsx';

// retryAt is an absolute deadline in milliseconds, calculated once on receipt.
export default function ServiceUnavailable({
  statusCode = 503, maintenanceMessage, retryAt, onRetry, readOnly = false,
  embedded = false, paymentPending = false, compact = false, referenceId, recoveryAction,
}) {
  const safeRead = readOnly && !paymentPending;
  let description = statusCode === 503 ? maintenanceMessage : undefined;
  if (paymentPending) {
    description = 'We couldn’t confirm your payment yet. Check your order status before attempting another payment.';
  } else if (!safeRead && statusCode !== 409) {
    description = [description, 'If you submitted a request, check its current status before trying again.'].filter(Boolean).join(' ');
  }
  return <ErrorState statusCode={statusCode} compact={compact} fullPage={!compact && !embedded}
    description={description} referenceId={referenceId} retryAt={retryAt}
    readOnly={safeRead} onRetry={onRetry}
    primaryAction={recoveryAction || (!compact && { label: 'Go to homepage', to: '/' })} />;
}

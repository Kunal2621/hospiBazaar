import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CircleAlert, Clock, FileSearch, LockKeyhole, RefreshCw, ServerOff } from 'lucide-react';

const states = {
  400: ['Check your request', 'Check the information you entered and try again.'],
  401: ['Your session has expired', 'Sign in again to continue. Check for unsaved changes before leaving.', LockKeyhole],
  403: ['You don’t have access to this page', 'Your account does not have permission to view this page. Contact your organization administrator if you need access.', LockKeyhole],
  404: ['We couldn’t find that page', 'The page may have moved, or the link may no longer be available.', FileSearch],
  409: ['This information has changed', 'Keep a copy of any unsaved edits, then refresh and review the latest details before continuing.', RefreshCw],
  410: ['This item is no longer available', 'It may have expired or been removed. Check the latest listing or request a new link.', FileSearch],
  413: ['File too large', 'Choose a smaller file within the upload limit.'],
  415: ['Unsupported file type', 'Choose a file in one of the accepted formats.'],
  422: ['Check the highlighted fields', 'Correct the details marked on the form before continuing.'],
  429: ['Too many requests', 'Please wait before trying again.', Clock],
  500: ['Something went wrong', 'We couldn’t display this page. If you submitted a request, check its status before trying again.'],
  502: ['A connected service is unavailable', 'Please try again in a moment.', ServerOff],
  503: ['Service temporarily unavailable', 'Please wait a little and try again.', ServerOff],
  504: ['The request timed out', 'The response took longer than expected. Try loading the information again.', Clock],
};

function useCountdown(deadline) {
  const valid = Number.isFinite(deadline) && Number.isFinite(new Date(deadline).getTime());
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!valid) return;
    setNow(Date.now());
    if (deadline <= Date.now()) return;
    const timer = setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= deadline) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [deadline, valid]);
  return valid ? Math.max(0, Math.ceil((deadline - now) / 1000)) : 0;
}

function Action({ action, quiet }) {
  if (!action) return null;
  const className = quiet ? 'btn btn--quiet' : 'btn';
  return action.to
    ? <Link className={className} to={action.to} state={action.state}>{action.label}</Link>
    : <button type="button" className={className} onClick={action.onClick} disabled={action.disabled}>{action.label}</button>;
}

// Supply user-facing copy and a genuine public support ID. Retry callbacks reload reads only.
export function ErrorState({
  statusCode, title, description, icon, primaryAction, secondaryAction, referenceId,
  compact = false, fullPage = false, readOnly = false, onRetry, retryAt,
}) {
  const [heading, message, symbol] = states[statusCode] || states[500];
  const Icon = icon || symbol || CircleAlert;
  const name = title || heading;
  const id = useId();
  const target = useRef(null);
  const seconds = useCountdown(statusCode === 429 ? retryAt : undefined);
  const retry = readOnly && onRetry && {
    label: statusCode === 409 ? 'Refresh and review' : 'Try again',
    disabled: seconds > 0, onClick: () => onRetry(),
  };
  const Heading = compact ? 'h2' : 'h1';
  const Container = fullPage ? 'main' : 'section';
  const accessCard = !compact && (statusCode === 403 || (fullPage && statusCode === 404));

  useLayoutEffect(() => {
    if (compact) return;
    const previous = document.title;
    document.title = name + ' | HospiBazaar';
    target.current.focus();
    return () => { document.title = previous; };
  }, [compact, name]);

  return (
    <Container className={`hb-error${compact ? ' hb-error--compact' : ''}${fullPage ? ' hb-error--page' : ''}`}
      data-access-card={accessCard || undefined} aria-labelledby={id} role={compact ? 'alert' : undefined}>
      <div className="hb-error__body">
        {fullPage && !accessCard && <img src="/hospi-logo.png" alt="Hospi Bazaar" width="136" />}
        <div className="hb-error__code">
          {!accessCard && <Icon size={22} aria-hidden="true" />}
          {statusCode && <strong>Error {statusCode}</strong>}
        </div>
        <Heading id={id} ref={target} tabIndex={compact ? undefined : -1} aria-describedby={id + '-detail'}>{name}</Heading>
        <p id={id + '-detail'}>{description || message}</p>
        {referenceId && <p>Support reference <strong>{referenceId}</strong></p>}
        {seconds > 0 && <p role="timer">Try again in {seconds} s</p>}
        {(retry || primaryAction || secondaryAction) && (
          <div className="hb-error__actions">
            <Action action={retry || primaryAction} />
            {retry && <Action action={primaryAction} quiet />}
            <Action action={secondaryAction} quiet />
          </div>
        )}
      </div>
    </Container>
  );
}

export function ResourceNotFound(props) {
  return <ErrorState statusCode={404} title="This item couldn’t be found"
    description="It may have been removed. Check the link or return to the list." {...props} />;
}

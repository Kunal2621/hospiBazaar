import { useEffect, useState } from 'react';
import { Wifi, WifiOff } from 'lucide-react';

export default function ConnectionStatus() {
  const [status, setStatus] = useState(() => navigator.onLine ? '' : 'offline');
  useEffect(() => {
    let timer;
    function offline() {
      clearTimeout(timer);
      setStatus('offline');
    }
    function online() {
      clearTimeout(timer);
      setStatus(current => current ? 'online' : '');
      timer = setTimeout(() => setStatus(''), 3500);
    }
    window.addEventListener('offline', offline);
    window.addEventListener('online', online);
    if (!navigator.onLine) offline();
    return () => {
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', online);
      clearTimeout(timer);
    };
  }, []);
  const offline = status === 'offline';
  const Icon = offline ? WifiOff : Wifi;
  return (
    <div role="status" aria-live="polite" aria-atomic="true" className="hb-connection" data-state={status}>
      {status && <><Icon size={18} aria-hidden="true" />
        <span>{offline ? 'You appear to be offline. Keep this page open and check your connection.' : 'Your browser is back online. Check any pending requests.'}</span></>}
    </div>
  );
}

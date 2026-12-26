import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { api, ApiError, getToken, setToken, onSessionExpired, onMutationSuccess } from './api.js';
import { clearPrivateCache, invalidateForMutation } from './query.js';
import { createRealtimeClient, isPublicCatalogRoute } from './realtime.js';
import SessionExpired from './pages/errors/SessionExpired.jsx';
import { ErrorState } from './components/errors/ErrorState.jsx';
import { Loading } from './components/ui.jsx';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(getToken()));
  const [failure, setFailure] = useState(null);
  const [lost, setLost] = useState(false);
  const location = useLocation();
  const current = useRef();
  const realtimeRef = useRef(null);

  const signOut = useCallback(() => {
    current.current?.abort();
    realtimeRef.current?.stop();
    clearPrivateCache();
    setToken(null);
    setUser(null);
    setLoading(false);
    setFailure(null);
    setLost(false);
  }, []);

  const signOutToHome = useCallback(() => {
    signOut();
    window.location.replace('/');
  }, [signOut]);

  const verify = useCallback(async () => {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    setLoading(true);
    setFailure(null);
    try {
      const result = await api('/auth/me', { signal: controller.signal, timeout: 15000 });
      if (!['hospital_user', 'supplier_user', 'admin'].includes(result.user?.type))
        throw new ApiError(200, null, { kind: 'malformed' });
      if (!controller.signal.aborted) setUser(result.user);
    } catch (error) {
      if (!controller.signal.aborted && error.kind !== 'cancelled') setFailure(error);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onSessionExpired(() => {
      signOut();
      setLost(true);
    });
    const unsubscribeMutation = onMutationSuccess((path, _method, data) => {
      invalidateForMutation(path, data);
    });
    if (getToken()) verify();
    return () => { unsubscribe(); unsubscribeMutation(); current.current?.abort(); };
  }, [verify, signOut]);

  const refresh = useCallback(() => api('/auth/me').then(d => {
    if (d.user) setUser(d.user);
  }).catch(() => {}), []);

  const signIn = useCallback(data => {
    if (!data?.token || !data.user?.type) throw new ApiError(200, null, { kind: 'malformed' });
    current.current?.abort();
    realtimeRef.current?.stop();
    clearPrivateCache();
    setToken(data.token);
    setUser(data.user);
    setLoading(false);
    setFailure(null);
    setLost(false);
  }, []);

  useEffect(() => {
    const rt = createRealtimeClient({
      onUnauthorized: () => {
        signOut();
        setLost(true);
      },
      onAuthChanged: (reason) => {
        if (reason === 'revoked') {
          signOut();
          setLost(true);
          return;
        }
        api('/auth/me').then((d) => {
          if (d.user) {
            setUser((prev) => {
              const roleChanged = prev && (
                prev.hospitalRole !== d.user.hospitalRole ||
                prev.supplierRole !== d.user.supplierRole ||
                prev.adminRole !== d.user.adminRole ||
                prev.hospitalId !== d.user.hospitalId ||
                prev.supplierId !== d.user.supplierId ||
                prev.type !== d.user.type
              );
              if (roleChanged) setTimeout(() => clearPrivateCache(), 0);
              return d.user;
            });
          }
          const tok = getToken();
          if (tok) rt.start({ nextMode: 'auth', nextToken: tok });
        }).catch(() => {
          const tok = getToken();
          if (tok) rt.start({ nextMode: 'auth', nextToken: tok });
        });
      },
    });
    realtimeRef.current = rt;

    const onOnline = () => rt.reconnectNow();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') rt.reconnectNow();
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibility);
      rt.stop();
      realtimeRef.current = null;
    };
  }, [signOut]);

  useEffect(() => {
    const rt = realtimeRef.current;
    if (!rt) return;
    if (loading || failure) {
      rt.stop();
      return;
    }
    const tok = getToken();
    if (user && tok) {
      rt.start({ nextMode: 'auth', nextToken: tok });
    } else if (!user && isPublicCatalogRoute(location.pathname)) {
      rt.start({ nextMode: 'public' });
    } else {
      rt.stop();
    }
  }, [user, loading, failure, location.pathname]);

  useEffect(() => {
    if (location.pathname === '/login') setLost(false);
  }, [location.pathname, lost]);

  if (loading) return <div className="wrap"><Loading /></div>;
  if (failure) return <ErrorState fullPage statusCode={failure.status >= 400 ? failure.status : undefined}
    title="We couldn’t verify your session" description={failure.message}
    readOnly onRetry={verify} retryAt={failure.retryAt} referenceId={failure.referenceId}
    primaryAction={{ label: 'Sign out', onClick: signOutToHome }} />;
  if (lost && location.pathname !== '/login') return <SessionExpired returnTo={location.pathname} />;

  return <AuthContext.Provider value={{ user, loading, signIn, signOut: signOutToHome, refresh }}>{children}</AuthContext.Provider>;
}

/** Where each kind of user lands after signing in. */
export function homeFor(user) {
  if (!user) return '/login';
  if (user.type === 'admin') return '/admin';
  if (user.type === 'supplier_user') return '/supplier';
  return '/hospital';
}

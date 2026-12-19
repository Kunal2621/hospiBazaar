import { useNavigate } from 'react-router-dom';
import { homeFor, useAuth } from '../../auth.jsx';
import { Loading } from '../../components/ui.jsx';
import { ErrorState } from '../../components/errors/ErrorState.jsx';

export default function NotFound() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  if (loading) return <Loading />;
  // BrowserRouter indexes its own entries. A direct visit can have external history.
  const back = window.history.state?.idx > 0 && { label: 'Go back', onClick: () => navigate(-1) };
  return <ErrorState fullPage statusCode={404}
    primaryAction={user ? { label: 'Return to dashboard', to: homeFor(user) } : { label: 'Go to homepage', to: '/' }}
    secondaryAction={user ? back : { label: 'Browse marketplace', to: '/marketplace' }} />;
}

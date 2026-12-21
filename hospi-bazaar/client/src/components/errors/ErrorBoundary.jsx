import { Component } from 'react';
import { useLocation } from 'react-router-dom';
import { homeFor, useAuth } from '../../auth.jsx';
import { ErrorState } from './ErrorState.jsx';

class RenderBoundary extends Component {
  state = { failed: false, location: this.props.location };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  // Reset after navigation without remounting healthy forms or providers.
  static getDerivedStateFromProps({ location }, state) {
    return location !== state.location ? { failed: false, location } : null;
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const { user, embedded } = this.props;
    return <ErrorState fullPage={!embedded} statusCode={500}
      primaryAction={{ label: 'Reload page', onClick: () => window.location.reload() }}
      secondaryAction={user ? { label: 'Return to dashboard', to: homeFor(user) } : { label: 'Go to homepage', to: '/' }} />;
  }
}

export default function ErrorBoundary({ children, embedded }) {
  const auth = useAuth();
  return <RenderBoundary location={useLocation().key} user={auth?.user} embedded={embedded}>
    {children}
  </RenderBoundary>;
}

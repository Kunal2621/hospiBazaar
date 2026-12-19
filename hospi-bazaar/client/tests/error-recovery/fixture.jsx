import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ErrorState, ResourceNotFound } from '../../src/components/errors/ErrorState.jsx';
import SessionExpired from '../../src/pages/errors/SessionExpired.jsx';
import ServiceUnavailable from '../../src/pages/errors/ServiceUnavailable.jsx';
import '../../src/styles/base.css';
import '../../src/styles/components.css';
import '../../src/styles/errors.css';

const query = new URLSearchParams(location.search);
const code = Number(query.get('code'));
const retry = () => { document.body.dataset.retried = 'yes'; };
const view = code === 401 ? <SessionExpired returnTo={query.get('next')} />
  : code === 404 ? <ResourceNotFound compact />
  : code === 422 ? <ErrorState compact statusCode={422} description={'W'.repeat(350)} />
  : <ServiceUnavailable statusCode={code} onRetry={retry} paymentPending={query.has('payment')}
      maintenanceMessage="Scheduled maintenance is underway." readOnly={!query.has('write')}
      retryAt={query.has('wait') ? Date.now() + 2000 : undefined} />;
createRoot(document.getElementById('root')).render(
  <React.StrictMode><BrowserRouter>{view}</BrowserRouter></React.StrictMode>
);

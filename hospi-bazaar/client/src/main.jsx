import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import '@fontsource/poppins/400.css';
import '@fontsource/poppins/500.css';
import '@fontsource/poppins/600.css';
import '@fontsource/poppins/700.css';
import './styles/base.css';
import './styles/components.css';
import './styles/layout.css';
import './styles/pages.css';
import './styles/app.css';
import './styles/errors.css';
import './styles/validation.css';
import ErrorBoundary from './components/errors/ErrorBoundary.jsx';
import ConnectionStatus from './components/errors/ConnectionStatus.jsx';
import App from './App.jsx';
import './styles/portal.css';
import { AuthProvider } from './auth.jsx';
import { ToastProvider } from './components/ui.jsx';
import { queryClient } from './query.js';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ErrorBoundary>
          <ConnectionStatus />
          <AuthProvider>
            <ToastProvider>
              <App />
            </ToastProvider>
          </AuthProvider>
        </ErrorBoundary>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>
);

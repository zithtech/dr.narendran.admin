import '@/styles/index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { AppProviders } from '@/app/providers/AppProviders';
import { registerMasterSession } from '@/features/master/masterSession';

import App from './App';

// Before the first render, so the master pages' first requests carry the token.
registerMasterSession();

const rootElement = document.getElementById('root');

// index.html owns this node. If it is missing, the build is broken - fail with
// a message that says so rather than a bare "null is not an object".
if (!rootElement) {
  throw new Error('Root element #root not found in index.html.');
}

createRoot(rootElement).render(
  <StrictMode>
    <AppProviders>
      <App />
    </AppProviders>
  </StrictMode>,
);

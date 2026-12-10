import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { registerServiceWorker } from './pwa/registerSW';
import { ErrorBoundary } from './components/ErrorBoundary';
import { reportUncaughtErrors } from './utils/reportError';
import './styles/index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

reportUncaughtErrors();
registerServiceWorker();

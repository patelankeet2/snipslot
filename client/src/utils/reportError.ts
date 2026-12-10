import { config } from '../config';

type Kind = 'render' | 'error' | 'rejection';

// a page that keeps failing in a loop should not send hundreds of reports
const MAX_REPORTS = 5;
let sent = 0;
const seen = new Set<string>();

// Sends a crash to the server logs. Only the error and the page are sent,
// never who is signed in; the server also removes anything personal it finds.
export function reportError(error: unknown, kind: Kind = 'error') {
  const err = error instanceof Error ? error : new Error(String(error));
  const message = (err.message || 'Unknown error').slice(0, 500);
  if (sent >= MAX_REPORTS || seen.has(message)) return;
  seen.add(message);
  sent++;

  // keepalive lets the report finish even when the page is closing
  fetch(`${config.apiBase}/api/client-errors`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    keepalive: true,
    body: JSON.stringify({
      message,
      stack: err.stack?.slice(0, 4000),
      path: window.location.pathname,
      kind,
    }),
  }).catch(() => {
    // offline or the API is asleep: nothing more to do
  });
}

// errors outside React, eg in a timer or a promise nobody waited for
export function reportUncaughtErrors() {
  window.addEventListener('error', (e) => reportError(e.error ?? e.message, 'error'));
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason, 'rejection'));
}

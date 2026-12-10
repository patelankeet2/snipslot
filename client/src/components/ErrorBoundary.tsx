import { Component, type ErrorInfo, type ReactNode } from 'react';
import { reportError } from '../utils/reportError';

interface State {
  failed: boolean;
}

// Shows a calm message instead of a blank screen when a page crashes,
// and sends the error to the server logs so it can be fixed.
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (info.componentStack) error.stack = `${error.stack ?? ''}\n${info.componentStack}`;
    reportError(error, 'render');
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="page narrow">
        <div className="card">
          <h1>Something went wrong</h1>
          <p className="muted">
            The problem has been reported. Reloading the page usually fixes it. Your bookings are
            safe.
          </p>
          <div className="form-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => window.location.reload()}
            >
              Reload
            </button>
          </div>
        </div>
      </main>
    );
  }
}

import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

// If a screen crashes, show a short message with "Try again" instead of a blank page.
// The rest of the app (top bar, bottom bar) keeps working.
interface Props {
  resetKey: string;
  children: React.ReactNode;
}

export class ScreenErrorBoundary extends React.Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error('[WonaHealth] Screen error:', error);
  }

  componentDidUpdate(prev: Props) {
    // Moving to another screen clears the error
    if (prev.resetKey !== this.props.resetKey && this.state.failed) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="max-w-md mx-auto py-16 text-center space-y-4 text-slate-900">
        <div className="w-12 h-12 mx-auto rounded-full bg-rose-50 text-rose-600 flex items-center justify-center">
          <AlertCircle className="w-6 h-6" />
        </div>
        <p className="font-semibold">Something went wrong on this screen.</p>
        <button
          onClick={() => this.setState({ failed: false })}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold"
        >
          <RefreshCw className="w-4 h-4" />
          Try again
        </button>
      </div>
    );
  }
}

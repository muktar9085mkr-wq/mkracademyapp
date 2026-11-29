import React from 'react';
import { AlertTriangle, RefreshCw, Home, RotateCcw } from 'lucide-react';
import { appLogger, clearSafeStaticCaches, isChunkLoadError } from '../../utils/appLogger';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  scope?: 'app' | 'section';
  name?: string;
  onGoHome?: () => void;
  onRetry?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorMessage: string;
  isChunkError: boolean;
  isRecovering: boolean;
}

/**
 * React Error Boundary preventing runtime component crashes or stale chunk
 * failures from blanking MKR Academy into an empty white screen.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorMessage: '',
      isChunkError: false,
      isRecovering: false
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    const rawMsg = error?.message || 'An unexpected rendering issue occurred.';
    let friendlyMsg = rawMsg;

    if (isChunkLoadError(error)) {
      friendlyMsg =
        'A newer version of MKR Academy was deployed or a page resource failed to load. Please tap Reload to continue.';
    } else if (rawMsg.startsWith('{') && rawMsg.includes('"operationType"')) {
      try {
        const parsed = JSON.parse(rawMsg);
        friendlyMsg = parsed.error || 'Could not load database content due to permissions or connectivity.';
      } catch {
        friendlyMsg = rawMsg;
      }
    }

    return {
      hasError: true,
      error,
      errorMessage: friendlyMsg,
      isChunkError: isChunkLoadError(error)
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    appLogger.render(`React ErrorBoundary caught crash in ${this.props.name || this.props.scope || 'app'}`, error, {
      componentStack: errorInfo?.componentStack?.slice(0, 600)
    });
  }

  private handleRetry = () => {
    this.setState({ hasError: false, error: null, errorMessage: '', isChunkError: false });
    if (this.props.onRetry) {
      try {
        this.props.onRetry();
      } catch (err) {
        appLogger.render('Error inside ErrorBoundary onRetry callback', err);
      }
    }
  };

  private handleGoHome = () => {
    this.setState({ hasError: false, error: null, errorMessage: '', isChunkError: false });
    if (this.props.onGoHome) {
      try {
        this.props.onGoHome();
        return;
      } catch {
        // Fallback below
      }
    }
    if (typeof window !== 'undefined') {
      window.location.assign('/home');
    }
  };

  private handleFreshReload = async () => {
    this.setState({ isRecovering: true });
    await clearSafeStaticCaches();
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isSection = this.props.scope === 'section';

    if (isSection) {
      return (
        <div className="w-full max-w-2xl mx-auto my-8 px-4">
          <div className="bg-white rounded-3xl border border-red-200 shadow-sm p-6 sm:p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-700 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-extrabold text-stone-900">
                {this.props.name ? `Could not display ${this.props.name}` : 'Something went wrong on this page'}
              </h2>
              <p className="text-xs sm:text-sm text-stone-600 leading-relaxed max-w-md mx-auto">
                {this.state.errorMessage}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={this.state.isChunkError ? this.handleFreshReload : this.handleRetry}
                disabled={this.state.isRecovering}
                className="px-4 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold inline-flex items-center space-x-1.5 shadow-xs cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${this.state.isRecovering ? 'animate-spin' : ''}`} />
                <span>{this.state.isChunkError ? 'Reload Updated Page' : 'Retry'}</span>
              </button>
              <button
                type="button"
                onClick={this.handleGoHome}
                className="px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold inline-flex items-center space-x-1.5 cursor-pointer"
              >
                <Home className="w-3.5 h-3.5" />
                <span>Back to Home</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen w-full bg-stone-50 text-stone-900 flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl border border-stone-200 shadow-xl max-w-md w-full p-6 sm:p-8 text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-700 flex items-center justify-center mx-auto border border-red-100">
            <AlertTriangle className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <span className="inline-block text-[10px] font-black uppercase tracking-widest text-red-700 bg-red-50 px-2.5 py-1 rounded-full">
              MKR Academy Recovery
            </span>
            <h1 className="text-xl font-extrabold text-stone-900">
              Unable to Load Page Cleanly
            </h1>
            <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
              {this.state.errorMessage}
            </p>
          </div>

          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="w-full py-3 px-4 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center space-x-2 shadow-sm cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Retry Rendering</span>
            </button>

            <button
              type="button"
              onClick={this.handleFreshReload}
              disabled={this.state.isRecovering}
              className="w-full py-2.5 px-4 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold inline-flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-60"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${this.state.isRecovering ? 'animate-spin' : ''}`} />
              <span>{this.state.isRecovering ? 'Refreshing...' : 'Refresh Website Cache & Reload'}</span>
            </button>

            <button
              type="button"
              onClick={this.handleGoHome}
              className="w-full py-2.5 px-4 rounded-xl border border-stone-300 hover:bg-stone-100 text-stone-700 text-xs font-bold inline-flex items-center justify-center space-x-2 cursor-pointer"
            >
              <Home className="w-3.5 h-3.5" />
              <span>Open Homepage</span>
            </button>
          </div>

          <p className="text-[11px] text-stone-400">
            Your student account, purchased PDFs, and payment records remain completely safe.
          </p>
        </div>
      </div>
    );
  }
}

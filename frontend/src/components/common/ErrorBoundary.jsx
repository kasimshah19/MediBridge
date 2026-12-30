import React from 'react';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';
import i18n from '../../i18n';
import { captureClientException } from '../../utils/monitoring';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    this.setState({ errorInfo });
    console.error('Captured in ErrorBoundary:', error?.message || String(error), error, errorInfo);
    captureClientException(error, { module: 'ErrorBoundary', statusCode: 500 });
  }

  handleReload = () => {
    window.location.reload();
  };

  handleGoHome = () => {
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-2xl shadow-xl border border-slate-100 p-8 text-center">
            <div className="w-16 h-16 bg-red-50 text-red-600 rounded-full flex items-center justify-center mx-auto mb-5">
              <AlertTriangle className="w-8 h-8" />
            </div>

            <h1 className="text-xl font-bold text-slate-900 mb-2">
              {i18n.t('common:banners.errorBoundaryTitle', { defaultValue: 'Something went wrong' })}
            </h1>
            <p className="text-sm text-slate-600 mb-6 leading-relaxed">
              {i18n.t('common:banners.errorBoundaryDesc', {
                defaultValue: "An unexpected error occurred in the application interface. Don't worry, your data is safe.",
              })}
            </p>

            {import.meta.env?.MODE !== 'production' && this.state.error && (
              <div className="bg-slate-100 rounded-lg p-3 text-left mb-6 overflow-x-auto text-xs text-red-600 font-mono">
                {this.state.error.toString()}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <button
                onClick={this.handleReload}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-primary-700 text-white font-medium hover:bg-primary-800 transition"
              >
                <RefreshCw className="w-4 h-4" />
                {i18n.t('common:actions.reloadPage', { defaultValue: 'Reload Page' })}
              </button>
              <button
                onClick={this.handleGoHome}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-medium hover:bg-slate-50 transition"
              >
                <Home className="w-4 h-4" />
                {i18n.t('common:banners.errorBoundaryHome', { defaultValue: 'Go to Home' })}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;

import { useEffect, useState } from 'react';
import { BrowserRouter, useLocation } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import toast, { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import AppRoutes from './routes/AppRoutes';
import ErrorBoundary from './components/common/ErrorBoundary';
import OfflineBanner from './components/common/OfflineBanner';
import ServerWakingBanner from './components/common/ServerWakingBanner';

function RouteFocusManager() {
  const { pathname } = useLocation();
  const { refreshUser } = useAuth();

  useEffect(() => {
    const main = document.getElementById('main-content');
    if (main) {
      main.focus({ preventScroll: true });
    }
  }, [pathname]);

  useEffect(() => {
    const handleRecovered = () => {
      refreshUser();
    };
    window.addEventListener('server-recovered', handleRecovered);
    return () => window.removeEventListener('server-recovered', handleRecovered);
  }, [refreshUser]);

  return null;
}

function GlobalSecurityToasts() {
  const [sessionModal, setSessionModal] = useState(null);

  useEffect(() => {
    const onRateLimit = (e) => {
      toast.error(e.detail?.message || 'Rate limit exceeded. Please wait before retrying.', {
        id: 'global-rate-limit',
      });
    };

    const onSessionExpired = (e) => {
      setSessionModal({
        reason: e.detail?.reason || 'Your session has expired. Please sign in again.',
        next: e.detail?.next || '',
      });
    };

    window.addEventListener('api-rate-limited', onRateLimit);
    window.addEventListener('api-session-expired', onSessionExpired);
    return () => {
      window.removeEventListener('api-rate-limited', onRateLimit);
      window.removeEventListener('api-session-expired', onSessionExpired);
    };
  }, []);

  if (!sessionModal) return null;

  const nextParam =
    sessionModal.next &&
    sessionModal.next.startsWith('/') &&
    !sessionModal.next.startsWith('//')
      ? `&next=${encodeURIComponent(sessionModal.next)}`
      : '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-expired-title"
      className="fixed inset-0 z-[90] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-xl border border-slate-100 space-y-4">
        <h2 id="session-expired-title" className="text-lg font-bold text-slate-900">
          Session Ended
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">{sessionModal.reason}</p>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setSessionModal(null)}
            className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            Dismiss
          </button>
          <a
            href={`/login?expired=1${nextParam}`}
            className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
          >
            Sign In Again
          </a>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <AuthProvider>
            <a
              href="#main-content"
              className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[120] focus:px-4 focus:py-2 focus:rounded-xl focus:bg-teal-700 focus:text-white focus:text-xs focus:font-bold focus:shadow-lg"
            >
              Skip to main content
            </a>
            <RouteFocusManager />
            <OfflineBanner />
            <ServerWakingBanner />
            <AppRoutes />
            <GlobalSecurityToasts />
            <div aria-live="polite" aria-atomic="true">
              <Toaster
                position="top-right"
                toastOptions={{
                  className: 'text-sm font-medium rounded-xl shadow-hover border border-teal-900/10',
                  duration: 4000,
                  style: {
                    background: '#FFFFFF',
                    color: '#1E293B',
                  },
                }}
              />
            </div>
          </AuthProvider>
        </BrowserRouter>
      </MotionConfig>
    </ErrorBoundary>
  );
}

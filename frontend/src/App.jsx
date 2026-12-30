import { useEffect, useState } from 'react';
import { BrowserRouter, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MotionConfig } from 'framer-motion';
import toast, { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import { scheduleMonitoringInit, setMonitoringUser } from './utils/monitoring';
import AppRoutes from './routes/AppRoutes';
import ErrorBoundary from './components/common/ErrorBoundary';
import OfflineBanner from './components/common/OfflineBanner';
import ServerWakingBanner from './components/common/ServerWakingBanner';
import UpdatePromptBanner from './components/pwa/UpdatePromptBanner';
import InstallPrompt from './components/pwa/InstallPrompt';
import GoogleMapHost from './components/maps/GoogleMapHost';

function RouteFocusManager() {
  const { pathname } = useLocation();
  const { user, refreshUser } = useAuth();

  useEffect(() => {
    setMonitoringUser(user);
  }, [user]);

  useEffect(() => {
    return scheduleMonitoringInit();
  }, []);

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
  const { t } = useTranslation('public');
  const [sessionModal, setSessionModal] = useState(null);

  useEffect(() => {
    const onRateLimit = (e) => {
      toast.error(e.detail?.message || t('app.rateLimitFallback'), {
        id: 'global-rate-limit',
      });
    };

    const onSessionExpired = (e) => {
      setSessionModal({
        reason: e.detail?.reason || t('app.sessionExpiredFallback'),
        next: e.detail?.next || '',
      });
    };

    window.addEventListener('api-rate-limited', onRateLimit);
    window.addEventListener('api-session-expired', onSessionExpired);
    return () => {
      window.removeEventListener('api-rate-limited', onRateLimit);
      window.removeEventListener('api-session-expired', onSessionExpired);
    };
  }, [t]);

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
      className="fixed inset-0 z-[90] bg-neutral-900/40 flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-hover border border-neutral-900/10 space-y-4">
        <h2 id="session-expired-title" className="text-lg font-medium text-neutral-900">
          {t('app.sessionEndedTitle')}
        </h2>
        <p className="text-sm text-neutral-600 leading-relaxed">{sessionModal.reason}</p>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setSessionModal(null)}
            className="px-4 py-2 rounded-lg border border-neutral-900/10 text-xs font-medium text-neutral-700 hover:bg-neutral-100 transition-colors"
          >
            {t('app.dismiss')}
          </button>
          <a
            href={`/login?expired=1${nextParam}`}
            className="px-4 py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-medium transition-colors"
          >
            {t('app.signInAgain')}
          </a>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const { t } = useTranslation('public');

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <AuthProvider>
            <a
              href="#main-content"
              className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[120] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-[#0F766E] focus:text-white focus:text-xs focus:font-medium focus:shadow-soft"
            >
              {t('app.skipToContent')}
            </a>
            <RouteFocusManager />
            <OfflineBanner />
            <UpdatePromptBanner />
            <ServerWakingBanner />
            <GoogleMapHost>
              <AppRoutes />
            </GoogleMapHost>
            <InstallPrompt />
            <GlobalSecurityToasts />
            <div aria-live="polite" aria-atomic="true">
              <Toaster
                position="top-right"
                toastOptions={{
                  className: 'text-sm font-normal rounded-xl shadow-hover border border-neutral-900/10',
                  duration: 4000,
                  style: {
                    background: '#FFFFFF',
                    color: '#171717',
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

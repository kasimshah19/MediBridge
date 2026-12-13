import { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Download, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  isStandaloneMode,
  isIosSafari,
  isRestrictedInstallRoute,
  isDismissedWithinDays,
  dismissInstallPrompt,
  hasCompletedFirstAction,
  getCapturedInstallPrompt,
  clearCapturedInstallPrompt,
  subscribeToInstallPrompt,
} from '../../pwa/installPromptUtils';

/**
 * Custom install prompt shown only to signed-in users after their first successful action,
 * hidden in standalone mode, on handover scan routes, or for 30 days after dismissal.
 */
export default function InstallPrompt() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const { t } = useTranslation('common');

  const [deferredPrompt, setDeferredPrompt] = useState(() => getCapturedInstallPrompt());
  const [actionCompleted, setActionCompleted] = useState(() => hasCompletedFirstAction());
  const [dismissed, setDismissed] = useState(() => isDismissedWithinDays());
  const [installing, setInstalling] = useState(false);

  const standalone = isStandaloneMode();
  const ios = isIosSafari();

  useEffect(() => {
    const unsubscribe = subscribeToInstallPrompt((nextPrompt) => {
      setDeferredPrompt(nextPrompt);
    });
    const onAction = () => setActionCompleted(true);
    window.addEventListener('mb-pwa-action-completed', onAction);
    return () => {
      unsubscribe();
      window.removeEventListener('mb-pwa-action-completed', onAction);
    };
  }, []);

  if (!user || standalone || dismissed || !actionCompleted || isRestrictedInstallRoute(pathname)) {
    return null;
  }

  if (!deferredPrompt && !ios) {
    return null;
  }

  const handleDismiss = () => {
    dismissInstallPrompt();
    setDismissed(true);
  };

  const handleInstall = async () => {
    if (!deferredPrompt || installing) return;
    try {
      setInstalling(true);
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice?.outcome === 'accepted') {
        clearCapturedInstallPrompt();
        setDismissed(true);
      } else {
        dismissInstallPrompt();
        setDismissed(true);
      }
    } catch {
      clearCapturedInstallPrompt();
    } finally {
      setInstalling(false);
    }
  };

  return (
    <aside
      role="region"
      aria-label={t('pwa.installTitle')}
      data-testid="pwa-install-prompt"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:max-w-sm z-40 rounded-2xl bg-white border border-teal-900/15 shadow-hover p-4 space-y-3"
    >
      <div className="flex items-start gap-3">
        <img
          src="/icons/icon-192.png"
          alt={t('brand')}
          className="w-10 h-10 rounded-xl shrink-0 border border-teal-900/10"
        />
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-semibold text-[#171717]">{t('pwa.installTitle')}</h3>
          <p className="text-xs text-text-muted leading-relaxed mt-0.5">
            {ios ? t('pwa.iosInstructions') : t('pwa.installSubtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label={t('pwa.dismissAria')}
          data-testid="pwa-install-dismiss"
          className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-text-muted hover:bg-[#F4F4F5] hover:text-[#171717] transition-colors shrink-0"
        >
          <X size={16} />
        </button>
      </div>

      {ios ? (
        <div
          data-testid="pwa-ios-guide"
          className="flex items-center gap-3 rounded-xl bg-[#F0FDFA] border border-[#0D9488]/20 px-3 py-2.5 text-xs text-[#115E59]"
        >
          {/* Minimal inline SVG illustration for Safari Share icon */}
          <svg
            viewBox="0 0 24 24"
            className="w-5 h-5 shrink-0 text-[#0D9488]"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 3v12" />
            <path d="m8 7 4-4 4 4" />
            <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
          </svg>
          <span className="flex-1 leading-snug">{t('pwa.iosStepDetail')}</span>
          {/* Inline SVG illustration for Add to Home Screen "+" square */}
          <svg
            viewBox="0 0 24 24"
            className="w-5 h-5 shrink-0 text-[#0D9488]"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="3" width="18" height="18" rx="4" />
            <path d="M12 8v8" />
            <path d="M8 12h8" />
          </svg>
        </div>
      ) : (
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleDismiss}
            className="min-h-[44px] px-3.5 rounded-lg border border-neutral-900/12 text-xs font-medium text-[#525252] hover:bg-[#F4F4F5] transition-colors"
          >
            {t('pwa.notNow')}
          </button>
          <button
            type="button"
            onClick={handleInstall}
            disabled={installing}
            data-testid="pwa-install-btn"
            className="min-h-[44px] px-4 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
          >
            <Download size={14} />
            <span>{t('pwa.installButton')}</span>
          </button>
        </div>
      )}
    </aside>
  );
}

import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw, X } from 'lucide-react';
import { checkApiAppVersion, applyPwaUpdate } from '../../pwa/registerPwa';
import { usePublicConfig } from '../../hooks/usePublicConfig';

/**
 * Displays a prompt banner whenever a new Service Worker is waiting
 * or the API reports a newer `appVersion` in `/api/public/config`.
 */
export default function UpdatePromptBanner() {
  const { t } = useTranslation('common');
  const { config } = usePublicConfig();
  const [visible, setVisible] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const applyRef = useRef(() => applyPwaUpdate());

  useEffect(() => {
    const onUpdateAvailable = (e) => {
      if (typeof e?.detail?.applyUpdate === 'function') {
        applyRef.current = e.detail.applyUpdate;
      }
      setDismissed(false);
      setVisible(true);
    };

    window.addEventListener('pwa-update-available', onUpdateAvailable);
    return () => window.removeEventListener('pwa-update-available', onUpdateAvailable);
  }, []);

  useEffect(() => {
    if (config?.appVersion) {
      checkApiAppVersion(config.appVersion);
    }
  }, [config?.appVersion]);

  if (!visible || dismissed) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="pwa-update-banner"
      className="bg-[#0F766E] text-white text-xs sm:text-sm py-2.5 px-4 flex flex-wrap items-center justify-center gap-3 shadow-md sticky top-0 z-50"
    >
      <div className="flex items-center gap-2 font-medium">
        <RefreshCw className="w-4 h-4 shrink-0" />
        <span>{t('pwa.updateAvailable')}</span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => applyRef.current()}
          data-testid="pwa-reload-btn"
          className="px-3 py-1.5 rounded-lg bg-white text-[#0F766E] hover:bg-[#F0FDFA] text-xs font-semibold transition-colors cursor-pointer"
        >
          {t('pwa.reloadAction')}
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label={t('pwa.dismissAria')}
          data-testid="pwa-update-dismiss"
          className="p-1.5 rounded-lg text-white/85 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X size={15} />
        </button>
      </div>
    </div>
  );
}

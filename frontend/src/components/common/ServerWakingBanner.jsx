import { useState, useEffect, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, RefreshCw, CloudCog } from 'lucide-react';
import api from '../../api/axios';

const MAX_RETRY_MS = 90000;
const RETRY_INTERVAL_MS = 4000;

export default function ServerWakingBanner() {
  const { t } = useTranslation('common');
  const [waking, setWaking] = useState(false);
  const [isBootstrap, setIsBootstrap] = useState(false);
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [timedOut, setTimedOut] = useState(false);
  const startedAtRef = useRef(null);
  const timerRef = useRef(null);

  const checkHealthOnce = useCallback(async () => {
    try {
      const res = await api.get('/health', { _skipWakeDetect: true, timeout: 6000 });
      if (res?.status === 200) {
        setWaking(false);
        setIsBootstrap(false);
        setTimedOut(false);
        setAttempt(0);
        startedAtRef.current = null;
        window.dispatchEvent(new CustomEvent('server-ready'));
        window.dispatchEvent(new CustomEvent('server-recovered'));
        return true;
      }
    } catch {
      // Server still waking
    }
    return false;
  }, []);

  useEffect(() => {
    const handleWaking = (e) => {
      setWaking(true);
      setIsBootstrap((prev) => prev || Boolean(e.detail?.isBootstrap));
      setMessage(e.detail?.message || '');
      if (!startedAtRef.current) {
        startedAtRef.current = Date.now();
        setTimedOut(false);
      }
    };

    const handleReady = () => {
      setWaking(false);
      setIsBootstrap(false);
      setTimedOut(false);
      setAttempt(0);
      startedAtRef.current = null;
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };

    window.addEventListener('server-waking', handleWaking);
    window.addEventListener('server-ready', handleReady);

    return () => {
      window.removeEventListener('server-waking', handleWaking);
      window.removeEventListener('server-ready', handleReady);
    };
  }, []);

  // Automatic retry loop every 4s up to ~90s while waking
  useEffect(() => {
    if (!waking) return undefined;

    timerRef.current = setInterval(async () => {
      const elapsed = startedAtRef.current ? Date.now() - startedAtRef.current : 0;
      if (elapsed >= MAX_RETRY_MS) {
        setTimedOut(true);
        clearInterval(timerRef.current);
        timerRef.current = null;
        return;
      }
      setAttempt((a) => a + 1);
      await checkHealthOnce();
    }, RETRY_INTERVAL_MS);

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [waking, checkHealthOnce]);

  const handleManualRetry = async () => {
    startedAtRef.current = Date.now();
    setTimedOut(false);
    setAttempt((a) => a + 1);
    await checkHealthOnce();
  };

  if (!waking) return null;

  const displayMessage = message || t('banners.serverWakingDefault');

  if (isBootstrap) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed inset-0 z-[100] bg-[#FAFAFA] flex items-center justify-center p-6"
      >
        <div className="max-w-md w-full bg-white rounded-2xl border border-neutral-900/10 shadow-hover p-8 text-center space-y-5">
          <div className="w-12 h-12 mx-auto rounded-xl bg-[#F4F4F5] border border-neutral-900/8 flex items-center justify-center text-[#0F766E]">
            {timedOut ? <CloudCog className="w-6 h-6" strokeWidth={1.5} /> : <Loader2 className="w-6 h-6 animate-spin" strokeWidth={1.5} />}
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-medium text-[#171717]">{t('banners.serverWakingTitle')}</h1>
            <p className="text-sm text-[#525252] leading-relaxed">
              {message || t('banners.serverWakingDesc')}
            </p>
          </div>
          <div className="text-xs text-text-muted custody-stamp">
            {timedOut
              ? t('banners.serverWakingTimedOut')
              : t('banners.serverWakingAttempt', { count: attempt + 1 })}
          </div>
          <button
            type="button"
            onClick={handleManualRetry}
            className="inline-flex items-center justify-center gap-2 h-9 px-4 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-medium transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" strokeWidth={1.5} />
            <span>{t('banners.retryNow')}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-[#171717] text-white text-xs sm:text-sm py-2 px-4 flex items-center justify-center gap-3 font-normal sticky top-0 z-50"
    >
      <Loader2 className="w-4 h-4 animate-spin shrink-0" strokeWidth={1.5} />
      <span>{displayMessage}</span>
      <button
        type="button"
        onClick={handleManualRetry}
        className="underline font-medium hover:text-neutral-200 cursor-pointer"
      >
        {t('actions.retry')}
      </button>
    </div>
  );
}

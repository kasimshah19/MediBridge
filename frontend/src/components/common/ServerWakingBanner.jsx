import { useState, useEffect, useRef, useCallback } from 'react';
import { Loader2, RefreshCw, CloudCog } from 'lucide-react';
import api from '../../api/axios';

const MAX_RETRY_MS = 90000;
const RETRY_INTERVAL_MS = 4000;

export default function ServerWakingBanner() {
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
      setMessage(
        e.detail?.message ||
          'MediBridge is waking up. Free hosting sleeps when idle. This takes up to a minute.'
      );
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

  // Friendly full-page recovery screen during initial bootstrap / sleeping host
  if (isBootstrap) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed inset-0 z-[100] bg-gradient-to-br from-[#F0FDFA] via-white to-[#F0F9FF] flex items-center justify-center p-6"
      >
        <div className="max-w-md w-full bg-white rounded-3xl border border-teal-900/10 shadow-hover p-8 text-center space-y-5">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-600">
            {timedOut ? <CloudCog className="w-8 h-8" /> : <Loader2 className="w-8 h-8 animate-spin" />}
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-slate-900">MediBridge is waking up</h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {message || 'Free hosting sleeps when idle. This takes up to a minute.'}
            </p>
          </div>
          <div className="text-xs text-slate-400 font-medium">
            {timedOut
              ? 'Server took longer than expected to respond.'
              : `Checking API readiness automatically (attempt ${attempt + 1})...`}
          </div>
          <button
            type="button"
            onClick={handleManualRetry}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold transition cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Retry Now</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-sky-600 text-white text-xs sm:text-sm py-2 px-4 flex items-center justify-center gap-3 font-medium sticky top-0 z-50 shadow-md"
    >
      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
      <span>{message}</span>
      <button
        type="button"
        onClick={handleManualRetry}
        className="underline font-semibold hover:text-sky-100 cursor-pointer"
      >
        Retry
      </button>
    </div>
  );
}

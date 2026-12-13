import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { usePageMeta } from '../../hooks/usePageMeta';
import { getApiErrorMessage } from '../../utils/apiError';
import { useSearchParams, Link } from 'react-router-dom';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import QrScanner from '../../components/transfer/QrScanner';
import ManualCodeInput from '../../components/common/ManualCodeInput';
import ItemReceiveCard from '../../components/transfer/ItemReceiveCard';
import ReceiptButton from '../../components/common/ReceiptButton';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import {
  lookupHandoverTransfer,
  releaseHandoverScan,
  receiveTransferItems,
} from '../../api/transfer.api';
import { formatPickupAddress } from '../../utils/format';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import {
  parseHandoverQrPayload,
  normalizeHandoverTokenInput,
  formatHandoverTokenInput,
} from '../../utils/handoverQr';
import {
  QrCode,
  Keyboard,
  ArrowLeft,
  CheckCircle,
  AlertCircle,
  ShieldCheck,
  Package,
  FileText,
  Clock,
  XCircle,
  RefreshCw,
} from 'lucide-react';

const NGO_SESSION_KEY = 'mb_ngo_handover_scan_session';

function readNgoScanSession() {
  if (typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(NGO_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.matchedTransfer?._id || !parsed?.verifiedToken) return null;
    if (parsed.scanExpiresAt) {
      const expMs = new Date(parsed.scanExpiresAt).getTime();
      if (Number.isNaN(expMs) || expMs <= Date.now()) {
        sessionStorage.removeItem(NGO_SESSION_KEY);
        return null;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeNgoScanSession(payload) {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(NGO_SESSION_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

function clearNgoScanSession() {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.removeItem(NGO_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

function buildInitialDecisions(transfer) {
  const initial = {};
  (transfer?.items || []).forEach((item) => {
    initial[item.medicineId] = {
      medicineId: item.medicineId,
      decision: 'received',
      checklist: {
        packagingIntact: false,
        batchMatches: false,
        expiryMatches: false,
        quantityMatches: false,
      },
      receivedQuantity: item.snapshot?.quantity || 1,
      labelToken: '',
      reasonCode: '',
      note: '',
    };
  });
  return initial;
}

function mapHandoverError(err, actionLabel, t) {
  const status = err?.response?.status;
  const reason = err?.response?.data?.reason;
  const serverMsg = err?.response?.data?.errorCode
    ? getApiErrorMessage(err, '')
    : err?.response?.data?.message || '';

  const isNetworkOrTimeout =
    !err?.response ||
    status >= 500 ||
    err?.code === 'ECONNABORTED' ||
    /Network Error|timeout/i.test(err?.message || '');

  if (isNetworkOrTimeout) {
    return {
      reason: 'network',
      canRetry: true,
      message: t('handoverScan.errors.network', { action: actionLabel }),
    };
  }

  if (reason === 'attempts_exhausted' || status === 429) {
    return {
      reason: 'attempts_exhausted',
      canRetry: false,
      message: serverMsg || t('handoverScan.errors.attemptsExhausted'),
    };
  }

  if (reason === 'already_used' || status === 409) {
    return {
      reason: 'already_used',
      canRetry: false,
      message: serverMsg || t('handoverScan.errors.alreadyUsed'),
    };
  }

  if (reason === 'scan_timed_out') {
    return {
      reason: 'scan_timed_out',
      canRetry: false,
      message: serverMsg || t('handoverScan.errors.scanTimedOut'),
    };
  }

  if (reason === 'wrong_organization' || status === 403) {
    return {
      reason: 'wrong_organization',
      canRetry: false,
      message: serverMsg || t('handoverScan.errors.wrongOrganization'),
    };
  }

  return {
    reason: reason || 'invalid_or_expired',
    canRetry: false,
    message: serverMsg || t('handoverScan.errors.invalidOrExpired'),
  };
}

export const NgoHandoverScanPage = () => {
  const { t } = useTranslation(['ngo', 'common']);
  const isOnline = useOnlineStatus();
  const tRef = useRef(t);
  tRef.current = t;
  usePageMeta({ title: t('handoverScan.pageTitle') });
  const [searchParams] = useSearchParams();

  const urlCode = (searchParams.get('code') || '').trim().toUpperCase();
  const urlTokenRaw = (searchParams.get('token') || '').trim();
  const savedSession = readNgoScanSession();
  const urlMatchesSaved =
    Boolean(savedSession) &&
    Boolean(urlTokenRaw) &&
    normalizeHandoverTokenInput(savedSession.verifiedToken) ===
      normalizeHandoverTokenInput(urlTokenRaw) &&
    (!urlCode || savedSession.matchedTransfer?.transferCode === urlCode);
  const shouldRestoreSavedOnMount = Boolean(savedSession) && (!urlTokenRaw || urlMatchesSaved);

  // Mode: 'scan' | 'manual'
  const [inputMode, setInputMode] = useState('scan');
  const [transferCode, setTransferCode] = useState(
    urlCode || (shouldRestoreSavedOnMount ? savedSession.matchedTransfer?.transferCode || '' : '')
  );
  const [tokenInput, setTokenInput] = useState(
    urlTokenRaw
      ? formatHandoverTokenInput(urlTokenRaw) || urlTokenRaw
      : shouldRestoreSavedOnMount
      ? savedSession.verifiedToken
      : ''
  );

  // Flow step: 1 = lookup, 2 = inspect/verify, 3 = success
  const [step, setStep] = useState(shouldRestoreSavedOnMount ? 2 : 1);
  const [lookingUp, setLookingUp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [lookupError, setLookupError] = useState(null);
  const [lookupErrorInfo, setLookupErrorInfo] = useState(null);
  const [submitError, setSubmitError] = useState(null);
  const [submitCanRetry, setSubmitCanRetry] = useState(false);

  const [matchedTransfer, setMatchedTransfer] = useState(
    shouldRestoreSavedOnMount ? savedSession.matchedTransfer : null
  );
  const [verifiedToken, setVerifiedToken] = useState(
    shouldRestoreSavedOnMount ? savedSession.verifiedToken : ''
  );
  const [itemsDecisions, setItemsDecisions] = useState(() =>
    shouldRestoreSavedOnMount ? buildInitialDecisions(savedSession.matchedTransfer) : {}
  );
  const [completedTransfer, setCompletedTransfer] = useState(null);
  const [scanExpiresAt, setScanExpiresAt] = useState(
    shouldRestoreSavedOnMount && savedSession.scanExpiresAt
      ? new Date(savedSession.scanExpiresAt)
      : null
  );
  const [holdClockOffsetMs, setHoldClockOffsetMs] = useState(
    shouldRestoreSavedOnMount ? Number(savedSession.holdClockOffsetMs || 0) : 0
  );
  const [holdSecondsLeft, setHoldSecondsLeft] = useState(() => {
    if (!shouldRestoreSavedOnMount || !savedSession.scanExpiresAt) return 0;
    const targetMs = new Date(savedSession.scanExpiresAt).getTime();
    const serverNow = Date.now() + Number(savedSession.holdClockOffsetMs || 0);
    return Math.max(0, Math.floor((targetMs - serverNow) / 1000));
  });
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [cancellingScan, setCancellingScan] = useState(false);
  const [scanNotice, setScanNotice] = useState(null);
  const [qrInvalidated, setQrInvalidated] = useState(false);
  const [scannerResetTrigger, setScannerResetTrigger] = useState(0);

  const lookupInFlightRef = useRef(false);
  const submittingRef = useRef(false);
  const stepRef = useRef(step);
  const autoLookupKeyRef = useRef(shouldRestoreSavedOnMount && urlTokenRaw ? `${urlCode}|${urlTokenRaw}` : '');
  const lastLookupArgsRef = useRef({ code: transferCode, token: tokenInput });

  useEffect(() => {
    stepRef.current = step;
  }, [step]);

  // Hold countdown ticker while NGO is verifying on Step 2
  useEffect(() => {
    if (step !== 2 || !scanExpiresAt) return undefined;

    const targetMs = scanExpiresAt.getTime();
    const tick = () => {
      const serverNow = Date.now() + holdClockOffsetMs;
      const diff = Math.max(0, Math.floor((targetMs - serverNow) / 1000));
      setHoldSecondsLeft(diff);

      if (diff <= 0) {
        clearNgoScanSession();
        setStep(1);
        setMatchedTransfer(null);
        setVerifiedToken('');
        setScanExpiresAt(null);
        setSubmitError(null);
        setSubmitCanRetry(false);
        setQrInvalidated(false);
        setScannerResetTrigger((n) => n + 1);
        setLookupError(tRef.current('handoverScan.errors.holdExpired'));
        setLookupErrorInfo({
          reason: 'scan_timed_out',
          canRetry: false,
          message: tRef.current('handoverScan.errors.holdExpired'),
        });
      }
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [step, scanExpiresAt, holdClockOffsetMs]);

  // Process lookup (guarded synchronously via refs so rapid scans / double clicks cannot spam requests)
  const handlePerformLookup = useCallback(async (code, token) => {
    const cleanToken = (token || '').trim();
    const cleanCode = (code || '').trim().toUpperCase();

    if (!cleanToken) {
      setLookupError(tRef.current('handoverScan.errors.missingToken'));
      setLookupErrorInfo({ reason: 'invalid_or_expired', canRetry: false });
      return;
    }

    if (lookupInFlightRef.current || submittingRef.current || stepRef.current === 3) {
      return;
    }

    lookupInFlightRef.current = true;
    lastLookupArgsRef.current = { code: cleanCode, token: cleanToken };

    try {
      setLookingUp(true);
      setLookupError(null);
      setLookupErrorInfo(null);
      setScanNotice(null);
      setSubmitError(null);
      setSubmitCanRetry(false);
      setQrInvalidated(false);

      const res = await lookupHandoverTransfer({
        code: cleanCode || undefined,
        token: cleanToken,
      });

      if (res?.data) {
        const hs = res.data.handoverStatus || {};
        const offset = hs.serverTime ? new Date(hs.serverTime).getTime() - Date.now() : 0;
        const holdExp = hs.scanExpiresAt ? new Date(hs.scanExpiresAt) : null;
        setHoldClockOffsetMs(offset);
        setScanExpiresAt(holdExp);
        setHoldSecondsLeft(
          holdExp
            ? Math.max(0, Math.floor((holdExp.getTime() - (Date.now() + offset)) / 1000))
            : 0
        );
        setMatchedTransfer(res.data);
        setVerifiedToken(cleanToken);
        setItemsDecisions(buildInitialDecisions(res.data));
        setStep(2);
        writeNgoScanSession({
          matchedTransfer: res.data,
          verifiedToken: cleanToken,
          scanExpiresAt: hs.scanExpiresAt || null,
          holdClockOffsetMs: offset,
        });
      }
    } catch (err) {
      console.error('Handover lookup failed:', err);
      clearNgoScanSession();
      const mapped = mapHandoverError(err, tRef.current('handoverScan.errors.actionVerify'), tRef.current);
      setLookupError(mapped.message);
      setLookupErrorInfo(mapped);
    } finally {
      lookupInFlightRef.current = false;
      setLookingUp(false);
      // Clean ?code=&token= from address bar/history so token params do not linger or re-trigger on reload
      if (typeof window !== 'undefined' && window.location?.search) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    }
  }, []);

  // Auto-lookup once when launched from a QR URL (?code=...&token=...), guarded for React StrictMode
  useEffect(() => {
    if (!urlTokenRaw) {
      // Strip URL if already restored from session or stray query
      return;
    }

    const key = `${urlCode}|${urlTokenRaw}`;
    if (shouldRestoreSavedOnMount) {
      if (typeof window !== 'undefined' && window.location?.search) {
        window.history.replaceState({}, '', window.location.pathname);
      }
      return;
    }

    if (autoLookupKeyRef.current === key || stepRef.current !== 1) {
      return;
    }
    autoLookupKeyRef.current = key;

    const normalized = formatHandoverTokenInput(urlTokenRaw) || urlTokenRaw;
    setTransferCode(urlCode);
    setTokenInput(normalized);
    handlePerformLookup(urlCode, normalized);
  }, [urlCode, urlTokenRaw, shouldRestoreSavedOnMount, handlePerformLookup]);

  // QR Scan callback (handles scan URLs, legacy MEDIBRIDGE:HANDOVER: strings, and raw tokens)
  const handleScanSuccess = useCallback(
    (decodedText) => {
      if (!decodedText || lookupInFlightRef.current || submittingRef.current || stepRef.current !== 1) {
        return;
      }

      const parsed = parseHandoverQrPayload(decodedText);
      if (parsed.recognized && parsed.token) {
        const nextCode = parsed.code || transferCode;
        if (parsed.code) {
          setTransferCode(parsed.code);
        }
        setTokenInput(parsed.token);
        handlePerformLookup(nextCode, parsed.token);
      } else {
        setTokenInput(decodedText.trim());
        setLookupError(tRef.current('handoverScan.errors.unrecognizedQr'));
        setLookupErrorInfo({ reason: 'invalid_or_expired', canRetry: false });
      }
    },
    [transferCode, handlePerformLookup]
  );

  // Handle item decision changes
  const handleItemChange = (medicineId, updated) => {
    setItemsDecisions((prev) => ({
      ...prev,
      [medicineId]: updated,
    }));
  };

  // Finalize receipt
  const handleSubmitReceipt = async () => {
    if (!isOnline) {
      setSubmitError(t('common:pwa.offlineActionDisabled'));
      setSubmitCanRetry(false);
      return;
    }
    if (!matchedTransfer?._id || submitting || submittingRef.current) return;

    // Validate that all received items have passed checklist
    const submissions = Object.values(itemsDecisions);
    for (const sub of submissions) {
      if (sub.decision === 'received') {
        const c = sub.checklist || {};
        if (!c.packagingIntact || !c.batchMatches || !c.expiryMatches || !c.quantityMatches) {
          setSubmitError(t('handoverScan.errors.checklistIncomplete'));
          setSubmitCanRetry(false);
          return;
        }
        if (!sub.receivedQuantity || sub.receivedQuantity <= 0) {
          setSubmitError(t('handoverScan.errors.invalidQty'));
          setSubmitCanRetry(false);
          return;
        }
      } else if (sub.decision === 'rejected') {
        if (!sub.reasonCode) {
          setSubmitError(t('handoverScan.errors.missingRejectReason'));
          setSubmitCanRetry(false);
          return;
        }
      }
    }

    try {
      submittingRef.current = true;
      setSubmitting(true);
      setSubmitError(null);
      setSubmitCanRetry(false);
      const res = await receiveTransferItems(matchedTransfer._id, {
        token: verifiedToken,
        items: submissions,
      });

      if (res?.data) {
        clearNgoScanSession();
        setCompletedTransfer(res.data);
        setStep(3);
      }
    } catch (err) {
      console.error('Failed to receive transfer items:', err);
      const mapped = mapHandoverError(err, t('handoverScan.errors.actionConfirm'), t);
      if (mapped.reason === 'network') {
        setQrInvalidated(false);
        setSubmitCanRetry(true);
        setSubmitError(mapped.message);
      } else if (
        ['invalid_or_expired', 'already_used', 'scan_timed_out', 'attempts_exhausted'].includes(
          mapped.reason
        )
      ) {
        clearNgoScanSession();
        setQrInvalidated(true);
        setSubmitCanRetry(false);
        setSubmitError(mapped.message);
      } else {
        setSubmitCanRetry(false);
        setSubmitError(mapped.message);
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // Release / cancel an active scan hold and notify donor
  const handleConfirmCancelScan = async () => {
    if (!matchedTransfer?.transferCode || cancellingScan) return;
    try {
      setCancellingScan(true);
      await releaseHandoverScan(matchedTransfer.transferCode);
      setScanNotice(
        t('handoverScan.scanCancelledNotice', { code: matchedTransfer.transferCode })
      );
    } catch (err) {
      // If donor already generated a new QR or scan lapsed, still return cleanly to scan screen
      setScanNotice(
        getApiErrorMessage(err, t('handoverScan.scanEndedFallback'))
      );
    } finally {
      clearNgoScanSession();
      setCancellingScan(false);
      setCancelConfirmOpen(false);
      setStep(1);
      setMatchedTransfer(null);
      setVerifiedToken('');
      setScanExpiresAt(null);
      setSubmitError(null);
      setSubmitCanRetry(false);
      setQrInvalidated(false);
      setScannerResetTrigger((n) => n + 1);
    }
  };

  const formatHoldMMSS = (totalSecs) => {
    const clamped = Math.max(0, Math.floor(totalSecs));
    const m = Math.floor(clamped / 60);
    const s = clamped % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Top Header */}
        <div className="flex items-center justify-between">
          <div>
            <Link
              to="/ngo/handovers"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 mb-1 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t('handoverScan.backToHandovers')}</span>
            </Link>
            <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">{t('handoverScan.title')}</h1>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold ${
                step >= 1 ? 'bg-primary-700 text-white' : 'bg-slate-200 text-slate-600'
              }`}
            >
              1
            </span>
            <div className="w-6 h-0.5 bg-slate-200" />
            <span
              className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold ${
                step >= 2 ? 'bg-primary-700 text-white' : 'bg-slate-200 text-slate-600'
              }`}
            >
              2
            </span>
            <div className="w-6 h-0.5 bg-slate-200" />
            <span
              className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold ${
                step === 3 ? 'bg-primary-700 text-white' : 'bg-slate-200 text-slate-600'
              }`}
            >
              3
            </span>
          </div>
        </div>

        {/* STEP 1: SCAN OR INPUT TOKEN */}
        {step === 1 && (
          <Card className="p-6 border border-slate-200 bg-white">
            <div className="text-center max-w-md mx-auto mb-6">
              <h2 className="text-lg font-semibold text-slate-800">{t('handoverScan.step1Title')}</h2>
              <p className="text-xs text-slate-500 mt-1">
                {t('handoverScan.step1Desc')}
              </p>

              {/* Mode Toggle */}
              <div className="mt-4 inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => setInputMode('scan')}
                  className={`px-4 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 transition-colors ${
                    inputMode === 'scan' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>{t('handoverScan.cameraScannerMode')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode('manual')}
                  className={`px-4 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 transition-colors ${
                    inputMode === 'manual' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Keyboard className="w-3.5 h-3.5" />
                  <span>{t('handoverScan.manualCodeMode')}</span>
                </button>
              </div>
            </div>

            {lookupError && (
              <div
                role="alert"
                className="max-w-md mx-auto mb-5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{lookupError}</span>
                </div>
                {lookupErrorInfo?.canRetry && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={lookingUp}
                    onClick={() =>
                      handlePerformLookup(
                        lastLookupArgsRef.current.code,
                        lastLookupArgsRef.current.token
                      )
                    }
                    className="min-h-[36px] shrink-0 bg-white border-rose-300 text-rose-800 hover:bg-rose-100"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${lookingUp ? 'animate-spin' : ''}`} />
                    {t('handoverScan.retry')}
                  </Button>
                )}
              </div>
            )}

            {scanNotice && (
              <div className="max-w-md mx-auto mb-5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{scanNotice}</span>
              </div>
            )}

            {inputMode === 'scan' ? (
              <QrScanner
                onScanSuccess={handleScanSuccess}
                disabled={lookingUp || step !== 1}
                resetTrigger={scannerResetTrigger}
              />
            ) : (
              <div className="max-w-md mx-auto space-y-4">
                <div>
                  <label htmlFor="handover-transfer-code" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('handoverScan.transferCodeLabel')}
                  </label>
                  <input
                    id="handover-transfer-code"
                    type="text"
                    placeholder={t('handoverScan.transferCodePlaceholder')}
                    value={transferCode}
                    onChange={(e) => setTransferCode(e.target.value.toUpperCase())}
                    className="w-full text-xs font-mono px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-teal-500 bg-white"
                  />
                </div>

                <div>
                  <label htmlFor="handover-pass-code" className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('handoverScan.passCodeLabel')}
                  </label>
                  <ManualCodeInput
                    id="handover-pass-code"
                    value={tokenInput}
                    onChange={setTokenInput}
                    onEnter={() => handlePerformLookup(transferCode, tokenInput)}
                  />
                </div>

                <Button
                  variant="primary"
                  className="w-full mt-2"
                  onClick={() => handlePerformLookup(transferCode, tokenInput)}
                  disabled={!isOnline || lookingUp || !tokenInput}
                >
                  {lookingUp ? (
                    <>
                      <Spinner size="sm" className="mr-2" />
                      <span>{t('handoverScan.verifyingPass')}</span>
                    </>
                  ) : (
                    <span>{t('handoverScan.verifyPassBtn')}</span>
                  )}
                </Button>
              </div>
            )}
          </Card>
        )}

        {/* STEP 2: INSPECT ITEMS & CHECKLIST */}
        {step === 2 && matchedTransfer && (
          <div className="space-y-6">
            {/* Transfer Summary Header Card */}
            <Card className="p-5 border-2 border-teal-500 bg-teal-50/20">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-teal-800 bg-teal-100 px-2 py-0.5 rounded border border-teal-300">
                      {matchedTransfer.transferCode}
                    </span>
                    <span className="text-xs bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded-full flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {t('handoverScan.passVerifiedBadge')}
                    </span>
                    {scanExpiresAt && (
                      <span
                        data-testid="ngo-hold-timer"
                        className={`text-xs font-mono font-semibold px-2.5 py-0.5 rounded-full inline-flex items-center gap-1 tabular-nums ${
                          holdSecondsLeft <= 60
                            ? 'bg-rose-100 text-rose-800 border border-rose-200'
                            : 'bg-white text-slate-700 border border-slate-200'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5" />
                        {t('handoverScan.holdTimer', { time: formatHoldMMSS(holdSecondsLeft) })}
                      </span>
                    )}
                  </div>
                  <h3 className="font-semibold text-slate-900 text-base mt-2">
                    {t('handoverScan.donorPrefix', {
                      name: matchedTransfer.donor?.displayName || t('handoverScan.verifiedDonorFallback'),
                    })}
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {t('handoverScan.pickupPrefix', {
                      address: formatPickupAddress(matchedTransfer.donationId?.pickupAddress),
                    })}
                  </p>
                </div>

                <Button
                  variant="outline"
                  onClick={() => setCancelConfirmOpen(true)}
                  className="text-xs min-h-[44px] border-rose-300 text-rose-700 hover:bg-rose-50 self-start sm:self-auto"
                >
                  <XCircle className="w-4 h-4 mr-1.5" />
                  {t('handoverScan.cancelScanBtn')}
                </Button>
              </div>
            </Card>

            {submitError && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{submitError}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {submitCanRetry && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={submitting}
                      onClick={handleSubmitReceipt}
                      className="min-h-[44px] bg-white border-rose-300 text-rose-800 hover:bg-rose-100"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${submitting ? 'animate-spin' : ''}`} />
                      {t('handoverScan.retry')}
                    </Button>
                  )}
                  {qrInvalidated && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        clearNgoScanSession();
                        setStep(1);
                        setMatchedTransfer(null);
                        setVerifiedToken('');
                        setScanExpiresAt(null);
                        setSubmitError(null);
                        setSubmitCanRetry(false);
                        setQrInvalidated(false);
                        setScannerResetTrigger((n) => n + 1);
                      }}
                      className="min-h-[44px] shrink-0 bg-white"
                    >
                      {t('handoverScan.returnToScanner')}
                    </Button>
                  )}
                </div>
              </div>
            )}

            {/* Items Inspection List */}
            <div className="space-y-4">
              <h3 className="font-semibold text-slate-900 text-base">
                {t('handoverScan.manifestHeading', { count: matchedTransfer.items?.length || 0 })}
              </h3>

              {matchedTransfer.items?.map((item) => (
                <ItemReceiveCard
                  key={item.medicineId}
                  item={item}
                  value={itemsDecisions[item.medicineId] || {}}
                  onChange={(updated) => handleItemChange(item.medicineId, updated)}
                />
              ))}
            </div>

            {/* Bottom Actions */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-5 bg-white border border-slate-200 rounded-2xl shadow-xs">
              <div className="text-xs text-slate-500">
                <p>{t('handoverScan.bottomLegalNote')}</p>
                {!isOnline && (
                  <p className="mt-1 text-amber-800 font-medium" data-testid="offline-handover-note">
                    {t('common:pwa.offlineActionDisabled')}
                  </p>
                )}
              </div>

              <Button
                variant="primary"
                size="lg"
                onClick={handleSubmitReceipt}
                disabled={!isOnline || submitting}
                className="w-full sm:w-auto shrink-0 shadow-md"
              >
                {submitting ? (
                  <>
                    <Spinner size="sm" className="mr-2" />
                    <span>{t('handoverScan.sealingBtn')}</span>
                  </>
                ) : (
                  <>
                    <CheckCircle className="w-4 h-4 mr-2" />
                    <span>{t('handoverScan.confirmReceiptBtn')}</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        )}

        {/* STEP 3: SUCCESS & RECEIPT */}
        {step === 3 && completedTransfer && (
          <Card className="p-8 border border-slate-200 bg-white text-center max-w-lg mx-auto shadow-md">
            <div className="w-12 h-12 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center mx-auto mb-4">
              <FileText className="w-6 h-6" />
            </div>

            <h2 className="text-2xl font-semibold text-slate-900">{t('handoverScan.successHeading')}</h2>
            <p className="text-sm text-slate-600 mt-2 mb-6">
              {t('handoverScan.successDescPrefix')} <strong className="font-mono text-slate-800">{completedTransfer.transferCode}</strong> {t('handoverScan.successDescSuffix')}
            </p>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs space-y-2 mb-6 text-left">
              <div className="flex justify-between">
                <span className="text-slate-500">{t('handoverScan.statusLabel')}</span>
                <span className="font-medium text-slate-800 capitalize">{completedTransfer.status?.replaceAll('_', ' ')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">{t('handoverScan.itemsReceivedLabel')}</span>
                <span className="font-semibold text-slate-800">
                  {t('handoverScan.medicinesCount', { count: completedTransfer.items?.filter((i) => i.status === 'received').length || 0 })}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">{t('handoverScan.itemsRejectedLabel')}</span>
                <span className="font-medium text-slate-800">{completedTransfer.items?.filter(item => item.status === 'rejected').length || 0}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">{t('handoverScan.itemsPendingLabel')}</span>
                <span className="font-medium text-slate-800">{completedTransfer.items?.filter(item => item.status === 'pending').length || 0}</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <ReceiptButton
                transferId={completedTransfer._id}
                transferCode={completedTransfer.transferCode}
                variant="primary"
                size="md"
                className="w-full sm:w-auto"
              />

              <Link to="/ngo/handovers" className="w-full sm:w-auto">
                <Button variant="outline" size="md" className="w-full">
                  {t('handoverScan.backToHandoversBtn')}
                </Button>
              </Link>
            </div>
          </Card>
        )}

        <ConfirmDialog
          isOpen={cancelConfirmOpen}
          onClose={() => setCancelConfirmOpen(false)}
          onConfirm={handleConfirmCancelScan}
          title={t('handoverScan.cancelDialogTitle')}
          description={t('handoverScan.cancelDialogDesc')}
          confirmText={t('handoverScan.cancelDialogConfirm')}
          cancelText={t('handoverScan.cancelDialogKeep')}
          variant="danger"
          isLoading={cancellingScan}
        />
      </div>
  );
};

export default NgoHandoverScanPage;

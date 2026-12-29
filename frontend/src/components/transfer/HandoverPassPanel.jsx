import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { QRCodeSVG } from 'qrcode.react';
import Card from '../ui/Card';
import Button from '../ui/Button';
import Spinner from '../ui/Spinner';
import CountdownRing from '../common/CountdownRing';
import ReceiptButton from '../common/ReceiptButton';
import {
  RefreshCw,
  QrCode,
  ShieldCheck,
  AlertCircle,
  Clock,
  CheckCircle2,
  XCircle,
  WifiOff,
  ArrowLeft,
} from 'lucide-react';
import { generateHandoverToken, getTransferById } from '../../api/transfer.api';
import { usePublicConfig } from '../../hooks/usePublicConfig';
import { getApiErrorMessage } from '../../utils/apiError';
import { createIdempotencyKey } from '../../utils/idempotency';
import { getIntlLocale } from '../../i18n';

const ACTIVE_STATES = new Set(['active', 'scanned']);
const TERMINAL_STATES = new Set(['used', 'expired', 'cancelled']);
const STORAGE_PREFIX = 'mb_handover_pass_';

function readStoredPass(transferId, expectedExpiresAtStr) {
  if (!transferId || typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(`${STORAGE_PREFIX}${transferId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.token || !parsed?.expiresAt) return null;
    const cachedExpMs = new Date(parsed.expiresAt).getTime();
    if (Number.isNaN(cachedExpMs) || cachedExpMs <= Date.now()) {
      sessionStorage.removeItem(`${STORAGE_PREFIX}${transferId}`);
      return null;
    }
    if (expectedExpiresAtStr) {
      const serverExpMs = new Date(expectedExpiresAtStr).getTime();
      if (!Number.isNaN(serverExpMs) && Math.abs(serverExpMs - cachedExpMs) > 5000) {
        // Another tab generated a newer pass — clear stale token instead of showing an invalid QR
        sessionStorage.removeItem(`${STORAGE_PREFIX}${transferId}`);
        return null;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredPass(transferId, payload) {
  if (!transferId || typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(`${STORAGE_PREFIX}${transferId}`, JSON.stringify(payload));
  } catch {
    // Ignore sessionStorage quota issues
  }
}

function clearStoredPass(transferId) {
  if (!transferId || typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.removeItem(`${STORAGE_PREFIX}${transferId}`);
  } catch {
    // Ignore storage errors
  }
}

function formatDurationMMSS(totalSeconds) {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatIstHHMM(isoOrDate) {
  if (!isoOrDate) return '';
  const dt = new Date(isoOrDate);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export const HandoverPassPanel = ({
  transfer,
  initialToken = null,
  initialExpiresAt = null,
  onTokenRefreshed,
  onTransferUpdated,
  pollIntervalMs = 2000,
}) => {
  const { t, i18n } = useTranslation('donor');
  const intlLocale = getIntlLocale(i18n.language);
  const { config } = usePublicConfig();
  const holdConfigMinutes = config?.handoverScanHoldMinutes || 10;
  const ttlConfigMinutes = config?.handoverTokenTtlMinutes || 15;

  const [liveTransfer, setLiveTransfer] = useState(transfer);
  const initialServerState = transfer?.handoverStatus?.state || 'none';
  const initialRestored =
    !initialToken && initialServerState === 'active'
      ? readStoredPass(transfer?._id, transfer?.handoverStatus?.expiresAt)
      : null;

  const [token, setToken] = useState(() => initialToken || initialRestored?.token || null);
  const [qrUrl, setQrUrl] = useState(() => initialRestored?.qrUrl || '');
  const [issuedAt, setIssuedAt] = useState(
    () => initialRestored?.issuedAt || transfer?.handoverStatus?.issuedAt || null
  );
  const [expiresAt, setExpiresAt] = useState(() => {
    if (initialExpiresAt) return new Date(initialExpiresAt);
    if (initialRestored?.expiresAt) return new Date(initialRestored.expiresAt);
    if (transfer?.handoverStatus?.expiresAt) return new Date(transfer.handoverStatus.expiresAt);
    return null;
  });
  const [clockOffsetMs, setClockOffsetMs] = useState(() => {
    if (transfer?.handoverStatus?.serverTime) {
      return new Date(transfer.handoverStatus.serverTime).getTime() - Date.now();
    }
    return 0;
  });
  const [secondsLeft, setSecondsLeft] = useState(() => {
    const exp = initialExpiresAt
      ? new Date(initialExpiresAt)
      : initialRestored?.expiresAt
      ? new Date(initialRestored.expiresAt)
      : transfer?.handoverStatus?.expiresAt
      ? new Date(transfer.handoverStatus.expiresAt)
      : null;
    if (!exp) return 0;
    const offset = transfer?.handoverStatus?.serverTime
      ? new Date(transfer.handoverStatus.serverTime).getTime() - Date.now()
      : 0;
    return Math.max(0, Math.floor((exp.getTime() - (Date.now() + offset)) / 1000));
  });
  const [holdSecondsLeft, setHoldSecondsLeft] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [reconnecting, setReconnecting] = useState(false);

  const pollingInFlightRef = useRef(false);

  useEffect(() => {
    if (!transfer) return;
    setLiveTransfer(transfer);
    const offset = transfer.handoverStatus?.serverTime
      ? new Date(transfer.handoverStatus.serverTime).getTime() - Date.now()
      : clockOffsetMs;
    if (transfer.handoverStatus?.serverTime) {
      setClockOffsetMs(offset);
    }
    if (transfer.handoverStatus?.expiresAt) {
      const nextExp = new Date(transfer.handoverStatus.expiresAt);
      setExpiresAt(nextExp);
      setSecondsLeft(Math.max(0, Math.floor((nextExp.getTime() - (Date.now() + offset)) / 1000)));
    }
    if (transfer.handoverStatus?.issuedAt) {
      setIssuedAt(transfer.handoverStatus.issuedAt);
    }

    const nextState = transfer.handoverStatus?.state || 'none';
    const closedOrTerminal =
      ['completed', 'cancelled'].includes(transfer.status) ||
      TERMINAL_STATES.has(nextState) ||
      nextState === 'none';

    if (closedOrTerminal && !initialToken) {
      clearStoredPass(transfer._id);
      setToken(null);
      setQrUrl('');
    } else if (!initialToken && nextState === 'active') {
      const restored = readStoredPass(transfer._id, transfer.handoverStatus?.expiresAt);
      if (restored) {
        setToken(restored.token);
        setQrUrl(restored.qrUrl || '');
        if (restored.issuedAt) setIssuedAt(restored.issuedAt);
      } else {
        setToken(null);
        setQrUrl('');
      }
    }
  }, [transfer, initialToken]);

  const rawServerState = liveTransfer?.handoverStatus?.state || 'none';
  const transferStatus = liveTransfer?.status;

  // Derive UI state from transfer status + handover token state machine
  let panelState = rawServerState;
  if (transferStatus === 'completed' || rawServerState === 'used') {
    panelState = 'used';
  } else if (transferStatus === 'cancelled' && rawServerState !== 'used') {
    panelState = 'cancelled';
  } else if (rawServerState === 'none' && token) {
    panelState = 'active';
  }

  // Treat active token with lapsed local countdown as expired immediately
  const isActiveLocalExpired =
    panelState === 'active' &&
    Boolean(expiresAt) &&
    secondsLeft <= 0 &&
    expiresAt.getTime() <= Date.now() + clockOffsetMs;
  if (isActiveLocalExpired) {
    panelState = 'expired';
  }

  // Clear stored pass whenever transfer reaches expired/used/cancelled or local timer lapses
  useEffect(() => {
    if (!liveTransfer?._id) return;
    if (
      TERMINAL_STATES.has(panelState) ||
      ['completed', 'cancelled'].includes(transferStatus)
    ) {
      clearStoredPass(liveTransfer._id);
    }
  }, [liveTransfer?._id, panelState, transferStatus]);

  const generateLockRef = useRef(false);
  const generateKeyRef = useRef(null);

  // Generate or refresh token ONLY when donor explicitly clicks Generate / Generate new QR
  const handleRefreshToken = useCallback(async () => {
    if (!liveTransfer?._id || loading || generateLockRef.current) return;
    if (!generateKeyRef.current) {
      generateKeyRef.current = createIdempotencyKey();
    }
    generateLockRef.current = true;
    try {
      setLoading(true);
      setError(null);
      setReconnecting(false);
      const res = await generateHandoverToken(liveTransfer._id, generateKeyRef.current);
      // Clear key on success so an intentional future "Generate new QR" creates a fresh key
      generateKeyRef.current = null;
      if (res?.data) {
        const offset = res.data.serverTime
          ? new Date(res.data.serverTime).getTime() - Date.now()
          : 0;
        if (res.data.serverTime) {
          setClockOffsetMs(offset);
        }
        const exp = new Date(res.data.expiresAt);
        const generatedAt = res.data.issuedAt || res.data.serverTime || new Date().toISOString();
        const generatedQrUrl = res.data.qrUrl || '';

        setToken(res.data.token);
        setQrUrl(generatedQrUrl);
        setIssuedAt(generatedAt);
        setExpiresAt(exp);
        setSecondsLeft(
          Math.max(0, Math.floor((exp.getTime() - (Date.now() + offset)) / 1000))
        );

        writeStoredPass(liveTransfer._id, {
          token: res.data.token,
          qrUrl: generatedQrUrl,
          expiresAt: res.data.expiresAt,
          issuedAt: generatedAt,
        });

        const updatedLocal = liveTransfer
          ? {
              ...liveTransfer,
              handoverStatus: {
                ...(liveTransfer.handoverStatus || {}),
                state: 'active',
                issuedAt: generatedAt,
                expiresAt: res.data.expiresAt,
                scanExpiresAt: null,
                scannedAt: null,
                usedAt: null,
                scannedByOrganizationName: null,
                serverTime: res.data.serverTime || new Date().toISOString(),
              },
            }
          : null;
        if (updatedLocal) {
          setLiveTransfer(updatedLocal);
          if (onTransferUpdated) onTransferUpdated(updatedLocal);
        }
        if (onTokenRefreshed) onTokenRefreshed(res.data);
      }
    } catch (err) {
      console.error('Failed to generate handover pass token:', err);
      setError(getApiErrorMessage(err, t('handoverPass.generateError')));
    } finally {
      generateLockRef.current = false;
      setLoading(false);
    }
  }, [liveTransfer, loading, onTokenRefreshed, onTransferUpdated, t]);

  // Active token countdown ticker — stops automatically once state leaves 'active'
  useEffect(() => {
    if (panelState !== 'active' || !expiresAt) return undefined;

    const updateTimer = () => {
      const serverNow = Date.now() + clockOffsetMs;
      const diff = Math.max(0, Math.floor((expiresAt.getTime() - serverNow) / 1000));
      setSecondsLeft(diff);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [panelState, expiresAt, clockOffsetMs]);

  // Secondary muted hold countdown when state is 'scanned'
  const scanExpiresAtStr = liveTransfer?.handoverStatus?.scanExpiresAt;
  useEffect(() => {
    if (panelState !== 'scanned' || !scanExpiresAtStr) {
      setHoldSecondsLeft(0);
      return undefined;
    }

    const scanExpMs = new Date(scanExpiresAtStr).getTime();
    const updateHold = () => {
      const serverNow = Date.now() + clockOffsetMs;
      setHoldSecondsLeft(Math.max(0, Math.floor((scanExpMs - serverNow) / 1000)));
    };

    updateHold();
    const interval = setInterval(updateHold, 1000);
    return () => clearInterval(interval);
  }, [panelState, scanExpiresAtStr, clockOffsetMs]);

  // Poll GET /api/transfers/:id while active or scanned; pause when hidden; stop on terminal
  const pollStatus = useCallback(async () => {
    if (!liveTransfer?._id || pollingInFlightRef.current) return;
    if (typeof document !== 'undefined' && document.hidden) return;

    pollingInFlightRef.current = true;
    try {
      const res = await getTransferById(liveTransfer._id);
      if (res?.data) {
        const updated = res.data;
        if (updated.handoverStatus?.serverTime) {
          setClockOffsetMs(
            new Date(updated.handoverStatus.serverTime).getTime() - Date.now()
          );
        }
        setReconnecting(false);
        setLiveTransfer(updated);
        if (onTransferUpdated) {
          onTransferUpdated(updated);
        }
      }
    } catch {
      // Keep last known state without clearing the screen
      setReconnecting(true);
    } finally {
      pollingInFlightRef.current = false;
    }
  }, [liveTransfer?._id, onTransferUpdated]);

  const shouldPoll =
    Boolean(liveTransfer?._id) &&
    ['scheduled', 'partially_completed'].includes(transferStatus) &&
    ACTIVE_STATES.has(panelState) &&
    !TERMINAL_STATES.has(rawServerState);

  useEffect(() => {
    if (!shouldPoll) return undefined;

    const interval = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        pollStatus();
      }
    }, pollIntervalMs);

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        pollStatus();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      clearInterval(interval);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [shouldPoll, pollIntervalMs, pollStatus]);

  const fallbackScanOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost:5173';
  const qrPayload =
    token && liveTransfer?.transferCode
      ? qrUrl ||
        `${fallbackScanOrigin}/ngo/handover/scan?code=${encodeURIComponent(
          liveTransfer.transferCode
        )}&token=${encodeURIComponent(token)}`
      : '';
  const generatedTimeHHMM = formatIstHHMM(issuedAt);

  const pendingItems = (liveTransfer?.items || []).filter((it) => it.status === 'pending');
  const hasRemainingItems =
    pendingItems.length > 0 && liveTransfer?.status === 'partially_completed';
  const verifiedTimestamp =
    liveTransfer?.handoverStatus?.usedAt ||
    liveTransfer?.completedAt ||
    liveTransfer?.updatedAt;

  return (
    <Card className="p-5 sm:p-6 border-2 border-teal-600 bg-white shadow-md relative overflow-hidden">
      {/* Decorative top header banner */}
      <div className="bg-teal-700 -mx-5 sm:-mx-6 -mt-5 sm:-mt-6 p-4 text-white flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <QrCode className="w-5 h-5 text-teal-200 shrink-0" />
          <h3 className="text-white font-semibold text-sm sm:text-base tracking-wide truncate">
            {t('handoverPass.headerTitle')}
          </h3>
        </div>
        <span className="text-xs bg-teal-800/80 px-2.5 py-1 rounded-full font-mono text-teal-100 border border-teal-500/30 shrink-0">
          {liveTransfer?.transferCode}
        </span>
      </div>

      {/* Transient network notice (never clears current UI state) */}
      {reconnecting && (
        <div
          role="status"
          aria-live="polite"
          className="mt-4 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center justify-center gap-2"
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>{t('handoverPass.reconnecting')}</span>
        </div>
      )}

      <div className="mt-5 flex flex-col items-center text-center">
        {loading ? (
          <div className="py-14 flex flex-col items-center">
            <Spinner size="lg" className="text-primary-700 mb-3" />
            <p className="text-sm font-medium text-slate-600">
              {t('handoverPass.generating')}
            </p>
          </div>
        ) : error ? (
          <div className="py-8 text-center">
            <AlertCircle className="w-10 h-10 text-rose-500 mx-auto mb-2" />
            <p className="text-sm text-rose-600 mb-4">{error}</p>
            <Button onClick={handleRefreshToken} className="min-h-[44px] px-4">
              <RefreshCw className="w-4 h-4 mr-2" />
              {t('handoverPass.tryAgain')}
            </Button>
          </div>
        ) : panelState === 'scanned' ? (
          /* STATE 2: SCANNED -> Stop timer & hide QR, show payment-style verification wait */
          <div
            role="status"
            aria-live="polite"
            className="w-full py-6 px-3 sm:px-5 rounded-2xl bg-teal-50/70 border border-teal-200 flex flex-col items-center text-center space-y-4"
            data-testid="handover-scanned-panel"
          >
            <div className="relative flex items-center justify-center w-16 h-16 rounded-full bg-teal-100 text-teal-700 border border-teal-300">
              <ShieldCheck className="w-8 h-8 motion-safe:animate-pulse motion-reduce:animate-none" />
              <Spinner
                size="sm"
                className="absolute -bottom-1 -right-1 text-teal-700 bg-white rounded-full p-0.5 shadow-xs motion-reduce:animate-none"
              />
            </div>

            <div className="space-y-1.5">
              <h4 className="text-base sm:text-lg font-semibold text-slate-900">
                {t('handoverPass.qrScannedBy', {
                  org:
                    liveTransfer?.handoverStatus?.scannedByOrganizationName ||
                    liveTransfer?.organizationId?.name ||
                    t('handoverPass.defaultOrg'),
                })}
              </h4>
              <p className="text-sm font-medium text-teal-800">
                {t('handoverPass.verifyingWait')}
              </p>
            </div>

            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-teal-200 text-xs font-medium text-slate-700">
              <Clock className="w-3.5 h-3.5 text-primary-700 shrink-0" />
              <span>{t('handoverPass.keepOpen')}</span>
            </div>

            <p className="text-xs text-slate-500 tabular-nums">
              {holdSecondsLeft > 0
                ? t('handoverPass.mustFinishCountdown', {
                    time: formatDurationMMSS(holdSecondsLeft),
                    mins: holdConfigMinutes,
                  })
                : t('handoverPass.mustFinishFixed', { mins: holdConfigMinutes })}
            </p>
          </div>
        ) : panelState === 'used' ? (
          /* STATE 3: USED / VERIFIED -> Payment-style completion receipt screen */
          <div
            role="status"
            aria-live="polite"
            className="w-full py-5 px-3 sm:px-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 flex flex-col items-center text-center space-y-4"
            data-testid="handover-verified-panel"
          >
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center border border-emerald-300 motion-safe:animate-bounce motion-reduce:animate-none">
              <CheckCircle2 className="w-9 h-9" />
            </div>

            <div className="space-y-1">
              <h4 className="text-lg font-semibold text-slate-900">
                {hasRemainingItems
                  ? t('handoverPass.partialVerifiedTitle')
                  : t('handoverPass.verifiedTitle')}
              </h4>
              <p className="text-xs text-slate-600">
                {t('handoverPass.transferPrefix')}{' '}
                <span className="font-mono font-semibold">{liveTransfer?.transferCode}</span>
                {verifiedTimestamp
                  ? t('handoverPass.verifiedTime', {
                      date: new Date(verifiedTimestamp).toLocaleString(intlLocale, {
                        timeZone: 'Asia/Kolkata',
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      }),
                    })
                  : ''}
              </p>
            </div>

            {/* Per-item outcome summary */}
            <div className="w-full bg-white rounded-xl border border-emerald-200/80 divide-y divide-slate-100 text-left overflow-hidden">
              {(liveTransfer?.items || []).map((item, idx) => {
                const isReceived = item.status === 'received';
                const isRejected = item.status === 'rejected';
                return (
                  <div
                    key={item._id || item.medicineId || idx}
                    className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">
                        {item.snapshot?.name || item.medicineCode}
                      </p>
                      <p className="text-slate-500">
                        {isReceived
                          ? t('handoverPass.receivedLine', {
                              qty: item.receivedQuantity ?? item.snapshot?.quantity,
                              unit: item.snapshot?.unit || '',
                            })
                          : isRejected
                          ? t('handoverPass.rejectedLine', {
                              reason: item.reasonCode
                                ? ` (${item.reasonCode.replace(/_/g, ' ').toLowerCase()})`
                                : '',
                              note: item.note ? ` — ${item.note}` : '',
                            })
                          : t('handoverPass.notPresentedLine', {
                              qty: item.snapshot?.quantity,
                              unit: item.snapshot?.unit || '',
                            })}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-semibold capitalize shrink-0 self-start sm:self-center ${
                        isReceived
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : isRejected
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {isReceived && <CheckCircle2 className="w-3.5 h-3.5" />}
                      {isRejected && <XCircle className="w-3.5 h-3.5" />}
                      {!isReceived && !isRejected && <Clock className="w-3.5 h-3.5" />}
                      <span>
                        {isReceived
                          ? t('handoverPass.statusReceived')
                          : isRejected
                          ? t('handoverPass.statusRejected')
                          : t('handoverPass.statusNotPresented')}
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="w-full flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-1">
              {hasRemainingItems && (
                <Button
                  variant="primary"
                  onClick={handleRefreshToken}
                  className="min-h-[44px] w-full sm:w-auto"
                >
                  <RefreshCw className="w-4 h-4 mr-2" />
                  {t('handoverPass.generateNewRemaining')}
                </Button>
              )}

              <ReceiptButton
                transferId={liveTransfer._id}
                transferCode={liveTransfer.transferCode}
                variant={hasRemainingItems ? 'outline' : 'primary'}
                label={t('handoverPass.downloadReceipt')}
                className="min-h-[44px] w-full sm:w-auto"
              />

              <Link to="/donor/handovers" className="w-full sm:w-auto">
                <Button variant="outline" className="min-h-[44px] w-full">
                  <ArrowLeft className="w-4 h-4 mr-2" />
                  {t('handoverPass.backToHandovers')}
                </Button>
              </Link>
            </div>
          </div>
        ) : panelState === 'expired' || panelState === 'cancelled' ? (
          /* STATE 4: EXPIRED or CANCELLED */
          <div
            role="status"
            aria-live="polite"
            className="w-full py-6 px-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col items-center text-center space-y-3"
            data-testid={`handover-${panelState}-panel`}
          >
            <div
              className={`w-14 h-14 rounded-full flex items-center justify-center border ${
                panelState === 'expired'
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              }`}
            >
              {panelState === 'expired' ? (
                <Clock className="w-7 h-7" />
              ) : (
                <XCircle className="w-7 h-7" />
              )}
            </div>

            <h4 className="text-base font-semibold text-slate-900">
              {panelState === 'expired'
                ? t('handoverPass.expiredTitle')
                : t('handoverPass.cancelledTitle')}
            </h4>

            <p className="text-xs text-slate-600 max-w-xs">
              {panelState === 'expired'
                ? t('handoverPass.expiredDesc')
                : t('handoverPass.cancelledDesc')}
            </p>

            {['scheduled', 'partially_completed'].includes(transferStatus) && (
              <Button
                variant="primary"
                onClick={handleRefreshToken}
                disabled={loading}
                className="mt-2 min-h-[44px] w-full sm:w-auto px-5"
              >
                <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
                {t('handoverPass.generateNewQr')}
              </Button>
            )}
          </div>
        ) : panelState === 'none' ? (
          /* STATE 0: NO PASS GENERATED YET -> Explicit Generate Button (Never Auto-Generated) */
          <div
            className="w-full py-6 px-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col items-center text-center space-y-3"
            data-testid="handover-ready-panel"
          >
            <div className="w-14 h-14 rounded-full bg-teal-50 text-teal-700 border border-teal-200 flex items-center justify-center">
              <QrCode className="w-7 h-7" />
            </div>
            <h4 className="text-base font-semibold text-slate-900">
              {t('handoverPass.readyTitle')}
            </h4>
            <p className="text-xs text-slate-600 max-w-xs">
              {t('handoverPass.readyDesc', { mins: ttlConfigMinutes })}
            </p>
            {['scheduled', 'partially_completed'].includes(transferStatus) && (
              <Button
                variant="primary"
                onClick={handleRefreshToken}
                disabled={loading}
                className="mt-2 min-h-[44px] w-full sm:w-auto px-5"
              >
                <QrCode className="w-4 h-4 mr-2" />
                {t('handoverPass.generateQr')}
              </Button>
            )}
          </div>
        ) : !token ? (
          /* ACTIVE ON SERVER, HIDDEN IN THIS TAB/SESSION -> Do Not Silently Invalidate */
          <div
            className="w-full py-6 px-4 rounded-2xl bg-teal-50/50 border border-teal-200 flex flex-col items-center text-center space-y-3"
            data-testid="handover-active-elsewhere-panel"
          >
            <div className="w-14 h-14 rounded-full bg-teal-100 text-teal-700 border border-teal-300 flex items-center justify-center">
              <QrCode className="w-7 h-7" />
            </div>
            <h4 className="text-base font-semibold text-slate-900">
              {t('handoverPass.activeElsewhereTitle')}
            </h4>
            <p className="text-xs text-slate-600 max-w-xs">
              {t('handoverPass.activeElsewhereDesc')}
            </p>
            {secondsLeft > 0 && (
              <p className="text-xs font-mono text-teal-800 tabular-nums">
                {t('handoverPass.expiresIn', { time: formatDurationMMSS(secondsLeft) })}
              </p>
            )}
            {['scheduled', 'partially_completed'].includes(transferStatus) && (
              <Button
                variant="primary"
                onClick={handleRefreshToken}
                disabled={loading}
                className="mt-2 min-h-[44px] w-full sm:w-auto px-5"
              >
                <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
                {t('handoverPass.generateNewQr')}
              </Button>
            )}
          </div>
        ) : (
          /* STATE 1: ACTIVE QR + COUNTDOWN */
          <>
            <div
              className="p-4 bg-white border-2 border-teal-500 rounded-2xl shadow-sm relative"
              data-testid="handover-active-qr"
            >
              {token ? (
                <QRCodeSVG
                  key={`${token}:${expiresAt ? expiresAt.toISOString() : ''}`}
                  title={t('handoverPass.qrTitleAttr', { code: transfer.transferCode })}
                  value={qrPayload}
                  size={200}
                  level="H"
                  includeMargin={false}
                />
              ) : (
                <div className="w-[200px] h-[200px] flex items-center justify-center text-text-muted text-xs">
                  {t('handoverPass.noActiveToken')}
                </div>
              )}
            </div>

            {generatedTimeHHMM && (
              <p
                className="text-xs font-medium text-teal-700 mt-2.5"
                data-testid="handover-generated-time"
              >
                {t('handoverPass.generatedAt', { time: generatedTimeHHMM })}
              </p>
            )}

            {/* Formatted Text Code & Countdown */}
            <div className="mt-4 w-full flex items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3 px-4">
              <div className="text-left min-w-0">
                <span className="text-xs font-semibold text-slate-500 block">
                  {t('handoverPass.verificationCode')}
                </span>
                <span className="font-mono text-xl sm:text-2xl font-medium text-slate-900 tracking-widest break-all">
                  {token || '-----'}
                </span>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <CountdownRing
                  secondsLeft={secondsLeft}
                  totalSeconds={ttlConfigMinutes * 60}
                  size={54}
                />
              </div>
            </div>

            <p className="text-xs text-slate-500 mt-3 max-w-sm">
              {t('handoverPass.presentPassHelp', { mins: ttlConfigMinutes })}
            </p>

            {/* Regenerate Button */}
            <Button
              variant="outline"
              onClick={handleRefreshToken}
              disabled={loading}
              className="mt-4 min-h-[44px] w-full sm:w-auto px-5"
            >
              <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
              {t('handoverPass.generateNewQr')}
            </Button>
          </>
        )}
      </div>
    </Card>
  );
};

export default HandoverPassPanel;

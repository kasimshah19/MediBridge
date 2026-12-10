import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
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
} from 'lucide-react';

export const NgoHandoverScanPage = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  // Mode: 'scan' | 'manual'
  const [inputMode, setInputMode] = useState('scan');
  const [transferCode, setTransferCode] = useState(searchParams.get('code') || '');
  const [tokenInput, setTokenInput] = useState('');

  // Flow step: 1 = lookup, 2 = inspect/verify, 3 = success
  const [step, setStep] = useState(1);
  const [lookingUp, setLookingUp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [lookupError, setLookupError] = useState(null);
  const [submitError, setSubmitError] = useState(null);

  const [matchedTransfer, setMatchedTransfer] = useState(null);
  const [verifiedToken, setVerifiedToken] = useState('');
  const [itemsDecisions, setItemsDecisions] = useState({});
  const [completedTransfer, setCompletedTransfer] = useState(null);
  const [scanExpiresAt, setScanExpiresAt] = useState(null);
  const [holdClockOffsetMs, setHoldClockOffsetMs] = useState(0);
  const [holdSecondsLeft, setHoldSecondsLeft] = useState(0);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [cancellingScan, setCancellingScan] = useState(false);
  const [scanNotice, setScanNotice] = useState(null);
  const [qrInvalidated, setQrInvalidated] = useState(false);

  // Hold countdown ticker while NGO is verifying on Step 2
  useEffect(() => {
    if (step !== 2 || !scanExpiresAt) return undefined;

    const targetMs = scanExpiresAt.getTime();
    const tick = () => {
      const serverNow = Date.now() + holdClockOffsetMs;
      const diff = Math.max(0, Math.floor((targetMs - serverNow) / 1000));
      setHoldSecondsLeft(diff);

      if (diff <= 0) {
        setStep(1);
        setMatchedTransfer(null);
        setVerifiedToken('');
        setScanExpiresAt(null);
        setSubmitError(null);
        setQrInvalidated(false);
        setLookupError(
          'Verification hold expired. Please ask the donor for a new QR and scan again.'
        );
      }
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [step, scanExpiresAt, holdClockOffsetMs]);

  // Initialize decisions when transfer is loaded
  const initDecisions = (transfer) => {
    const initial = {};
    (transfer.items || []).forEach((item) => {
      initial[item.medicineId] = {
        medicineId: item.medicineId,
        decision: item.status === 'received' ? 'received' : 'received',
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
    setItemsDecisions(initial);
  };

  // Process lookup
  const handlePerformLookup = async (code, token) => {
    if (!token) {
      setLookupError('Please enter or scan the 10-character handover token.');
      return;
    }

    try {
      setLookingUp(true);
      setLookupError(null);
      setScanNotice(null);
      setSubmitError(null);
      setQrInvalidated(false);
      const res = await lookupHandoverTransfer({
        code: code?.trim() || undefined,
        token: token.trim(),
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
        setVerifiedToken(token.trim());
        initDecisions(res.data);
        setStep(2);
      }
    } catch (err) {
      console.error('Handover lookup failed:', err);
      setLookupError(
        err.response?.data?.message || 'Invalid or expired handover token. Please verify with the donor.'
      );
    } finally {
      setLookingUp(false);
    }
  };

  // QR Scan callback
  const handleScanSuccess = (decodedText) => {
    if (!decodedText || lookingUp) return;

    // Check if encoded as MEDIBRIDGE:HANDOVER:<code?>:<token>
    if (decodedText.startsWith('MEDIBRIDGE:HANDOVER:')) {
      const parts = decodedText.split(':');
      if (parts.length >= 4) {
        const c = parts[2];
        const t = parts[3];
        setTransferCode(c);
        setTokenInput(t);
        handlePerformLookup(c, t);
        return;
      }
    }

    // Direct token or transfer code
    const clean = decodedText.trim();
    if (clean.length === 11 && clean.includes('-')) {
      setTokenInput(clean);
      handlePerformLookup(transferCode, clean);
    } else {
      setTokenInput(clean);
    }
  };

  // Handle item decision changes
  const handleItemChange = (medicineId, updated) => {
    setItemsDecisions((prev) => ({
      ...prev,
      [medicineId]: updated,
    }));
  };

  // Finalize receipt
  const handleSubmitReceipt = async () => {
    if (!matchedTransfer?._id || submitting) return;

    // Validate that all received items have passed checklist
    const submissions = Object.values(itemsDecisions);
    for (const sub of submissions) {
      if (sub.decision === 'received') {
        const c = sub.checklist || {};
        if (!c.packagingIntact || !c.batchMatches || !c.expiryMatches || !c.quantityMatches) {
          setSubmitError('All 4 physical verification checklist items must be checked for every received medicine.');
          return;
        }
        if (!sub.receivedQuantity || sub.receivedQuantity <= 0) {
          setSubmitError('Please enter a valid received quantity for all accepted medicines.');
          return;
        }
      } else if (sub.decision === 'rejected') {
        if (!sub.reasonCode) {
          setSubmitError('Please select a rejection reason code for every rejected medicine.');
          return;
        }
      }
    }

    try {
      setSubmitting(true);
      setSubmitError(null);
      const res = await receiveTransferItems(matchedTransfer._id, {
        token: verifiedToken,
        items: submissions,
      });

      if (res?.data) {
        setCompletedTransfer(res.data);
        setStep(3);
      }
    } catch (err) {
      console.error('Failed to receive transfer items:', err);
      const serverMsg = err.response?.data?.message || '';
      const status = err.response?.status;
      const isInvalidQr =
        status === 400 ||
        status === 409 ||
        /no longer valid|expired|invalid|scanned and looked up/i.test(serverMsg);
      if (isInvalidQr) {
        setQrInvalidated(true);
        setSubmitError(
          `This QR is no longer valid. ${serverMsg || 'The donor may have generated a new QR or the verification window elapsed.'}`
        );
      } else {
        setSubmitError(serverMsg || 'Failed to finalize handover receipt. Please try again.');
      }
    } finally {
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
        `Verification scan for ${matchedTransfer.transferCode} cancelled. Donor has been notified.`
      );
    } catch (err) {
      // If donor already generated a new QR or scan lapsed, still return cleanly to scan screen
      setScanNotice(
        err.response?.data?.message || 'Scan session ended. Returned to scanner.'
      );
    } finally {
      setCancellingScan(false);
      setCancelConfirmOpen(false);
      setStep(1);
      setMatchedTransfer(null);
      setVerifiedToken('');
      setScanExpiresAt(null);
      setSubmitError(null);
      setQrInvalidated(false);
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
              <span>Back to Handovers</span>
            </Link>
            <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Physical Handover Verification</h1>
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
              <h2 className="text-lg font-semibold text-slate-800">Scan Donor Handover Pass</h2>
              <p className="text-xs text-slate-500 mt-1">
                Scan the QR code displayed on the donor's mobile screen or enter the 10-character verification pass code.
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
                  <span>Camera Scanner</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode('manual')}
                  className={`px-4 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 transition-colors ${
                    inputMode === 'manual' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Keyboard className="w-3.5 h-3.5" />
                  <span>Manual Code</span>
                </button>
              </div>
            </div>

            {lookupError && (
              <div className="max-w-md mx-auto mb-5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{lookupError}</span>
              </div>
            )}

            {scanNotice && (
              <div className="max-w-md mx-auto mb-5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{scanNotice}</span>
              </div>
            )}

            {inputMode === 'scan' ? (
              <QrScanner onScanSuccess={handleScanSuccess} />
            ) : (
              <div className="max-w-md mx-auto space-y-4">
                <div>
                  <label htmlFor="handover-transfer-code" className="block text-xs font-semibold text-slate-700 mb-1">
                    Transfer Code (Optional if single match)
                  </label>
                  <input
                    id="handover-transfer-code"
                    type="text"
                    placeholder="TRF-2026-000001"
                    value={transferCode}
                    onChange={(e) => setTransferCode(e.target.value.toUpperCase())}
                    className="w-full text-xs font-mono px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-teal-500 bg-white"
                  />
                </div>

                <div>
                  <label htmlFor="handover-pass-code" className="block text-xs font-semibold text-slate-700 mb-1">
                    10-Character Handover Pass Code *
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
                  disabled={lookingUp || !tokenInput}
                >
                  {lookingUp ? (
                    <>
                      <Spinner size="sm" className="mr-2" />
                      <span>Verifying Pass...</span>
                    </>
                  ) : (
                    <span>Verify Handover Pass</span>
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
                      Pass Verified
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
                        Hold {formatHoldMMSS(holdSecondsLeft)}
                      </span>
                    )}
                  </div>
                  <h3 className="font-semibold text-slate-900 text-base mt-2">
                    Donor: {matchedTransfer.donor?.displayName || 'Verified Donor'}
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Pickup Location: {formatPickupAddress(matchedTransfer.donationId?.pickupAddress)}
                  </p>
                </div>

                <Button
                  variant="outline"
                  onClick={() => setCancelConfirmOpen(true)}
                  className="text-xs min-h-[44px] border-rose-300 text-rose-700 hover:bg-rose-50 self-start sm:self-auto"
                >
                  <XCircle className="w-4 h-4 mr-1.5" />
                  Cancel scan
                </Button>
              </div>
            </Card>

            {submitError && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{submitError}</span>
                </div>
                {qrInvalidated && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setStep(1);
                      setMatchedTransfer(null);
                      setVerifiedToken('');
                      setScanExpiresAt(null);
                      setSubmitError(null);
                      setQrInvalidated(false);
                    }}
                    className="min-h-[44px] shrink-0 bg-white"
                  >
                    Return to scanner
                  </Button>
                )}
              </div>
            )}

            {/* Items Inspection List */}
            <div className="space-y-4">
              <h3 className="font-semibold text-slate-900 text-base">
                Physical Inspection & Receipt Manifest ({matchedTransfer.items?.length || 0} items)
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
                Confirming physical receipt permanently updates the SHA-256 chain of custody and issues an official handover receipt.
              </div>

              <Button
                variant="primary"
                size="lg"
                onClick={handleSubmitReceipt}
                disabled={submitting}
                className="w-full sm:w-auto shrink-0 shadow-md"
              >
                {submitting ? (
                  <>
                    <Spinner size="sm" className="mr-2" />
                    <span>Sealing Ledger & Receiving...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle className="w-4 h-4 mr-2" />
                    <span>Confirm Physical Receipt</span>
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

            <h2 className="text-2xl font-semibold text-slate-900">Receipt decisions recorded</h2>
            <p className="text-sm text-slate-600 mt-2 mb-6">
              Transfer <strong className="font-mono text-slate-800">{completedTransfer.transferCode}</strong> has been updated with the receipt decisions below. Completed transfers can include rejected items; check each outcome in the receipt.
            </p>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs space-y-2 mb-6 text-left">
              <div className="flex justify-between">
                <span className="text-slate-500">Status:</span>
                <span className="font-medium text-slate-800 capitalize">{completedTransfer.status?.replaceAll('_', ' ')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Items Received:</span>
                <span className="font-semibold text-slate-800">
                  {completedTransfer.items?.filter((i) => i.status === 'received').length || 0} medicines
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Items rejected:</span>
                <span className="font-medium text-slate-800">{completedTransfer.items?.filter(item => item.status === 'rejected').length || 0}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Items pending:</span>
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
                  Back to Handovers
                </Button>
              </Link>
            </div>
          </Card>
        )}

        <ConfirmDialog
          isOpen={cancelConfirmOpen}
          onClose={() => setCancelConfirmOpen(false)}
          onConfirm={handleConfirmCancelScan}
          title="Cancel verification scan?"
          description="Releasing this scan will stop the verification hold and notify the donor so they can generate a new handover QR pass."
          confirmText="Yes, cancel scan"
          cancelText="Keep verifying"
          variant="danger"
          isLoading={cancellingScan}
        />
      </div>
  );
};

export default NgoHandoverScanPage;

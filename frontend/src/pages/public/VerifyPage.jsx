import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import QrScanner from '../../components/transfer/QrScanner';
import CustodyTimeline from '../../components/custody/CustodyTimeline';
import IntegrityBadge from '../../components/common/IntegrityBadge';
import { verifyMedicinePublic } from '../../api/publicVerify.api';
import usePageMeta from '../../hooks/usePageMeta';
import {
  ShieldCheck,
  ShieldAlert,
  Search,
  QrCode,
  Building,
} from 'lucide-react';

export const VerifyPage = () => {
  usePageMeta({
    title: 'Verify medicine authenticity',
    description: 'Scan or enter a MediBridge Medicine ID to verify pharmacist approval and chain of custody.',
    noIndex: true,
  });
  const { medicineId: urlMedicineId } = useParams();
  const [searchParams] = useSearchParams();
  const urlToken = searchParams.get('t') || searchParams.get('token') || '';

  const [inputCode, setInputCode] = useState(urlMedicineId || '');
  const [showScanner, setShowScanner] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [verificationData, setVerificationData] = useState(null);

  const handleVerify = async (medId, token = urlToken) => {
    if (!medId?.trim()) return;
    try {
      setLoading(true);
      setError(null);
      const res = await verifyMedicinePublic(medId.trim(), token);
      setVerificationData(res?.data || null);
      setShowScanner(false);
    } catch (err) {
      console.error('Public verification error:', err);
      setError(
        err.response?.data?.message ||
          'Medicine ID was not found in the verified MediBridge registry.'
      );
      setVerificationData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (urlMedicineId) {
      handleVerify(urlMedicineId, urlToken);
    }
  }, [urlMedicineId, urlToken]);

  const handleScanSuccess = (decodedText) => {
    if (decodedText.includes('/verify/')) {
      const match = decodedText.match(/\/verify\/([^?]+)(?:\?t=([^&]+))?/);
      if (match) {
        const id = match[1];
        const t = match[2] || '';
        setInputCode(id);
        handleVerify(id, t);
        return;
      }
    }

    const clean = decodedText.trim();
    setInputCode(clean);
    handleVerify(clean, '');
  };

  const medicine = verificationData?.medicine;
  const custody = verificationData?.custody;
  const tokenValid = verificationData?.tokenValid;

  return (
    <div className="max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-12">
        <div className="max-w-2xl mb-8">
          <h1 className="text-[32px] font-medium text-[#171717] tracking-[-0.015em] leading-[1.15]">
            Verify medicine authenticity
          </h1>
          <p className="mt-2 text-sm text-[#525252] leading-relaxed">
            Scan a MediBridge QR code or enter the Medicine ID printed on the label to inspect pharmacist approval and custody history.
          </p>
        </div>

        <Card className="p-5 mb-8">
          <label htmlFor="verify-medicine-id" className="block text-sm font-medium text-[#171717] mb-2">Medicine ID</label>
          <p id="verify-id-hint" className="text-xs text-[#525252] mb-3">Enter the MED identifier printed on the package label</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleVerify(inputCode);
            }}
            className="flex flex-col sm:flex-row gap-3"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-text-muted absolute left-3 top-3" strokeWidth={1.5} />
              <input
                id="verify-medicine-id"
                aria-describedby="verify-id-hint"
                type="text"
                placeholder="MED-2026-000001"
                value={inputCode}
                onChange={(e) => setInputCode(e.target.value.toUpperCase())}
                className="w-full h-10 pl-9 pr-3 text-sm custody-stamp border border-neutral-900/12 rounded-lg focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15 bg-white text-[#171717]"
              />
            </div>

            <Button type="submit" variant="primary" size="md" className="h-10" disabled={loading || !inputCode.trim()}>
              {loading ? <Spinner size="sm" /> : 'Verify medicine'}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => setShowScanner(!showScanner)}
              className="h-10"
            >
              <QrCode className="w-4 h-4 text-[#525252]" strokeWidth={1.5} />
              <span>{showScanner ? 'Hide camera' : 'Scan QR'}</span>
            </Button>
          </form>

          {showScanner && (
            <div className="mt-6 pt-6 border-t border-neutral-900/8">
              <h3 className="text-xs font-medium text-center text-[#525252] mb-3">
                Scan medicine package QR code
              </h3>
              <QrScanner onScanSuccess={handleScanSuccess} />
            </div>
          )}
        </Card>

        {loading && (
          <div className="py-16 flex flex-col items-center justify-center gap-3">
            <Spinner size="lg" />
            <p className="text-sm text-[#525252]">Querying custody ledger</p>
          </div>
        )}

        {error && !loading && (
          <Card className="p-8 text-center border-[#DC2626]/20 bg-[#FEF2F2]/60 max-w-md mx-auto">
            <ShieldAlert className="w-10 h-10 text-[#DC2626] mx-auto mb-3" strokeWidth={1.5} />
            <h3 className="text-base font-medium text-[#171717]">Record not found</h3>
            <p className="text-xs text-[#B91C1C] mt-1 mb-3">{error}</p>
            <p className="text-xs text-[#525252]">
              Check that the full Medicine ID is entered or scan the package QR label.
            </p>
          </Card>
        )}

        {medicine && !loading && (
          <div className="space-y-6">
            <div
              className={`p-5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                tokenValid
                  ? 'bg-[#F0FDF4] border-[#16A34A]/25'
                  : 'bg-white border-neutral-900/10'
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                    tokenValid ? 'bg-[#16A34A] text-white' : 'bg-[#171717] text-white'
                  }`}
                >
                  <ShieldCheck className="w-5 h-5" strokeWidth={1.5} />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-medium text-[#171717]">
                      {tokenValid ? 'Authentic verified medicine' : 'MediBridge registry record'}
                    </h2>
                    <IntegrityBadge valid={custody?.chainValid ?? true} />
                  </div>
                  <p className="text-xs text-[#525252] mt-1">
                    {tokenValid
                      ? 'Cryptographic HMAC security token confirmed genuine.'
                      : 'Public registry details matched (no dynamic QR token provided).'}
                  </p>
                </div>
              </div>

              <div className="custody-stamp text-xs font-medium text-[#171717] bg-white border border-neutral-900/10 px-3 py-1.5 rounded-lg self-start sm:self-auto shrink-0">
                {medicine.medicineId}
              </div>
            </div>

            <Card className="p-6">
              <h3 className="text-xs font-medium text-text-muted mb-4">
                Product profile
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h4 className="text-xl font-medium text-[#171717]">{medicine.name}</h4>
                  {medicine.genericName && (
                    <p className="text-sm text-[#525252] mt-0.5">{medicine.genericName}</p>
                  )}
                  {medicine.manufacturer && (
                    <p className="text-xs text-[#525252] mt-1.5">
                      Manufacturer: <strong className="font-medium text-[#171717]">{medicine.manufacturer}</strong>
                    </p>
                  )}

                  <div className="mt-4 pt-4 border-t border-neutral-900/8 flex items-center gap-2 text-xs">
                    <span className="text-text-muted">Custody status:</span>
                    <span className="font-medium text-[#0F766E] capitalize bg-[#F0FDFA] px-2 py-0.5 rounded-md border border-[#0F766E]/20">
                      {medicine.status}
                    </span>
                  </div>

                  {medicine.currentHolder?.name && (
                    <div className="mt-2 flex items-center gap-1.5 text-xs text-[#525252]">
                      <Building className="w-3.5 h-3.5 text-text-muted" strokeWidth={1.5} />
                      <span>
                        Held by <strong className="font-medium text-[#171717]">{medicine.currentHolder.name}</strong>
                      </span>
                    </div>
                  )}
                </div>

                <div className="bg-[#FAFAFA] p-4 rounded-xl border border-neutral-900/8 grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <span className="text-text-muted block">Batch number</span>
                    <span className="custody-stamp font-medium text-[#171717] text-sm mt-0.5 block">
                      {medicine.batchNumber || 'N/A'}
                    </span>
                  </div>

                  <div>
                    <span className="text-text-muted block">Expiry date</span>
                    <span className="custody-stamp font-medium text-[#171717] text-sm mt-0.5 block">
                      {medicine.expiryDate
                        ? new Date(medicine.expiryDate).toLocaleDateString('en-IN', {
                            month: 'short',
                            year: 'numeric',
                          })
                        : 'N/A'}
                    </span>
                  </div>

                  <div>
                    <span className="text-text-muted block">Verified quantity</span>
                    <span className="tabular-nums font-medium text-[#171717] mt-0.5 block">
                      {medicine.quantity} {medicine.unit}
                    </span>
                  </div>

                  <div>
                    <span className="text-text-muted block">QR passport issued</span>
                    <span className="tabular-nums font-medium text-[#171717] mt-0.5 block">
                      {medicine.qrIssuedAt
                        ? new Date(medicine.qrIssuedAt).toLocaleDateString('en-IN', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })
                        : 'Yes'}
                    </span>
                  </div>
                </div>
              </div>
            </Card>

            <Card className="p-6">
              <div className="mb-6">
                <h3 className="text-base font-medium text-[#171717]">
                  Chain of custody
                </h3>
                <p className="text-xs text-text-muted mt-0.5">
                  Logged from donor submission through pharmacist inspection and handover
                </p>
              </div>

              <CustodyTimeline
                events={custody?.events || []}
                chainValid={custody?.chainValid ?? true}
                medicineId={medicine.medicineId}
              />
            </Card>
          </div>
        )}
    </div>
  );
};

export default VerifyPage;

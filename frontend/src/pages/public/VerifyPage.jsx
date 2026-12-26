import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import QrScanner from '../../components/transfer/QrScanner';
import CustodyTimeline from '../../components/custody/CustodyTimeline';
import IntegrityBadge from '../../components/common/IntegrityBadge';
import { verifyMedicinePublic } from '../../api/publicVerify.api';
import usePageMeta from '../../hooks/usePageMeta';
import { getApiErrorMessage } from '../../utils/apiError';
import { getIntlLocale } from '../../i18n';
import {
  ShieldCheck,
  ShieldAlert,
  Search,
  QrCode,
  Building,
} from 'lucide-react';

export const VerifyPage = () => {
  const { t, i18n } = useTranslation(['public', 'common']);
  usePageMeta({
    title: t('public:verify.metaTitle'),
    description: t('public:verify.metaDescription'),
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
      if (!err?.response || err.response.status >= 500) {
        console.error('Public verification error:', err);
      }
      setError(getApiErrorMessage(err, t('public:verify.notFoundDefault')));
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
        const tokenVal = match[2] || '';
        setInputCode(id);
        handleVerify(id, tokenVal);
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
  const intlLocale = getIntlLocale(i18n.language);

  return (
    <div className="max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-12">
        <div className="max-w-2xl mb-8">
          <h1 className="text-[32px] font-medium text-[#171717] tracking-[-0.015em] leading-[1.15]">
            {t('public:verify.heading')}
          </h1>
          <p className="mt-2 text-sm text-[#525252] leading-relaxed">
            {t('public:verify.subtitle')}
          </p>
        </div>

        <Card className="p-5 mb-8">
          <label htmlFor="verify-medicine-id" className="block text-sm font-medium text-[#171717] mb-2">
            {t('public:verify.label')}
          </label>
          <p id="verify-id-hint" className="text-xs text-[#525252] mb-3">{t('public:verify.hint')}</p>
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
                placeholder={t('public:verify.placeholder')}
                value={inputCode}
                onChange={(e) => setInputCode(e.target.value.toUpperCase())}
                className="w-full h-10 pl-9 pr-3 text-sm custody-stamp border border-neutral-900/12 rounded-lg focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15 bg-white text-[#171717]"
              />
            </div>

            <Button type="submit" variant="primary" size="md" className="h-10" disabled={loading || !inputCode.trim()}>
              {loading ? <Spinner size="sm" /> : t('public:verify.verifyBtn')}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => setShowScanner(!showScanner)}
              className="h-10"
            >
              <QrCode className="w-4 h-4 text-[#525252]" strokeWidth={1.5} />
              <span>{showScanner ? t('public:verify.hideCamera') : t('public:verify.scanQr')}</span>
            </Button>
          </form>

          {showScanner && (
            <div className="mt-6 pt-6 border-t border-neutral-900/8">
              <h3 className="text-xs font-medium text-center text-[#525252] mb-3">
                {t('public:verify.scannerHeading')}
              </h3>
              <QrScanner onScanSuccess={handleScanSuccess} />
            </div>
          )}
        </Card>

        {loading && (
          <div className="py-16 flex flex-col items-center justify-center gap-3">
            <Spinner size="lg" />
            <p className="text-sm text-[#525252]">{t('public:verify.loading')}</p>
          </div>
        )}

        {error && !loading && (
          <Card className="p-8 text-center border-[#DC2626]/20 bg-[#FEF2F2]/60 max-w-md mx-auto">
            <ShieldAlert className="w-10 h-10 text-[#DC2626] mx-auto mb-3" strokeWidth={1.5} />
            <h3 className="text-base font-medium text-[#171717]">{t('public:verify.notFoundTitle')}</h3>
            <p className="text-xs text-[#B91C1C] mt-1 mb-3">{error}</p>
            <p className="text-xs text-[#525252]">
              {t('public:verify.notFoundHint')}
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
                      {tokenValid ? t('public:verify.authenticTitle') : t('public:verify.registryTitle')}
                    </h2>
                    <IntegrityBadge valid={custody?.chainValid ?? true} />
                  </div>
                  <p className="text-xs text-[#525252] mt-1">
                    {tokenValid
                      ? t('public:verify.authenticDesc')
                      : t('public:verify.registryDesc')}
                  </p>
                </div>
              </div>

              <div className="custody-stamp text-xs font-medium text-[#171717] bg-white border border-neutral-900/10 px-3 py-1.5 rounded-lg self-start sm:self-auto shrink-0">
                {medicine.medicineId}
              </div>
            </div>

            <Card className="p-6">
              <h3 className="text-xs font-medium text-text-muted mb-4">
                {t('public:verify.productProfile')}
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h4 className="text-xl font-medium text-[#171717]">{medicine.name}</h4>
                  {medicine.genericName && (
                    <p className="text-sm text-[#525252] mt-0.5">{medicine.genericName}</p>
                  )}
                  {medicine.manufacturer && (
                    <p className="text-xs text-[#525252] mt-1.5">
                      {t('public:verify.manufacturer')}{' '}
                      <strong className="font-medium text-[#171717]">{medicine.manufacturer}</strong>
                    </p>
                  )}

                  <div className="mt-4 pt-4 border-t border-neutral-900/8 flex items-center gap-2 text-xs">
                    <span className="text-text-muted">{t('public:verify.custodyStatus')}</span>
                    <span className="font-medium text-[#0F766E] capitalize bg-[#F0FDFA] px-2 py-0.5 rounded-md border border-[#0F766E]/20">
                      {t(`common:statuses.${medicine.status}`, { defaultValue: medicine.status })}
                    </span>
                  </div>

                  {medicine.currentHolder?.name && (
                    <div className="mt-2 flex items-center gap-1.5 text-xs text-[#525252]">
                      <Building className="w-3.5 h-3.5 text-text-muted" strokeWidth={1.5} />
                      <span>
                        {t('public:verify.heldBy')}{' '}
                        <strong className="font-medium text-[#171717]">{medicine.currentHolder.name}</strong>
                      </span>
                    </div>
                  )}
                </div>

                <div className="bg-[#FAFAFA] p-4 rounded-xl border border-neutral-900/8 grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <span className="text-text-muted block">{t('public:verify.batchNumber')}</span>
                    <span className="custody-stamp font-medium text-[#171717] text-sm mt-0.5 block">
                      {medicine.batchNumber || t('public:verify.na')}
                    </span>
                  </div>

                  <div>
                    <span className="text-text-muted block">{t('public:verify.expiryDate')}</span>
                    <span className="custody-stamp font-medium text-[#171717] text-sm mt-0.5 block">
                      {medicine.expiryDate
                        ? new Date(medicine.expiryDate).toLocaleDateString(intlLocale, {
                            month: 'short',
                            year: 'numeric',
                          })
                        : t('public:verify.na')}
                    </span>
                  </div>

                  <div>
                    <span className="text-text-muted block">{t('public:verify.verifiedQuantity')}</span>
                    <span className="tabular-nums font-medium text-[#171717] mt-0.5 block">
                      {medicine.quantity} {medicine.unit}
                    </span>
                  </div>

                  <div>
                    <span className="text-text-muted block">{t('public:verify.qrIssued')}</span>
                    <span className="tabular-nums font-medium text-[#171717] mt-0.5 block">
                      {medicine.qrIssuedAt
                        ? new Date(medicine.qrIssuedAt).toLocaleDateString(intlLocale, {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })
                        : t('public:verify.yes')}
                    </span>
                  </div>
                </div>
              </div>
            </Card>

            <Card className="p-6">
              <div className="mb-6">
                <h3 className="text-base font-medium text-[#171717]">
                  {t('public:verify.custodyHeading')}
                </h3>
                <p className="text-xs text-text-muted mt-0.5">
                  {t('public:verify.custodySub')}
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

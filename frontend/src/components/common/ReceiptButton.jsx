import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import Button from '../ui/Button';
import Spinner from '../ui/Spinner';
import { FileText } from 'lucide-react';
import { downloadReceiptPdf } from '../../api/transfer.api';
import { getApiErrorMessage } from '../../utils/apiError';

export const ReceiptButton = ({
  transferId,
  transferCode = '',
  variant = 'secondary',
  size = 'md',
  className = '',
  label,
}) => {
  const { t, i18n } = useTranslation('common');
  const [downloading, setDownloading] = useState(false);
  const displayLabel = label || t('receipt.downloadPdf');

  const handleDownload = async () => {
    if (!transferId || downloading) return;
    try {
      setDownloading(true);
      const blob = await downloadReceiptPdf(transferId);
      const url = window.URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `medibridge-receipt-${transferCode || transferId}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to download receipt PDF:', err);
      toast.error(getApiErrorMessage(err, t('errors:INTERNAL_SERVER_ERROR')));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="inline-flex flex-col items-start">
      <Button
        variant={variant}
        size={size}
        onClick={handleDownload}
        disabled={downloading}
        className={`inline-flex items-center gap-2 ${className}`}
      >
        {downloading ? (
          <>
            <Spinner size="sm" />
            <span>{t('receipt.generating')}</span>
          </>
        ) : (
          <>
            <FileText className="w-4 h-4 text-primary-700" />
            <span>{displayLabel}</span>
          </>
        )}
      </Button>
      {i18n.language && i18n.language !== 'en' && (
        <span className="text-[11px] text-text-muted mt-1">{t('receipt.englishNote')}</span>
      )}
    </div>
  );
};

export default ReceiptButton;

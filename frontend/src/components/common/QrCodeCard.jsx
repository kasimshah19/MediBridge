import { QRCodeSVG } from 'qrcode.react';
import Card from '../ui/Card';
import Button from '../ui/Button';
import { ExternalLink, CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';

export const QrCodeCard = ({
  medicine,
  verifyUrl,
  showVerifyLink = true,
  className = '',
}) => {
  const medicineId = medicine.medicineId || medicine._id;
  const targetUrl = verifyUrl || `${window.location.origin}/verify/${medicineId}`;

  return (
    <Card className={`p-5 flex flex-col items-center text-center ${className}`}>
      <div className="p-3 bg-white border border-neutral-900/8 rounded-xl mb-3">
        <QRCodeSVG
          value={targetUrl}
          size={160}
          level="M"
          includeMargin={false}
          imageSettings={{
            src: '/favicon.ico',
            x: undefined,
            y: undefined,
            height: 24,
            width: 24,
            excavate: true,
          }}
        />
      </div>

      <div className="w-full">
        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F766E] bg-[#F0FDFA] border border-[#0F766E]/20 py-1 px-2.5 rounded-md mb-2">
          <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.5} />
          <span>Verified package QR</span>
        </div>

        <h4 className="font-medium text-[#171717] text-sm truncate">{medicine.name}</h4>
        <p className="text-xs text-text-muted custody-stamp mt-0.5 truncate">{medicineId}</p>

        <div className="grid grid-cols-2 gap-2 text-left text-xs bg-[#FAFAFA] p-2.5 rounded-lg border border-neutral-900/8 mt-3">
          <div>
            <span className="text-text-muted block text-xs">Batch</span>
            <span className="custody-stamp font-medium text-[#171717] truncate block">
              {medicine.batchNumber || 'N/A'}
            </span>
          </div>
          <div>
            <span className="text-text-muted block text-xs">Expiry</span>
            <span className="custody-stamp font-medium text-[#171717] truncate block">
              {medicine.expiryDate
                ? new Date(medicine.expiryDate).toLocaleDateString('en-IN', {
                    month: 'short',
                    year: 'numeric',
                  })
                : 'N/A'}
            </span>
          </div>
        </div>

        {showVerifyLink && (
          <Link to={`/verify/${medicineId}`} target="_blank" className="mt-3 block">
            <Button variant="outline" size="sm" className="w-full">
              <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
              Test public verification
            </Button>
          </Link>
        )}
      </div>
    </Card>
  );
};

export default QrCodeCard;

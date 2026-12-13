import { useTranslation } from 'react-i18next';
import { Calendar, AlertCircle, Clock } from 'lucide-react';

/**
 * ExpiryCountdown Component
 * Displays server-computed expiryLabel with shelf-life indicator.
 */
export default function ExpiryCountdown({
  daysLeft: daysLeftProp,
  expiryDate = null,
  expiryLabel = '',
  isExpired: isExpiredProp = false,
  maxReferenceDays = 365,
  compact = false,
  className = '',
}) {
  const { t } = useTranslation('common');
  const computedDaysLeft =
    typeof daysLeftProp === 'number'
      ? daysLeftProp
      : expiryDate
      ? Math.max(0, Math.ceil((new Date(expiryDate).getTime() - Date.now()) / 86400000))
      : 0;
  const daysLeft = computedDaysLeft;
  const isExpired = isExpiredProp || (expiryDate ? new Date(expiryDate).getTime() < Date.now() : false);
  const isExpiresToday = !isExpired && daysLeft === 0;
  const clampedDays = Math.max(0, Math.min(daysLeft, maxReferenceDays));
  const percentRemaining = Math.round((clampedDays / maxReferenceDays) * 100);

  let colorClass = 'text-[#15803D] bg-[#F0FDF4] border-[#16A34A]/20';
  let barColor = 'bg-[#16A34A]';

  if (isExpired) {
    colorClass = 'text-[#525252] bg-[#F4F4F5] border-neutral-900/10';
    barColor = 'bg-[#A3A3A3]';
  } else if (isExpiresToday || daysLeft <= 30) {
    colorClass = 'text-[#B91C1C] bg-[#FEF2F2] border-[#DC2626]/20';
    barColor = 'bg-[#DC2626]';
  } else if (daysLeft <= 90) {
    colorClass = 'text-[#B45309] bg-[#FFFBEB] border-[#B45309]/20';
    barColor = 'bg-[#D97706]';
  } else if (daysLeft <= 180) {
    colorClass = 'text-[#0F766E] bg-[#F0FDFA] border-[#0F766E]/20';
    barColor = 'bg-[#0F766E]';
  }

  const displayText = expiryLabel || (isExpired ? t('statuses.expired') : t('expiry.daysLeft', { count: daysLeft }));

  if (compact) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium custody-stamp border ${colorClass} ${className}`}
        title={t('expiry.shelfLifeTitle', { text: displayText })}
      >
        {isExpiresToday || daysLeft <= 30 ? (
          <AlertCircle size={12} strokeWidth={1.5} className="shrink-0" />
        ) : (
          <Clock size={12} strokeWidth={1.5} className="shrink-0" />
        )}
        <span>{displayText}</span>
      </span>
    );
  }

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs border font-medium custody-stamp ${colorClass}`}>
        {isExpiresToday || (daysLeft <= 30 && !isExpired) ? (
          <AlertCircle size={13} strokeWidth={1.5} className="shrink-0" />
        ) : (
          <Calendar size={13} strokeWidth={1.5} className="shrink-0" />
        )}
        <span>{displayText}</span>
      </div>

      {!isExpired && (
        <div
          className="w-full bg-[#F4F4F5] rounded-full h-1 overflow-hidden"
          title={t('expiry.percentRemaining', { percent: percentRemaining })}
        >
          <div
            className={`h-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${barColor}`}
            style={{ width: `${percentRemaining}%` }}
          />
        </div>
      )}
    </div>
  );
}

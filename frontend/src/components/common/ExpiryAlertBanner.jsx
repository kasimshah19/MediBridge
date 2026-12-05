import { AlertTriangle, AlertCircle, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

/**
 * ExpiryAlertBanner Component
 * Shows shelf-life warnings for medicines approaching expiration.
 */
export default function ExpiryAlertBanner({
  criticalCount = 0,
  expiringIn7Days = 0,
  expiredCount = 0,
  linkTo = '/donor/expiry?priority=critical',
  className = '',
}) {
  if (criticalCount === 0 && expiringIn7Days === 0 && expiredCount === 0) {
    return null;
  }

  const isUrgent = expiringIn7Days > 0 || criticalCount > 0;

  const bgStyle = isUrgent
    ? 'bg-[#FEF2F2] border-[#DC2626]/20 text-[#991B1B]'
    : 'bg-[#FFFBEB] border-[#B45309]/20 text-[#92400E]';

  const iconColor = isUrgent ? 'text-[#DC2626]' : 'text-[#B45309]';
  const Icon = isUrgent ? AlertTriangle : AlertCircle;

  let message = '';
  if (expiringIn7Days > 0) {
    message = `${expiringIn7Days} medicine${expiringIn7Days === 1 ? '' : 's'} expire within 7 days.`;
  } else if (criticalCount > 0) {
    message = `${criticalCount} medicine${criticalCount === 1 ? '' : 's'} expire within 30 days.`;
  } else if (expiredCount > 0) {
    message = `${expiredCount} medicine${expiredCount === 1 ? '' : 's'} reached expiration and must be retired.`;
  }

  return (
    <div
      className={`rounded-xl border p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${bgStyle} ${className}`}
      role="alert"
    >
      <div className="flex items-center gap-3">
        <div className={`p-2 rounded-lg bg-white border border-neutral-900/8 shrink-0 ${iconColor}`}>
          <Icon size={18} strokeWidth={1.5} />
        </div>
        <div>
          <h4 className="text-sm font-medium leading-tight">Shelf-life alert</h4>
          <p className="text-xs opacity-90 mt-0.5 tabular-nums">{message}</p>
        </div>
      </div>

      {linkTo && (
        <Link
          to={linkTo}
          className="inline-flex items-center gap-1.5 text-xs font-medium h-8 px-3 rounded-lg bg-white text-[#171717] border border-neutral-900/10 hover:bg-[#FAFAFA] transition-colors shrink-0 self-end sm:self-center"
        >
          <span>Review items</span>
          <ArrowRight size={14} strokeWidth={1.5} />
        </Link>
      )}
    </div>
  );
}

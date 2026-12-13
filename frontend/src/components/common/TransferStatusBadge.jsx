import React from 'react';
import { useTranslation } from 'react-i18next';
import Badge from '../ui/Badge';
import { Clock, CheckCircle, AlertTriangle, XCircle } from 'lucide-react';

const statusConfig = {
  scheduled: { variant: 'info', icon: Clock },
  partially_completed: { variant: 'warning', icon: AlertTriangle },
  completed: { variant: 'success', icon: CheckCircle },
  cancelled: { variant: 'danger', icon: XCircle },
};

export const TransferStatusBadge = ({ status, className = '' }) => {
  const { t } = useTranslation('common');
  const config = statusConfig[status] || { variant: 'neutral', icon: Clock };
  const label = status
    ? t(`statuses.${status}`, { defaultValue: status.replace(/_/g, ' ') })
    : t('statuses.unknown');

  const Icon = config.icon;

  return (
    <Badge color={config.variant} className={`inline-flex items-center gap-1.5 ${className}`}>
      <Icon className="w-3.5 h-3.5" strokeWidth={1.5} />
      <span className="capitalize">{label}</span>
    </Badge>
  );
};

export default TransferStatusBadge;

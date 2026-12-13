import { useTranslation } from 'react-i18next';
import {
  FileText,
  Clock,
  ShieldAlert,
  HelpCircle,
  CheckCircle2,
  AlertOctagon,
  XCircle,
  HeartHandshake,
  Package,
  Award,
  Ban,
  AlertTriangle,
  CalendarX,
  Flame,
} from 'lucide-react';
import Badge from '../ui/Badge';

const STATUS_STYLE = {
  draft: { color: 'neutral', icon: FileText, key: 'statuses.draft' },
  submitted: { color: 'info', icon: Clock, key: 'statuses.submitted' },
  under_verification: { color: 'info', icon: ShieldAlert, key: 'statuses.under_verification' },
  more_info_required: { color: 'warning', icon: HelpCircle, key: 'statuses.more_info_required' },
  more_info_requested: { color: 'warning', icon: HelpCircle, key: 'statuses.more_info_requested' },
  approved: { color: 'success', icon: CheckCircle2, key: 'statuses.approved' },
  screening_rejected: { color: 'danger', icon: AlertOctagon, key: 'statuses.screening_rejected' },
  rejected: { color: 'danger', icon: XCircle, key: 'statuses.rejected' },
  matched: { color: 'info', icon: HeartHandshake, key: 'statuses.matched' },
  handed_over: { color: 'info', icon: Package, key: 'statuses.handed_over' },
  completed: { color: 'success', icon: Award, key: 'statuses.completed' },
  cancelled: { color: 'neutral', icon: Ban, key: 'statuses.cancelled' },
  pending: { color: 'warning', icon: Clock, key: 'statuses.pending' },
  expired: { color: 'danger', icon: CalendarX, key: 'statuses.expired' },
  reserved: { color: 'info', icon: Package, key: 'statuses.reserved' },
  transferred: { color: 'info', icon: Package, key: 'statuses.transferred' },
  disposed: { color: 'neutral', icon: Ban, key: 'statuses.disposed' },
  normal: { color: 'success', icon: CheckCircle2, key: 'priorities.badgeLabel.normal' },
  medium: { color: 'info', icon: Clock, key: 'priorities.badgeLabel.medium' },
  high: { color: 'warning', icon: AlertTriangle, key: 'priorities.badgeLabel.high' },
  critical: { color: 'danger', icon: Flame, key: 'priorities.badgeLabel.critical' },
  passed: { color: 'success', icon: CheckCircle2, key: 'statuses.passed' },
  not_checked: { color: 'neutral', icon: Clock, key: 'statuses.not_checked' },
};

export default function StatusBadge({ status, className, showIcon = true, size = 'sm' }) {
  const { t } = useTranslation('common');
  if (!status) return null;

  const config = STATUS_STYLE[status];
  const label = config
    ? t(config.key)
    : t(`statuses.${status}`, { defaultValue: status.replace(/_/g, ' ') });
  const color = config?.color || 'neutral';
  const IconComponent = config?.icon || Clock;
  const iconSize = size === 'xs' ? 10 : 12;

  return (
    <Badge color={color} className={`gap-1.5 font-medium ${className || ''}`}>
      {showIcon && IconComponent && <IconComponent size={iconSize} strokeWidth={1.5} className="shrink-0" />}
      <span>{label}</span>
    </Badge>
  );
}

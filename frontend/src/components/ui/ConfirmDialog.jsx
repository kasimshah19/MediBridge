import { useTranslation } from 'react-i18next';
import Modal from './Modal';
import Button from './Button';
import { AlertTriangle, CheckCircle2, HelpCircle, XCircle } from 'lucide-react';

export default function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmText,
  cancelText,
  variant = 'primary',
  isLoading = false,
}) {
  const { t } = useTranslation('common');
  const resolvedTitle = title ?? t('dialogs.confirmAction');
  const resolvedDesc = description ?? t('dialogs.confirmDesc');
  const resolvedConfirm = confirmText ?? t('actions.confirm');
  const resolvedCancel = cancelText ?? t('actions.cancel');

  const getIcon = () => {
    switch (variant) {
      case 'danger':
        return <XCircle size={18} strokeWidth={1.5} className="text-[#DC2626]" />;
      case 'warning':
        return <AlertTriangle size={18} strokeWidth={1.5} className="text-[#B45309]" />;
      case 'success':
        return <CheckCircle2 size={18} strokeWidth={1.5} className="text-success" />;
      default:
        return <HelpCircle size={18} strokeWidth={1.5} className="text-[#525252]" />;
    }
  };

  const getConfirmButtonVariant = () => {
    switch (variant) {
      case 'danger':
        return 'danger';
      case 'warning':
        return 'secondary';
      default:
        return 'primary';
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={resolvedTitle} maxWidth="max-w-md">
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-lg bg-[#F4F4F5] border border-neutral-900/8 shrink-0 mt-0.5">
            {getIcon()}
          </div>
          <div className="text-sm text-[#525252] leading-relaxed">{resolvedDesc}</div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-900/8">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            disabled={isLoading}
          >
            {resolvedCancel}
          </Button>
          <Button
            type="button"
            variant={getConfirmButtonVariant()}
            size="sm"
            onClick={onConfirm}
            loading={isLoading}
          >
            {resolvedConfirm}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

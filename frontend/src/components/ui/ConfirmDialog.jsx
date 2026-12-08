import Modal from './Modal';
import Button from './Button';
import { AlertTriangle, CheckCircle2, HelpCircle, XCircle } from 'lucide-react';

export default function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title = 'Confirm action',
  description = 'Are you sure you want to proceed?',
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  variant = 'primary',
  isLoading = false,
}) {
  const getIcon = () => {
    switch (variant) {
      case 'danger':
        return <XCircle size={18} strokeWidth={1.5} className="text-[#DC2626]" />;
      case 'warning':
        return <AlertTriangle size={18} strokeWidth={1.5} className="text-[#B45309]" />;
      case 'success':
        return <CheckCircle2 size={18} strokeWidth={1.5} className="text-[#16A34A]" />;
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
    <Modal isOpen={isOpen} onClose={onClose} title={title} maxWidth="max-w-md">
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-lg bg-[#F4F4F5] border border-neutral-900/8 shrink-0 mt-0.5">
            {getIcon()}
          </div>
          <div className="text-sm text-[#525252] leading-relaxed">{description}</div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-900/8">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            disabled={isLoading}
          >
            {cancelText}
          </Button>
          <Button
            type="button"
            variant={getConfirmButtonVariant()}
            size="sm"
            onClick={onConfirm}
            loading={isLoading}
          >
            {confirmText}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

import { useRef, useId } from 'react';
import { useTranslation } from 'react-i18next';
import useDialogFocus from '../../hooks/useDialogFocus';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '../../utils/cn';

const EASE = [0.22, 1, 0.36, 1];

/**
 * Accessible Slide-Over Drawer component.
 */
export default function Drawer({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  width = 'max-w-2xl',
}) {
  const { t } = useTranslation('common');
  const panelRef = useRef(null);
  const titleId = useId();
  const subtitleId = useId();
  const reducedMotion = useReducedMotion();
  useDialogFocus(panelRef, isOpen, onClose);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.2, ease: EASE }}
            onClick={onClose}
            className="fixed inset-0 bg-neutral-950/35"
          />

          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={subtitle ? subtitleId : undefined}
            tabIndex={-1}
            initial={reducedMotion ? false : { x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: reducedMotion ? 0 : 0.32, ease: EASE }}
            className={cn(
              'relative z-10 w-full bg-white h-full shadow-hover flex flex-col min-w-0 border-l border-neutral-900/10',
              width
            )}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-900/8 bg-[#FAFAFA]">
              <div>
                <h3 id={titleId} className="text-base font-medium text-[#171717]">{title}</h3>
                {subtitle && <p id={subtitleId} className="text-xs text-text-muted mt-0.5">{subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-text-muted hover:text-[#171717] hover:bg-[#F4F4F5] transition-colors focus-ring"
                aria-label={t('dialogs.closeDrawerAria')}
              >
                <X size={16} strokeWidth={1.5} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

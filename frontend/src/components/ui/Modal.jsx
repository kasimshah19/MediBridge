import { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '../../utils/cn';

const EASE = [0.22, 1, 0.36, 1];

/**
 * Reusable Modal dialog component with calm ease-out transitions.
 */
export default function Modal({
  isOpen,
  onClose,
  title,
  children,
  className,
  maxWidth = 'max-w-lg',
}) {
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE }}
            onClick={onClose}
            className="fixed inset-0 bg-neutral-950/35"
          />

          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.22, ease: EASE }}
            className={cn(
              'relative w-full bg-white rounded-2xl shadow-hover border border-neutral-900/10 p-6 z-10 my-8',
              maxWidth,
              className
            )}
          >
            <div className="flex items-center justify-between pb-4 mb-4 border-b border-neutral-900/8">
              <h3 className="text-base font-medium text-[#171717]">{title}</h3>
              <button
                onClick={onClose}
                className="p-1.5 rounded-lg text-[#737373] hover:text-[#171717] hover:bg-[#F4F4F5] transition-colors"
                aria-label="Close modal"
              >
                <X size={16} strokeWidth={1.5} />
              </button>
            </div>
            <div>{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

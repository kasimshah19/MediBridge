import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../utils/cn';

/**
 * Accessible FAQ Accordion component with calm CSS disclosure transitions.
 */
export default function Accordion({ items = [], className }) {
  const [openIndex, setOpenIndex] = useState(0);

  const toggle = (index) => {
    setOpenIndex(openIndex === index ? -1 : index);
  };

  return (
    <div className={cn('divide-y divide-neutral-900/8 rounded-xl border border-neutral-900/8 bg-white overflow-hidden', className)}>
      {items.map((item, index) => {
        const isOpen = openIndex === index;
        return (
          <div key={index}>
            <button
              type="button"
              onClick={() => toggle(index)}
              className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 font-medium text-[#171717] text-sm sm:text-[15px] hover:bg-[#FAFAFA] transition-colors focus-ring"
              aria-expanded={isOpen}
            >
              <span>{item.question}</span>
              <ChevronDown
                size={16}
                strokeWidth={1.5}
                className={cn(
                  'shrink-0 text-text-muted transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]',
                  isOpen && 'rotate-180 text-[#171717]'
                )}
              />
            </button>
            {isOpen && (
              <div className="px-5 pb-5 pt-1 text-sm text-[#525252] leading-relaxed">
                {item.answer}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

import { forwardRef, useId } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../utils/cn';

/**
 * Reusable Select component with label, error message, and helper text.
 */
const Select = forwardRef(
  ({ className, label, helperText, error, id, children, ...props }, ref) => {
    const generatedId = useId();
    const selectId = id || generatedId;

    return (
      <div className="w-full">
        {label && (
          <label htmlFor={selectId} className="block text-[13px] font-medium text-[#171717] mb-1.5">
            {label}
          </label>
        )}
        <div className="relative">
          <select
            ref={ref}
            id={selectId}
            aria-invalid={error ? true : undefined}
            aria-describedby={error || helperText ? `${selectId}-message` : undefined}
            className={cn(
              'w-full h-10 appearance-none px-3 pr-9 rounded-lg border bg-white text-[#171717] text-sm cursor-pointer transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]',
              'focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15',
              error
                ? 'border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/15'
                : 'border-neutral-900/12 hover:border-neutral-900/25',
              className
            )}
            {...props}
          >
            {children}
          </select>
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-text-muted">
            <ChevronDown size={16} strokeWidth={1.5} />
          </div>
        </div>
        {helperText && !error && (
          <p id={`${selectId}-message`} className="mt-1.5 text-xs text-text-muted leading-relaxed">{helperText}</p>
        )}
        {error && (
          <p id={`${selectId}-message`} className="mt-1.5 text-xs text-[#DC2626] font-normal leading-relaxed">{error}</p>
        )}
      </div>
    );
  }
);

Select.displayName = 'Select';

export default Select;

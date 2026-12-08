import { forwardRef } from 'react';
import { cn } from '../../utils/cn';

/**
 * Reusable Input component with label, error message, and helper text.
 */
const Input = forwardRef(
  ({ className, label, helperText, error, id, type = 'text', ...props }, ref) => {
    const inputId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);

    return (
      <div className="w-full">
        {label && (
          <label htmlFor={inputId} className="block text-[13px] font-medium text-[#171717] mb-1.5">
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          type={type}
          className={cn(
            'w-full h-10 px-3 rounded-lg border bg-white text-[#171717] placeholder:text-[#737373] text-sm transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]',
            'focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15',
            error
              ? 'border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/15'
              : 'border-neutral-900/12 hover:border-neutral-900/25',
            className
          )}
          {...props}
        />
        {helperText && !error && (
          <p className="mt-1.5 text-xs text-[#737373] leading-relaxed">{helperText}</p>
        )}
        {error && (
          <p className="mt-1.5 text-xs text-[#DC2626] font-normal leading-relaxed">{error}</p>
        )}
      </div>
    );
  }
);

Input.displayName = 'Input';

export default Input;

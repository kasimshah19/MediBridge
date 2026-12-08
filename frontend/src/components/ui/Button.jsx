import { forwardRef } from 'react';
import { cn } from '../../utils/cn';
import Spinner from './Spinner';

const variantClasses = {
  primary:
    'bg-[#0F766E] text-white hover:bg-[#115E59] border border-transparent',
  secondary:
    'bg-[#F4F4F5] text-[#171717] border border-neutral-900/10 hover:bg-neutral-200/70',
  outline:
    'bg-white text-[#171717] border border-neutral-900/12 hover:bg-[#F4F4F5]',
  ghost:
    'bg-transparent text-[#525252] border border-transparent hover:bg-[#F4F4F5] hover:text-[#171717]',
  danger:
    'bg-[#DC2626] text-white hover:bg-[#B91C1C] border border-transparent',
};

const sizeClasses = {
  sm: 'h-8 text-xs px-3 rounded-lg gap-1.5',
  md: 'h-9 text-sm px-4 rounded-lg gap-2',
  lg: 'h-11 text-sm px-5 rounded-[10px] gap-2',
};

/**
 * Reusable Button component with accessible variants, sizes, and loading state.
 */
const Button = forwardRef(
  (
    {
      className,
      variant = 'primary',
      size = 'md',
      loading = false,
      isLoading = false,
      disabled,
      children,
      type = 'button',
      ...props
    },
    ref
  ) => {
    const busy = loading || isLoading;
    const isDisabled = disabled || busy;

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        className={cn(
          'inline-flex items-center justify-center font-medium transition-[background-color,border-color,color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] focus-ring cursor-pointer select-none',
          'disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100',
          variantClasses[variant] || variantClasses.primary,
          sizeClasses[size] || sizeClasses.md,
          className
        )}
        {...props}
      >
        {busy && <Spinner size="sm" className="border-current border-t-transparent" />}
        {children}
      </button>
    );
  }
);

Button.displayName = 'Button';

export default Button;

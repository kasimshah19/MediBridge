import { cn } from '../../utils/cn';

const colorStyles = {
  success: 'bg-[#F0FDF4] text-[#15803D] border-[#16A34A]/20',
  warning: 'bg-[#FFFBEB] text-[#B45309] border-[#B45309]/20',
  danger: 'bg-[#FEF2F2] text-[#B91C1C] border-[#DC2626]/20',
  info: 'bg-[#F0FDFA] text-[#0F766E] border-[#0F766E]/20',
  neutral: 'bg-[#F4F4F5] text-[#525252] border-neutral-900/10',
};

const dotColors = {
  success: 'bg-[#16A34A]',
  warning: 'bg-[#D97706]',
  danger: 'bg-[#DC2626]',
  info: 'bg-[#0F766E]',
  neutral: 'bg-[#737373]',
};

/**
 * Quiet clinical status stamp / tag.
 */
export default function Badge({ children, color, variant, dot = false, className, ...rest }) {
  const tone = color || variant || 'neutral';
  return (
    <span
      {...rest}
      className={cn(
        'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium border leading-4',
        colorStyles[tone] || colorStyles.neutral,
        className
      )}
    >
      {dot && (
        <span
          className={cn('w-1.5 h-1.5 rounded-full shrink-0', dotColors[tone] || dotColors.neutral)}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}

import { Link } from 'react-router-dom';
import { cn } from '../../utils/cn';

/**
 * MediBridge brand Logo component — flat geometric medical cross-bridge mark + solid wordmark.
 */
export default function Logo({ className, size = 'md', to = '/', inverted = false }) {
  const markSizes = {
    sm: 'w-6 h-6',
    md: 'w-7 h-7',
    lg: 'w-8 h-8',
  };

  const textSizes = {
    sm: 'text-base',
    md: 'text-lg',
    lg: 'text-xl',
  };

  const content = (
    <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <div
        className={cn(
          'rounded-md flex items-center justify-center shrink-0',
          inverted ? 'bg-white/15 text-white border border-white/25' : 'bg-[#0F766E] text-white',
          markSizes[size] || markSizes.md
        )}
      >
        <svg viewBox="0 0 20 20" className="w-4 h-4" fill="none" aria-hidden="true">
          <path
            d="M3.5 13.5C5.2 9.2 7.5 7.5 10 7.5C12.5 7.5 14.8 9.2 16.5 13.5"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
          <path
            d="M10 4.5V15.5M6.5 13.5H13.5"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </svg>
      </div>
      <span
        className={cn(
          'font-heading font-semibold tracking-tight leading-none',
          inverted ? 'text-white' : 'text-[#171717]',
          textSizes[size] || textSizes.md
        )}
      >
        MediBridge
      </span>
    </div>
  );

  if (to) {
    return (
      <Link to={to} className="focus-ring rounded-lg inline-flex">
        {content}
      </Link>
    );
  }

  return content;
}

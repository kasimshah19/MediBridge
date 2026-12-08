import { cn } from '../../utils/cn';

const sizeMap = {
  sm: 'w-4 h-4 border-2',
  md: 'w-6 h-6 border-2',
  lg: 'w-8 h-8 border-2',
};

/**
 * Reusable animated Spinner.
 */
export default function Spinner({ size = 'md', className }) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className={cn(
        'animate-spin rounded-full border-neutral-200 border-t-[#0F766E]',
        sizeMap[size] || sizeMap.md,
        className
      )}
    >
      <span className="sr-only">Loading</span>
    </div>
  );
}

import { cn } from '../../utils/cn';

/**
 * Reusable Card component with crisp hairline border and subtle neutral elevation.
 */
export default function Card({ className, children, hover = false, ...props }) {
  return (
    <div
      className={cn(
        'bg-white rounded-xl border border-neutral-900/8 shadow-soft p-5',
        hover && 'transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-neutral-900/15',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

import { cn } from '../../utils/cn';

/**
 * Calm neutral Skeleton placeholder component (no looping pulse animation).
 */
export default function Skeleton({ className, ...props }) {
  return (
    <div
      className={cn('bg-[#EFEFEF] rounded-xl', className)}
      {...props}
    />
  );
}

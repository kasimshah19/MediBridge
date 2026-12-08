import { cn } from '../../utils/cn';

/**
 * Reusable PageHeader for dashboard and content views.
 */
export default function PageHeader({ title, subtitle, action, className }) {
  return (
    <div className={cn('flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6', className)}>
      <div className="min-w-0 break-words">
        <h1 className="text-[28px] font-medium text-[#171717] leading-[1.15] tracking-[-0.01em]">
          {title}
        </h1>
        {subtitle && <p className="text-sm text-[#525252] mt-1">{subtitle}</p>}
      </div>
      {action && <div className="flex flex-wrap gap-2 sm:shrink-0">{action}</div>}
    </div>
  );
}

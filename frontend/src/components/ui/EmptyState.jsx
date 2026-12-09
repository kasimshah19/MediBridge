import { cn } from '../../utils/cn';
import Button from './Button';

/**
 * Reusable EmptyState component for empty lists, search states, or pending items.
 */
export default function EmptyState({
  icon: Icon,
  illustration,
  title,
  description,
  action,
  actionLabel,
  onAction,
  className,
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center p-8 rounded-xl border border-dashed border-neutral-900/12 bg-white',
        className
      )}
    >
      {illustration}
      {!illustration && Icon && (
        <div className="w-10 h-10 rounded-lg bg-[#F4F4F5] text-[#737373] border border-neutral-900/8 flex items-center justify-center mb-4">
          <Icon className="w-5 h-5" strokeWidth={1.5} />
        </div>
      )}
      <h4 className="text-sm font-medium text-[#171717] mb-1">{title}</h4>
      {description && (
        <p className="text-sm text-[#525252] max-w-sm mb-4 leading-relaxed">{description}</p>
      )}
      {action ? (
        <div className="mt-1">{action}</div>
      ) : actionLabel && onAction ? (
        <Button variant="secondary" size="sm" onClick={onAction} className="mt-1">
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
}

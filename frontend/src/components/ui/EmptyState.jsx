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
  variant = 'standalone',
}) {
  const compact = variant === 'inset' && !illustration;
  return (
    <div
      className={cn(
        'flex rounded-xl',
        compact ? 'items-start gap-3 py-2 text-left' : 'flex-col items-center justify-center text-center',
        variant === 'inset' ? (!compact && 'p-4') : 'p-8 border border-dashed border-neutral-900/12 bg-white',
        className
      )}
    >
      {illustration}
      {!illustration && Icon && (
        <div className={cn('rounded-lg bg-[#F4F4F5] text-text-muted border border-neutral-900/8 flex items-center justify-center shrink-0', compact ? 'w-8 h-8' : 'w-10 h-10 mb-4')}>
          <Icon className={compact ? 'w-4 h-4' : 'w-5 h-5'} strokeWidth={1.5} />
        </div>
      )}
      <div className={compact ? 'min-w-0 flex-1' : undefined}>
      <h4 className="text-sm font-medium text-[#171717] mb-1">{title}</h4>
      {description && (
        <p className={cn('text-sm text-[#525252] leading-relaxed', compact ? '' : 'max-w-sm mb-2')}>{description}</p>
      )}
      {action ? (
        <div className="mt-1">{action}</div>
      ) : actionLabel && onAction ? (
        <Button variant="secondary" size="sm" onClick={onAction} className="mt-1">
          {actionLabel}
        </Button>
      ) : null}
      </div>
    </div>
  );
}

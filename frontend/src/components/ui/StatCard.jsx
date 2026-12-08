import { cn } from '../../utils/cn';
import Card from './Card';

/**
 * StatCard component â€” numbers-first display with tabular figures and optional comparison text.
 * Accepts both `label` and `title` props for caller compatibility.
 */
export default function StatCard({
  label,
  title,
  value,
  description,
  trend,
  trendUp = true,
  className,
}) {
  const heading = title || label;

  return (
    <Card className={cn('p-5 flex flex-col justify-between gap-2', className)}>
      {heading && (
        <p className="text-[13px] font-normal text-[#525252] leading-snug break-words">
          {heading}
        </p>
      )}
      <p className="text-[28px] font-medium text-[#171717] leading-none tabular-nums tracking-[-0.01em] break-words">
        {value}
      </p>
      {trend ? (
        <p
          className={cn(
            'text-xs font-normal leading-4 break-words',
            trendUp ? 'text-[#16A34A]' : 'text-[#DC2626]'
          )}
        >
          {trend}
        </p>
      ) : description ? (
        <p className="text-xs font-normal text-[#737373] leading-4 break-words">{description}</p>
      ) : null}
    </Card>
  );
}

import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Info, Sparkles } from 'lucide-react';
import { cn } from '../../utils/cn';

/**
 * Shared badge & accessible tooltip for every assistive suggestion / hint in the AI Assist Pack.
 * Communicates clearly: "Suggestion" / "Hint" plus "Automated hint. It can be wrong. A person always decides."
 */
export default function AssistHint({
  variant = 'hint',
  label,
  className,
  children,
}) {
  const { t } = useTranslation('common');
  const [open, setOpen] = useState(false);
  const tooltipId = useId();

  const text =
    label ||
    (variant === 'suggestion' ? t('assist.suggestionLabel') : t('assist.hintLabel'));
  const disclaimer = t('assist.disclaimerTooltip');

  return (
    <span
      className={cn(
        'relative inline-flex items-center gap-1 rounded-md border border-[#0F766E]/25 bg-[#F0FDFA] px-2 py-0.5 text-xs font-medium text-[#0F766E] max-w-full',
        className
      )}
    >
      <Sparkles size={12} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
      <span className="truncate">{children || text}</span>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
        }}
        aria-label={t('assist.moreInfoAria')}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        className="inline-flex items-center justify-center rounded-full p-0.5 text-[#0F766E] hover:bg-[#CCFBF1] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/40"
      >
        <Info size={12} strokeWidth={1.75} />
      </button>

      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          className="absolute left-0 top-full z-40 mt-1.5 w-60 max-w-[calc(100vw-2rem)] rounded-lg border border-neutral-900/12 bg-white px-2.5 py-2 text-[11px] font-normal leading-relaxed text-[#525252] shadow-md"
        >
          {disclaimer}
        </span>
      )}
    </span>
  );
}

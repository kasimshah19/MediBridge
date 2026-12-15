import { useTranslation } from 'react-i18next';
import { ShieldAlert, CheckCircle2 } from 'lucide-react';
import Card from '../ui/Card';

const GUIDANCE_KEYS = [
  'noShareReuse',
  'keepPackagingSeparate',
  'removePersonalInfo',
  'preferTakeBack',
  'doNotFlush',
  'sharpsSpecialHandling',
];

export default function DisposalGuidanceCard({ compact = false, className = '' }) {
  const { t } = useTranslation('common');

  return (
    <Card
      className={`border border-amber-200/90 bg-amber-50/40 ${compact ? 'p-4' : 'p-5 sm:p-6'} ${className}`}
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
          <ShieldAlert className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="space-y-2.5 flex-1 min-w-0">
          <div>
            <h3 className="text-sm font-semibold text-[#171717]">
              {t('disposal.guidance.title')}
            </h3>
            <p
              className="text-xs font-medium text-amber-900 bg-amber-100/80 border border-amber-200 rounded-md px-2.5 py-1.5 mt-1.5 inline-block"
              role="note"
            >
              {t('disposal.guidance.disclaimer')}
            </p>
          </div>

          <ul className="space-y-1.5 text-xs text-[#262626]">
            {GUIDANCE_KEYS.map((key) => (
              <li key={key} className="flex items-start gap-2 leading-relaxed">
                <CheckCircle2
                  className="w-3.5 h-3.5 text-[#0F766E] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{t(`disposal.guidance.rules.${key}`)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Card>
  );
}

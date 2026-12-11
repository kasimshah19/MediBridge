import { Clock } from 'lucide-react';
import Card from '../ui/Card';

/**
 * Shown whenever data fails minimum-sample rules. Never renders invented forecast numbers.
 */
export default function EmptyInsufficientData({
  progress = null,
  title = 'Insufficient data for a statistical estimate',
  description = null,
}) {
  const have = progress?.have ?? 0;
  const need = progress?.need ?? 6;
  const unit = progress?.unit || 'months';

  return (
    <Card className="p-6 sm:p-8 text-center space-y-3 border border-slate-200 bg-white">
      <div className="mx-auto w-11 h-11 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center">
        <Clock size={22} aria-hidden="true" />
      </div>
      <div className="max-w-md mx-auto space-y-1.5">
        <h3 className="text-base font-medium text-slate-900">{title}</h3>
        <p className="text-xs sm:text-sm text-slate-600">
          {description ||
            `MediBridge shows estimates only from real platform history (${have} of ${need} ${unit} collected). No estimate is generated until enough activity is recorded.`}
        </p>
      </div>
    </Card>
  );
}

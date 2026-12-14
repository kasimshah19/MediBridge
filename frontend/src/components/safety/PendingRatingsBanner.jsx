import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Star, ArrowRight, X } from 'lucide-react';
import Button from '../ui/Button';
import { usePublicConfig } from '../../hooks/usePublicConfig';
import { getPendingRatings } from '../../api/rating.api';

const DISMISS_KEY = 'mb_dismiss_pending_rating_prompt';

export default function PendingRatingsBanner({ role = 'donor', className = '' }) {
  const { t } = useTranslation('common');
  const { config } = usePublicConfig();
  const enabled = config?.features?.ratings !== false;
  const [pending, setPending] = useState([]);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!enabled || dismissed) return;
    let active = true;
    getPendingRatings()
      .then((res) => {
        if (!active) return;
        setPending(res?.data?.pending || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [enabled, dismissed]);

  if (!enabled || dismissed || pending.length === 0) return null;

  const first = pending[0];
  const targetUrl =
    role === 'ngo'
      ? `/ngo/handovers/${first.transferId}`
      : `/donor/handovers/${first.transferId}`;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(DISMISS_KEY, '1');
      }
    } catch {
      // sessionStorage unavailable
    }
  };

  return (
    <div
      className={`bg-amber-50/80 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${className}`}
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg bg-white border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
          <Star size={17} />
        </div>
        <div>
          <h3 className="text-sm font-medium text-amber-950">
            {t('ratings.pendingPromptTitle', { count: pending.length })}
          </h3>
          <p className="text-xs text-amber-900/90 mt-0.5">
            {t('ratings.pendingPromptDesc', {
              code: first.transferCode,
              counterparty: first.counterpartyLabel,
            })}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <Link to={targetUrl}>
          <Button size="sm" variant="primary">
            <span>{t('ratings.rateHandoverBtn')}</span>
            <ArrowRight size={13} />
          </Button>
        </Link>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label={t('actions.close')}
          className="p-1.5 rounded-lg text-amber-800 hover:bg-amber-100 focus-ring"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}

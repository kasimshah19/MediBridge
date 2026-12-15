import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Clock, AlertTriangle, Send, Building2 } from 'lucide-react';
import Card from '../ui/Card';
import Button from '../ui/Button';
import AssistHint from '../ui/AssistHint';
import DistanceBadge from './DistanceBadge';
import OrgResponsivenessBadge from './OrgResponsivenessBadge';
import usePublicConfig from '../../hooks/usePublicConfig';
import { getDonationRoutingSuggestions } from '../../api/routing.api';

/**
 * Donor-facing "Expiring soon" routing suggestions card for APPROVED, unreserved items
 * expiring within ROUTING_URGENT_DAYS (default 45).
 * Opens the existing offer modal prefilled on click; NEVER sends any claim automatically.
 */
export default function ExpiringSoonRoutingCard({
  donation,
  maxResults = 3,
  onOfferOrganization,
  className = '',
}) {
  const { t } = useTranslation(['donor', 'common']);
  const { config } = usePublicConfig();
  const enabled = config?.features?.routingSuggestions !== false;

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const donationId = donation?._id;
  const donationStatus = donation?.status;

  useEffect(() => {
    if (!enabled || !donationId || donationStatus !== 'approved') {
      setData(null);
      return undefined;
    }

    let active = true;
    setLoading(true);
    getDonationRoutingSuggestions(donationId, { maxResults })
      .then((res) => {
        if (active && res?.data) {
          setData(res.data);
        }
      })
      .catch(() => {
        if (active) setData(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [enabled, donationId, donationStatus, maxResults]);

  if (!enabled || loading || !data || !data.eligibleItems || data.eligibleItems.length === 0) {
    return null;
  }

  const suggestions = data.suggestions || [];
  const daysLeft = data.minDaysLeft ?? 0;
  const orgSummaryList = suggestions
    .map((s) =>
      t('donor:routing.orgDistanceItem', {
        name: s.organization?.name,
        km: Number(s.organization?.distanceKm || 0).toFixed(0),
      })
    )
    .join(', ');

  return (
    <Card
      data-testid="expiring-routing-card"
      className={`p-4 sm:p-5 border border-amber-300/80 bg-amber-50/50 space-y-3 ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-800 border border-amber-200 flex items-center justify-center shrink-0 mt-0.5">
            <Clock size={16} aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-amber-950">
                {t('donor:routing.title')}
              </h3>
              <AssistHint variant="suggestion" />
            </div>
            <p className="text-xs text-amber-900 leading-relaxed">
              {suggestions.length > 0
                ? t('donor:routing.summaryWithMatches', {
                    days: daysLeft,
                    orgs: orgSummaryList,
                    defaultValue:
                      'These items expire in {{days}} days. Organizations that match best: {{orgs}}',
                  })
                : t('donor:routing.summaryNoMatches', {
                    days: daysLeft,
                    defaultValue:
                      'These items expire in {{days}} days. No verified partner organizations are listed within range yet.',
                  })}
            </p>
          </div>
        </div>
      </div>

      {suggestions.length > 0 && (
        <div className="space-y-2.5 pt-1">
          {suggestions.map((entry) => {
            const org = entry.organization;
            const feas = entry.feasibility;
            const orgId = org?._id;
            const prefillIds =
              entry.matchedMedicineIds?.length > 0
                ? entry.matchedMedicineIds
                : data.eligibleItems.map((it) => it._id);

            return (
              <div
                key={orgId}
                data-testid={`routing-suggestion-${orgId}`}
                className="rounded-xl bg-white border border-amber-200/80 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1.5 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      <Building2 size={13} className="text-teal-700 shrink-0" aria-hidden="true" />
                      {org?.name}
                    </span>
                    <DistanceBadge distanceKm={org?.distanceKm} />
                    {org?.responsivenessChip && (
                      <OrgResponsivenessBadge chipKey={org.responsivenessChip} />
                    )}
                  </div>

                  {entry.reasons && entry.reasons.length > 0 && (
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      {entry.reasons.slice(0, 3).join(' · ')}
                    </p>
                  )}

                  {feas?.hasEnoughSample && feas?.typicalResponseHours != null && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="text-slate-600">
                        {t('donor:routing.typicalResponse', {
                          hours: feas.typicalResponseHours,
                        })}
                      </span>
                      {feas.mayNotReachInTime && (
                        <span
                          data-testid={`routing-feasibility-warning-${orgId}`}
                          className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[11px] font-medium text-rose-800"
                        >
                          <AlertTriangle size={11} className="shrink-0" aria-hidden="true" />
                          <span>{t('donor:routing.mayNotReachWarning')}</span>
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  disabled={entry.hasActiveClaim}
                  data-testid={`routing-offer-btn-${orgId}`}
                  onClick={() => onOfferOrganization?.(org, prefillIds, donation)}
                  className="shrink-0 bg-[#0F766E] hover:bg-[#115E59] font-semibold"
                >
                  <Send size={13} aria-hidden="true" />
                  <span>
                    {entry.hasActiveClaim
                      ? t('donor:routing.alreadyClaimed')
                      : t('donor:routing.offerBtn')}
                  </span>
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

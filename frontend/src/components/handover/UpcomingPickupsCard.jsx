import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Calendar, ArrowRight, Clock } from 'lucide-react';
import { getMyPickups } from '../../api/pickup.api';
import { usePublicConfig, isFeatureEnabled } from '../../hooks/usePublicConfig';
import { getIntlLocale } from '../../i18n';
import Card from '../ui/Card';
import Spinner from '../ui/Spinner';

export default function UpcomingPickupsCard({ role = 'donor' }) {
  const { t, i18n } = useTranslation('common');
  const { config } = usePublicConfig();
  const intlLocale = getIntlLocale(i18n.language);
  const pickupsEnabled = isFeatureEnabled(config, 'pickups');

  const [pickups, setPickups] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    if (!pickupsEnabled) {
      setLoading(false);
      return undefined;
    }
    getMyPickups({ status: 'upcoming', limit: 5 })
      .then((res) => {
        if (!active) return;
        setPickups(res?.data?.items || []);
      })
      .catch(() => {
        if (active) setPickups([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [pickupsEnabled]);

  if (!pickupsEnabled) return null;

  return (
    <Card className="p-6" data-testid="upcoming-pickups-card">
      <div className="flex items-center justify-between pb-4 border-b border-neutral-900/8 mb-4">
        <div className="flex items-center gap-2">
          <Calendar size={16} className="text-[#0F766E]" />
          <h3 className="text-base font-medium text-[#171717]">{t('pickup.upcomingTitle')}</h3>
        </div>
        <Link
          to={role === 'donor' ? '/donor/handovers' : '/ngo/handovers'}
          className="text-xs font-medium text-[#0F766E] hover:underline flex items-center gap-1"
        >
          <span>{t('pickup.viewHandovers')}</span>
          <ArrowRight size={13} strokeWidth={1.5} />
        </Link>
      </div>

      {loading ? (
        <div className="py-6 flex justify-center">
          <Spinner size="sm" />
        </div>
      ) : pickups.length === 0 ? (
        <p className="text-xs text-text-muted text-center py-4">{t('pickup.upcomingEmpty')}</p>
      ) : (
        <div className="space-y-3">
          {pickups.map((item) => {
            const start = item.confirmedSlot?.startAt ? new Date(item.confirmedSlot.startAt) : null;
            const end = item.confirmedSlot?.endAt ? new Date(item.confirmedSlot.endAt) : null;
            return (
              <Link
                key={item._id}
                to={`/${role}/handovers/${item.transferId}`}
                className="block p-3 rounded-xl border border-neutral-900/8 bg-[#FAFAFA] hover:border-[#0F766E]/30 transition-colors text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-medium text-[#171717]">
                    {item.transferCode || item.pickupCode}
                  </span>
                  <span className="text-[#0F766E] font-medium truncate">
                    {role === 'donor'
                      ? item.organizationName || t('pickup.partnerFallback')
                      : item.donorFirstName || t('pickup.donorFallback')}
                  </span>
                </div>
                {start && end && (
                  <div className="flex items-center gap-1.5 text-[#525252]">
                    <Clock size={12} className="shrink-0" />
                    <span>
                      {t('pickup.slotWindow', {
                        date: start.toLocaleDateString(intlLocale, {
                          timeZone: 'Asia/Kolkata',
                          day: 'numeric',
                          month: 'short',
                        }),
                        start: start.toLocaleTimeString(intlLocale, {
                          timeZone: 'Asia/Kolkata',
                          hour: '2-digit',
                          minute: '2-digit',
                        }),
                        end: end.toLocaleTimeString(intlLocale, {
                          timeZone: 'Asia/Kolkata',
                          hour: '2-digit',
                          minute: '2-digit',
                        }),
                      })}
                    </span>
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </Card>
  );
}

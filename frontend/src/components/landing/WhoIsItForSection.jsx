import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Heart, Stethoscope, Building2, CheckCircle2, ArrowRight } from 'lucide-react';
import Button from '../ui/Button';

const PERSONA_STYLES = [
  { icon: Heart, accent: 'border-teal-200 bg-teal-50/30', iconBg: 'bg-teal-50 text-teal-700', buttonVariant: 'primary' },
  { icon: Stethoscope, accent: 'border-sky-200 bg-sky-50/30', iconBg: 'bg-sky-50 text-sky-700', buttonVariant: 'secondary' },
  { icon: Building2, accent: 'border-emerald-200 bg-emerald-50/30', iconBg: 'bg-emerald-50 text-emerald-700', buttonVariant: 'primary' },
];

export default function WhoIsItForSection() {
  const { t } = useTranslation('public');
  const personas = t('legacyLanding.whoPersonas', { returnObjects: true }) || [];

  return (
    <section className="py-16 md:py-24 bg-bg-paper relative">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-16">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-50 text-teal-800 text-xs font-semibold tracking-normal mb-3">
            <span>{t('legacyLanding.whoBadge')}</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-semibold text-text-heading tracking-tight">
            {t('legacyLanding.whoTitle')}
          </h2>
          <p className="text-sm sm:text-base text-text-body mt-2.5 leading-relaxed">
            {t('legacyLanding.whoDesc')}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {(Array.isArray(personas) ? personas : []).map((item, idx) => {
            const st = PERSONA_STYLES[idx] || PERSONA_STYLES[0];
            const Icon = st.icon;
            return (
              <div
                key={idx}
                className={`p-7 sm:p-8 rounded-2xl bg-white border ${st.accent} shadow-soft hover:border-neutral-300 transition-colors duration-300 flex flex-col justify-between`}
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className={`w-12 h-12 rounded-2xl ${st.iconBg} flex items-center justify-center shadow-xs`}>
                      <Icon size={24} />
                    </div>
                    <span className="text-xs font-semibold text-teal-800 bg-teal-50 px-2.5 py-1 rounded-full border border-teal-200/50">
                      {item.badge}
                    </span>
                  </div>

                  <h3 className="text-xl font-semibold text-text-heading mb-2">
                    {item.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-text-body leading-relaxed mb-6">
                    {item.desc}
                  </p>

                  <div className="space-y-3 pt-2 border-t border-slate-100">
                    <p className="text-xs font-semibold tracking-normal text-text-muted">
                      {t('legacyLanding.whoCapabilities')}
                    </p>
                    {(Array.isArray(item.benefits) ? item.benefits : []).map((b, bIdx) => (
                      <div key={bIdx} className="flex items-start gap-2.5 text-xs text-text-body">
                        <CheckCircle2 size={16} className="text-primary-700 flex-shrink-0 mt-0.5" />
                        <span className="leading-relaxed">{b}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-8">
                  <Link to="/register" className="block">
                    <Button variant={st.buttonVariant} size="md" className="w-full">
                      <span>{item.cta}</span>
                      <ArrowRight size={15} className="ml-1" />
                    </Button>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

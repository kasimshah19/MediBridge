import { useTranslation } from 'react-i18next';
import { PackagePlus, UserCheck, MapPinCheck, QrCode } from 'lucide-react';

const stepIcons = [PackagePlus, UserCheck, MapPinCheck, QrCode];
const stepBadgeKeys = ['s1', 's2', 's3', 's4'];

export default function HowItWorksSection() {
  const { t } = useTranslation('public');
  const steps = t('home.steps', { returnObjects: true }) || [];

  return (
    <section id="how-it-works" className="py-16 md:py-24 relative">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-16">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-50 text-teal-800 text-xs font-semibold tracking-normal mb-3">
            <span>{t('legacyLanding.howBadge')}</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-semibold text-text-heading tracking-tight">
            {t('legacyLanding.howTitle')}
          </h2>
          <p className="text-sm sm:text-base text-text-body mt-2.5 leading-relaxed">
            {t('legacyLanding.howDesc')}
          </p>
        </div>

        {/* Steps Grid / Timeline */}
        <div className="relative">
          {/* Desktop Connecting Line */}
          <div className="hidden lg:block absolute top-1/2 left-8 right-8 h-1 bg-bg-paper -translate-y-12 -z-10" />

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8">
            {(Array.isArray(steps) ? steps : []).map((item, idx) => {
              const Icon = stepIcons[idx] || PackagePlus;
              return (
                <div
                  key={idx}
                  className="relative p-6 rounded-2xl bg-white border border-teal-100 shadow-soft hover:border-neutral-300 transition-colors duration-300 flex flex-col justify-between group"
                >
                  {/* Step Number Bubble */}
                  <div className="flex items-center justify-between mb-5">
                    <span className="text-xs font-black text-primary-700/70 tracking-widest uppercase">
                      {t('legacyLanding.stepPrefix', { step: item.num })}
                    </span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200/60">
                      {t(`legacyLanding.howBadges.${stepBadgeKeys[idx] || 's1'}`)}
                    </span>
                  </div>

                  {/* Icon */}
                  <div className="w-14 h-14 rounded-2xl bg-bg-paper text-teal-700 border border-teal-200/60 flex items-center justify-center mb-4  transition-transform duration-200 shadow-xs">
                    <Icon size={26} className="text-teal-700" />
                  </div>

                  {/* Text */}
                  <div className="space-y-2">
                    <h3 className="text-lg font-semibold text-text-heading group-hover:text-teal-800 transition-colors">
                      {item.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-text-body leading-relaxed">
                      {item.body}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

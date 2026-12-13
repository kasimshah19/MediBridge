import { useTranslation } from 'react-i18next';
import { CheckCircle2, XCircle, ShieldAlert, Award } from 'lucide-react';

export default function SafetyComplianceSection() {
  const { t } = useTranslation('public');
  const acceptedItems = t('home.accepted', { returnObjects: true }) || [];
  const rejectedItems = t('home.prohibited', { returnObjects: true }) || [];

  return (
    <section className="py-16 md:py-24 relative">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-16">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-50 text-teal-800 text-xs font-semibold tracking-normal mb-3">
            <ShieldAlert size={14} className="text-primary-700" />
            <span>{t('legacyLanding.safetyBadge')}</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-semibold text-text-heading tracking-tight">
            {t('legacyLanding.safetyTitle')}
          </h2>
          <p className="text-sm sm:text-base text-text-body mt-2.5 leading-relaxed">
            {t('legacyLanding.safetyDesc')}
          </p>
        </div>

        {/* Two-Column Comparison Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="p-7 sm:p-8 rounded-2xl bg-emerald-50/40 border border-emerald-200/80 shadow-soft">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shadow-xs">
                <CheckCircle2 size={22} />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-emerald-950">
                  {t('legacyLanding.acceptTitle')}
                </h3>
                <p className="text-xs text-emerald-800">
                  {t('legacyLanding.acceptSub')}
                </p>
              </div>
            </div>

            <ul className="space-y-3.5">
              {(Array.isArray(acceptedItems) ? acceptedItems : []).map((item, idx) => (
                <li key={idx} className="flex items-start gap-3 text-xs sm:text-sm text-emerald-900">
                  <CheckCircle2 size={18} className="text-emerald-700 flex-shrink-0 mt-0.5" />
                  <span className="leading-relaxed font-medium">{item.bold} {item.rest}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="p-7 sm:p-8 rounded-2xl bg-rose-50/40 border border-rose-200/80 shadow-soft">
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shadow-xs">
                <XCircle size={22} />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-rose-950">
                  {t('legacyLanding.rejectTitle')}
                </h3>
                <p className="text-xs text-rose-800">
                  {t('legacyLanding.rejectSub')}
                </p>
              </div>
            </div>

            <ul className="space-y-3.5">
              {(Array.isArray(rejectedItems) ? rejectedItems : []).map((item, idx) => (
                <li key={idx} className="flex items-start gap-3 text-xs sm:text-sm text-rose-900">
                  <XCircle size={18} className="text-rose-600 flex-shrink-0 mt-0.5" />
                  <span className="leading-relaxed font-medium">{item.bold} {item.rest}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Central Mandatory Disclaimer Bar */}
        <div className="mt-10 p-5 rounded-2xl bg-teal-50 border border-teal-200 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
          <div className="flex items-center gap-3">
            <Award size={24} className="text-teal-700 flex-shrink-0" />
            <div>
              <p className="text-xs sm:text-sm font-semibold text-teal-950">
                {t('legacyLanding.goldenRuleTitle')}
              </p>
              <p className="text-xs text-teal-800">
                {t('legacyLanding.goldenRuleDesc')}
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold tracking-normal text-teal-800 bg-white px-3 py-1.5 rounded-xl border border-teal-200 shadow-xs flex-shrink-0">
            {t('legacyLanding.goldenRuleTag')}
          </span>
        </div>
      </div>
    </section>
  );
}

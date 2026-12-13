import { useTranslation } from 'react-i18next';
import Accordion from '../ui/Accordion';
import { HelpCircle } from 'lucide-react';

export default function FaqSection() {
  const { t } = useTranslation('public');
  const faqItems = t('home.faqs', { returnObjects: true }) || [];

  return (
    <section id="faq" className="py-16 md:py-24 relative">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-xl mx-auto mb-12">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-50 text-teal-800 text-xs font-semibold tracking-normal mb-3">
            <HelpCircle size={14} className="text-primary-700" />
            <span>{t('legacyLanding.faqBadge')}</span>
          </div>
          <h2 className="text-3xl font-semibold text-text-heading tracking-tight">
            {t('legacyLanding.faqTitle')}
          </h2>
          <p className="text-sm text-text-body mt-2 leading-relaxed">
            {t('legacyLanding.faqDesc')}
          </p>
        </div>

        {/* FAQ Accordion */}
        <Accordion items={Array.isArray(faqItems) ? faqItems : []} defaultOpenIndex={0} />
      </div>
    </section>
  );
}

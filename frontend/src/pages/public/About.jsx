import { useTranslation } from 'react-i18next';
import { ShieldCheck, Lock, Heart } from 'lucide-react';
import Card from '../../components/ui/Card';
import usePageMeta from '../../hooks/usePageMeta';
import { CustodyRecordArtwork } from '../../components/illustrations/EditorialArtwork';

export default function About() {
  const { t } = useTranslation('public');
  usePageMeta({
    title: t('about.metaTitle'),
    description: t('about.metaDescription'),
  });

  const custodyStages = t('about.custodyStages', { returnObjects: true }) || [];

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-16">
      <section className="max-w-3xl space-y-4">
        <h1 className="text-[36px] sm:text-[44px] font-medium text-[#171717] leading-[1.1] tracking-[-0.02em]">
          {t('about.heroTitle')}
        </h1>
        <p className="text-base sm:text-lg text-[#525252] leading-relaxed">
          {t('about.heroSubtitle')}
        </p>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="p-6 space-y-3">
          <ShieldCheck size={18} strokeWidth={1.5} className="text-[#0F766E]" />
          <h3 className="text-base font-medium text-[#171717]">{t('about.pillar1Title')}</h3>
          <p className="text-sm text-[#525252] leading-relaxed">
            {t('about.pillar1Desc')}
          </p>
        </Card>

        <Card className="p-6 space-y-3">
          <Lock size={18} strokeWidth={1.5} className="text-[#0F766E]" />
          <h3 className="text-base font-medium text-[#171717]">{t('about.pillar2Title')}</h3>
          <p className="text-sm text-[#525252] leading-relaxed">
            {t('about.pillar2Desc')}
          </p>
        </Card>

        <Card className="p-6 space-y-3">
          <Heart size={18} strokeWidth={1.5} className="text-[#0F766E]" />
          <h3 className="text-base font-medium text-[#171717]">{t('about.pillar3Title')}</h3>
          <p className="text-sm text-[#525252] leading-relaxed">
            {t('about.pillar3Desc')}
          </p>
        </Card>
      </section>

      <section id="chain-of-custody" className="bg-white p-6 sm:p-10 rounded-2xl border border-neutral-900/8 space-y-6 scroll-mt-24">
        <h2 className="text-2xl font-medium text-[#171717]">{t('about.custodyTitle')}</h2>
        <div className="grid md:grid-cols-[1fr_2fr] items-center gap-8">
          <CustodyRecordArtwork />
          <div className="space-y-4 text-sm text-[#525252] leading-relaxed">
            <p>{t('about.custodyIntro')}</p>
            <div className="p-5 rounded-xl bg-[#FAFAFA] border border-neutral-900/8 space-y-3">
              {(Array.isArray(custodyStages) ? custodyStages : []).map((st, idx) => (
                <p key={idx}>
                  <strong className="font-medium text-[#171717]">{st.bold}</strong> {st.rest}
                </p>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="verification-policy" className="bg-white p-6 sm:p-8 rounded-2xl border border-neutral-900/8 max-w-4xl space-y-3 scroll-mt-24">
        <div className="flex items-center gap-2 text-[#0F766E]">
          <ShieldCheck size={18} strokeWidth={1.5} aria-hidden="true" />
          <h2 className="text-lg font-medium text-[#171717]">{t('about.policyTitle')}</h2>
        </div>
        <p className="text-sm text-[#525252] leading-relaxed">{t('about.policyBody')}</p>
        <p className="text-xs text-[#525252] leading-relaxed">{t('about.policyAppealNote')}</p>
      </section>

      <section className="p-5 rounded-xl bg-white border border-neutral-900/8 max-w-4xl text-xs text-[#525252] leading-relaxed">
        <strong className="font-medium text-[#171717]">{t('about.disclaimerBold')}</strong>{' '}
        {t('about.disclaimerBody')}
      </section>
    </div>
  );
}

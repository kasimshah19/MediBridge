import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Building2, CheckCircle2, ShieldCheck, ArrowRight } from 'lucide-react';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import usePageMeta from '../../hooks/usePageMeta';
import { ClinicSetupArtwork } from '../../components/illustrations/EditorialArtwork';

export default function ForNgos() {
  const { t } = useTranslation('public');
  usePageMeta({
    title: t('forNgos.metaTitle'),
    description: t('forNgos.metaDescription'),
  });

  const steps = t('forNgos.steps', { returnObjects: true }) || [];
  const requiredDocs = t('forNgos.requiredDocs', { returnObjects: true }) || [];
  const whyCards = t('forNgos.whyCards', { returnObjects: true }) || [];
  const whyIcons = [CheckCircle2, Building2, ShieldCheck];

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-16">
      <section className="grid md:grid-cols-[1.4fr_1fr] gap-8 items-center">
        <div className="max-w-3xl space-y-4">
        <h1 className="text-[36px] sm:text-[44px] font-medium text-[#171717] leading-[1.1] tracking-[-0.02em]">
          {t('forNgos.heroTitle')}
        </h1>
        <p className="text-base sm:text-lg text-[#525252] leading-relaxed">
          {t('forNgos.heroSubtitle')}
        </p>
        <div className="pt-2">
          <Link to="/register">
            <Button variant="primary" size="lg">
              {t('forNgos.registerCta')}
              <ArrowRight size={16} strokeWidth={1.5} />
            </Button>
          </Link>
        </div>
        </div>
        <div>
          <ClinicSetupArtwork />
          <p className="text-center text-sm text-[#525252] mt-4">{t('forNgos.artworkCaption')}</p>
        </div>
      </section>

      <section className="space-y-6">
        <h2 className="text-2xl font-medium text-[#171717]">{t('forNgos.whyHeading')}</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {(Array.isArray(whyCards) ? whyCards : []).map((card, idx) => {
            const Icon = whyIcons[idx] || CheckCircle2;
            return (
              <Card key={idx} className="p-6 space-y-3">
                <Icon size={18} strokeWidth={1.5} className="text-[#0F766E]" />
                <h3 className="text-base font-medium text-[#171717]">{card.title}</h3>
                <p className="text-sm text-[#525252] leading-relaxed">{card.desc}</p>
              </Card>
            );
          })}
        </div>
      </section>

      <section className="space-y-6 bg-white p-6 sm:p-10 rounded-2xl border border-neutral-900/8">
        <div>
          <h2 className="text-2xl font-medium text-[#171717]">{t('forNgos.onboardingTitle')}</h2>
          <p className="text-sm text-[#525252] mt-1">
            {t('forNgos.onboardingSub')}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {(Array.isArray(steps) ? steps : []).map((st) => (
            <div key={st.number} className="bg-[#FAFAFA] p-5 rounded-xl border border-neutral-900/8 space-y-2">
              <div className="custody-stamp text-sm font-medium text-[#0F766E]">{st.number}</div>
              <h3 className="text-sm font-medium text-[#171717]">{st.title}</h3>
              <p className="text-[13px] text-[#525252] leading-relaxed">{st.description}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-6 max-w-4xl">
        <div>
          <h2 className="text-2xl font-medium text-[#171717]">{t('forNgos.docsHeading')}</h2>
          <p className="text-sm text-[#525252] mt-1">
            {t('forNgos.docsSub')}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {(Array.isArray(requiredDocs) ? requiredDocs : []).map((doc, idx) => (
            <Card key={idx} className="p-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-medium text-[#171717]">{doc.title}</h3>
                <span className="text-xs px-2 py-0.5 rounded-md bg-[#F4F4F5] text-[#525252] border border-neutral-900/8 shrink-0">
                  {doc.appliesTo}
                </span>
              </div>
              <p className="text-[13px] text-[#525252] leading-relaxed">{doc.description}</p>
            </Card>
          ))}
        </div>
      </section>

      <section className="p-8 sm:p-10 rounded-2xl bg-[#14201E] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <h2 className="text-2xl font-medium text-white">{t('forNgos.bottomTitle')}</h2>
          <p className="text-sm text-[#A3B1AE]">
            {t('forNgos.bottomDesc')}
          </p>
        </div>
        <Link to="/register" className="shrink-0">
          <Button variant="secondary" size="md" className="bg-white text-[#171717] hover:bg-neutral-100 border-transparent">
            {t('forNgos.bottomCta')}
          </Button>
        </Link>
      </section>
    </div>
  );
}

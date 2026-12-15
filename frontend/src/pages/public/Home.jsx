import HeroSection from '../../components/landing/HeroSection';
import { ClinicIntakeArtwork } from '../../components/illustrations/EditorialArtwork';
import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ShieldCheck,
  Building2,
  MapPin,
  CheckCircle2,
  XCircle,
  ArrowRight,
  HeartHandshake,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import StatCard from '../../components/ui/StatCard';
import Skeleton from '../../components/ui/Skeleton';
import EmptyState from '../../components/ui/EmptyState';
import Accordion from '../../components/ui/Accordion';
import { getPublicImpact, getPublicOrganizations } from '../../api/public.api';
import useCountUp from '../../hooks/useCountUp';
import usePageMeta from '../../hooks/usePageMeta';

function AnimatedStat({ value, label, description }) {
  const animatedValue = useCountUp(value, 1200);
  return <StatCard title={label} value={animatedValue} description={description} />;
}

export default function Home() {
  const { t } = useTranslation(['public', 'common']);
  usePageMeta({
    title: t('public:home.metaTitle'),
    description: t('public:home.metaDescription'),
  });
  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState(false);

  const [partners, setPartners] = useState([]);
  const [partnersLoading, setPartnersLoading] = useState(true);

  const fetchStats = async () => {
    setStatsLoading(true);
    setStatsError(false);
    try {
      const res = await getPublicImpact(12);
      if (res?.success) {
        setStats(res.data);
      }
    } catch {
      setStatsError(true);
    } finally {
      setStatsLoading(false);
    }
  };

  const fetchPartners = async () => {
    setPartnersLoading(true);
    try {
      const res = await getPublicOrganizations(6);
      if (res?.success) {
        setPartners(res.data.organizations || []);
      }
    } catch {
      setPartners([]);
    } finally {
      setPartnersLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
    fetchPartners();
  }, []);

  const allStatsZero =
    stats &&
    (stats.isZeroState ||
      (stats.completedHandovers === 0 &&
        stats.medicinesTransferredUnits === 0 &&
        stats.verifiedOrganizations === 0 &&
        stats.citiesCovered === 0));

  const faqItems = t('public:home.faqs', { returnObjects: true }) || [];
  const steps = t('public:home.steps', { returnObjects: true }) || [];
  const acceptedRules = t('public:home.accepted', { returnObjects: true }) || [];
  const prohibitedRules = t('public:home.prohibited', { returnObjects: true }) || [];

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-24">
      <HeroSection />

      {/* 2. Live Platform Impact */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-neutral-900/8 pb-4">
          <div>
            <h2 className="text-2xl sm:text-[28px] font-medium text-[#171717] tracking-[-0.01em]">
              {t('public:home.metricsHeading')}
            </h2>
            <p className="text-sm text-[#525252] mt-1">
              {t('public:home.metricsSub')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/impact" className="text-sm font-medium text-[#0F766E] hover:underline inline-flex items-center gap-1">
              <span>{t('public:home.viewImpactLink')}</span>
              <ArrowRight size={14} strokeWidth={1.5} />
            </Link>
            <Link to="/verify" className="text-sm font-medium text-[#525252] hover:text-[#171717] hover:underline">
              {t('public:home.verifyMedicineLink')}
            </Link>
          </div>
        </div>

        {statsLoading && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
          </div>
        )}

        {statsError && !statsLoading && (
          <Card className="p-6 text-center space-y-3 border-[#DC2626]/20">
            <AlertCircle className="w-6 h-6 text-[#DC2626] mx-auto" strokeWidth={1.5} />
            <p className="text-sm font-medium text-[#171717]">{t('public:home.metricsError')}</p>
            <Button variant="outline" size="sm" onClick={fetchStats}>
              <RefreshCw size={14} strokeWidth={1.5} />
              {t('common:actions.retry')}
            </Button>
          </Card>
        )}

        {!statsLoading && !statsError && stats && (
          <>
            {allStatsZero ? (
              <Card className="p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-medium text-[#171717]">
                    {t('public:home.openRegTitle')}
                  </h3>
                  <p className="text-sm text-[#525252] mt-0.5">
                    {t('public:home.openRegDesc')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link to="/impact">
                    <Button variant="outline" size="sm">
                      {t('public:home.viewImpactLink')}
                    </Button>
                  </Link>
                  <Link to="/register">
                    <Button variant="primary" size="sm">
                      {t('public:home.registerAccount')}
                    </Button>
                  </Link>
                </div>
              </Card>
            ) : (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <AnimatedStat
                  label={t('public:home.statHandovers')}
                  value={stats.completedHandovers}
                />
                <AnimatedStat
                  label={t('public:home.statUnitsTransferred')}
                  value={stats.medicinesTransferredUnits}
                  description={t('public:home.statUnitsNote')}
                />
                <AnimatedStat
                  label={t('public:home.statOrganizations')}
                  value={stats.verifiedOrganizations}
                />
                <AnimatedStat
                  label={t('public:home.statCities')}
                  value={stats.citiesCovered}
                />
              </div>
            )}
          </>
        )}
      </section>

      {/* 3. How It Works */}
      <section id="how-it-works" className="space-y-8">
        <div className="max-w-2xl">
          <h2 className="text-2xl sm:text-[28px] font-medium text-[#171717] tracking-[-0.01em]">
            {t('public:home.howHeading')}
          </h2>
          <p className="text-sm text-[#525252] mt-1.5">
            {t('public:home.howSub')}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {(Array.isArray(steps) ? steps : []).map((step) => (
            <Card key={step.num} className="p-5 flex flex-col justify-between gap-4">
              <span className="custody-stamp text-xs font-medium text-[#0F766E]">{step.num}</span>
              <div>
                <h3 className="text-base font-medium text-[#171717]">{step.title}</h3>
                <p className="text-[13px] text-[#525252] leading-relaxed mt-1.5">
                  {step.body}
                </p>
              </div>
            </Card>
          ))}
        </div>
      </section>

      <section className="grid md:grid-cols-2 items-center gap-8 rounded-2xl border border-neutral-900/8 bg-white p-6 sm:p-8" aria-labelledby="clinic-receipt-heading">
        <div className="space-y-4 max-w-lg">
          <h2 id="clinic-receipt-heading" className="text-2xl sm:text-[28px] font-medium text-[#171717] leading-tight">
            {t('public:home.intakeHeading')}
          </h2>
          <p className="text-sm text-[#525252] leading-relaxed">
            {t('public:home.intakeDesc')}
          </p>
          <Link to="/about" className="inline-flex items-center gap-2 text-sm font-medium text-[#0F766E] hover:underline">
            {t('public:home.intakeLink')} <ArrowRight size={16} strokeWidth={1.5} />
          </Link>
        </div>
        <ClinicIntakeArtwork />
      </section>

      {/* 4. Who Is It For */}
      <section className="space-y-8">
        <div className="max-w-2xl">
          <h2 className="text-2xl sm:text-[28px] font-medium text-[#171717] tracking-[-0.01em]">
            {t('public:home.rolesHeading')}
          </h2>
          <p className="text-sm text-[#525252] mt-1.5">
            {t('public:home.rolesSub')}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="p-6 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <HeartHandshake size={18} strokeWidth={1.5} className="text-[#0F766E]" />
              <h3 className="text-lg font-medium text-[#171717]">{t('public:home.forDonors.title')}</h3>
              <p className="text-sm text-[#525252] leading-relaxed">
                {t('public:home.forDonors.desc')}
              </p>
              <ul className="space-y-2 text-[13px] text-[#525252] pt-2">
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-[#0F766E] shrink-0" />
                  <span>{t('public:home.forDonors.b1')}</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-[#0F766E] shrink-0" />
                  <span>{t('public:home.forDonors.b2')}</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-[#0F766E] shrink-0" />
                  <span>{t('public:home.forDonors.b3')}</span>
                </li>
              </ul>
            </div>
            <Link to="/register">
              <Button variant="outline" size="md" className="w-full">
                {t('public:home.forDonors.cta')}
              </Button>
            </Link>
          </Card>

          <Card className="p-6 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <ShieldCheck size={18} strokeWidth={1.5} className="text-[#0F766E]" />
              <h3 className="text-lg font-medium text-[#171717]">{t('public:home.forPharmacists.title')}</h3>
              <p className="text-sm text-[#525252] leading-relaxed">
                {t('public:home.forPharmacists.desc')}
              </p>
              <ul className="space-y-2 text-[13px] text-[#525252] pt-2">
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-[#0F766E] shrink-0" />
                  <span>{t('public:home.forPharmacists.b1')}</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-[#0F766E] shrink-0" />
                  <span>{t('public:home.forPharmacists.b2')}</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-[#0F766E] shrink-0" />
                  <span>{t('public:home.forPharmacists.b3')}</span>
                </li>
              </ul>
            </div>
            <Link to="/register">
              <Button variant="primary" size="md" className="w-full">
                {t('public:home.forPharmacists.cta')}
              </Button>
            </Link>
          </Card>

          <Card className="p-6 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <Building2 size={18} strokeWidth={1.5} className="text-[#0F766E]" />
              <h3 className="text-lg font-medium text-[#171717]">{t('public:home.forNgos.title')}</h3>
              <p className="text-sm text-[#525252] leading-relaxed">
                {t('public:home.forNgos.desc')}
              </p>
              <ul className="space-y-2 text-[13px] text-[#525252] pt-2">
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-[#0F766E] shrink-0" />
                  <span>{t('public:home.forNgos.b1')}</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-[#0F766E] shrink-0" />
                  <span>{t('public:home.forNgos.b2')}</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-[#0F766E] shrink-0" />
                  <span>{t('public:home.forNgos.b3')}</span>
                </li>
              </ul>
            </div>
            <Link to="/for-ngos">
              <Button variant="outline" size="md" className="w-full">
                {t('public:home.forNgos.cta')}
              </Button>
            </Link>
          </Card>
        </div>
      </section>

      {/* 5. Safety & Compliance */}
      <section className="space-y-8 bg-white p-6 sm:p-10 rounded-2xl border border-neutral-900/8">
        <div className="max-w-2xl">
          <h2 className="text-2xl sm:text-[28px] font-medium text-[#171717] tracking-[-0.01em]">
            {t('public:home.safetyHeading')}
          </h2>
          <p className="text-sm text-[#525252] mt-1.5">
            {t('public:home.safetySub')}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-[#FAFAFA] rounded-xl p-6 border border-neutral-900/8 space-y-4">
            <div className="flex items-center gap-2 text-[#15803D] font-medium text-sm border-b border-neutral-900/8 pb-3">
              <CheckCircle2 size={16} strokeWidth={1.5} />
              <span>{t('public:home.acceptedTitle')}</span>
            </div>
            <ul className="space-y-3 text-sm text-[#525252]">
              {(Array.isArray(acceptedRules) ? acceptedRules : []).map((rule, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <CheckCircle2 size={16} strokeWidth={1.5} className="text-success shrink-0 mt-0.5" />
                  <span>
                    <strong className="font-medium text-[#171717]">{rule.bold}</strong> {rule.rest}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-[#FAFAFA] rounded-xl p-6 border border-neutral-900/8 space-y-4">
            <div className="flex items-center gap-2 text-[#B91C1C] font-medium text-sm border-b border-neutral-900/8 pb-3">
              <XCircle size={16} strokeWidth={1.5} />
              <span>{t('public:home.prohibitedTitle')}</span>
            </div>
            <ul className="space-y-3 text-sm text-[#525252]">
              {(Array.isArray(prohibitedRules) ? prohibitedRules : []).map((rule, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <XCircle size={16} strokeWidth={1.5} className="text-[#DC2626] shrink-0 mt-0.5" />
                  <span>
                    <strong className="font-medium text-[#171717]">{rule.bold}</strong> {rule.rest}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* 6. Verified Partners */}
      <section className="space-y-8">
        <div className="max-w-2xl">
          <h2 className="text-2xl sm:text-[28px] font-medium text-[#171717] tracking-[-0.01em]">
            {t('public:home.partnersHeading')}
          </h2>
          <p className="text-sm text-[#525252] mt-1.5">
            {t('public:home.partnersSub')}
          </p>
        </div>

        {partnersLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </div>
        ) : partners.length === 0 ? (
          <EmptyState
            icon={Building2}
            title={t('public:home.partnersEmptyTitle')}
            description={t('public:home.partnersEmptyDesc')}
            actionLabel={t('public:home.partnersEmptyCta')}
            onAction={() => (window.location.href = '/register')}
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {partners.map((partner) => (
              <Card key={partner._id || partner.name} hover className="p-5">
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div>
                    <h3 className="text-base font-medium text-[#171717]">{partner.name}</h3>
                    <p className="text-xs text-text-muted flex items-center gap-1 mt-1">
                      <MapPin size={13} strokeWidth={1.5} />
                      <span>{partner.city}, {partner.state}</span>
                    </p>
                  </div>
                  <span className="text-xs px-2 py-0.5 rounded-md bg-[#F0FDF4] text-[#15803D] border border-[#16A34A]/20 capitalize shrink-0">
                    {partner.type?.replace('_', ' ')}
                  </span>
                </div>
                {partner.servicesOffered && partner.servicesOffered.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-3 border-t border-neutral-900/8">
                    {partner.servicesOffered.slice(0, 3).map((srv) => (
                      <span
                        key={srv}
                        className="px-2 py-0.5 rounded-md bg-[#F4F4F5] text-xs text-[#525252] capitalize"
                      >
                        {srv.replace('_', ' ')}
                      </span>
                    ))}
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* 7. FAQ Accordion */}
      <section className="space-y-6 max-w-3xl mx-auto">
        <div>
          <h2 className="text-2xl sm:text-[28px] font-medium text-[#171717] tracking-[-0.01em]">
            {t('public:home.faqHeading')}
          </h2>
          <p className="text-sm text-[#525252] mt-1.5">
            {t('public:home.faqSub')}
          </p>
        </div>

        <Accordion items={Array.isArray(faqItems) ? faqItems : []} />
      </section>

      {/* 8. Final CTA */}
      <section className="rounded-2xl p-8 sm:p-12 bg-[#14201E] text-white flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="max-w-xl space-y-2">
          <h2 className="text-2xl sm:text-3xl font-medium tracking-[-0.01em] text-white">
            {t('public:home.finalCtaTitle')}
          </h2>
          <p className="text-sm text-[#A3B1AE] leading-relaxed">
            {t('public:home.finalCtaDesc')}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 shrink-0">
          <Link to="/register">
            <Button variant="secondary" size="lg" className="w-full sm:w-auto bg-white text-[#171717] hover:bg-neutral-100 border-transparent">
              {t('public:home.finalCtaGetStarted')}
              <ArrowRight size={16} strokeWidth={1.5} />
            </Button>
          </Link>
          <Link to="/for-ngos">
            <Button variant="ghost" size="lg" className="w-full sm:w-auto !bg-transparent text-[#EDEDED] border border-white/25 hover:bg-white/10 hover:text-white">
              {t('public:home.finalCtaNgo')}
            </Button>
          </Link>
        </div>
      </section>
    </div>
  );
}

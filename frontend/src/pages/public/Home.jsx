import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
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
import { getPublicStats, getPublicOrganizations } from '../../api/public.api';
import useCountUp from '../../hooks/useCountUp';
import usePageMeta from '../../hooks/usePageMeta';

function AnimatedStat({ value, label }) {
  const animatedValue = useCountUp(value, 1200);
  return <StatCard title={label} value={animatedValue} />;
}

export default function Home() {
  usePageMeta({
    title: 'Turn unused medicines into clinic supply',
    description:
      'MediBridge connects verified medicine donors, licensed pharmacists, and non-profit clinics through pharmacist screening, geo-matched clinics, and QR chain of custody.',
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
      const res = await getPublicStats();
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
    stats.verifiedOrganizations === 0 &&
    stats.registeredDonors === 0 &&
    stats.verifiedPharmacists === 0 &&
    stats.citiesCovered === 0;

  const faqItems = [
    {
      question: 'What medicines are eligible for donation?',
      answer:
        'We only accept unused, sealed, and undamaged medicines with clear expiry dates printed on the original blister strip or bottle. Medicines must have at least 60 days of remaining shelf life. Opened strips, loose tablets, injections, narcotics, and refrigerated cold-chain medicines are prohibited.',
    },
    {
      question: 'How are donated medicines verified for safety?',
      answer:
        'Every medicine batch is inspected by registered, licensed pharmacists before redistribution. Pharmacists verify batch integrity, packaging seals, expiration dates, and physical condition.',
    },
    {
      question: 'How are NGOs and charitable clinics verified?',
      answer:
        'Non-profit organizations and clinics submit official registration certificates, 12A/80G tax records, signatory ID proofs, and clinic licenses. Each profile is audited and approved by compliance administrators.',
    },
    {
      question: 'Is MediBridge free for donors and NGOs?',
      answer:
        'Yes. MediBridge is non-commercial and free for both individual donors and receiving charitable clinics.',
    },
    {
      question: 'How is user and location data protected?',
      answer:
        'All data is encrypted in transit and at rest. Exact donor home addresses are never shown publicly; only neighborhood radius coordinates are used to match nearby clinics.',
    },
    {
      question: 'How is the chain of custody tracked?',
      answer:
        'Each approved medicine batch receives a signed QR passport. Both donor handover and NGO receipt are logged with cryptographic hash chaining.',
    },
  ];

  const steps = [
    {
      num: '01',
      title: 'Submit sealed medicines',
      body: 'Donors log batch numbers, expiry dates, and clear photos of unopened blister strips or bottles.',
    },
    {
      num: '02',
      title: 'Pharmacist inspection',
      body: 'Licensed pharmacists verify packaging seals, expiry margins, and manufacturer markings before approval.',
    },
    {
      num: '03',
      title: 'Geo-radius matching',
      body: 'Approved stock is matched with verified charitable clinics nearby based on active clinic requirements.',
    },
    {
      num: '04',
      title: 'QR custody handover',
      body: 'Donor and clinic representative confirm physical transfer via dual QR scan, sealing the audit record.',
    },
  ];

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-24">
      {/* 1. Hero — asymmetric split with coded Chain-of-Custody Verification Slip */}
      <section className="pt-4 sm:pt-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6 text-left">
            <h1 className="text-[38px] sm:text-[48px] lg:text-[56px] font-medium tracking-[-0.025em] text-[#171717] leading-[1.06]">
              Turn unused sealed medicines into verified clinic supply
            </h1>

            <p className="text-base sm:text-[18px] text-[#525252] max-w-[36rem] leading-[1.6]">
              MediBridge routes unopened, unexpired medicines from donors through licensed pharmacist inspection to nearby non-profit clinics with QR custody records.
            </p>

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <Link to="/register">
                <Button variant="primary" size="lg" className="w-full sm:w-auto">
                  Donate medicines
                  <ArrowRight size={16} strokeWidth={1.5} />
                </Button>
              </Link>
              <Link to="/for-ngos">
                <Button variant="outline" size="lg" className="w-full sm:w-auto">
                  Register your NGO
                </Button>
              </Link>
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-[#525252]">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={15} strokeWidth={1.5} className="text-[#0F766E]" />
                Pharmacist inspected
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={15} strokeWidth={1.5} className="text-[#0F766E]" />
                Geo-radius matched
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={15} strokeWidth={1.5} className="text-[#0F766E]" />
                SHA-256 QR custody
              </span>
            </div>
          </div>

          {/* Right Moment: Coded Chain-of-Custody Verification Slip */}
          <div className="lg:col-span-6">
            <div className="rounded-2xl bg-white border border-neutral-900/10 shadow-hover overflow-hidden">
              <div className="px-5 py-3.5 bg-[#FAFAFA] border-b border-neutral-900/8 flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#16A34A]" />
                  <span className="text-xs font-medium text-[#171717]">
                    Pharmacist Verification Slip
                  </span>
                </div>
                <span className="custody-stamp text-xs text-[#525252]">
                  MED-2026-0419
                </span>
              </div>

              <div className="p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-medium text-[#171717]">
                      Amoxicillin 500 mg capsules
                    </h2>
                    <p className="text-sm text-[#525252] mt-0.5">
                      4 sealed blister strips (40 units) · Oral solid dosage
                    </p>
                  </div>
                  <span className="custody-stamp text-xs px-2.5 py-1 rounded-md bg-[#F0FDF4] text-[#15803D] border border-[#16A34A]/20">
                    Cleared for transfer
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-[#FAFAFA] border border-neutral-900/8">
                  <div>
                    <span className="text-xs text-[#737373] block">Batch</span>
                    <span className="custody-stamp text-sm font-medium text-[#171717]">
                      B-40928
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-[#737373] block">Expiry</span>
                    <span className="custody-stamp text-sm font-medium text-[#171717]">
                      Nov 2027
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-[#737373] block">Shelf life</span>
                    <span className="custody-stamp text-sm font-medium text-[#0F766E]">
                      342 days
                    </span>
                  </div>
                </div>

                <div className="space-y-2.5 text-[13px]">
                  <div className="flex items-center justify-between py-1.5 border-b border-neutral-900/8">
                    <span className="text-[#525252]">1. Donor seal declaration</span>
                    <span className="custody-stamp text-xs text-[#171717]">Intact blister</span>
                  </div>
                  <div className="flex items-center justify-between py-1.5 border-b border-neutral-900/8">
                    <span className="text-[#525252]">2. Licensed pharmacist review</span>
                    <span className="custody-stamp text-xs text-[#0F766E]">RPh #48219 · Passed</span>
                  </div>
                  <div className="flex items-center justify-between py-1.5">
                    <span className="text-[#525252]">3. Matched dispensary</span>
                    <span className="custody-stamp text-xs text-[#171717]">Seva Clinic · 2.4 km</span>
                  </div>
                </div>

                <div className="pt-3 border-t border-neutral-900/8 flex items-center justify-between text-xs text-[#737373]">
                  <span className="custody-stamp">sha256: 9f4c...81e2</span>
                  <Link
                    to="/verify"
                    className="text-[#0F766E] font-medium hover:underline inline-flex items-center gap-1"
                  >
                    Verify a batch QR
                    <ArrowRight size={13} strokeWidth={1.5} />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Live Platform Impact */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-neutral-900/8 pb-4">
          <div>
            <h2 className="text-2xl sm:text-[28px] font-medium text-[#171717] tracking-[-0.01em]">
              Live network metrics
            </h2>
            <p className="text-sm text-[#525252] mt-1">
              Counts synced directly from verified database records
            </p>
          </div>
          <Link to="/verify" className="text-sm font-medium text-[#0F766E] hover:underline">
            Verify a medicine ID
          </Link>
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
            <p className="text-sm font-medium text-[#171717]">Unable to load live metrics</p>
            <Button variant="outline" size="sm" onClick={fetchStats}>
              <RefreshCw size={14} strokeWidth={1.5} />
              Retry
            </Button>
          </Card>
        )}

        {!statsLoading && !statsError && stats && (
          <>
            {allStatsZero ? (
              <Card className="p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-medium text-[#171717]">
                    Network registrations are open
                  </h3>
                  <p className="text-sm text-[#525252] mt-0.5">
                    Join as a donor, licensed pharmacist, or verified non-profit clinic.
                  </p>
                </div>
                <Link to="/register">
                  <Button variant="primary" size="sm">
                    Register account
                  </Button>
                </Link>
              </Card>
            ) : (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <AnimatedStat label="Verified organizations" value={stats.verifiedOrganizations} />
                <AnimatedStat label="Registered donors" value={stats.registeredDonors} />
                <AnimatedStat label="Licensed pharmacists" value={stats.verifiedPharmacists} />
                <AnimatedStat label="Cities covered" value={stats.citiesCovered} />
              </div>
            )}
          </>
        )}
      </section>

      {/* 3. How It Works */}
      <section id="how-it-works" className="space-y-8">
        <div className="max-w-2xl">
          <h2 className="text-2xl sm:text-[28px] font-medium text-[#171717] tracking-[-0.01em]">
            How MediBridge works
          </h2>
          <p className="text-sm text-[#525252] mt-1.5">
            Four gated steps ensure no unverified or compromised strip reaches a patient
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {steps.map((step) => (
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

      {/* 4. Who Is It For */}
      <section className="space-y-8">
        <div className="max-w-2xl">
          <h2 className="text-2xl sm:text-[28px] font-medium text-[#171717] tracking-[-0.01em]">
            Built for three verified roles
          </h2>
          <p className="text-sm text-[#525252] mt-1.5">
            Donors, licensed pharmacists, and charitable dispensaries operate in separated permission scopes
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="p-6 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <HeartHandshake size={18} strokeWidth={1.5} className="text-[#0F766E]" />
              <h3 className="text-lg font-medium text-[#171717]">For donors</h3>
              <p className="text-sm text-[#525252] leading-relaxed">
                Donate sealed, unexpired surplus medicines instead of discarding them.
              </p>
              <ul className="space-y-2 text-[13px] text-[#525252] pt-2">
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-[#0F766E] shrink-0" />
                  <span>Guided batch and photo upload</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-[#0F766E] shrink-0" />
                  <span>Live status through clinic receipt</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-[#0F766E] shrink-0" />
                  <span>Approximate radius privacy</span>
                </li>
              </ul>
            </div>
            <Link to="/register">
              <Button variant="outline" size="md" className="w-full">
                Join as donor
              </Button>
            </Link>
          </Card>

          <Card className="p-6 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <ShieldCheck size={18} strokeWidth={1.5} className="text-[#0F766E]" />
              <h3 className="text-lg font-medium text-[#171717]">For pharmacists</h3>
              <p className="text-sm text-[#525252] leading-relaxed">
                Screen submitted stock against batch, expiry, and packaging rules.
              </p>
              <ul className="space-y-2 text-[13px] text-[#525252] pt-2">
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-[#0F766E] shrink-0" />
                  <span>Dedicated inspection queue</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-[#0F766E] shrink-0" />
                  <span>Clarification requests for unclear labels</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-[#0F766E] shrink-0" />
                  <span>Signed audit history per decision</span>
                </li>
              </ul>
            </div>
            <Link to="/register">
              <Button variant="primary" size="md" className="w-full">
                Volunteer as pharmacist
              </Button>
            </Link>
          </Card>

          <Card className="p-6 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <Building2 size={18} strokeWidth={1.5} className="text-[#0F766E]" />
              <h3 className="text-lg font-medium text-[#171717]">For NGOs and clinics</h3>
              <p className="text-sm text-[#525252] leading-relaxed">
                Request needed formulations and claim verified donations nearby.
              </p>
              <ul className="space-y-2 text-[13px] text-[#525252] pt-2">
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-[#0F766E] shrink-0" />
                  <span>Document-verified onboarding</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-[#0F766E] shrink-0" />
                  <span>Geo-radius discovery and matching</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-[#0F766E] shrink-0" />
                  <span>QR handover confirmation</span>
                </li>
              </ul>
            </div>
            <Link to="/for-ngos">
              <Button variant="outline" size="md" className="w-full">
                NGO onboarding guide
              </Button>
            </Link>
          </Card>
        </div>
      </section>

      {/* 5. Safety & Compliance */}
      <section className="space-y-8 bg-white p-6 sm:p-10 rounded-2xl border border-neutral-900/8">
        <div className="max-w-2xl">
          <h2 className="text-2xl sm:text-[28px] font-medium text-[#171717] tracking-[-0.01em]">
            Safety & regulatory rules
          </h2>
          <p className="text-sm text-[#525252] mt-1.5">
            No batch is cleared for matching without licensed pharmacist approval
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-[#FAFAFA] rounded-xl p-6 border border-neutral-900/8 space-y-4">
            <div className="flex items-center gap-2 text-[#15803D] font-medium text-sm border-b border-neutral-900/8 pb-3">
              <CheckCircle2 size={16} strokeWidth={1.5} />
              <span>Accepted for screening</span>
            </div>
            <ul className="space-y-3 text-sm text-[#525252]">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 size={16} strokeWidth={1.5} className="text-[#16A34A] shrink-0 mt-0.5" />
                <span><strong className="font-medium text-[#171717]">Intact sealed packaging:</strong> Unopened blister strips, foil packs, and factory-sealed bottles.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 size={16} strokeWidth={1.5} className="text-[#16A34A] shrink-0 mt-0.5" />
                <span><strong className="font-medium text-[#171717]">Minimum shelf life:</strong> At least 60 days remaining from submission date.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 size={16} strokeWidth={1.5} className="text-[#16A34A] shrink-0 mt-0.5" />
                <span><strong className="font-medium text-[#171717]">Legible manufacturer markings:</strong> Clear batch number, manufacture date, and expiry date.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 size={16} strokeWidth={1.5} className="text-[#16A34A] shrink-0 mt-0.5" />
                <span><strong className="font-medium text-[#171717]">Standard formulations:</strong> Tablets, capsules, sealed syrups, and unopened topical tubes.</span>
              </li>
            </ul>
          </div>

          <div className="bg-[#FAFAFA] rounded-xl p-6 border border-neutral-900/8 space-y-4">
            <div className="flex items-center gap-2 text-[#B91C1C] font-medium text-sm border-b border-neutral-900/8 pb-3">
              <XCircle size={16} strokeWidth={1.5} />
              <span>Strictly prohibited</span>
            </div>
            <ul className="space-y-3 text-sm text-[#525252]">
              <li className="flex items-start gap-2.5">
                <XCircle size={16} strokeWidth={1.5} className="text-[#DC2626] shrink-0 mt-0.5" />
                <span><strong className="font-medium text-[#171717]">Opened or cut strips:</strong> Cut foil strips or broken protective seals.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <XCircle size={16} strokeWidth={1.5} className="text-[#DC2626] shrink-0 mt-0.5" />
                <span><strong className="font-medium text-[#171717]">Loose tablets or capsules:</strong> Unlabelled containers or repacked bags.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <XCircle size={16} strokeWidth={1.5} className="text-[#DC2626] shrink-0 mt-0.5" />
                <span><strong className="font-medium text-[#171717]">Injections and cold-chain:</strong> Vaccines, insulin, vials, and refrigerated biologicals.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <XCircle size={16} strokeWidth={1.5} className="text-[#DC2626] shrink-0 mt-0.5" />
                <span><strong className="font-medium text-[#171717]">Controlled substances:</strong> Schedule X and H1 psychotropic or narcotic drugs.</span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* 6. Verified Partners */}
      <section className="space-y-8">
        <div className="max-w-2xl">
          <h2 className="text-2xl sm:text-[28px] font-medium text-[#171717] tracking-[-0.01em]">
            Verified partner organizations
          </h2>
          <p className="text-sm text-[#525252] mt-1.5">
            Charitable clinics and non-profits approved after compliance review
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
            title="Verified partner organizations will appear here"
            description="Organizations undergoing compliance review are listed once approved."
            actionLabel="Register your organization"
            onAction={() => (window.location.href = '/register')}
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {partners.map((partner) => (
              <Card key={partner._id || partner.name} hover className="p-5">
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div>
                    <h3 className="text-base font-medium text-[#171717]">{partner.name}</h3>
                    <p className="text-xs text-[#737373] flex items-center gap-1 mt-1">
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
            Frequently asked questions
          </h2>
          <p className="text-sm text-[#525252] mt-1.5">
            Eligibility, pharmacist review, and custody rules
          </p>
        </div>

        <Accordion items={faqItems} />
      </section>

      {/* 8. Final CTA */}
      <section className="rounded-2xl p-8 sm:p-12 bg-[#14201E] text-white flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="max-w-xl space-y-2">
          <h2 className="text-2xl sm:text-3xl font-medium tracking-[-0.01em] text-white">
            Start donating or onboarding your clinic
          </h2>
          <p className="text-sm text-[#A3B1AE] leading-relaxed">
            Submit sealed medicines for pharmacist review or apply as a verified receiving dispensary.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 shrink-0">
          <Link to="/register">
            <Button variant="secondary" size="lg" className="w-full sm:w-auto bg-white text-[#171717] hover:bg-neutral-100 border-transparent">
              Get started
              <ArrowRight size={16} strokeWidth={1.5} />
            </Button>
          </Link>
          <Link to="/for-ngos">
            <Button variant="ghost" size="lg" className="w-full sm:w-auto !bg-transparent text-[#EDEDED] border border-white/25 hover:bg-white/10 hover:text-white">
              NGO onboarding
            </Button>
          </Link>
        </div>
      </section>
    </div>
  );
}

import { Link } from 'react-router-dom';
import { Building2, CheckCircle2, ShieldCheck, ArrowRight } from 'lucide-react';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import usePageMeta from '../../hooks/usePageMeta';
import { ClinicSetupArtwork } from '../../components/illustrations/EditorialArtwork';

export default function ForNgos() {
  usePageMeta({
    title: 'For NGOs & Clinics',
    description: 'Partner with MediBridge to receive pharmacist-verified surplus medicines for your community clinics.',
  });

  const steps = [
    {
      number: '01',
      title: 'Register account',
      description: 'Create an NGO account with your organization name and authorized representative.',
    },
    {
      number: '02',
      title: 'Complete profile and map pin',
      description: 'Enter clinic address, services offered, and set your pickup location on the map.',
    },
    {
      number: '03',
      title: 'Upload official documents',
      description: 'Submit registration certificates, signatory ID proof, and clinic licenses.',
    },
    {
      number: '04',
      title: 'Verification and matching',
      description: 'Compliance review completes within 24 to 48 hours, unlocking medicine discovery.',
    },
  ];

  const requiredDocs = [
    {
      title: 'Registration certificate',
      appliesTo: 'All organizations',
      description: 'Trust deed, Society registration, or Section 8 incorporation certificate.',
    },
    {
      title: 'Authorized signatory ID proof',
      appliesTo: 'All organizations',
      description: 'Government photo identification (Aadhaar, Voter ID, or Passport) of the designated contact.',
    },
    {
      title: 'Clinic or facility license',
      appliesTo: 'Charitable clinics',
      description: 'Clinical Establishments registration certificate or municipal healthcare license.',
    },
    {
      title: '12A & 80G tax exemption (optional)',
      appliesTo: 'NGOs',
      description: 'Tax exemption certificates issued by the Income Tax Department.',
    },
  ];

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-16">
      <section className="grid md:grid-cols-[1.4fr_1fr] gap-8 items-center">
        <div className="max-w-3xl space-y-4">
        <h1 className="text-[36px] sm:text-[44px] font-medium text-[#171717] leading-[1.1] tracking-[-0.02em]">
          Verified surplus medicines for charitable clinics and NGOs
        </h1>
        <p className="text-base sm:text-lg text-[#525252] leading-relaxed">
          Receive pharmacist-inspected, factory-sealed medicines matched within your local service radius at zero cost.
        </p>
        <div className="pt-2">
          <Link to="/register">
            <Button variant="primary" size="lg">
              Register your organization
              <ArrowRight size={16} strokeWidth={1.5} />
            </Button>
          </Link>
        </div>
        </div>
        <div>
          <ClinicSetupArtwork />
          <p className="text-center text-sm text-[#525252] mt-4">Your facility, documents, and local medicine network</p>
        </div>
      </section>

      <section className="space-y-6">
        <h2 className="text-2xl font-medium text-[#171717]">Why clinics use MediBridge</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="p-6 space-y-3">
            <CheckCircle2 size={18} strokeWidth={1.5} className="text-[#0F766E]" />
            <h3 className="text-base font-medium text-[#171717]">Verified stocks at zero cost</h3>
            <p className="text-sm text-[#525252] leading-relaxed">
              Every batch is inspected by licensed pharmacists before allocation. No platform fees are charged.
            </p>
          </Card>

          <Card className="p-6 space-y-3">
            <Building2 size={18} strokeWidth={1.5} className="text-[#0F766E]" />
            <h3 className="text-base font-medium text-[#171717]">Proximity-based matching</h3>
            <p className="text-sm text-[#525252] leading-relaxed">
              Geo-radius routing prioritizes donors near your dispensary to keep handovers practical.
            </p>
          </Card>

          <Card className="p-6 space-y-3">
            <ShieldCheck size={18} strokeWidth={1.5} className="text-[#0F766E]" />
            <h3 className="text-base font-medium text-[#171717]">Audit-ready custody</h3>
            <p className="text-sm text-[#525252] leading-relaxed">
              QR handovers record timestamps, batch serials, and verification hashes for clinic compliance.
            </p>
          </Card>
        </div>
      </section>

      <section className="space-y-6 bg-white p-6 sm:p-10 rounded-2xl border border-neutral-900/8">
        <div>
          <h2 className="text-2xl font-medium text-[#171717]">Onboarding process</h2>
          <p className="text-sm text-[#525252] mt-1">
            From account registration to verified clinic status
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {steps.map((st) => (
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
          <h2 className="text-2xl font-medium text-[#171717]">Required documents</h2>
          <p className="text-sm text-[#525252] mt-1">
            Prepare files in PDF, JPG, or PNG format (max 5 MB each)
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {requiredDocs.map((doc, idx) => (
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
          <h2 className="text-2xl font-medium text-white">Ready to receive verified medicines?</h2>
          <p className="text-sm text-[#A3B1AE]">
            Register your organization and submit verification documents online.
          </p>
        </div>
        <Link to="/register" className="shrink-0">
          <Button variant="secondary" size="md" className="bg-white text-[#171717] hover:bg-neutral-100 border-transparent">
            Register organization
          </Button>
        </Link>
      </section>
    </div>
  );
}

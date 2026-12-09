import { ShieldCheck, Lock, Heart } from 'lucide-react';
import Card from '../../components/ui/Card';
import usePageMeta from '../../hooks/usePageMeta';
import { CustodyRecordArtwork } from '../../components/illustrations/EditorialArtwork';

export default function About() {
  usePageMeta({
    title: 'About MediBridge',
    description: 'Learn how MediBridge prevents medicine wastage while safeguarding patient safety through pharmacist verification.',
  });

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-16">
      <section className="max-w-3xl space-y-4">
        <h1 className="text-[36px] sm:text-[44px] font-medium text-[#171717] leading-[1.1] tracking-[-0.02em]">
          Bridging unused medicines to verified clinics
        </h1>
        <p className="text-base sm:text-lg text-[#525252] leading-relaxed">
          Sealed, unexpired medicines are often discarded while community clinics face shortages. MediBridge replaces informal handoffs with licensed pharmacist screening and documented QR custody.
        </p>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="p-6 space-y-3">
          <ShieldCheck size={18} strokeWidth={1.5} className="text-[#0F766E]" />
          <h3 className="text-base font-medium text-[#171717]">Pharmacist verification</h3>
          <p className="text-sm text-[#525252] leading-relaxed">
            No medicine batch is listed or matched without review by a registered, licensed pharmacist.
          </p>
        </Card>

        <Card className="p-6 space-y-3">
          <Lock size={18} strokeWidth={1.5} className="text-[#0F766E]" />
          <h3 className="text-base font-medium text-[#171717]">Tamper-evident audits</h3>
          <p className="text-sm text-[#525252] leading-relaxed">
            Submission, verification, matching, and physical receipt are recorded in a SHA-256 hash-chained log.
          </p>
        </Card>

        <Card className="p-6 space-y-3">
          <Heart size={18} strokeWidth={1.5} className="text-[#0F766E]" />
          <h3 className="text-base font-medium text-[#171717]">Non-commercial access</h3>
          <p className="text-sm text-[#525252] leading-relaxed">
            MediBridge charges no fees to donors or verified charitable clinics.
          </p>
        </Card>
      </section>

      <section id="chain-of-custody" className="bg-white p-6 sm:p-10 rounded-2xl border border-neutral-900/8 space-y-6 scroll-mt-24">
        <h2 className="text-2xl font-medium text-[#171717]">How our chain of custody works</h2>
        <div className="grid md:grid-cols-[1fr_2fr] items-center gap-8">
          <CustodyRecordArtwork />
          <div className="space-y-4 text-sm text-[#525252] leading-relaxed">
            <p>
              Traditional medicine donation suffers from unverified packaging and opaque handling. MediBridge enforces four controlled stages:
            </p>
            <div className="p-5 rounded-xl bg-[#FAFAFA] border border-neutral-900/8 space-y-3">
              <p><strong className="font-medium text-[#171717]">1. Donor screening:</strong> Donors submit packaging photos, batch numbers, and expiry dates. Open strips and loose tablets are blocked.</p>
              <p><strong className="font-medium text-[#171717]">2. Pharmacist certification:</strong> Licensed pharmacists verify seal integrity and remaining shelf life.</p>
              <p><strong className="font-medium text-[#171717]">3. Geo-radius matching:</strong> Approved stock is matched to verified clinics within their service radius.</p>
              <p><strong className="font-medium text-[#171717]">4. Dual-party QR handover:</strong> Transfer completes when donor and receiving clinic verify matching QR tokens.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="p-5 rounded-xl bg-white border border-neutral-900/8 max-w-4xl text-xs text-[#525252] leading-relaxed">
        <strong className="font-medium text-[#171717]">Academic and regulatory note:</strong> MediBridge is an academic healthcare exchange architecture demonstrating verifiable medicine redistribution workflows. Controlled substances, unsealed units, and cold-chain items are prohibited.
      </section>
    </div>
  );
}

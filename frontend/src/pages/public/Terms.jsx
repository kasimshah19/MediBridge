export default function Terms() {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl sm:text-4xl font-medium text-[#171717] tracking-[-0.015em]">
          Terms of service
        </h1>
        <p className="text-xs text-text-muted custody-stamp">
          Updated November 2026 · Academic demonstration
        </p>
      </div>

      <div className="p-4 rounded-xl bg-white border border-neutral-900/8 text-xs text-[#525252] leading-relaxed">
        <strong className="font-medium text-[#171717]">Notice:</strong> MediBridge is a university software demonstration project and does not operate as a licensed medical wholesaler or distributor.
      </div>

      <div className="space-y-6 text-sm text-[#525252] leading-relaxed">
        <section className="space-y-2">
          <h2 className="text-lg font-medium text-[#171717]">1. Eligibility and accounts</h2>
          <p>
            Users must provide accurate information when registering as donors, licensed pharmacists, or charitable organizations. Fraudulent licenses, certificates, or contaminated medicines result in immediate account termination.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-medium text-[#171717]">2. Prohibited medicine categories</h2>
          <p>The platform blocks:</p>
          <ul className="list-disc pl-5 space-y-1 text-sm">
            <li>Opened foil strips, cut blisters, or loose tablets.</li>
            <li>Expired medicines or medicines with fewer than 60 days of shelf life.</li>
            <li>Cold-chain items (insulin, biologicals, vaccines) and liquid injectables.</li>
            <li>Controlled substances, narcotics, and Schedule X/H1 psychotropics.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-medium text-[#171717]">3. Pharmacist verification responsibility</h2>
          <p>
            Pharmacists participate voluntarily to inspect visual indicators of packaging integrity and batch information. Approval verifies sealed packaging condition, not chemical assay.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-medium text-[#171717]">4. Limitation of liability</h2>
          <p>
            As an educational prototype, MediBridge assumes no liability for medical outcomes, delivery logistics, or third-party compliance.
          </p>
        </section>
      </div>
    </div>
  );
}

export default function Privacy() {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl sm:text-4xl font-medium text-[#171717] tracking-[-0.015em]">
          Privacy policy
        </h1>
        <p className="text-xs text-[#737373] custody-stamp">
          Updated November 2026 · Academic demonstration
        </p>
      </div>

      <div className="p-4 rounded-xl bg-white border border-neutral-900/8 text-xs text-[#525252] leading-relaxed">
        <strong className="font-medium text-[#171717]">Notice:</strong> This policy outlines data handling practices for the MediBridge academic platform prototype.
      </div>

      <div className="space-y-6 text-sm text-[#525252] leading-relaxed">
        <section className="space-y-2">
          <h2 className="text-lg font-medium text-[#171717]">1. Information we collect</h2>
          <p>
            MediBridge collects basic account details (name, email address, phone number, role) and professional verification data (pharmacy license number, NGO registration certificates).
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-medium text-[#171717]">2. Location data usage</h2>
          <p>
            Location coordinates are collected solely to calculate proximity between medicine donors and verified charitable clinics. Exact residential addresses are not shown on public pages. In the donor donation flow, your pickup search text and selected coordinates are sent to Google Maps Platform (or the backup OpenStreetMap geocoder when fallback mode is active) to provide place search and address lookup; no external Google Maps response data is stored beyond the coordinates and address you confirm.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-medium text-[#171717]">3. Document storage and security</h2>
          <p>
            Verification documents uploaded by NGOs are stored in access-controlled directories and served exclusively to verified organization owners and compliance administrators.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-medium text-[#171717]">4. Cookies and session storage</h2>
          <p>
            We use httpOnly cookies (<code className="custody-stamp text-xs bg-[#F4F4F5] px-1.5 py-0.5 rounded">mb_token</code>) to manage authenticated sessions. No third-party ad tracking is used.
          </p>
        </section>
      </div>
    </div>
  );
}

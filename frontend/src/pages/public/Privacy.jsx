export default function Privacy() {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl sm:text-4xl font-medium text-[#171717] tracking-[-0.015em]">
          Privacy policy
        </h1>
        <p className="text-xs text-text-muted custody-stamp">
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
            Location coordinates are collected solely to calculate proximity between medicine donors and verified charitable clinics. Exact residential addresses are never shown to verifying pharmacists or public users, and NGO discovery views display ~1 km rounded approximate markers until a match is mutually accepted. Across interactive map views (donation pickup, NGO onboarding, nearby matching, handover details, and admin regional analytics), place-search text and coordinates are sent to the OpenStreetMap Nominatim service via our backend proxy under strict rate limiting (1 request/second, User-Agent header, and short-lived caching), and to Google Maps Platform only if an optional Google key is configured. MediBridge stores only the coordinates and the address you confirm.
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

        <section className="space-y-2">
          <h2 className="text-lg font-medium text-[#171717]">5. Camera &amp; AI vision screening (OCR)</h2>
          <p>
            When you use &ldquo;Scan from photo&rdquo; during a donation, optical character recognition runs entirely on your own device in your browser; your photo is never uploaded for reading.
          </p>
          <p>
            The photo is uploaded to MediBridge only if you choose to keep it as the medicine photo for your donation. An optional cloud extraction engine is prepared as a disabled placeholder for a future update and is currently off.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-medium text-[#171717]">6. Automated safety &amp; fraud screening hints</h2>
          <p>
            To protect medicine recipients and prevent reuse of previously rejected or stock packaging images, MediBridge computes a compact numeric perceptual image fingerprint (a 64-bit visual hash) from uploaded medicine packaging photos and evaluates transparent, activity-based heuristics (such as submission frequency, prior screening results, and quantity patterns).
          </p>
          <p>
            Risk signals never evaluate protected personal attributes and never suspend, block, or reject any account or donation automatically. Any flagged item receives normal human review by licensed pharmacists and platform administrators.
          </p>
        </section>
      </div>
    </div>
  );
}

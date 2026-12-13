# Native Speaker Review Queue (`docs/i18n/REVIEW_NEEDED.md`)

While Hindi (`hi`) and Marathi (`mr`) translations were authored carefully using MediBridge's domain glossary (`docs/i18n/GLOSSARY.md`), **native-speaker medical & legal review is required before production reliance** for all high-stakes copy listed below.

> **Important Legal & Safety Policy:**
> - Translated **Terms of Service** and **Privacy Policy** pages display a prominent notice: *"Translations are for convenience. The English version prevails."*
> - All downloadable **PDF labels, Handover Receipts, and CSV exports** remain in English due to complex-script shaping limitations in PDF rendering libraries.

## Strings Requiring Native Hindi (`hi`) & Marathi (`mr`) Review

### 1. Legal & Compliance Notices
- `public:terms.*` — Entire Terms of Service sections (liability waivers, donor attestation legal terms, NGO eligibility).
- `public:privacy.*` — Entire Privacy Policy sections (PII handling, data retention, EXIF/GPS removal disclosure, cookie policies).
- `common:legalTranslationDisclaimer` — *"Translations are for convenience. The English version prevails."*

### 2. Medical Safety & Donor Declarations
- `donor:wizard.declarations.*` — Donor legal/safety attestations (*"sealed and unused"*, *"stored properly away from heat/moisture"*, *"not a controlled narcotic/psychotropic substance"*, *"genuine manufacturer details"*).
- `donor:ocr.honestWarning` — *"Automated text recognition can misread curved strips, embossed foil, or tiny print. Verify every field yourself."*
- `donor:ocr.manualSafetyPrompt` — Prompt explaining why **Quantity** and **Packaging Condition** are never auto-filled from camera scans.

### 3. Automated Screening & Pharmacist Rejection Reasons
- `errors:SCREENING_*` & `donor:screening.*` — Automated rejection reasons (`EXPIRED`, `SHELF_LIFE_TOO_SHORT`, `PACKAGING_NOT_SEALED`, `LOOSE_TABLETS`, `INJECTION_NOT_ACCEPTED`, `COLD_CHAIN_NOT_ACCEPTED`, `CONTROLLED_SUBSTANCE`, `BAD_STORAGE`, `UNREADABLE_BATCH`, `DUPLICATE_ITEM`, `MISSING_PHOTO`).
- `pharmacist:rejectionReasons.*` — Licensed pharmacist rejection categories (`PACKAGING_COMPROMISED`, `BATCH_UNVERIFIABLE`, `EXPIRY_INVALID_OR_UNREADABLE`, `STORAGE_UNRELIABLE`, `SUSPECTED_COUNTERFEIT_OR_TAMPERED`, `POLICY_INELIGIBLE`).
- `ngo:receive.rejectionReasons.*` — Physical handover rejection codes (`packaging_damaged`, `seal_broken`, `batch_mismatch`, `expiry_imminent`, `temperature_compromised`).

### 4. Risk Advisory & Demand Forecast Disclaimers
- `pharmacist:risk.hintDisclaimer` / `admin:risk.hintDisclaimer` — *"This is an automated hint, not a finding."*
- `ngo:forecast.disclaimer` / `admin:forecast.disclaimer` — *"Statistical estimate based on MediBridge activity. It can be wrong and does not change any matching or approval."*

### 5. Auth Lockout, Verification & Transactional Emails (`backend/src/i18n/emailDictionaries.js`)
- Account suspension / termination email messages (`accountStatusChanged`).
- Password reset security advisory email (`passwordReset`).
- Organization / pharmacist verification approval & rejection emails (`orgVerified`, `orgRejected`, `userApproved`, `userRejected`).
- Expiry alert (`expiryAlert`), verification decision (`verificationDecision`), and clarification request (`verificationMoreInfo`) emails.

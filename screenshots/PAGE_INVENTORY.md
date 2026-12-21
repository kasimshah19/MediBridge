# MediBridge Website Page Inventory (`screenshots/PAGE_INVENTORY.md`)

> Derived directly from `frontend/src/routes/AppRoutes.jsx`, `frontend/src/components/layout/Sidebar.jsx`, and role page components. Every row is a real frontend route or key interactive UI state captured under `screenshots/<role>/NN-page-name.png`.

| # | Route | Role | Page Title (Intent) | What It Shows & Target States | Planned Screenshot File | Status |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `/` | `public` | Landing Home | Hero value prop, step cards, compliance summary, FAQ (EN) | `screenshots/public/01-landing.png` | OK |
| 2 | `/for-ngos` | `public` | For NGOs & Clinics | Clinic onboarding pitch, trust guarantees, requirements | `screenshots/public/02-for-ngos.png` | OK |
| 3 | `/about` | `public` | About MediBridge | Pharmacist-first architecture, safety rules, project mission | `screenshots/public/03-about.png` | OK |
| 4 | `/terms` | `public` | Terms of Service | Student-template usage terms & medicine exclusions | `screenshots/public/04-terms.png` | OK |
| 5 | `/privacy` | `public` | Privacy Policy | Privacy rules, minimal PII disclosure & consent notice | `screenshots/public/05-privacy.png` | OK |
| 6 | `/impact` | `public` | Public Platform Impact | Live verified donations/handovers/credits KPIs & methodology | `screenshots/public/06-impact.png` | OK |
| 7 | `/disposal` | `public` | Safe Medicine Disposal | Curated take-back map, Leaflet markers & disposal guide | `screenshots/public/07-disposal.png` | OK |
| 8 | `/verify` | `public` | Verify Passport Lookup | Empty medicine ID lookup prompt & format help | `screenshots/public/08-verify-lookup.png` | OK |
| 9 | `/verify/:medicineId` | `public` | Verified Medicine Passport | Signed QR passport status + SHA-256 CustodyTimeline | `screenshots/public/09-verify-passport.png` | OK |
| 10 | `/unauthorized` | `public` | Access Denied | Role-guard 403 UI card with redirect action | `screenshots/public/10-unauthorized.png` | OK |
| 11 | `*` (`/non-existent-404`) | `public` | Page Not Found (404) | Friendly 404 recovery card & home link | `screenshots/public/11-not-found.png` | OK |
| 12 | `/login` | `auth` | Sign In | Credentials form, Remember Me checkbox, language selector | `screenshots/auth/01-login.png` | OK |
| 13 | `/register` | `auth` | Create Account (Donor) | Role selector, Donor registration fields, password checks | `screenshots/auth/02-register-donor.png` | OK |
| 14 | `/register` (Pharmacist) | `auth` | Create Account (Pharmacist) | Pharmacist role selected showing license/state inputs | `screenshots/auth/03-register-pharmacist.png` | OK |
| 15 | `/forgot-password` | `auth` | Forgot Password | Recovery email input & generic confirmation workflow | `screenshots/auth/04-forgot-password.png` | OK |
| 16 | `/reset-password/:token` | `auth` | Reset Password | Password strength meter & confirmation fields | `screenshots/auth/05-reset-password.png` | OK |
| 17 | `/approval-pending` | `auth` | Approval Pending Hold | Unapproved pharmacist waiting gate + Refresh Status | `screenshots/auth/06-approval-pending.png` | OK |
| 18 | `/profile` | `shared` | Account Profile (Details) | Basic account profile details & edit form | `screenshots/auth/07-profile-details.png` | OK |
| 19 | `/profile?tab=security` | `shared` | Profile — Security | Change password card & security controls | `screenshots/auth/08-profile-security.png` | OK |
| 20 | `/profile?tab=activity` | `shared` | Profile — Activity | Personal security & login audit timeline | `screenshots/auth/09-profile-activity.png` | OK |
| 21 | `/profile?tab=notifications` | `shared` | Profile — Notifications | Web Push opt-in & daily expiry digest preferences | `screenshots/auth/10-profile-notifications.png` | OK |
| 22 | `/notifications` | `shared` | Notifications Inbox | Notification feed across donation, claim & handover updates | `screenshots/auth/11-notifications.png` | OK |
| 23 | `/donor/dashboard` | `donor` | Donor Dashboard | Donation KPIs, expiring-soon routing suggestion card & quick actions | `screenshots/donor/01-dashboard.png` | OK |
| 24 | `/donor/donate` (Step 1) | `donor` | Donate Wizard — Step 1 | Medicine entry form, category chip, local/server duplicate warnings | `screenshots/donor/02-donate-step-1.png` | OK |
| 25 | `/donor/donate` (OCR Panel) | `donor` | Donate Wizard — OCR Scan | Lazy on-device Tesseract scanner with `en`/`hi`/`mr` language selector | `screenshots/donor/03-donate-ocr-scan.png` | OK |
| 26 | `/donor/donate` (Step 2) | `donor` | Donate Wizard — Step 2 Photos | Synthetic strip photo upload + non-blocking image quality hints | `screenshots/donor/04-donate-step-2-photos.png` | OK |
| 27 | `/donor/donate` (Step 3) | `donor` | Donate Wizard — Step 3 Location | Leaflet/OSM interactive pickup map & Dhule/Dondaicha address form | `screenshots/donor/05-donate-step-3-location.png` | OK |
| 28 | `/donor/donate` (Step 4) | `donor` | Donate Wizard — Step 4 Review | Full item summary & mandatory clinical safety declarations | `screenshots/donor/06-donate-step-4-review.png` | OK |
| 29 | `/donor/donate/:id` | `donor` | Donate Wizard — Resume Draft | Loaded saved draft for continued editing | `screenshots/donor/07-donate-resume-draft.png` | OK |
| 30 | `/donor/donations` | `donor` | My Donations | Populated donor submissions across verified, screened & pending states | `screenshots/donor/08-my-donations.png` | OK |
| 31 | `/donor/donations` (Empty) | `donor` | My Donations (Empty Filter) | Authentic zero-match empty state under filtered status/query | `screenshots/donor/09-my-donations-empty.png` | OK |
| 32 | `/donor/donations/:id` | `donor` | Donation Detail & Screening | Approved item + auto-screening `SHELF_LIFE_TOO_SHORT` explanation & nearby match panel | `screenshots/donor/10-donation-detail-screening.png` | OK |
| 33 | `/donor/donations/:id` (Offer) | `donor` | Offer Medicines Drawer | Selected NGO drawer prefilled to send direct donor offer | `screenshots/donor/11-offer-medicines-drawer.png` | OK |
| 34 | `/donor/dashboard` (Help) | `donor` | Help Assistant Widget | Deterministic rule-based FAQ + own item rejection lookup | `screenshots/donor/12-help-assistant.png` | OK |
| 35 | `/donor/expiry` | `donor` | Donor Expiry Tracker | Days-left priority chips & disposal/routing prompts | `screenshots/donor/13-expiry-tracker.png` | OK |
| 36 | `/donor/nearby` | `donor` | Nearby Verified NGOs | `2dsphere` Leaflet map, distance badges & NGO responsiveness chips | `screenshots/donor/14-nearby-ngos.png` | OK |
| 37 | `/donor/matches` | `donor` | Donor Matches & Claims | Incoming NGO claim cards & donor offer responses | `screenshots/donor/15-matches.png` | OK |
| 38 | `/donor/handovers` | `donor` | Donor Handovers List | Scheduled & completed handover transfers | `screenshots/donor/16-handovers.png` | OK |
| 39 | `/donor/handovers/:id` (QR) | `donor` | Handover Detail & QR Pass | Single-use HMAC QR pass, confirmed pickup slot & schedule card | `screenshots/donor/17-handover-qr.png` | OK |
| 40 | `/donor/handovers/:id` (Done) | `donor` | Completed Handover & Rating | Verified receipt download button, 5-star rating & Report Problem trigger | `screenshots/donor/18-handover-completed-rating.png` | OK |
| 41 | `/donor/handovers/:id` (Modal) | `donor` | Report Problem Modal | Safety report dialog (`ReportProblemButton`) opened from handover | `screenshots/donor/19-report-problem-modal.png` | OK |
| 42 | `/pharmacist/dashboard` | `pharmacist` | Pharmacist Dashboard | Pending queue KPIs, backlog & SLA summary cards | `screenshots/pharmacist/01-dashboard.png` | OK |
| 43 | `/pharmacist/verification` | `pharmacist` | Verification Queue | FIFO queue with claimed & pending donations | `screenshots/pharmacist/02-verification-queue.png` | OK |
| 44 | `/pharmacist/verification/:donationId` | `pharmacist` | Verification Detail | 6-point checklist, photo preview & reject/more-info controls | `screenshots/pharmacist/03-verification-detail.png` | OK |
| 45 | `/pharmacist/verification/:donationId` (Assist) | `pharmacist` | Pharmacist Assist Panel | Compare form with photo section & `"Things to double check"` hints | `screenshots/pharmacist/04-verification-assist.png` | OK |
| 46 | `/pharmacist/history` | `pharmacist` | Verification History | Approved, rejected & `more_info_required` decision log | `screenshots/pharmacist/05-history.png` | OK |
| 47 | `/pharmacist/expiry` | `pharmacist` | Pharmacist Expiry Oversight | Expiring stock queue & shelf-life threshold review | `screenshots/pharmacist/06-expiry.png` | OK |
| 48 | `/ngo/dashboard` | `ngo` | NGO Clinic Dashboard | Clinic verification status, responsiveness, handovers & inventory stats | `screenshots/ngo/01-dashboard.png` | OK |
| 49 | `/ngo/onboarding` (Step 1) | `ngo` | NGO Onboarding — Basic Info | Secondary NGO Step 1 organization profile form | `screenshots/ngo/02-onboarding-step1.png` | OK |
| 50 | `/ngo/onboarding` (Step 2) | `ngo` | NGO Onboarding — Map Pin | Secondary NGO Step 2 Leaflet location confirmation near Dondaicha | `screenshots/ngo/03-onboarding-step2-map.png` | OK |
| 51 | `/ngo/onboarding` (Step 3) | `ngo` | NGO Onboarding — Documents | Secondary NGO Step 3 certificate & license upload panel | `screenshots/ngo/04-onboarding-step3-docs.png` | OK |
| 52 | `/ngo/onboarding` (Step 4) | `ngo` | NGO Onboarding — Review | Secondary NGO Step 4 consent & final verification submit | `screenshots/ngo/05-onboarding-step4-review.png` | BLOCKED |
| 53 | `/ngo/find` | `ngo` | Find Medicines | Geo-radius map, category & Expiring Soon filters, score badges | `screenshots/ngo/06-find-medicines.png` | OK |
| 54 | `/ngo/requirements` | `ngo` | Clinic Requirements | Published urgent & soon medicine demand cards | `screenshots/ngo/07-requirements.png` | OK |
| 55 | `/ngo/forecast` | `ngo` | Clinic Demand Forecast | Statistical demand forecast & honest minimum-data guard | `screenshots/ngo/08-forecast.png` | OK |
| 56 | `/ngo/matches` | `ngo` | NGO Matches & Claims | Claim proposals drawer/status list (`accepted`, `pending`) | `screenshots/ngo/09-matches.png` | OK |
| 57 | `/ngo/handovers` | `ngo` | NGO Handovers List | Scheduled & received transfers directory | `screenshots/ngo/10-handovers.png` | OK |
| 58 | `/ngo/handover/scan` (also `/ngo/handover-scan`) | `ngo` | Scan Handover QR | Live QR scanner / manual code intake UI | `screenshots/ngo/11-handover-scan.png` | OK |
| 59 | `/ngo/handovers/:id` | `ngo` | NGO Handover Detail | Pickup schedule card, received checklist & verified receipt link | `screenshots/ngo/12-handover-detail.png` | OK |
| 60 | `/ngo/inventory` | `ngo` | Clinic FEFO Inventory | Verified stock lots after receive & outpatient dispense ledger | `screenshots/ngo/13-inventory.png` | OK |
| 61 | `/admin/dashboard` | `admin` | Admin Overview | Platform operational summary & backlog counters | `screenshots/admin/01-dashboard.png` | OK |
| 62 | `/admin/analytics` | `admin` | Platform Analytics | Recharts trends, categories & geographic density map | `screenshots/admin/02-analytics.png` | OK |
| 63 | `/admin/forecast` | `admin` | Admin Demand Forecast | Platform demand outlook, data health card & CSV export | `screenshots/admin/03-forecast.png` | OK |
| 64 | `/admin/risk` | `admin` | Risk Monitor Queue | Flagged donations with rule-based score breakdown | `screenshots/admin/04-risk-list.png` | OK |
| 65 | `/admin/risk/:donationId` | `admin` | Risk Detail & Similar Photos | Rule signals + side-by-side duplicate photo compare slider | `screenshots/admin/05-risk-similar-photos.png` | OK |
| 66 | `/admin/anomalies` | `admin` | Anomaly Alerts Desk | 14-day z-score / MAD alert queue & acknowledgement panel | `screenshots/admin/06-anomalies.png` | OK |
| 67 | `/admin/safety` | `admin` | Safety & Ratings Moderation | Submitted abuse/safety report + bilateral rating moderation | `screenshots/admin/07-safety-reports.png` | OK |
| 68 | `/admin/reports` | `admin` | Compliance Reports | CSV/PDF export desk for platform audits | `screenshots/admin/08-reports.png` | OK |
| 69 | `/admin/users` | `admin` | User Directory | Role filters, status controls & user audit drawer | `screenshots/admin/09-users.png` | OK |
| 70 | `/admin/organizations` | `admin` | Organization Verification | Pending/verified clinic approvals & inspection documents | `screenshots/admin/10-organizations.png` | OK |
| 71 | `/admin/pharmacists` | `admin` | Pharmacist Approvals | License directory across pending, approved & rejected tabs | `screenshots/admin/11-pharmacists.png` | OK |
| 72 | `/admin/donations` | `admin` | Admin Donations Monitor | Cross-platform donations filterable by lifecycle status | `screenshots/admin/12-donations.png` | OK |
| 73 | `/admin/verification` | `admin` | Verification Oversight Log | Decision telemetry, active claims & force-release controls | `screenshots/admin/13-verification-log.png` | OK |
| 74 | `/admin/expiry` | `admin` | Admin Expiry & Routing | Expiring unmatched donations worklist & job runs | `screenshots/admin/14-expiry-unmatched.png` | OK |
| 75 | `/admin/matching` (Claims) | `admin` | Admin Matching Overview | Active/completed claims & urgent clinic requirements | `screenshots/admin/15-matching.png` | OK |
| 76 | `/admin/matching` (Map) | `admin` | Admin Matching Map | Geo cluster view of verified organizations on Leaflet | `screenshots/admin/16-matching-map.png` | OK |
| 77 | `/admin/handovers` | `admin` | Handovers & Custody Audit | Transfers oversight & full SHA-256 chain verification trigger | `screenshots/admin/17-handovers-custody.png` | OK |
| 78 | `/admin/disposal-points` (also `/admin/disposal`) | `admin` | Disposal Points Manager | Curated municipal take-back directory & add form | `screenshots/admin/18-disposal-points.png` | OK |
| 79 | `/admin/inventory` | `admin` | Admin Inventory Overview | Aggregated clinic stock totals without patient PII | `screenshots/admin/19-inventory.png` | OK |
| 80 | `/admin/names` | `admin` | Medicine Name Aliases | Canonical alias dictionary & unmapped terms queue | `screenshots/admin/20-medicine-names.png` | OK |
| 81 | `/admin/audit` | `admin` | Immutable AuditLog | Platform security & admin action ledger with CSV export | `screenshots/admin/21-audit-log.png` | OK |
| 82 | `/` (Mobile) | `mobile` | Mobile Landing | `390x844` responsive hero & mobile nav | `screenshots/mobile/01-landing.png` | OK |
| 83 | `/login` (Mobile) | `mobile` | Mobile Login | `390x844` responsive sign-in card | `screenshots/mobile/02-login.png` | OK |
| 84 | `/donor/dashboard` (Mobile) | `mobile` | Mobile Donor Dashboard | `390x844` KPI grid & drawer navigation | `screenshots/mobile/03-donor-dashboard.png` | OK |
| 85 | `/donor/donate` (Mobile) | `mobile` | Mobile Donate Wizard | `390x844` responsive Step 1 medicine form | `screenshots/mobile/04-donate-wizard.png` | OK |
| 86 | `/donor/handovers/:id` (Mobile) | `mobile` | Mobile Handover QR | `390x844` responsive QR pass & pickup schedule | `screenshots/mobile/05-handover-qr.png` | OK |
| 87 | `/pharmacist/verification/:donationId` (Mobile) | `mobile` | Mobile Verification Detail | `390x844` responsive checklist & photo inspection | `screenshots/mobile/06-verification-detail.png` | OK |
| 88 | `/ngo/handover/scan` (Mobile) | `mobile` | Mobile NGO Handover Scan | `390x844` responsive QR scanner / code input | `screenshots/mobile/07-ngo-handover-scan.png` | OK |
| 89 | `/` (Hindi `hi`) | `languages` | Landing — Hindi (`hi`) | Complete Hindi localization via Noto Sans Devanagari | `screenshots/languages/01-landing-hi.png` | OK |
| 90 | `/` (Marathi `mr`) | `languages` | Landing — Marathi (`mr`) | Complete Marathi localization via Noto Sans Devanagari | `screenshots/languages/02-landing-mr.png` | OK |
| 91 | `/disposal` (Marathi `mr`) | `languages` | Safe Disposal — Marathi (`mr`) | Localized municipal take-back guidance | `screenshots/languages/03-disposal-mr.png` | OK |
| 92 | `/donor/dashboard` (Hindi `hi`) | `languages` | Donor Dashboard — Hindi (`hi`) | Localized donor dashboard metrics & sidebar | `screenshots/languages/04-donor-dashboard-hi.png` | OK |
| 93 | `/donor/dashboard` (Marathi `mr`) | `languages` | Donor Dashboard — Marathi (`mr`) | Localized donor dashboard metrics & sidebar | `screenshots/languages/05-donor-dashboard-mr.png` | OK |

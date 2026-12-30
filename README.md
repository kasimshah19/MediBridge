<div align="center">

# 🏥 MediBridge

**Medicine Donation, Verification & Redistribution Management Platform**

[![CI](https://github.com/kasimshah19/MediBridge/actions/workflows/ci.yml/badge.svg)](https://github.com/kasimshah19/MediBridge/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Node: >=20](https://img.shields.io/badge/Node-%3E%3D20.0.0-brightgreen.svg)](https://nodejs.org/)
[![Vercel](https://img.shields.io/badge/Vercel-Deployed-black?logo=vercel)](https://medi-bridge-taupe.vercel.app)
[![Render](https://img.shields.io/badge/Render-Online-46E3B7?logo=render)](https://medibridge-5n0o.onrender.com)
[![MongoDB](https://img.shields.io/badge/MongoDB-Atlas%20Cluster-47A248?logo=mongodb)](https://www.mongodb.com/cloud/atlas)

<br />

MediBridge connects donors, pharmacists, and NGOs on a trusted platform to ensure unused, sealed medicines reach those who need them most. Every donated medicine goes through pharmacist verification, geo-based matching, and QR-coded chain of custody tracking.

</div>

---

## 🌐 Live Deployments

| Component | Platform | Live URL | Status |
| :--- | :--- | :--- | :--- |
| **Frontend App** | **Vercel** | [https://medi-bridge-taupe.vercel.app](https://medi-bridge-taupe.vercel.app) | ![Vercel](https://img.shields.io/badge/Vercel-Deployed-success?style=flat&logo=vercel) |
| **Backend API** | **Render** | [https://medibridge-5n0o.onrender.com](https://medibridge-5n0o.onrender.com) | ![Render](https://img.shields.io/badge/Render-Live-success?style=flat&logo=render) |
| **API Health Check** | **Render** | [https://medibridge-5n0o.onrender.com/api/health](https://medibridge-5n0o.onrender.com/api/health) | ![Health](https://img.shields.io/badge/Health-200%20OK-brightgreen?style=flat) |
| **Database** | **MongoDB Atlas** | `Cluster0 (Cloud)` | ![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-green?style=flat&logo=mongodb) |

---

## Screenshots

> Screenshots use a demonstration dataset on a test database; no real user data.

Browse the complete inventory and route index in [`screenshots/SCREENSHOT_INDEX.md`](screenshots/SCREENSHOT_INDEX.md) and [`screenshots/PAGE_INVENTORY.md`](screenshots/PAGE_INVENTORY.md).

### Key Highlights

<table>
  <tr>
    <td align="center" width="50%">
      <img src="screenshots/public/01-landing.png" width="420" alt="Landing page"><br>
      <sub><b>Public Landing Page</b> — Hero overview, safety gate workflow & live impact</sub>
    </td>
    <td align="center" width="50%">
      <img src="screenshots/donor/01-dashboard.png" width="420" alt="Donor dashboard"><br>
      <sub><b>Donor Dashboard</b> — Submission KPIs, quick actions & expiry suggestions</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="screenshots/donor/02-donate-step-1.png" width="420" alt="Donate wizard step 1"><br>
      <sub><b>Donate Wizard (Step 1)</b> — Normalized medicine search, category chip & OCR scan</sub>
    </td>
    <td align="center" width="50%">
      <img src="screenshots/pharmacist/04-verification-assist.png" width="420" alt="Pharmacist verification assist panel"><br>
      <sub><b>Pharmacist Verification & Assist</b> — 6-point checklist + photo-vs-form comparison</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="screenshots/ngo/06-find-medicines.png" width="420" alt="NGO find medicines map"><br>
      <sub><b>NGO Find Medicines Map</b> — Privacy-preserving Leaflet geo-search & ranking</sub>
    </td>
    <td align="center" width="50%">
      <img src="screenshots/donor/17-handover-qr.png" width="420" alt="Donor handover QR code"><br>
      <sub><b>Single-Use Handover QR</b> — HMAC pass & confirmed pickup schedule</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="screenshots/admin/02-analytics.png" width="420" alt="Admin analytics dashboard"><br>
      <sub><b>Admin Platform Analytics</b> — Real-time verification, wastage & handover metrics</sub>
    </td>
    <td align="center" width="50%">
      <img src="screenshots/mobile/03-donor-dashboard.png" width="220" alt="Mobile donor dashboard"><br>
      <sub><b>Mobile Responsive View (390×844)</b> — Drawer navigation & touch-ready layout</sub>
    </td>
  </tr>
</table>

<details>
<summary><h3>Public Pages (11 screenshots)</h3></summary>
<table>
  <tr>
    <td align="center"><img src="screenshots/public/01-landing.png" width="320" alt="Public landing page"><br><sub><code>/</code> — Landing Home</sub></td>
    <td align="center"><img src="screenshots/public/02-for-ngos.png" width="320" alt="For NGOs page"><br><sub><code>/for-ngos</code> — For NGOs & Clinics</sub></td>
    <td align="center"><img src="screenshots/public/03-about.png" width="320" alt="About MediBridge page"><br><sub><code>/about</code> — About & Compliance</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/public/04-terms.png" width="320" alt="Terms of Service page"><br><sub><code>/terms</code> — Terms of Service</sub></td>
    <td align="center"><img src="screenshots/public/05-privacy.png" width="320" alt="Privacy Policy page"><br><sub><code>/privacy</code> — Privacy Policy</sub></td>
    <td align="center"><img src="screenshots/public/06-impact.png" width="320" alt="Public platform impact page"><br><sub><code>/impact</code> — Public Live Impact</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/public/07-disposal.png" width="320" alt="Safe medicine disposal map"><br><sub><code>/disposal</code> — Safe Disposal Map</sub></td>
    <td align="center"><img src="screenshots/public/08-verify-lookup.png" width="320" alt="QR verify lookup page"><br><sub><code>/verify</code> — Passport Lookup</sub></td>
    <td align="center"><img src="screenshots/public/09-verify-passport.png" width="320" alt="Verified medicine QR passport"><br><sub><code>/verify/:medicineId</code> — SHA-256 Custody Passport</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/public/10-unauthorized.png" width="320" alt="Unauthorized 403 page"><br><sub><code>/unauthorized</code> — Access Guard</sub></td>
    <td align="center"><img src="screenshots/public/11-not-found.png" width="320" alt="404 Not Found page"><br><sub><code>*</code> — Global 404 Page</sub></td>
    <td></td>
  </tr>
</table>
</details>

<details>
<summary><h3>Authentication & Account Profile (11 screenshots)</h3></summary>
<table>
  <tr>
    <td align="center"><img src="screenshots/auth/01-login.png" width="320" alt="Login page"><br><sub><code>/login</code> — Sign In & Remember Me</sub></td>
    <td align="center"><img src="screenshots/auth/02-register-donor.png" width="320" alt="Register donor account"><br><sub><code>/register</code> — Donor Registration</sub></td>
    <td align="center"><img src="screenshots/auth/03-register-pharmacist.png" width="320" alt="Register pharmacist account"><br><sub><code>/register</code> — Pharmacist License Form</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/auth/04-forgot-password.png" width="320" alt="Forgot password page"><br><sub><code>/forgot-password</code> — Password Reset Request</sub></td>
    <td align="center"><img src="screenshots/auth/05-reset-password.png" width="320" alt="Reset password page"><br><sub><code>/reset-password/:token</code> — Set New Password</sub></td>
    <td align="center"><img src="screenshots/auth/06-approval-pending.png" width="320" alt="Approval pending gate"><br><sub><code>/approval-pending</code> — Pharmacist Hold Gate</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/auth/07-profile-details.png" width="320" alt="Profile details tab"><br><sub><code>/profile</code> — Account Details</sub></td>
    <td align="center"><img src="screenshots/auth/08-profile-security.png" width="320" alt="Profile security tab"><br><sub><code>/profile?tab=security</code> — Password & Security</sub></td>
    <td align="center"><img src="screenshots/auth/09-profile-activity.png" width="320" alt="Profile activity tab"><br><sub><code>/profile?tab=activity</code> — Activity Timeline</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/auth/10-profile-notifications.png" width="320" alt="Profile notifications settings"><br><sub><code>/profile?tab=notifications</code> — Push & Digest Settings</sub></td>
    <td align="center"><img src="screenshots/auth/11-notifications.png" width="320" alt="Notifications inbox"><br><sub><code>/notifications</code> — Notifications Feed</sub></td>
    <td></td>
  </tr>
</table>
</details>

<details>
<summary><h3>Donor Portal & Donation Wizard (19 screenshots)</h3></summary>
<table>
  <tr>
    <td align="center"><img src="screenshots/donor/01-dashboard.png" width="320" alt="Donor dashboard"><br><sub><code>/donor/dashboard</code> — Donor Home</sub></td>
    <td align="center"><img src="screenshots/donor/02-donate-step-1.png" width="320" alt="Donate step 1"><br><sub><code>/donor/donate</code> — Step 1 Medicines</sub></td>
    <td align="center"><img src="screenshots/donor/03-donate-ocr-scan.png" width="320" alt="On-device OCR scan panel"><br><sub>Step 1 — On-Device Tesseract OCR</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/donor/04-donate-step-2-photos.png" width="320" alt="Donate step 2 photos"><br><sub>Step 2 — Packaging Photo Upload</sub></td>
    <td align="center"><img src="screenshots/donor/05-donate-step-3-location.png" width="320" alt="Donate step 3 pickup location"><br><sub>Step 3 — Pickup Address & Map</sub></td>
    <td align="center"><img src="screenshots/donor/06-donate-step-4-review.png" width="320" alt="Donate step 4 review"><br><sub>Step 4 — Review & Safety Declarations</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/donor/07-donate-resume-draft.png" width="320" alt="Resume saved draft"><br><sub><code>/donor/donate/:id</code> — Resume Draft</sub></td>
    <td align="center"><img src="screenshots/donor/08-my-donations.png" width="320" alt="My donations list"><br><sub><code>/donor/donations</code> — My Donations</sub></td>
    <td align="center"><img src="screenshots/donor/09-my-donations-empty.png" width="320" alt="My donations empty search state"><br><sub><code>/donor/donations</code> — Empty Filter State</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/donor/10-donation-detail-screening.png" width="320" alt="Donation detail with screening result"><br><sub><code>/donor/donations/:id</code> — Screening Feedback</sub></td>
    <td align="center"><img src="screenshots/donor/11-offer-medicines-drawer.png" width="320" alt="Offer medicines drawer"><br><sub>Donation Detail — Offer to Nearby NGO</sub></td>
    <td align="center"><img src="screenshots/donor/12-help-assistant.png" width="320" alt="Rule-based help assistant"><br><sub>Help Widget — Deterministic FAQ Guide</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/donor/13-expiry-tracker.png" width="320" alt="Donor expiry tracker"><br><sub><code>/donor/expiry</code> — Expiry Priorities</sub></td>
    <td align="center"><img src="screenshots/donor/14-nearby-ngos.png" width="320" alt="Nearby verified NGOs"><br><sub><code>/donor/nearby</code> — Nearby Clinics Map</sub></td>
    <td align="center"><img src="screenshots/donor/15-matches.png" width="320" alt="Donor matches and claims"><br><sub><code>/donor/matches</code> — Claim Proposals</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/donor/16-handovers.png" width="320" alt="Donor handovers list"><br><sub><code>/donor/handovers</code> — Handovers List</sub></td>
    <td align="center"><img src="screenshots/donor/17-handover-qr.png" width="320" alt="Donor handover QR pass"><br><sub><code>/donor/handovers/:id</code> — Live QR Pass</sub></td>
    <td align="center"><img src="screenshots/donor/18-handover-completed-rating.png" width="320" alt="Completed handover with receipt and rating"><br><sub>Completed Handover, Receipt & Rating</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/donor/19-report-problem-modal.png" width="320" alt="Report problem modal"><br><sub>Modal — Submit Safety Report</sub></td>
    <td></td>
    <td></td>
  </tr>
</table>
</details>

<details>
<summary><h3>Pharmacist Verification Portal (6 screenshots)</h3></summary>
<table>
  <tr>
    <td align="center"><img src="screenshots/pharmacist/01-dashboard.png" width="320" alt="Pharmacist dashboard"><br><sub><code>/pharmacist/dashboard</code> — Pharmacist Home</sub></td>
    <td align="center"><img src="screenshots/pharmacist/02-verification-queue.png" width="320" alt="Verification FIFO queue"><br><sub><code>/pharmacist/verification</code> — Pending Queue</sub></td>
    <td align="center"><img src="screenshots/pharmacist/03-verification-detail.png" width="320" alt="Pharmacist verification detail"><br><sub><code>/pharmacist/verification/:id</code> — 6-Point Checklist</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/pharmacist/04-verification-assist.png" width="320" alt="Pharmacist assist panel"><br><sub>Assist Panel — Photo vs Form Check</sub></td>
    <td align="center"><img src="screenshots/pharmacist/05-history.png" width="320" alt="Pharmacist verification history"><br><sub><code>/pharmacist/history</code> — Decision Log</sub></td>
    <td align="center"><img src="screenshots/pharmacist/06-expiry.png" width="320" alt="Pharmacist expiry oversight"><br><sub><code>/pharmacist/expiry</code> — Expiry Watchlist</sub></td>
  </tr>
</table>
</details>

<details>
<summary><h3>NGO / Clinic Operations & Onboarding (13 screenshots)</h3></summary>
<table>
  <tr>
    <td align="center"><img src="screenshots/ngo/01-dashboard.png" width="320" alt="NGO dashboard"><br><sub><code>/ngo/dashboard</code> — Clinic Dashboard</sub></td>
    <td align="center"><img src="screenshots/ngo/02-onboarding-step1.png" width="320" alt="NGO onboarding step 1"><br><sub><code>/ngo/onboarding</code> — Step 1 Details</sub></td>
    <td align="center"><img src="screenshots/ngo/03-onboarding-step2-map.png" width="320" alt="NGO onboarding step 2 map"><br><sub>Onboarding — Step 2 Facility Pin</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/ngo/04-onboarding-step3-docs.png" width="320" alt="NGO onboarding step 3 documents"><br><sub>Onboarding — Step 3 Documents</sub></td>
    <td align="center"><img src="screenshots/ngo/05-onboarding-step4-review.png" width="320" alt="NGO onboarding step 4 review"><br><sub>Onboarding — Step 4 Review & Submit</sub></td>
    <td align="center"><img src="screenshots/ngo/06-find-medicines.png" width="320" alt="NGO find medicines map"><br><sub><code>/ngo/find</code> — Geo Find Medicines</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/ngo/07-requirements.png" width="320" alt="NGO requirements list"><br><sub><code>/ngo/requirements</code> — Clinic Needs</sub></td>
    <td align="center"><img src="screenshots/ngo/08-forecast.png" width="320" alt="NGO demand forecast"><br><sub><code>/ngo/forecast</code> — Demand Forecast</sub></td>
    <td align="center"><img src="screenshots/ngo/09-matches.png" width="320" alt="NGO matches and claims"><br><sub><code>/ngo/matches</code> — Matches & Claims</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/ngo/10-handovers.png" width="320" alt="NGO handovers list"><br><sub><code>/ngo/handovers</code> — NGO Handovers</sub></td>
    <td align="center"><img src="screenshots/ngo/11-handover-scan.png" width="320" alt="NGO QR handover scan"><br><sub><code>/ngo/handover/scan</code> — Scan QR Intake</sub></td>
    <td align="center"><img src="screenshots/ngo/12-handover-detail.png" width="320" alt="NGO handover detail"><br><sub><code>/ngo/handovers/:id</code> — Pickup & Receipt</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/ngo/13-inventory.png" width="320" alt="NGO FEFO inventory"><br><sub><code>/ngo/inventory</code> — Clinic FEFO Inventory</sub></td>
    <td></td>
    <td></td>
  </tr>
</table>
</details>

<details>
<summary><h3>Admin Oversight, Analytics & Governance (21 screenshots)</h3></summary>
<table>
  <tr>
    <td align="center"><img src="screenshots/admin/01-dashboard.png" width="320" alt="Admin dashboard"><br><sub><code>/admin/dashboard</code> — Command Center</sub></td>
    <td align="center"><img src="screenshots/admin/02-analytics.png" width="320" alt="Admin analytics charts"><br><sub><code>/admin/analytics</code> — Analytics & Geography</sub></td>
    <td align="center"><img src="screenshots/admin/03-forecast.png" width="320" alt="Admin demand forecast"><br><sub><code>/admin/forecast</code> — Platform Forecast</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/admin/04-risk-list.png" width="320" alt="Admin risk monitor queue"><br><sub><code>/admin/risk</code> — Rule-Based Risk Queue</sub></td>
    <td align="center"><img src="screenshots/admin/05-risk-similar-photos.png" width="320" alt="Admin similar photos comparison"><br><sub><code>/admin/risk/:id</code> — Side-by-Side Photo Compare</sub></td>
    <td align="center"><img src="screenshots/admin/06-anomalies.png" width="320" alt="Admin anomaly alerts"><br><sub><code>/admin/anomalies</code> — Statistical Alerts</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/admin/07-safety-reports.png" width="320" alt="Admin safety moderation"><br><sub><code>/admin/safety</code> — Safety & Rating Moderation</sub></td>
    <td align="center"><img src="screenshots/admin/08-reports.png" width="320" alt="Admin compliance reports"><br><sub><code>/admin/reports</code> — CSV / PDF Exports</sub></td>
    <td align="center"><img src="screenshots/admin/09-users.png" width="320" alt="Admin users directory"><br><sub><code>/admin/users</code> — Multi-Role Directory</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/admin/10-organizations.png" width="320" alt="Admin organizations verification"><br><sub><code>/admin/organizations</code> — Clinic Approvals</sub></td>
    <td align="center"><img src="screenshots/admin/11-pharmacists.png" width="320" alt="Admin pharmacist verification"><br><sub><code>/admin/pharmacists</code> — Pharmacist Licenses</sub></td>
    <td align="center"><img src="screenshots/admin/12-donations.png" width="320" alt="Admin donations monitor"><br><sub><code>/admin/donations</code> — All Donations</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/admin/13-verification-log.png" width="320" alt="Admin verification log"><br><sub><code>/admin/verification</code> — Verification Oversight</sub></td>
    <td align="center"><img src="screenshots/admin/14-expiry-unmatched.png" width="320" alt="Admin expiry worklist"><br><sub><code>/admin/expiry</code> — Expiring Unmatched Worklist</sub></td>
    <td align="center"><img src="screenshots/admin/15-matching.png" width="320" alt="Admin matching claims"><br><sub><code>/admin/matching</code> — Claims Oversight</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/admin/16-matching-map.png" width="320" alt="Admin organizations map"><br><sub><code>/admin/matching</code> — Clinic Coverage Map</sub></td>
    <td align="center"><img src="screenshots/admin/17-handovers-custody.png" width="320" alt="Admin handovers and custody audit"><br><sub><code>/admin/handovers</code> — SHA-256 Custody Audit</sub></td>
    <td align="center"><img src="screenshots/admin/18-disposal-points.png" width="320" alt="Admin disposal points manager"><br><sub><code>/admin/disposal-points</code> — Take-Back Centers</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/admin/19-inventory.png" width="320" alt="Admin inventory overview"><br><sub><code>/admin/inventory</code> — Clinic Stock Totals</sub></td>
    <td align="center"><img src="screenshots/admin/20-medicine-names.png" width="320" alt="Admin medicine names manager"><br><sub><code>/admin/names</code> — Name Aliases & Mappings</sub></td>
    <td align="center"><img src="screenshots/admin/21-audit-log.png" width="320" alt="Admin immutable audit log"><br><sub><code>/admin/audit</code> — Immutable AuditLog</sub></td>
  </tr>
</table>
</details>

<details>
<summary><h3>Mobile Responsive Views — 390×844 (7 screenshots)</h3></summary>
<table>
  <tr>
    <td align="center"><img src="screenshots/mobile/01-landing.png" width="220" alt="Mobile landing page"><br><sub><code>/</code> — Mobile Landing</sub></td>
    <td align="center"><img src="screenshots/mobile/02-login.png" width="220" alt="Mobile login screen"><br><sub><code>/login</code> — Mobile Sign In</sub></td>
    <td align="center"><img src="screenshots/mobile/03-donor-dashboard.png" width="220" alt="Mobile donor dashboard"><br><sub><code>/donor/dashboard</code> — Mobile Dashboard</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/mobile/04-donate-wizard.png" width="220" alt="Mobile donate wizard"><br><sub><code>/donor/donate</code> — Mobile Wizard</sub></td>
    <td align="center"><img src="screenshots/mobile/05-handover-qr.png" width="220" alt="Mobile handover QR"><br><sub><code>/donor/handovers/:id</code> — Mobile QR Pass</sub></td>
    <td align="center"><img src="screenshots/mobile/06-verification-detail.png" width="220" alt="Mobile pharmacist verification"><br><sub><code>/pharmacist/verification/:id</code> — Mobile Review</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/mobile/07-ngo-handover-scan.png" width="220" alt="Mobile NGO QR scan"><br><sub><code>/ngo/handover/scan</code> — Mobile QR Scan</sub></td>
    <td></td>
    <td></td>
  </tr>
</table>
</details>

<details>
<summary><h3>Multilingual Support — Hindi & Marathi (5 screenshots)</h3></summary>
<table>
  <tr>
    <td align="center"><img src="screenshots/languages/01-landing-hi.png" width="320" alt="Landing page in Hindi"><br><sub><code>/</code> — Hindi (<code>hi</code>)</sub></td>
    <td align="center"><img src="screenshots/languages/02-landing-mr.png" width="320" alt="Landing page in Marathi"><br><sub><code>/</code> — Marathi (<code>mr</code>)</sub></td>
    <td align="center"><img src="screenshots/languages/03-disposal-mr.png" width="320" alt="Safe disposal page in Marathi"><br><sub><code>/disposal</code> — Marathi (<code>mr</code>)</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/languages/04-donor-dashboard-hi.png" width="320" alt="Donor dashboard in Hindi"><br><sub><code>/donor/dashboard</code> — Hindi (<code>hi</code>)</sub></td>
    <td align="center"><img src="screenshots/languages/05-donor-dashboard-mr.png" width="320" alt="Donor dashboard in Marathi"><br><sub><code>/donor/dashboard</code> — Marathi (<code>mr</code>)</sub></td>
    <td></td>
  </tr>
</table>
</details>

---

## 🚀 Tech Stack

| Layer       | Technology                                      |
| ----------- | ----------------------------------------------- |
| **Frontend** | React 18 + Vite, Tailwind CSS v4, Framer Motion |
| **i18n & Fonts** | `i18next`, `react-i18next`, `i18next-browser-languagedetector`, self-hosted `@fontsource/noto-sans-devanagari` (`en`, `hi`, `mr`, + `en-XA` QA pseudo-locale) |
| **Backend**  | Node.js, Express.js, MongoDB (Mongoose)          |
| **Auth**     | JWT + bcrypt (cookie-based)                      |
| **Validation** | Zod (server & client)                         |
| **Maps**     | **Leaflet + OpenStreetMap** primary default (free, zero API key; Nominatim server proxy for Indian village/town/district/pincode geocoding) with optional Google Maps upgrade (`@vis.gl/react-google-maps`) |
| **QR**       | qrcode (generate) + html5-qrcode (scan)         |
| **Email**    | Nodemailer                                       |
| **Icons**    | Lucide React                                     |

---

## 📁 Project Structure

```
MediBridge/
├── backend/              # Node.js + Express API
│   ├── src/
│   │   ├── config/       # Database, env validation, constants
│   │   ├── models/       # Mongoose schemas
│   │   ├── controllers/  # Route handlers
│   │   ├── routes/       # Express routers
│   │   ├── middleware/   # Auth, validation, error handling
│   │   ├── services/     # Business logic (geocoding, QR, email)
│   │   ├── jobs/         # Scheduled tasks (cron)
│   │   ├── validators/   # Zod validation schemas
│   │   ├── utils/        # Helpers (ApiError, ApiResponse, logger)
│   │   ├── app.js        # Express app configuration
│   │   └── server.js     # Server entry point
│   ├── uploads/          # File upload storage
│   └── tests/            # Jest + Supertest tests
│
├── frontend/             # React + Vite app
│   ├── src/
│   │   ├── api/          # Axios instance and API functions
│   │   ├── assets/       # Static images and icons
│   │   ├── components/   # UI, layout, and common components
│   │   ├── context/      # React contexts (Auth, etc.)
│   │   ├── hooks/        # Custom React hooks
│   │   ├── layouts/      # Page layouts (Public, Dashboard)
│   │   ├── pages/        # Route pages by role
│   │   ├── routes/       # React Router configuration
│   │   └── utils/        # Helpers (cn, constants)
│   └── public/           # Static assets
│
├── docs/                 # Architecture, security, demo & QA docs
├── e2e/                  # Playwright end-to-end test suite
├── .gitignore
├── DEPLOY.md             # Production deployment guide
├── package.json          # Monorepo QA scripts
└── README.md
```

---

## 🛠️ Setup

### Prerequisites

- **Node.js** v20+ (LTS recommended)
- **MongoDB Atlas** account with a cluster
- **npm** v9+

### 1. Clone the repository

```bash
git clone https://github.com/kasimshah19/MediBridge.git
cd MediBridge
```

### 2. Backend setup

```bash
cd backend
npm install
```

Create a `.env` file (or copy from `.env.example`):

```bash
cp .env.example .env
```

Edit `.env` and paste your MongoDB Atlas connection string:

```env
NODE_ENV=development
PORT=5000
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/medibridge
JWT_SECRET=your_long_random_secret_string
JWT_EXPIRES_IN=7d
CLIENT_URL=http://localhost:5173
CRON_SECRET=your_cron_secret
```

Start the backend:

```bash
npm run dev
```

### 3. Frontend setup

```bash
cd frontend
npm install
```

Start the frontend:

```bash
npm run dev
```

The app will be available at [http://localhost:5173](http://localhost:5173).

---

## 📋 Environment Variables

### Backend (`backend/.env`)

| Variable       | Required | Description                             |
| -------------- | -------- | --------------------------------------- |
| `NODE_ENV`     | Yes      | `development`, `production`, or `test`  |
| `PORT`         | Yes      | API server port (default: 5000)         |
| `MONGODB_URI`  | Yes      | MongoDB Atlas connection string         |
| `JWT_SECRET`   | Yes      | Secret for signing JWT tokens (changing this value invalidates all sessions and logs everyone out) |
| `REMEMBER_ME_DAYS` | No   | Persistent login lifetime in days when "Remember me" is checked (default: `30`) |
| `SESSION_TOKEN_HOURS` | No | Standard session lifetime in hours when "Remember me" is unchecked (default: `24`) |
| `REMEMBER_RENEW_THRESHOLD_DAYS` | No | Sliding renewal window in days for `rm=true` sessions (default: `15`) |
| `JWT_EXPIRES_IN` | No    | Legacy fallback var (unused for login sessions; controlled by `REMEMBER_ME_DAYS` and `SESSION_TOKEN_HOURS`) |
| `CLIENT_URL`   | No       | Frontend URL for CORS (default: http://localhost:5173) |
| `CRON_SECRET`  | No       | Secret for scheduled job endpoints      |
| `QR_SIGNING_SECRET` | No  | HMAC secret for signing digital QR passports (min 32 chars in production) |
| `STORAGE_DRIVER` | No     | File storage backend (`local` in dev, `gridfs` in production) |
| `ADMIN_NAME`   | No       | Name for seed administrator account     |
| `ADMIN_EMAIL`  | No       | Email for seed administrator account    |
| `ADMIN_PASSWORD` | No     | Password for seed administrator account |
| `COOKIE_SECURE` | No      | Set to true in production for HTTPS     |
| `EMAIL_FROM`   | No       | Sender email address                    |
| `SMTP_HOST`    | No       | SMTP server host for emails             |
| `SMTP_PORT`    | No       | SMTP server port                        |
| `GEO_RADII_KM` | No       | Comma-separated allowed radii in km (default: `5,10,20,50,100,150,200,300,400,500`; an existing value set on Render overrides this default) |
| `DEFAULT_RADIUS_KM` | No  | Default nearby search radius in km (default: `10`) |
| `LOG_LEVEL`    | No       | Pino log level (`info`)                 |
| `OCR_GEMINI_ENABLED` | No | *(NOT USED YET, reserved for a future optional feature)* Future cloud OCR flag (`false`) |
| `GEMINI_API_KEY` | No     | *(NOT USED YET, reserved for a future optional feature)* Empty placeholder |
| `GEMINI_MODEL` | No       | *(NOT USED YET, reserved for a future optional feature)* Empty placeholder |
| `OCR_GEMINI_DAILY_LIMIT_PER_USER` | No | *(NOT USED YET, reserved for a future optional feature)* Planned cap (`10`) |
| `OCR_GEMINI_DAILY_LIMIT_GLOBAL` | No | *(NOT USED YET, reserved for a future optional feature)* Planned global cap (`200`) |
| `OCR_GEMINI_TIMEOUT_MS` | No | *(NOT USED YET, reserved for a future optional feature)* Planned timeout ms (`20000`) |
| `RISK_ENABLED` | No | Enable rule-based donation risk scoring (`true`) |
| `RISK_LEVEL_MEDIUM` / `RISK_LEVEL_HIGH` | No | Score cutoffs (0–100 scale): medium (`30`) and high (`60`) |
| `RISK_MODEL_VERSION` | No | Stored version tag attached to each assessment (`1`) |
| `RISK_LOOKBACK_DAYS` / `RISK_PHOTO_LOOKBACK_DAYS` | No | Activity lookback windows in days (`30` / `180`) |
| `RISK_PHASH_MAX_DISTANCE` | No | Maximum 64-bit dHash Hamming distance for photo similarity (`5`) |
| `RISK_*` thresholds | No | Signal tuning thresholds (`VELOCITY_24H_MED=3`, `VELOCITY_24H_HIGH=5`, `VELOCITY_7D_MED=8`, `REJECTION_MIN_ITEMS=5`, `REJECTION_RATIO_MED=0.5`, `REJECTION_RATIO_HIGH=0.75`, `RESTRICTED_MED=2`, `RESTRICTED_HIGH=4`, `CONTROLLED_WEIGHT=1.5`, `NEW_ACCT_24H_ITEMS=5`, `NEW_ACCT_24H_QTY=100`, `NEW_ACCT_7D_ITEMS=8`, `SHARED_BATCH_DONORS_MED=3`, `SHARED_BATCH_DONORS_HIGH=5`, `SHARED_BATCH_DAYS=14`, `PHARM_REJECTIONS_MED=3`, `MAX_NORMAL_QUANTITY=60`) |
| `FORECAST_ENABLED` | No | Enable/disable statistical demand forecast endpoints (`true`) |
| `FORECAST_MIN_MONTHS` / `FORECAST_MIN_NONZERO_MONTHS` | No | Minimum monthly history span (`6`) and non-zero activity months (`4`) required before computing a monthly statistical estimate |
| `FORECAST_MIN_WEEKS` / `FORECAST_MIN_NONZERO_WEEKS` | No | Minimum weekly history span (`8`) and non-zero weeks (`5`) required before computing a weekly statistical estimate |
| `FORECAST_SEASONAL_MIN_MONTHS` | No | Minimum monthly buckets before applying ratio-to-average seasonal multipliers (`24`) |
| `FORECAST_MAX_MEDICINES` / `FORECAST_CACHE_SECONDS` / `FORECAST_MIN_CITY_CONTRIBUTORS` | No | Top-medicines cap (`50`), per-scope TTL cache in seconds (`300`), and minimum distinct organizations per city before showing city totals (`3`) |
| `FEATURE_PUSH` | No | Enable/disable Web Push notifications feature (`true`; disabled returns `404` and hides UI) |
| `FEATURE_EMAIL_DIGEST` | No | Enable/disable opt-in email expiry/digest summaries (`true`) |
| `FEATURE_PICKUPS` | No | Enable/disable pickup scheduling & `.ics` calendar export (`true`) |
| `FEATURE_INVENTORY` | No | Enable/disable NGO beneficiary medicine inventory tracking (`true`) |
| `FEATURE_RATINGS` | No | Enable/disable post-handover ratings & feedback (`true`) |
| `FEATURE_ABUSE_REPORTS` | No | Enable/disable community abuse reporting & admin moderation (`true`) |
| `FEATURE_DISPOSAL` | No | Enable/disable safe expired medicine disposal directory & guidance (`true`) |
| `FEATURE_IMPACT_PUBLIC` | No | Enable/disable public live platform impact & trust counters (`true`) |
| `SMTP_USER`    | No       | SMTP username                           |
| `SMTP_PASS`    | No       | SMTP password                           |
| `EMAIL_DAILY_LIMIT` / `DIGEST_SEND_HOUR_IST` | No | Daily email digest cap (`250`) and preferred IST hour (`8`) |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | No | Self-hosted Web Push VAPID keys (`npm run push:keys`; leave blank to keep push disabled) |
| `VAPID_SUBJECT` / `PUSH_MAX_DEVICES_PER_USER` | No | VAPID mailto URI (`mailto:support@medibridge.org`) and max saved browsers per user (`5`) |
| `HANDOVER_SCAN_HOLD_MINUTES` | No | Verification hold duration after QR lookup (`10`) |
| `VERIFICATION_SLA_HOURS` | No | **(Demo config — not clinically validated)** Target active hours before donation review is marked `overdue` (`24`) |
| `VERIFICATION_DUE_SOON_HOURS` | No | **(Demo config — not clinically validated)** Hours before deadline to enter `due_soon` visibility & escalation (`4`) |
| `APPEAL_WINDOW_DAYS` | No | **(Demo config — pending expert/regulatory sign-off)** IST calendar days after rejection during which eligible items may be appealed (`14`) |
| `RATING_MIN_PUBLIC` / `RATING_WINDOW_DAYS` / `RATING_EDIT_WINDOW_HOURS` | No | Public rating reveal threshold (`3`), post-handover rating window (`14`), and edit window (`24`) |
| `ABUSE_REPORT_DAILY_LIMIT` | No | Daily safety reports allowed per user (`5`) |
| `DISPOSAL_POINT_STALE_DAYS` / `DISPOSAL_REMINDER_AFTER_DAYS` | No | Take-back verification staleness threshold (`180`) and donor disposal reminder delay (`14`) |
| `ASSIST_TIMEOUT_MS` | No | Maximum fail-safe timeout in ms for synchronous AI Assist hints (`300`) |
| `FEATURE_NAME_NORMALIZATION` / `FEATURE_DUP_WARNING` / `FEATURE_PHARMACIST_ASSIST` / `FEATURE_IMAGE_QUALITY` / `FEATURE_MATCH_RANKING` / `FEATURE_ROUTING_SUGGESTIONS` / `FEATURE_ANOMALY_ALERTS` / `FEATURE_LABEL_LANG` / `FEATURE_CATEGORIES` / `FEATURE_HELP_ASSISTANT` / `FEATURE_PHOTO_COMPARE` | No | Modular toggles for AI Assist Pack hints (`true`; when `false`, routes return `404` and hint UI stays hidden) |
| `SENTRY_DSN` / `SENTRY_ENVIRONMENT` / `SENTRY_TRACES_SAMPLE_RATE` / `SENTRY_RELEASE` / `SENTRY_TEST_ROUTE` | No | Optional Sentry free-tier backend error monitoring (disabled unless `SENTRY_DSN` is set; traces default `0`; `SENTRY_TEST_ROUTE` defaults `false`) |
| `STORAGE_PLAN_LIMIT_MB` / `STORAGE_WARN_PERCENT` / `STORAGE_CRITICAL_PERCENT` | No | Atlas M0 quota monitoring ceiling (`512` MB) and weekly grouped admin alert thresholds (`70`% warn, `85`% critical) |
| `AUDIT_LOG_RETENTION_DAYS` / `JOBRUN_RETENTION_DAYS` / `HELPSTAT_RETENTION_DAYS` | No | Configurable TTL windows (`365` / `90` / `400` days); `custodyevents` and `verifications` NEVER expire |

### Frontend (`frontend/.env`)

| Variable                     | Required | Description                                                                                             |
| ---------------------------- | -------- | ------------------------------------------------------------------------------------------------------- |
| `VITE_API_URL`               | Yes      | Backend API URL (default: http://localhost:5000/api)                                                    |
| `VITE_GOOGLE_MAPS_API_KEY`   | Optional | Optional Google Maps JS API key (requires Cloud billing; omit or leave empty to use free Leaflet + OpenStreetMap) |
| `VITE_GOOGLE_MAPS_MAP_ID`    | Optional | Optional Google Cloud light Map ID required alongside the API key for `AdvancedMarkerElement`           |
| `VITE_SENTRY_DSN` / `VITE_SENTRY_ENVIRONMENT` / `VITE_SENTRY_TRACES_SAMPLE_RATE` / `VITE_SENTRY_SAMPLE_RATE` / `VITE_SENTRY_RELEASE` | Optional | Optional lazy-loaded `@sentry/react` monitoring (disabled unless `VITE_SENTRY_DSN` is set; hidden `.map` upload requires optional `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`) |

#### Maps & Geocoding Architecture (Leaflet Primary Default)

- **Free & Permanent Default (`Leaflet + OpenStreetMap`)**: MediBridge uses Leaflet + OpenStreetMap tiles (`frontend/src/components/maps/leaflet/`) as the primary map engine across all Donor, NGO, Handover, and Admin views. When `VITE_GOOGLE_MAPS_API_KEY` or `VITE_GOOGLE_MAPS_MAP_ID` is absent/empty, every map renders Leaflet directly and silently with zero Google script loads and zero backup notices. Leaflet CSS is bundled solely inside the lazy `leaflet-maps` chunk, and OpenStreetMap attribution remains visible on every tile map.
- **Backend Nominatim Proxy (`/api/geocode/search`, `/api/geocode/reverse`)**: Place search and reverse geocoding run through the authenticated backend proxy using OpenStreetMap Nominatim (`format=jsonv2`, `addressdetails=1`, `accept-language=en`, `zoom=18` with `zoom=16` settlement fallback and bounded <=15 km missing-pincode lookup). Respects Nominatim usage policy: explicit `User-Agent` header, 1 request/second throttle, 10-minute coordinate cache (4 decimals), per-user rate limit, and debounced client queries.
- **Covered Map Surfaces**: Donor Donate Wizard Step 3 & 4, Donation Detail preview & nearby panel, Nearby Organizations (`/donor/nearby`), NGO Onboarding Step 2 & 4 & Status preview, Find Medicines (`/ngo/find`, ~1 km approximate markers), Handover Details Drawer (`"Get directions"` link + exact pin after acceptance), Admin Organizations review drawer, Admin Matching map, and Admin Analytics geographic density circles.
- **Optional Future Google Maps Upgrade**: If you later set both `VITE_GOOGLE_MAPS_API_KEY` and `VITE_GOOGLE_MAPS_MAP_ID` (requires a Google Cloud billing account), the Switch wrappers automatically upgrade map views using a single lazy `GoogleMapHost` (`libraries: ['places', 'marker', 'geometry']`, session tokens, `IntersectionObserver`). Restrict any Google key by HTTP referrers and APIs (`Maps JavaScript API`, `Places API (New)`, `Geocoding API`) with daily quotas and billing alerts. If a configured Google key fails (`gm_authFailure` or script load error), MediBridge automatically falls back to Leaflet with a non-blocking `"Showing the backup map"` notice.

#### AI Vision Screening

- **100% Free & On-Device (`Tesseract.js`):** In **Donate Medicines -> Step 1** (`"Scan from photo"`) and **Step 2** (`"Read details from this photo"` / `"Scan all photos of this medicine"`), MediBridge runs `Tesseract.js` inside a lazy browser Web Worker using self-hosted assets under `frontend/public/ocr/` (`worker.min.js`, WASM core, and `eng.traineddata.gz` copied automatically via `npm run ocr:assets`, `postinstall`, and `prebuild` — zero third-party CDNs, zero API keys, and photos never leave the device for reading). Preprocessing uses `OffscreenCanvas` (when available), EXIF orientation, contrast-stretched sharpening, Otsu binarization, foil inversion, and 90-degree rotation retry before running `parseMedicineText()`.
- **Multi-Photo Box + Strip Merge & Full-Form Review Table:** Donors can queue up to **3 sides** per medicine (e.g. box front for brand name, generic composition & manufacturer + strip back for crimped batch & expiry). `mergeParsedMedicineResults()` combines candidates sequentially, boosts confidence when photos agree, and presents an editable review table (`high` and `medium` confidence rows pre-ticked; `low` confidence rows unticked with `"Possible match, please verify"`). A conflict prompt appears only when replacing user-entered values (never untouched form defaults).
- **Fields It Can Suggest:** `name` + `strength`, `genericName` (matched from composition and spell-checked against `frontend/src/data/commonGenericNames.json` when unambiguous), `manufacturer` (`Manufactured by` preferred over `Marketed by`), `medicineType` (exact enum), `unitsPerPack`, `unit` suggestion (`strip`/`bottle`/`tube`/`vial`), `storageCondition` (`room_temperature`/`refrigerated` only), `isPrescriptionOnly` (plus Schedule X/narcotic alert), `batchNumber`, `expiryDate`, and optional `manufacturingDate`. Approved-history autocomplete on name and manufacturer (`GET /api/medicines/suggest?q=`) suggests past entries without auto-applying.
- **Fields It NEVER Auto-Fills (Safety-Critical):** `quantity` (donation strip/bottle count) and `packagingCondition` (`sealed`/`opened`/`damaged`/`loose_tablets`) cannot be read from packaging text and are **never** filled automatically — leaving them blank and focused with `"Please enter this yourself"`.
- **Accuracy Caveats & Human-in-the-Loop:** Automated OCR can misread curved blisters, embossed foil stamps, glossy glare, or tiny text. AI only **suggests** values; server-side auto-screening and pharmacist verification remain final, and unedited scan values (`fieldSources.* = 'scan_device'`) show `"Filled by scan, please verify"` to donors and `"Prefilled by scan"` to pharmacists. After the first scan caches `eng.traineddata.gz` (~2.8 MB) in IndexedDB, scanning works offline; keeping `"Also use these photos as medicine photos"` ticked attaches scanned images automatically up to the item photo cap.
- **Disabled Future Cloud Placeholder:** An engine registry abstraction (`frontend/src/utils/ocr/engines/`) and disabled env placeholders exist cleanly for future expansion, **not** implemented or active today (`GET /api/public/config` returns `ocr.geminiAvailable: false`). See [`docs/GEMINI_FUTURE.md`](docs/GEMINI_FUTURE.md) and [`docs/DEMO.md`](docs/DEMO.md).

#### Smart Fraud Detection (risk scoring)

MediBridge computes an explainable, 100% free rule-based heuristic **risk score** (`0–100`: `low < 30`, `medium 30–59`, `high >= 60`) on donation submit and donor clarification responses using MongoDB indexed queries and `sharp` 64-bit difference hashes (dHash). **Flag only, never act:** risk scoring never blocks accounts, never rejects items, never modifies statuses or auto-screening rules, and never blocks submission if scoring fails (`riskAssessment = null`).

| Signal Code | Rule & Default Threshold | Points |
| --- | --- | --- |
| `HIGH_SUBMISSION_VELOCITY` | `>= 3` submissions in 24h (+15) or `>= 5` in 24h (+25); `>= 8` in 7d (+20), non-draft/non-cancelled (`RISK_VELOCITY_24H_MED`, `RISK_VELOCITY_24H_HIGH`, `RISK_VELOCITY_7D_MED`) | +15 / +20 / +25 |
| `REPEATED_SCREENING_REJECTIONS` | `>= 5` lookback items (`RISK_REJECTION_MIN_ITEMS`) & auto-rejection ratio `>= 0.50` (+15) or `>= 0.75` (+25) (`RISK_REJECTION_RATIO_MED`, `RISK_REJECTION_RATIO_HIGH`) | +15 / +25 |
| `RESTRICTED_ITEM_ATTEMPTS` | Weighted count (`RISK_CONTROLLED_WEIGHT=1.5` controlled + injections/cold-chain) `>= 2` (+15) or `>= 4` (+30) (`RISK_RESTRICTED_MED`, `RISK_RESTRICTED_HIGH`) | +15 / +30 |
| `NEW_ACCOUNT_LARGE_DONATION` | Account `< 24h` & `>= 5` items or `>= 100` qty (+15); `< 7d` & `>= 8` items (+10) (`RISK_NEW_ACCT_24H_ITEMS`, `RISK_NEW_ACCT_24H_QTY`, `RISK_NEW_ACCT_7D_ITEMS`) | +10 / +15 |
| `DUPLICATE_PHOTO_CROSS_ACCOUNT` | Photo dHash within `<= 5` bits (`RISK_PHASH_MAX_DISTANCE`) of another donor's active upload in 180d (+30 first match, +10 for `>= 2` donations, cap 40) | +30 / +40 |
| `DUPLICATE_PHOTO_SAME_DONOR` | Photo dHash within `<= 5` bits reused across different medicine names or batches (+10) | +10 |
| `SHARED_BATCH_PATTERN` | Same name + batch + expiry month across `>= 3` (+10) or `>= 5` (+20) distinct donors in 14d (`RISK_SHARED_BATCH_DONORS_MED`, `RISK_SHARED_BATCH_DONORS_HIGH`, `RISK_SHARED_BATCH_DAYS`) | +10 / +20 |
| `PHARMACIST_COUNTERFEIT_HISTORY` | Prior counterfeit rejection (`+25`, `>= 2` items `+35`) or `>= 3` pharmacist rejections (`RISK_PHARM_REJECTIONS_MED`) in lookback (+10) | +10 / +25 / +35 |
| `UNUSUAL_QUANTITY` | Single item qty `> 60` (`RISK_MAX_NORMAL_QUANTITY`) | +10 |

- **Limitations & Privacy:** Heuristic scores are automated attention hints—not proof of wrongdoing—and can produce both false positives (e.g., community drives, shared common manufacturing lots) and false negatives. Because the system starts with small dataset sizes, thresholds are calibrated starting values intended for empirical tuning via `RISK_*` env variables rather than a frozen ML model. Personal attributes (name, city, gender, religion, IP, phone) are never evaluated; donors, NGOs, and public routes never receive risk data; pharmacists see only risk level badges and neutral hints. Admins review flags on `/admin/risk` (`Cleared`, `Concern confirmed`, `Escalated`) with a mandatory audit note (`PATCH /api/admin/risk/donations/:id/review`).

#### Demand Forecast (statistics)
- **Definitions (100% Platform Activity Only):** All time buckets use `Asia/Kolkata` (IST) via MongoDB `$dateTrunc`, zero-filled cleanly between first and last observed activity:
  - **Organization Demand (`GET /api/forecast/ngo/*`):** Sum of `quantityNeeded` from the organization's `Request` requirements per medicine (merged by case/dosage-normalized `normalizeMedicineName()`), alongside confirmed handover `receivedQuantity` receipts (`Transfer.items` where `status = 'received'`).
  - **Platform Supply vs. Demand (`GET /api/admin/forecast/*`):** Aggregates `Request.quantityNeeded` across all verified organizations against approved/reserved/transferred `Medicine.quantity` supply by normalized medicine name.
- **Statistical Methods (Pure JS Math, No External Services):**
  - **Moving Average (`MA(3)`) & Linearly Weighted Moving Average (`WMA(3)`):** Weights `[1, 2, 3]` over the latest 3 periods; for sparse/intermittent series (`> 60%` zero buckets), averages non-zero observations only.
  - **OLS Linear Trend:** Computed on 8+ periods; added (`wma + slope`) only when fit reliability `|R^2| >= 0.5`.
  - **Ratio-to-Average Seasonal Index:** Applied only once 24+ months (`FORECAST_SEASONAL_MIN_MONTHS=24`) of monthly history exist.
  - **Rolling One-Step-Ahead Backtest & Naive Gate:** Compares one-step-ahead forecasts against a naive last-period baseline (`MAE`, `MAPE`, `sMAPE`). Whenever `beatsNaive === false`, the engine falls back to simple moving average (`ma_fallback`) with a notice. Periods with 4+ backtest points include an 80% range (`estimate ± 1.28 * errorStdDev`), clamped `>= 0`.
- **Minimum-Data Rules (`insufficient_data` Safeguards):**
  | Granularity | Minimum Span | Minimum Non-Zero Buckets | Behavior Below Threshold |
  | ----------- | ------------ | ------------------------ | ------------------------ |
  | Monthly | `FORECAST_MIN_MONTHS` (`6`) | `FORECAST_MIN_NONZERO_MONTHS` (`4`) | Returns `{ status: 'insufficient_data', progress: { have, need, unit: 'months' } }`; **zero forecast values or synthetic numbers rendered** |
  | Weekly | `FORECAST_MIN_WEEKS` (`8`) | `FORECAST_MIN_NONZERO_WEEKS` (`5`) | Returns `{ status: 'insufficient_data', progress: { have, need, unit: 'weeks' } }`; **zero forecast values or synthetic numbers rendered** |
- **Advisory Only & Privacy:** Statistical estimates are read-only guidance that never modify approvals, matching, claims, or notifications. NGOs can only view their own organization (`403` for Donors/Pharmacists); city-level aggregates in `/api/admin/forecast/geo` hide cities with fewer than `FORECAST_MIN_CITY_CONTRIBUTORS` (`3`) distinct contributing organizations; zero donor PII or coordinates appear in any JSON response or CSV export (`=`, `+`, `-`, `@` cells neutralized).

#### Public Impact Dashboard (`/impact`)

- **Real, Privacy-Safe Aggregates (`GET /api/public/impact`, cached 10 minutes):** Exposes completed handovers, donor-declared medicine units transferred (`"Units as declared by donors"`), verified organizations, cities covered (only cities with `>= 3` contributing records), items safety-screened out (`auto_screening` + `pharmacist` + `receiving_org` receipt rejections without double counting), pharmacist verifications, average days from submission to handover (`null` until `>= 5` completed handovers), self-reported net dispensing units by verified organizations, self-declared safe disposals, and a zero-filled `Asia/Kolkata` (IST) monthly trend series from earliest real activity to today.
- **No Fake Claims & Open Transparency:** Shows `"We are just getting started. Be among the first to join"` with registration/verify CTAs when empty, never estimates monetary rupee values or `"lives saved"`, never publishes city/organization breakdowns below `3` records, includes a `"How we count"` methodology accordion + `"X items were stopped before reaching a patient"` safety highlight, and supports copy-link sharing and formula-injection-safe CSV export (`GET /api/public/impact.csv` + client export).

#### Authentication

MediBridge issues signed JWTs stored in the `httpOnly` `mb_token` cookie (with `path=/`, `sameSite=lax`, `secure=true` in production, and no explicit `Domain` attribute so Vercel `/api` rewrites remain first-party).

| Mode (`rememberMe`) | JWT `expiresIn` | JWT `rm` claim | `mb_token` Cookie Type | Sliding Renewal |
| --- | --- | --- | --- | --- |
| `true` (checked) | `REMEMBER_ME_DAYS` (`30d`) | `rm: true` | Persistent (`Max-Age` & `Expires` = `30` days) | Re-issued on authenticated requests when `< REMEMBER_RENEW_THRESHOLD_DAYS` (`15` days) remain |
| `false` (unchecked) | `SESSION_TOKEN_HOURS` (`24h`) | `rm: false` | Session cookie (no `Max-Age` or `Expires`) | Disabled (cleared when browser closes) |

- **Sliding Renewal**: In `protect` and `GET /api/auth/session`, active `rm: true` tokens with fewer than `REMEMBER_RENEW_THRESHOLD_DAYS` (`15`) remaining receive a fresh 30-day JWT and persistent cookie using the user's current `tokenVersion`. Unauthenticated, failed, `POST /api/auth/logout`, already-cleared responses, or non-remembered requests are never renewed.
- **Forgiving Logout & Per-Token `jti` Revocation**: `POST /api/auth/logout` does not require a valid session (always returns HTTP `200`, works cleanly with expired/invalid/missing tokens, exempt from `originCheck` for cookie-only reverse-proxied logouts) and sends `Cache-Control: no-store`. If the incoming JWT verifies cleanly, only its unique `jti` claim is stored in MongoDB collection `revokedtokens` (auto-expiring TTL index at the JWT's `exp`) so another logged-in device/session for the same user stays active while replaying the logged-out cookie returns `401`. Legacy tokens without `jti` are immediately evicted from the browser via `clearAuthCookie`, which matches the exact `getCookieBaseOptions()` attributes (`httpOnly`, `path='/'`, `sameSite='lax'`, `secure=true` in production, no `Domain`) alongside legacy `path='/api'` / `sameSite='none'` clears with `Max-Age=0` and `Expires=Thu, 01 Jan 1970`.
- **Immediate Revocation**: Suspending/blocking a user, changing password (`PATCH /api/users/me/password`), or resetting password increments `tokenVersion` and/or sets `passwordChangedAt`, immediately invalidating even 30-day remembered tokens on the very next request. Changing `JWT_SECRET` invalidates all signatures and logs everyone out immediately.
- **Session Introspection**: `GET /api/auth/me` and `GET /api/auth/session` return `{ rememberMe, sessionExpiresAt }` with `Cache-Control: no-store`. Frontend `AuthContext` preserves active state across transient cold-start timeouts or network errors, awaits `/api/auth/logout` before redirecting via `replace: true`, clears client tokens/axios default headers/notification polling, and broadcasts logout across open tabs via `BroadcastChannel` and `storage` events.

---

## 📜 Available Scripts

### Backend

| Command         | Description                     |
| --------------- | ------------------------------- |
| `npm run dev`  | Start dev server with nodemon   |
| `npm start`    | Start production server         |
| `npm test`     | Run tests with Jest             |
| `npm run seed:admin` | Seed initial administrator account |
| `npm run list:collections` | List initialized MongoDB collections |
| `npm run qa:my-donations -- <email>` | Print a donor's donations (`code, status, itemCount, createdAt`) from DB (safe diagnostic, no secrets) |
| `npm run backfill:phash` | Idempotently compute 64-bit dHash fingerprints for historical medicine photos |
| `npm run backfill:forecast` | Idempotently backfill normalized medicine keys (`nameNormalized` / normalized `medicineNameLower`) across historical requirements, medicines, and transfers |
| `npm run backfill:inventory` | Idempotently create `InventoryLot` & initial `received` `InventoryMovement` records for previously received handover items |

### Frontend

| Command         | Description                     |
| --------------- | ------------------------------- |
| `npm run dev`  | Start Vite dev server           |
| `npm run build` | Build for production           |
| `npm run preview` | Preview production build     |
| `npm run lint` | Run ESLint + `local-i18n/no-hardcoded-jsx-text` rule |
| `npm run i18n:check` | Verify `hi`, `mr`, `en-XA` key/placeholder parity & all 46 backend `ERROR_CODES` |
| `npm run i18n:pseudo` | Regenerate `src/locales/en-XA/*.json` pseudo-locale bundles |
| `npm run pwa:icons` | Generate 192px, 512px, maskable, monochrome, and Apple Touch icons from `public/favicon.svg` via `sharp` |
| `npm run ocr:assets` | Copy self-hosted Tesseract worker, WASM core & `eng.traineddata.gz` into `frontend/public/ocr/` |

### Multi-Language Support (`en`, `hi`, `mr`)

- **Supported Locales:** English (`en`), Hindi (`hi` — हिन्दी), and Marathi (`mr` — मराठी), plus a synthetic QA pseudo-locale (`en-XA`) for layout expansion checks.
- **Lazy Namespaces & Fonts:** 10 namespaces (`common`, `auth`, `donor`, `pharmacist`, `ngo`, `admin`, `public`, `errors`, `notifications`, `emails-preview`) load on demand per route. Self-hosted `@fontsource/noto-sans-devanagari` (400/500/600/700) provides crisp Devanagari glyphs with increased line-height (`>= 1.42`).
- **Persistence & Detection Order:** `user.preferredLanguage` > `localStorage` (`mb_lang`) > browser language > `en`. Signed-in switches sync via `PATCH /api/users/me` (`preferredLanguage`).
- **Compliance & Exports:** Official verification PDF receipts and compliance CSV exports remain in English (complex-script Devanagari shaping in lightweight PDF libraries such as PDFKit is unreliable); non-English UI views show a clear notice on export/receipt actions, and legal pages (`Terms`, `Privacy`) state that the English version prevails. See [`docs/i18n/GLOSSARY.md`](docs/i18n/GLOSSARY.md) and [`docs/i18n/REVIEW_NEEDED.md`](docs/i18n/REVIEW_NEEDED.md).

### Installable PWA (Part 2)

- **Manifest & Icons:** Configured with `vite-plugin-pwa` (`injectManifest` strategy, custom [`frontend/src/sw.js`](frontend/src/sw.js), `registerType: 'prompt'`), `theme_color: #0D9488`, `background_color: #F0FDFA`, generated PNG icons (`192`, `512`, `maskable`, `monochrome`, Apple touch icon), and app shortcuts (`/donor/donate`, `/ngo/handover/scan`, `/verify`).
- **Privacy-First Caching & Offline Guards:** Precaches the app shell and hashed static assets and runtime-caches `/ocr/*` and fonts (`CacheFirst` with expiration). Never caches `/api/*`, authenticated uploads/receipts/labels, map tiles, or `Set-Cookie`/`Authorization` responses. Offline write actions are disabled cleanly (no offline write queuing); logout clears runtime caches.
- **Update & Install UX:** [UpdatePromptBanner.jsx](frontend/src/components/pwa/UpdatePromptBanner.jsx) prompts reload on waiting SW updates or API `appVersion` (`GET /api/public/config`) mismatch; [InstallPrompt.jsx](frontend/src/components/pwa/InstallPrompt.jsx) handles Chrome/Edge `beforeinstallprompt` (30-day dismissal memory) and iOS Safari instructions after the user's first completed action (hidden in standalone mode and on handover scan routes).

### Web Push Alerts & Daily Email Digest (Part 3)

- **Free VAPID Web Push (`web-push`):** Self-hosted VAPID notifications without paid push services (`npm --prefix backend run push:keys` generates keys). If `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` are omitted, `features.push` resolves to `false` and push controls stay hidden cleanly. Lock-screen payloads use localized generic copy (`en`/`hi`/`mr`) with zero medicine/org names or PII, honor 22:00–07:00 IST quiet hours (urgent `safety` / `handover_qr_scanned` bypass), retry failed deliveries up to 3 attempts via `Delivery` outbox + `/api/internal/jobs/hourly`, prune 404/410 subscriptions, and remove the current browser device on logout.
- **Actionable Daily Email Digest & Unsubscribe:** Opt-in daily summary at ~08:00 IST (skipped when zero actionable items exist, idempotent once per IST calendar day via `User.lastDigestDate`, capped by `EMAIL_DAILY_LIMIT=250` via `DailyEmailQuota`, and triggered by `/api/internal/jobs/daily-digest` or internal `node-cron`) with HMAC-signed one-click unsubscribe (`GET /api/public/digest/unsubscribe?token=...`).

### Pickup Scheduling & Reminders (Part 4)

- **Time Negotiation Without Replacing QR Proof:** Every scheduled transfer automatically receives a `PKP-YYYY-000001` record (`pickups` collection). Either party proposes 1–3 non-overlapping 30–180 minute slots (`07:00–21:00 IST`, >= 2h lead time, <= 14 days and before `HANDOVER_AUTO_CANCEL_DAYS` — confirmed pickup dates **never** extend the 14-day handover auto-cancel deadline); the counterparty confirms atomically (max 3 rounds, max 2 reschedules).
- **Reminders, ICS & No-Show Handling:** `/api/internal/jobs/hourly` sends generic 24h and 2h reminders once each and prompts `"Did the handover happen?"` 2h after slot end. Confirmed pickups export privacy-safe `.ics` events (`MediBridge handover TRF-...` + app link only, zero address/phone). No-shows require slot completion + min 10-char note, track 60-day counters (admins flagged once at >= 3 without automatic suspension), and allow counterparty dispute.

### NGO Inventory & Anonymized Dispensing Log (Part 5)

- **Automatic Handover-to-Stock Ledger (`inventorylots` + append-only `inventorymovements`):** Confirming item receipt during physical handover (`receiveTransferItems`) idempotently creates an `InventoryLot` (unique `(organizationId, medicineCode)`, `qtyReceived` = actual received count) and its initial `received` movement. Historical transfers can be backfilled safely via `npm --prefix backend run backfill:inventory`.
- **Anonymized Dispensing, Write-Offs & 48h Reversals:** Dispensing requires `practitionerConfirmed: true`, unexpired stock (`expiryDate >= startOfDayIST`), valid timestamps (`receivedAt <= dispensedAt <= now`), atomic `findOneAndUpdate` balance decrements (never negative), and PII-free operational notes (`utils/piiFilter.js` blocks emails, phone numbers, URLs, and 12-digit ID numbers). Corrections occur exclusively via append-only `reversal` entries within 48 hours (`InventoryMovement` blocks all updates and deletes at the Mongoose schema level).
- **Custody Extension, Hourly Alerts & Reports:** `DISPENSED` and `WRITTEN_OFF` extend the medicine SHA-256 `CustodyEvent` hash chain with numeric `{ quantity, remaining }` metadata while remaining hidden on public `/verify/:medicineId` responses. `/api/internal/jobs/hourly` dispatches grouped per-NGO alerts (`<=30d`, `<=7d`, expired) once per threshold without ever auto-modifying quantities; `/api/inventory/report` streams formula-safe CSV and English PDF ledgers; `/admin/inventory` surfaces per-organization aggregates without beneficiary data.

### Ratings, Feedback & Safety Reports (Part 6)

- **Handover Ratings & Privacy Thresholds (`Rating`):** After a transfer reaches `completed` or `partially_completed` (with `>= 1` received item), each party may submit one rating within `RATING_WINDOW_DAYS=14` (`1–5` stars, predefined positive/negative tags, optional 300-char comment editable within `RATING_EDIT_WINDOW_HOURS=24`). Donor -> organization ratings update `Organization.ratingSummary` atomically, yet public averages and anonymized comments stay hidden until `RATING_MIN_PUBLIC=3` visible ratings exist (`"Not enough ratings yet"`). **NGO -> donor ratings are visible only to admins** and never alter donor risk scores, matching, or approval eligibility.
- **PII & Basic Profanity Filtering (`piiFilter.js`, `moderationWords.js`):** Rating comments block emails, URLs, Latin/Devanagari phone-like digit sequences (`०-९`), Aadhaar-like 12-digit numbers, and a basic configurable multilingual profanity list (`checkProfanity: true`); safety reports permit MediBridge reference codes (`DON-`/`MED-`/`CLM-`/`TRF-`/`PKP-`/`ABR-`) while blocking contact/ID leaks.
- **Abuse & Safety Reporting (`AbuseReport`, `ABR-YYYY-XXXXXX`, `/admin/safety`):** Users can click **Report a problem** across NGO cards, claims, donations, verifications, pickup schedules, handover pages, and organization feedback items. Every modal prominently states `"If anyone is in immediate danger, call 112."`, enforces target visibility (`404` on inaccessible targets, `403` on reporting admins), `ABUSE_REPORT_DAILY_LIMIT=5` per day, and single-open-report dedup (`409`). Urgent categories (`unsafe_or_fake_medicine`, `harassment`) trigger one grouped admin alert; admin triage in `/admin/safety` logs internal notes and generic reporter resolution notices without automatic suspensions or status changes.

### Safe Disposal & Take-Back Flow (Part 7)

- **Admin-Curated Take-Back Directory (`DisposalPoint`, `/disposal`, `/admin/disposal-points`):** Stores zero seeded or invented entries — collections start empty (`"No disposal points are listed yet in this area. Please ask your local pharmacist or hospital about medicine take-back."`). Admins curate points via the existing Leaflet/Google map picker with explicit `lastVerifiedAt` dates and automated 180-day re-verification reminders (`DISPOSAL_POINT_STALE_DAYS=180`). Public geo search (`GET /api/public/disposal-points`) places `$geoNear` first, validates `GEO_RADII_KM`, caps results at `50`, hides inactive points, strips internal admin notes, and lets logged-in users report incorrect entries (`targetType: 'disposalpoint'`).
- **Non-Prescriptive Multi-Language Guidance (`DisposalGuidanceCard`, `docs/REVIEW_NEEDED_DISPOSAL.md`):** Displays conservative localized guidance (`en`/`hi`/`mr`) headed `"General guidance only. Follow your local authorities' rules."` without inventing statutory citations, paired with `docs/REVIEW_NEEDED_DISPOSAL.md` for clinical review before public rollout.
- **Self-Declared Disposal Records (`DisposalRecord`, `DSP-YYYY-XXXXXX`):** Strictly append-only ledger blocking all schema updates/deletes (`SECURITY_VIOLATION`). Donors declare disposal for `rejected` (including auto-screened or donor-cancelled) and `expired` items directly on `DonationDetail` (setting status -> `disposed` atomically with `CUSTODY_EVENT_TYPES.DISPOSED` `{ method }` metadata; `409` on approved/reserved/transferred items). NGO inventory write-offs (Part 5) can create/link a matching self-declared record, Admin reviews anonymized summaries on `/admin/disposal`, and `hourly.service.js` dispatches one gentle `DISPOSAL_REMINDER` after `14` undisposed days with zero penalty.

### Public Impact Dashboard (Part 8)

- **Real, Privacy-Safe Public Aggregates (`/impact`, `GET /api/public/impact`):** Publishes verified completed handovers, donor-declared transferred units, verified organizations, cities covered (`>= 3` contributors only), items safety-screened out (`auto_screening` + `pharmacist` + `receiving_org` without double counting), pharmacist verifications, average submit-to-handover days (`null` until `>= 5` completed handovers), self-reported clinic dispensing (net of reversals), self-declared disposals, and zero-filled `IST` monthly trends cached for 10 minutes with formula-safe CSV export.

### Scheduled Workflows, Free-Tier Limits & Operational Caveats

- **Three Scheduled GitHub Workflows (`.github/workflows/`):**
  - `expiry-check.yml` (`18:35 UTC` / `00:05 IST`) -> `POST /api/internal/jobs/expiry`
  - `hourly-jobs.yml` (`7 * * * *`) -> `POST /api/internal/jobs/hourly` (push retries, pickup 24h/2h reminders & post-slot prompts, NGO inventory expiry alerts, disposal reminders)
  - `daily-digest.yml` (`30 2 * * *` / `08:00 IST`) -> `POST /api/internal/jobs/daily-digest`
  - All workflows share `BACKEND_URL` and `CRON_SECRET` GitHub repository secrets.
- **Free-Tier Limits & Caveats:**
  - **iOS Web Push:** Requires iOS 16.4+ and installing MediBridge to the **Home Screen** (`standalone` mode); regular Safari browser tabs cannot subscribe to push notifications.
  - **Free SMTP Limits:** Free SMTP relays (e.g., Gmail App Password) enforce strict daily recipient caps; `EMAIL_DAILY_LIMIT=250` protects quota via `DailyEmailQuota` and transactional emails remain enabled.
  - **GitHub Cron Delay & 60-Day Pause:** GitHub Actions scheduled crons can slip by 5–20+ minutes under load and pause automatically after 60 days without repo commits unless manually re-enabled.
  - **Render Free Cold Starts:** Services sleep after ~15 minutes idle (`ServerWakingBanner` auto-retries), while `runStartupCatchupIfRequired()` and `runHourlyStartupCatchupIfRequired()` catch up missed expiry and hourly pickup reminder windows non-blockingly at boot.
  - **PDFs & CSVs English-Only:** Downloadable PDF labels, handover receipts, and admin audit CSVs remain canonical English (`PDFKit` cannot reliably shape complex Devanagari conjuncts/matras), with a clear localized notice shown in Hindi and Marathi UI views.

---

## 🗺️ Development Roadmap

| Phase | Name                              | Status        |
| ----- | --------------------------------- | ------------- |
| 0     | ✅ Setup & Foundation             | **Complete**  |
| 1     | ✅ Auth & Roles                   | **Complete**  |
| 2     | ✅ Landing Page & Org Onboarding  | **Complete**  |
| 3     | ✅ Donation Submission & Screening | **Complete**  |
| 4     | ✅ Expiry Tracker & Scheduled Jobs | **Complete**  |
| 5     | ✅ Pharmacist Verification           | **Complete**  |
| 6     | ✅ Geo Matching & Requests           | **Complete**  |
| 7     | ✅ QR & Chain of Custody             | **Complete**  |
| 8     | ✅ Admin Analytics, Security & Deploy | **Complete** |

---

## 📡 API Endpoints (Phases 1, 2, 3 & 4)

### Expiry Tracker (`/api/expiry` — Protected; Scope-Aware)
- `GET /summary` — Real computed counts for user scope (`normal`, `medium`, `high`, `critical`, `expiredTotal`, `expiringIn7Days`, `totalTracked`)
- `GET /items` — Paginated list of medicines with computed fields (`daysLeft`, `isExpired`, `priority`, `expiryLabel`, `donationCode`)
- `GET /timeline` — 12-month projected monthly expiry counts grouped by priority

### Internal & Admin Scheduled Jobs
- `POST /api/internal/jobs/expiry` — Protected webhook for GitHub Actions / external cron (requires `x-cron-secret` header, supports `dryRun` and dev `asOf`)
- `GET /api/admin/jobs/expiry` — Admin job run history (last 10 executions, next scheduled run, cron status)
- `POST /api/admin/jobs/expiry/run` — Admin manual trigger for dry run or real execution

### Auth (`/api/auth`)
- `POST /register` — Register donor, pharmacist, or NGO account
- `POST /login` — Authenticate and receive JWT cookie & bearer token
- `POST /logout` — Invalidate session and clear cookie
- `GET /me` — Current authenticated user profile
- `PATCH /me` — Update user profile details
- `POST /forgot-password` — Initiate password reset token
- `POST /reset-password/:token` — Reset password with token

### Donations (`/api/donations` — Role: `donor` unless specified)
- `POST /` — Create a draft donation with items (max 5 active drafts per donor)
- `GET /my` — Paginated list of my donations with status counts and search
- `GET /my/summary` — Real counts for donor dashboard (total, underVerification, approved, rejected, cancelled)
- `GET /:id` — Full details with items & photo metadata (Owner donor, Admin, or Approved Pharmacist)
- `PATCH /:id` — Edit draft details and items (draft only, 409 otherwise)
- `DELETE /:id` — Permanently delete draft and photo files from disk
- `POST /:id/items/:itemId/photos` — Multipart photo upload (max 4 per item, 5MB, JPG/PNG/WebP, magic bytes checked)
- `DELETE /:id/items/:itemId/photos/:photoId` — Delete photo file from storage
- `GET /:donationId/items/:itemId/photos/:photoId/file` — Authenticated stream (`nosniff`, Owner, Admin, or Approved Pharmacist)
- `POST /:id/submit` — Submit draft for automated screening, assign sequential `DON-YYYY-000001` & `MED-YYYY-000001` IDs
- `POST /:id/cancel` — Cancel donation before approval with mandatory reason

### Organizations (`/api/organizations` — Role: `ngo`)
- `POST /` — Create organization draft (single organization per NGO user)
- `GET /me` — Fetch own organization details with documents metadata and review history
- `PATCH /me` — Edit draft or rejected organization details
- `POST /me/documents` — Upload verification document (validated magic bytes, max 5MB, JPG/PNG/PDF)
- `DELETE /me/documents/:docId` — Delete uploaded document
- `GET /:orgId/documents/:docId/file` — Authenticated streaming for owner NGO or Admin (`nosniff`)
- `POST /me/submit` — Submit organization for administrative review

### Admin (`/api/admin` — Role: `admin`)
- `GET /overview` — Real dashboard metrics (pending/verified orgs, pending/approved pharmacists, waiting donations, donors, users)
- `GET /donations` & `GET /donations/:id` — Read-only, PII-redacted oversight list & detail drawer payload of all donations (items, statusHistory, custody timeline; no donor phone, email, address line1/pincode, or coordinates)
- `GET /organizations` — Paginated organization list with live status counts & search
- `GET /organizations/:id` — Full organization details with documents and review history
- `PATCH /organizations/:id/review` — Verify or reject organization (min 10 char note on reject)
- `GET /users` — Paginated user verification queue (pharmacists)
- `PATCH /users/:id/review` — Approve or reject pharmacist applicant

---

## 🔒 Who Sees a Donation and When

Every donation follows strict role- and state-based visibility rules with privacy redaction enforced on the server:

| Donation Status | Donor (Owner) | Other Donors | Pending Pharmacist | Approved Pharmacist | Unverified NGO | Verified NGO (Within Radius) | Verified NGO (Outside / Unmatched) | Admin |
|---|---|---|---|---|---|---|---|---|
| `draft` | Yes (full details, editable) | No (404) | No (403/404) | No (404) | No (403) | No | No | List count / oversight only |
| `screening_rejected` | Yes (full details) | No (404) | No (403/404) | No (404) | No (403) | No | No | Yes (redacted: no phone/email/street/coords) |
| `under_verification` | Yes (full details) | No (404) | No (403) | Yes (queue + review; no phone/street/coords) | No (403) | No | No | Yes (redacted) |
| `more_info_required` | Yes (full details + clarify) | No (404) | No (403) | Yes (`Needs info` tab; no phone/street/coords) | No (403) | No | No | Yes (redacted) |
| `approved` | Yes (full details + nearby NGOs) | No (404) | No (403) | Optional read (no phone/street/coords) | No (403) | Yes (`Find Medicines`, ~1 km approximate location, city & score only) | Excluded by `$geoNear` radius | Yes (redacted) |
| `matched` / `handed_over` / `completed` | Yes (full details + matched NGO handover) | No (404) | No (403) | Audit read only (no phone/street/coords) | No (403) | Only **the matched NGO** sees claims/transfers & accepted handover pin; others excluded | No (excluded / 403) | Yes (redacted on `/admin/donations`) |

**Strict Privacy Rules:**
- **Pharmacists** never receive donor phone numbers, email addresses, street address lines, pincodes, or map coordinates.
- **Unmatched NGOs** browsing `/api/ngo/available` see only rounded (~1 km) approximate coordinates and city for `approved`, unreserved items within radius.
- **Matched NGOs** unlock pickup address/pin & transfer details strictly after mutual claim acceptance (`ACCEPTED`).
- **Administrators** on `/admin/donations` inspect donation codes, donor first name + city, items, status history, and custody events without exposing donor phone, email, exact address, or coordinates.

### Notifications (`/api/notifications` — All authenticated users)
- `GET /` — Fetch recent notifications and unread count
- `PATCH /:id/read` — Mark notification as read
- `PATCH /read-all` — Mark all notifications as read

### Web Push & Notification Preferences (`/api/push` & `/api/users/me/notification-preferences`)
- `GET /api/users/me/notification-preferences` & `PATCH /api/users/me/notification-preferences` — Manage push opt-in/categories, quiet hours, and daily email digest settings (`transactionalEmail` stays locked on)
- `POST /api/push/subscribe` & `DELETE /api/push/subscribe` — Register or remove the current browser `PushSubscription` (`PUSH_MAX_DEVICES_PER_USER=5`, oldest evicted)
- `GET /api/push/devices` & `DELETE /api/push/devices/:id` — List registered browser devices (`currentDevice` flag) and revoke any device

### Pickup Scheduling (`/api/pickups` & `/api/admin/pickups` — Protected)
- `GET /my?status=&page=` — Paginated pickups for the donor or NGO (`upcoming`, `all`, or status filter)
- `GET /:transferId` & `GET /:transferId/calendar.ics` — Read pickup schedule and download privacy-safe `.ics` calendar invite (`confirmed` only)
- `POST /:transferId/propose`, `POST /:transferId/confirm`, `POST /:transferId/decline`, `POST /:transferId/reschedule`, `POST /:transferId/no-show` — Slot proposals, atomic single-winner confirmation, rescheduling, and post-slot no-show reporting
- `GET /api/admin/pickups?status=&noShow=true` — Read-only admin oversight with 60-day donor/organization no-show counters

### Public (`/api/public` — Open access)
- `GET /stats` — Real platform statistics (verified orgs, registered donors, verified pharmacists, cities)
- `GET /organizations` — Directory of verified organizations with sanitized public fields
- `GET /config` — Platform policy configuration (`minShelfLifeDays`, `maxItems`, `maxPhotos`, `vapidPublicKey`, `features`)
- `GET /digest/unsubscribe?token=` — One-click HMAC-signed daily digest unsubscribe endpoint

---

## ⏱️ Expiry Tracker & Scheduled Job Architecture

MediBridge implements a multi-path, fault-tolerant automated medicine shelf-life tracking system:

```
┌─────────────────────────────────────────────────────────────┐
│                 Three Trigger Mechanisms                    │
├──────────────────────────┬──────────────────────────────────┤
│ 1. Internal node-cron    │ Daily at 00:10 IST in server.js  │
│ 2. GitHub Actions Webhook│ Daily at 00:05 IST via curl retry│
│ 3. Startup Catch-Up      │ Automatically runs on boot if no │
│                          │ run succeeded in past 24 hours   │
└──────────────────────────┴──────────────────────────────────┘
                            │
                            ▼
              ┌───────────────────────────┐
              │ 10-Minute Concurrency Lock│
              │  (JobRun active check)    │
              └─────────────┬─────────────┘
                            │
                            ▼
              ┌───────────────────────────┐
              │  MongoDB Cursor Batching  │
              │ (500 items, bulkWrite,    │
              │   100% idempotent updates)│
              └─────────────┬─────────────┘
                            │
       ┌────────────────────┼────────────────────┐
       ▼                    ▼                    ▼
[Priority Recalculation] [Auto-Expiration]   [Grouped Alerts]
Normal: >180 days        Marked 'expired'    1 alert per donor
Medium: 91-180 days      Donation consequence:  per threshold
High:   31-90 days       auto-rejected if all (90d, 30d, 7d,
Critical: 0-30 days      items expired       expired)
```

### GitHub Actions Secrets Configuration

When deploying or configuring GitHub Actions, add these repository secrets (**Settings** > **Secrets and variables** > **Actions**):
- `BACKEND_URL`: The production API base URL without trailing slash and without `/api` (e.g. `https://api.medibridge.org`).
- `CRON_SECRET`: Secure string matching `CRON_SECRET` in backend `.env` (minimum 24 characters in production).

### Developer Expiry Override & Time Travel

Because submitted medicines must pass the minimum shelf-life screening threshold (default 90 days), developer utilities allow overriding dates for test verification:
```bash
# Override a medicine's expiration to test priority shifts:
npm run dev:set-expiry -- <medicineId> <daysLeft>
npm run dev:set-expiry -- MED-2026-000001 20   # Critical (20 days left)
npm run dev:set-expiry -- MED-2026-000001 -1   # Expired yesterday
```
In non-production environments with `ALLOW_DEV_TIME_TRAVEL=true`, endpoints accept `asOf` dates to simulate historical or future expiry runs without modifying system clocks.

---

## 🛡️ Automated Medicine Screening Rules

Every submitted medicine item undergoes strict automated screening before pharmacist inspection:

| Rule Code | Trigger Condition | Outcome |
| --------- | ----------------- | ------- |
| `EXPIRED` | Expiration date is in the past (using month-end Asia/Kolkata) | Item Rejected |
| `SHELF_LIFE_TOO_SHORT` | Remaining shelf life is below `MIN_REMAINING_SHELF_LIFE_DAYS` (default: 90 days) | Item Rejected |
| `PACKAGING_NOT_SEALED` | Reported packaging condition is `opened` or `damaged` | Item Rejected |
| `LOOSE_TABLETS` | Packaging is `loose_tablets` or cut strips | Item Rejected |
| `INJECTION_NOT_ACCEPTED` | Dosage form is `injection` or unit is `vial` | Item Rejected |
| `COLD_CHAIN_NOT_ACCEPTED` | Storage is `refrigerated` or matches cold-chain keywords (e.g. insulin, vaccines) | Item Rejected |
| `CONTROLLED_SUBSTANCE` | Matches Schedule X / narcotic keywords (e.g. tramadol, morphine, alprazolam) | Item Rejected |
| `BAD_STORAGE` | Storage reported as `exposed_heat_or_moisture` | Item Rejected |
| `UNREADABLE_BATCH` | Batch number missing or shorter than 3 characters | Item Rejected |
| `DUPLICATE_ITEM` | Same donor already submitted identical brand, batch number, and expiration date | Item Rejected |
| `MISSING_PHOTO` | Fewer than 1 photograph attached to the item at submit time | Item Rejected |

---

## 💾 Storage Architecture Note

Local disk storage is used in early phases wrapped strictly through `src/services/storage.service.js`:
- Organization verification documents: `uploads/org-docs/<orgId>/`
- Medicine packaging photos: `uploads/medicine-photos/<donationId>/<itemId>/`

Uploaded files are **never** served through static Express paths. All requests route through authenticated streaming endpoints with strict role-based access checks and `X-Content-Type-Options: nosniff`. In Phase 8, this wrapper gained a production `STORAGE_DRIVER=gridfs` (MongoDB GridFS) driver alongside local disk storage without touching any controller code.

---

## ⚖️ Compliance & WHO Policy Note

- **WHO Guidelines Context**: The World Health Organization (WHO) Guidelines for Medicine Donations recommend that donated pharmaceuticals have a remaining shelf life of at least one year upon arrival. MediBridge enforces an institutional threshold via `MIN_REMAINING_SHELF_LIFE_DAYS` (default 90 days in local testing) to allow flexible configuration based on community emergency clinic requirements.
- **Verification Guarantee**: No medicine can be distributed without licensed pharmacist physical inspection and verification.
- **Educational Prototype**: MediBridge is an educational and academic software exchange platform; redistributed medicines are received exclusively by registered charitable clinics and licensed NGOs.

---

## 🔬 Pharmacist Verification Workflow (Phase 5)

Phase 5 introduces a comprehensive, multi-round verification engine ensuring that every medicine is inspected and verified by a licensed, admin-approved pharmacist before becoming eligible for NGO matching.

### 1. Verification Flow Architecture

```
[Donor Submits Donation]
         │
         ▼
[Automated Screening Engine]
    ├── All Items Fail ──► Status: screening_rejected
    └── ≥1 Item Passes ──► Status: under_verification
                                 │
                                 ▼
                     [Verification Queue]
              (Filtered by priority, wait time)
                                 │
                                 ▼
                    [Pharmacist Claims Donation]
                   (Atomic claim, 60-min TTL lock)
                                 │
                                 ▼
                [6-Point Physical Safety Checklist]
         1. Expiry date matches and exceeds threshold
         2. Batch number legible and matches
         3. Factory tamper-evident seal unbroken
         4. Blister / packaging free of tears or punctures
         5. Physical condition acceptable (no discoloration)
         6. Clear packaging & label photos provided
                                 │
         ┌───────────────────────┼────────────────────────┐
         ▼                       ▼                        ▼
    [APPROVE]               [REJECT]              [REQUEST MORE INFO]
All 6 checklist items    Requires structured     Requires question +
must be confirmed        reason code + note       type tags (round++)
         │                       │                        │
         ▼                       ▼                        ▼
Status derivation runs   Audit trail logged       Status: more_info_required
(approved / partial)                             (Donor notified to reply)
                                                          │
                                                          ▼
                                                 [Donor Clarification]
                                                 Message + photos uploaded
                                                          │
                                                          ▼
                                                 [Item Returns to Queue]
                                                  Round increments +1
```

### 2. Pure Donation Status Derivation Matrix

Donation status is deterministically derived from its constituent medicine item statuses:

| Medicine Items Condition | Derived Donation Status | Description |
| ------------------------ | ----------------------- | ----------- |
| ≥1 item `pending` | `under_verification` | Items still awaiting pharmacist decision |
| Else ≥1 item `more_info_required` | `more_info_required` | Waiting for donor clarification or additional photos |
| Else ≥1 item `approved` (unreserved) | `approved` | At least 1 approved item remains available for matching |
| Else ≥1 item `reserved` (0 approved) | `matched` | All eligible items reserved under accepted claim(s) |
| Else (all `rejected` / `expired` / `cancelled`) | `rejected` | All items failed verification or expired |

---

## 🗺️ Phase 6: Geospatial Matching & Claims System

### 1. Matching Workflow

```
[Donation Approved]
        │
        ├───────────────────────────────────────────┐
        ▼                                           ▼
[Donor Browses Nearby NGOs]                [NGO Finds Available Meds]
GET /api/donations/:id/nearby-orgs          GET /api/ngo/available
(Radius: 5 / 10 / 20 km)                    (Approximate location ~1.1km)
        │                                           │
        ▼                                           ▼
[Donor Offers Medicines]                   [NGO Claims Medicines]
POST /api/claims (initiator: donor)         POST /api/claims (initiator: ngo)
        │                                           │
        └─────────────────────┬─────────────────────┘
                              ▼
                       [Claim Pending]
                    (TTL: 72 hours window)
                              │
             ┌────────────────┼────────────────┐
             ▼                ▼                ▼
         [DECLINE]        [WITHDRAW]        [EXPIRE]
      Reason required   Initiator only    Auto-expired
      (24h cooldown)                      by expiry job
             │
             ▼
         [ACCEPT]
   (Counterparty only)
             │
             ├─ Atomic reservation of items: status -> "reserved"
             ├─ Competing pending claims automatically -> "superseded"
             ├─ Donation derived status updates -> "matched"
             ├─ Linked NGO requirement fulfilledQuantity updated
             └─ Handover contact details unlocked with audit trail
             │
             ▼
      [CLAIM ACCEPTED]
      (Mutual contact unlocked)
             │
             ├─ [Handover Details]: Revealed to Donor & NGO
             └─ [Cancel Match]: Reverts items & donation to "approved"
```

### 2. Match Scoring Algorithm (0–100 Score)

Match ranking uses a multi-factor scoring formula:

$$\text{Score} = \text{Name Match (50)} + \text{Urgency (20)} + \text{Proximity (15)} + \text{Shelf Life (15)}$$

- **Medicine Name Match (Max 50 pts)**:
  - Exact normalized name or genericName match: **50 pts**
  - Token overlap $\ge 50\%$: **30 pts**
  - No match / General browse: **0 pts**
- **Requirement Urgency (Max 20 pts)**:
  - Urgent requirement: **20 pts**
  - Soon requirement: **12 pts**
  - Routine requirement: **5 pts**
- **Geographic Proximity (Max 15 pts)**:
  - Linear decay: $\text{round}(15 \times (1 - \frac{\text{distance}}{\text{maxRadius}}))$
- **Remaining Shelf Life (Max 15 pts)**:
  - $> 180$ days left: **15 pts**
  - $91 - 180$ days left: **10 pts**
  - $31 - 90$ days left: **5 pts**

### 3. Privacy & Anti-Surveillance Matrix

| Stage | What Donor Sees | What NGO Sees | Public / Others |
| ----- | --------------- | ------------- | --------------- |
| **Search / Browse** | NGO Name, Type, City, Distance, Open Requirements Count | Approximate Location (~1.1 km grid), City, Medicine Details, Batch, Expiry, Distance, Match Score | Redacted (Institution city & verified pins only) |
| **Pending Claim** | NGO Name, Type, City, Services, Requested Items, Message | Donation Code, Approximate Area, Requested Items, Message | 403 Forbidden |
| **Accepted Match** | NGO Contact Person, Phone, Email, Full Street Address, Operating Hours | Donor Full Name, Phone, Full Pickup Address Line 1, Pincode, Preferred Timings | 403 Forbidden |
| **Audit Requirement** | Logged under `CLAIM_CONTACT_REVEALED` without raw phone numbers | Logged under `CLAIM_CONTACT_REVEALED` without raw phone numbers | Immutable audit trail |

### 4. Phase 6 Endpoints

#### Geospatial & Discovery
- `GET /api/geo/organizations/nearby?lat=&lng=&radiusKm=&type=&search=` — Find verified organizations within radius (Donor/Admin)
- `GET /api/donations/:id/nearby-organizations?radiusKm=&sort=` — Nearby organizations matching donation items (Donor Owner/Admin)

#### NGO Requirements
- `POST /api/requirements` — Post a new medicine requirement (Verified NGO)
- `GET /api/requirements/my?status=&search=&page=&limit=` — List organization's requirements (Verified NGO)
- `GET /api/requirements/:id` — Get single requirement details
- `PATCH /api/requirements/:id` — Update quantityNeeded, urgency, description, neededBy
- `POST /api/requirements/:id/close` — Close open requirement
- `GET /api/ngo/summary` — NGO dashboard statistics (Open reqs, offers, pending, matches)
- `GET /api/ngo/available?radiusKm=&search=&type=&priority=&matchOnly=&sort=&page=&limit=` — Find nearby available inventory

#### Claims Management
- `POST /api/claims` — Create claim request or donation offer
- `GET /api/claims/my?tab=incoming|outgoing|accepted|closed&page=&limit=` — Tabbed claims list
- `GET /api/claims/:id` — View claim summary and public party info
- `GET /api/claims/:id/handover-details` — View mutual contact details (Accepted claims only)
- `POST /api/claims/:id/accept` — Accept pending claim (Atomically reserves items)
- `POST /api/claims/:id/decline` — Decline pending claim (Enforces 24h cooldown)
- `POST /api/claims/:id/withdraw` — Withdraw pending claim (Initiator only)
- `POST /api/claims/:id/cancel` — Cancel accepted match (Reverts items to approved)

#### Admin Operations
- `GET /api/admin/matching/summary` — Overview of matching activities and queues
- `GET /api/admin/claims?status=&search=&from=&to=&page=` — Master claims registry
- `POST /api/admin/claims/:id/cancel` — Force-cancel claim with audit log
- `GET /api/admin/requirements?status=&urgency=&search=&page=` — Requirements directory
- `GET /api/admin/organizations/map` — Geo-coordinates of all verified organizations

### 5. CLI Verification & Dev Tools

```bash
# 1. Inspect 2dsphere indexes and confirm $geoNear execution plan
npm run geo:check

# 2. Run full 12-step end-to-end integration walkthrough
npm run verify:phase6

# 3. Development location simulator (Development environment only)
npm run dev:set-location -- org <email-or-id> <lat> <lng>
npm run dev:set-location -- donation <donationCode> <lat> <lng>

# 4. Run entire test suite (11 suites, 133 tests)
npm test
```

---

### 3. Verification Claim TTL & Concurrency Guard

To prevent two pharmacists from simultaneously reviewing the same donation or collisions:
- **Atomic Locking**: Pharmacist claims set `review.claimedBy`, `review.claimedAt`, and `review.claimExpiresAt` (`VERIFICATION_CLAIM_TTL_MINUTES=60`).
- **Lazy Expiry & Takeover**: If a claim expires without being released, another pharmacist can take over the claim cleanly.
- **Admin Override**: Admins can force-release stuck claims at any time with full audit logging.
- **Optimistic Concurrency**: Decisions require matching the item's `version` counter via `findOneAndUpdate`, preventing double-submits.

### 4. Privacy & Data Boundaries

- **Pharmacist View**: Verifying pharmacists receive only the donor's first name, city, state, and pincode. Contact phone numbers, email addresses, pickup address line 1, and GPS coordinates are **strictly stripped** from review payloads.
- **Donor View**: Donors see the verified status, round number, 6-point checklist count, pharmacist first name, and pharmacy name. Pharmacist email addresses and phone numbers are **never exposed**.
- **Immutable Audit Trail**: All verification decisions are recorded in an append-only `Verification` collection with round counters. Records cannot be updated or deleted.

---

## 🔐 Phase 7: QR & Cryptographic Chain of Custody

### 1. Chain of Custody Architecture & Hash Formula

Every state change across a medicine's lifecycle is written to an append-only, immutable `CustodyEvent` ledger. Each event is cryptographically linked to the previous event for that medicine:

$$\text{Event Hash} = \text{SHA-256}(\text{prevHash} \mathbin{\Vert} \text{"|"} \mathbin{\Vert} \text{canonicalJSON}(\text{payload}))$$

- **Deterministic Payload Serialization**: `canonicalJSON` recursively sorts all object keys alphabetically, serializes Date objects to ISO 8601 UTC strings, and trims strings to ensure identical hash calculation across runtimes and platforms.
- **Genesis Block**: The initial event for every medicine has `prevHash = "GENESIS"` and `seq = 1`.
- **Database Immutability**: `CustodyEventSchema` enforces strict Mongoose pre-hooks (`pre('save')`, `pre('updateOne')`, `pre('deleteOne')`, `pre('findOneAndUpdate')`, etc.) that throw a runtime error on any update, deletion, or replacement operation.
- **Privacy Enforcement**: Donor phone numbers, email addresses, pharmacist contact numbers, and precise street addresses are strictly stripped from all custody event payloads and public trace APIs.

### 2. Digital QR Passports & Verification URLs

When a medicine passes pharmacist verification, a cryptographically signed digital passport is issued:
- **HMAC-SHA256 Signature**: Medicine IDs are signed using `QR_SIGNING_SECRET`:
  $$\text{Signature} = \text{HMAC-SHA-256}(\text{medicineId}, \text{secret})[:32]$$
- **Public Verification Endpoint**: `GET /api/public/verify/:medicineId?token=:token` returns real-time authenticity, approval status, verifying pharmacist credentials, and sanitized custody event timeline.

### 3. Dynamic Handover Passes & Physical Receipt

For physical transfer between Donor and NGO, handovers follow **3 live-synchronized stages** driven by a single-use token state machine (`none | active | scanned | used | expired | cancelled`):
1. **Stage 1 — Active Pass (`active`)**: Donor opens `/donor/handovers/:id` and explicitly clicks **`Generate handover QR`** (never auto-generated on page load, reload, or polling). `POST /api/transfers/:id/handover-token` issues a brand-new CSPRNG 10-character unambiguous pass (`XXXXX-XXXXX`, stored strictly as a SHA-256 hash) and a fresh `qrUrl` (`${CLIENT_URL}/ngo/handover/scan?code=...&token=...`) valid for `HANDOVER_TOKEN_TTL_MINUTES` (`15` min), resets failed lookup `attempts` to `0`, and immediately invalidates any prior active or scanned token. `HandoverPassPanel` persists the donor's active QR in tab `sessionStorage` so a page refresh preserves the live QR without re-issuing or invalidating it, renders the `"New code generated at HH:MM IST"` timestamp + countdown synced with `serverTime`, and polls `GET /api/transfers/:id` every `2s` (paused when `document.hidden`).
2. **Stage 2 — Scanned & Verification Hold (`scanned`)**: When the NGO scans the QR URL/camera frame or submits the manual code via `POST /api/transfers/handover/lookup` (tolerant of lowercase, spaces, or missing hyphen), the backend atomically locks `active -> scanned` for `HANDOVER_SCAN_HOLD_MINUTES` (`10` min), emits a `HANDOVER_QR_SCANNED` custody/audit event and donor notification, stays idempotent across repeat/parallel lookups from the same scanner without extending `scanExpiresAt`, clears URL `?code=&token=` params via `history.replaceState`, and persists Step 2 across NGO browser refreshes. The donor panel stops its countdown, hides the QR, and displays `"QR scanned by <organization name>. Verifying your medicines, please wait..."` while the NGO completes the 4-point checklist. The NGO may also release the hold via `POST /api/transfers/handover/release` (`scanned -> cancelled`).
3. **Stage 3 — Verified Receipt or Recovery (`used` / `expired` / `cancelled`)**: Submitting `POST /api/transfers/:id/receive` (requiring prior lookup within `scanExpiresAt`, returning `409` on duplicate submission) marks the token `used`, writes `HANDOVER_RECEIVED`/`HANDOVER_REJECTED_AT_RECEIPT`, and flips the donor screen to the completion summary with per-item outcomes and PDF receipt download (or `"Generate new QR for remaining items"` if `partially_completed`). Elapsed active/scanned windows lazily resolve to `expired` (and finalize in the expiry job), allowing instant QR regeneration.
- **What Changes vs What Stays Fixed**: Each `"Generate handover QR"` / `"Generate new QR"` action creates a **brand-new token, QR URL, `issuedAt`, and `expiresAt`**, while **`transferCode` (`TRF-...`) stays constant** across the entire transfer lifecycle.
- **Handover Privacy Notes**: The `handoverStatus` payload returned by `GET /api/transfers/:id` exposes only `scannedByOrganizationName` (the verified organization's name) to the donor—never the scanning staff member's user ID, name, phone, email, or the raw handover token/hash. Non-owner third-party users receive `403`, non-owning NGOs ALWAYS receive `reason: "invalid_or_expired"` (zero enumeration), and custody/audit logs exclude plaintext tokens.
- **Reason Codes & Polling Rate Limit**: Failed lookup/receive responses return machine-readable `reason` codes for the owning organization without burning attempts on already-expired or already-used passes. Maximum 5 wrong-token lookup attempts per active transfer before lockout (`429`), while `GET /api/transfers/:id` uses a dedicated `60/min/user` polling limiter and `lookup` / `receive` use a 30s timeout with 1 automatic cold-start retry.

| Reason Code | Owner NGO Meaning | Non-Owning NGO Response | Frontend Handling |
| :--- | :--- | :--- | :--- |
| `invalid_or_expired` | Token expired, cancelled, mistyped, or replaced by a newer QR | Always returns generic `invalid_or_expired` (`400`) to prevent enumeration | Tells NGO the QR/code is invalid or expired; asks donor to confirm or tap **Generate new QR** |
| `attempts_exhausted` | Reached max failed lookup attempts (`429`) | Generic `invalid_or_expired` (`400`) | Locks further guesses until donor generates a fresh pass (resets attempts to `0`) |
| `already_used` | Handover pass already consumed on a completed transfer (`409`) | Generic `invalid_or_expired` (`400`) | Shows *"This QR was already used"* and prompts for a new pass if items remain |
| `scan_timed_out` | Verification hold (`scanExpiresAt`) elapsed before confirm (`400`) | Generic `invalid_or_expired` (`400`) | Prompts donor to tap **Generate new QR** and NGO to scan again |
| `wrong_organization` | Authenticated `/receive` or `/release` attempted by non-scanning user/org (`403`) | Lookup returns generic `invalid_or_expired`; receive/release returns `403` | Informs NGO that handover belongs to another organization or scanner account |
| `network` *(client)* | Timeout, offline, or `502`/`503`/`504` (e.g. Render cold start) | N/A | Shows connection notice with a **Retry** button (never mislabels as *"old QR"*) |
- **Troubleshooting ("QR keeps failing")**:
  1. Ensure the donor uses the **latest** QR on screen — tapping `"Generate new QR"` invalidates all older screenshots/codes immediately.
  2. Verify `CLIENT_URL` on Render matches your live Vercel frontend origin so camera-scanned URLs open the right deployment (unauthenticated NGOs are redirected through `/login?next=...` back to `/ngo/handover/scan`).
  3. On free-tier Render cold starts, wait or tap **Retry** when shown (network/502–504 errors never consume attempts and never show as "old QR").
  4. If multiple tabs are open on the donor side and another tab shows *"Your QR is active"*, either switch back to the original tab or tap `"Generate new QR"` intentionally.
- **4-Point Physical Inspection Checklist**:
  1. `sealedPackagingConfirmed`
  2. `labelAndBatchMatched`
  3. `visualConditionIntact`
  4. `temperatureCompliant`
- **Partial Item Decisions**: NGO inspectors can accept or reject individual items with standardized rejection codes (`packaging_damaged`, `seal_broken`, `batch_mismatch`, `expiry_imminent`, `temperature_compromised`, `other`).
- **Chain Finalization**: Upon completion, atomic ledger events are written (`HANDOVER_RECEIVED` / `HANDOVER_REJECTED_AT_RECEIPT`), transfer transitions to `completed`, and donation status updates to `handed_over` or `completed`.

### 4. Printable PDF Services

MediBridge includes two vector-rendered PDF generation services:
1. **Printable Medicine Labels (A4 2x4 Layout)**: `GET /api/donations/:id/labels.pdf` generates high-resolution printable sticker sheets with medicine name, batch number, expiry countdown, verification badge, and embedded QR code.
2. **Official Handover Receipt**: `GET /api/transfers/:id/receipt.pdf` generates an archival redistribution manifest detailing participating organizations, itemized decisions, checklist confirmations, and the ledger SHA-256 hash prefix for each item.

### 5. Phase 7 Endpoints

#### QR & Public Verification
- `GET /api/medicines/:medicineId/qr` — Get QR token, SVG/PNG data URI, and public verify URL
- `GET /api/donations/:id/labels.pdf` — Download printable 2x4 labels PDF
- `GET /api/public/verify/:medicineId?token=` — Public authenticity verification & custody trace

#### Handover & Transfers
- `GET /api/transfers/my?role=donor|ngo&status=&page=&limit=` — List user handovers
- `GET /api/transfers/:id` — Get transfer manifest, `handoverStatus` (`state`, `expiresAt`, `scanExpiresAt`, `scannedByOrganizationName`, `serverTime`), and item checklist
- `POST /api/transfers/:id/handover-token` — Generate dynamic single-use handover pass (Donor)
- `POST /api/transfers/handover/lookup` — Look up transfer by handover token or transfer code and start verification scan hold (NGO)
- `POST /api/transfers/handover/release` — Cancel/release an active scan hold back to `cancelled` (same scanning NGO only)
- `POST /api/transfers/:id/receive` — Submit checklist & item reception decisions after lookup/scan (NGO; returns `409` on second use)
- `GET /api/transfers/:id/receipt.pdf` — Download official handover receipt PDF

#### Custody Ledger & Audit
- `GET /api/custody/medicines/:medicineId` — Get immutable event chain for a medicine
- `GET /api/custody/donations/:id` — Get aggregated custody ledger for all items in a donation
- `GET /api/admin/transfers` — Admin transfer registry & audit dashboard
- `GET /api/admin/transfers/summary` — Admin transfer aggregate statistics
- `GET /api/admin/custody/verify-all` — Verify integrity of all medicine hash chains in the database

### 6. CLI Tools & Verification

```bash
# 1. Backfill Phase 7 QR metadata and custody events for legacy records
npm run backfill:phase7

# 2. Cryptographically audit all medicine custody hash chains in the database
npm run custody:verify

# 3. Run full test suite across all 17 test suites (169 tests)
npm test
```

---

## 📊 Phase 8: Admin Analytics, Security Hardening, Reports & Deployment

### 1. Executive Real-Time Analytics Engine

MediBridge features a zero-mock, real-time analytics engine powered entirely by performant MongoDB aggregation pipelines:
- **11 Real-Time KPIs with Period-Over-Period Trends**: Track donations submitted, medicines screened, pharmacist approval rate, wastage prevented units, average verification hours, active donors, and verified NGOs with percentage changes against the preceding period.
- **IST & en-IN Formatting**: Date intervals are calculated in Indian Standard Time (`Asia/Kolkata`) using `$dateTrunc`, formatted with Indian numbering separators (Lakhs / Crores).
- **Zero-Filled Timeseries**: Aggregations automatically detect empty periods and return zero-filled buckets for clean, unbroken Recharts visualizations.
- **In-Memory TTL Cache**: High-concurrency protection with in-memory caching (`ANALYTICS_CACHE_SECONDS=60`).
- **Strict Privacy Guarantees**: Deep-scanned to ensure no PII (phone, email, donor address, exact coordinates) is ever returned in analytics responses.

### 2. Platform Compliance & Vector Reports

- **Vector PDF Summaries (PDFKit)**: Platform summaries rendered in A4 format with MediBridge branding, executive KPI tables, custom vector-drawn timeseries charts, funnel conversion tables, and statutory compliance disclaimers.
- **High-Speed Streamed CSV Exports**: Cursor-streamed CSV exports for donations, verifications, handovers, and audit trails. Includes UTF-8 BOM encoding for Excel compatibility and spreadsheet formula injection defense (prefixing cells starting with `=`, `+`, `-`, `@`, `\t` with a single quote).
- **Admin Rate Limiting**: Centralized rate limiters capping report generation at 20 requests per hour per administrator.

### 3. User Governance & Instant Session Revocation

- **Immediate Token Invalidation (`tokenVersion`)**: The `User` model stores an integer `tokenVersion` included in JWT claims. When an administrator suspends, blocks, or reactivates an account, `tokenVersion` increments, instantly invalidating all active sessions.
- **Safety Checks**: Administrators cannot suspend or block themselves or other administrators.
- **Audit Logging**: Every status transition is logged to `AuditLog` (`USER_SUSPENDED`, `USER_REACTIVATED`, `USER_BLOCKED`) with a mandatory reason.

### 4. Dual-Driver Storage Architecture (Local & GridFS)

- **Storage Driver Abstraction**: Unified interface supports both zero-dependency local disk (`local`) and cloud-native MongoDB GridFS (`gridfs` bucket: `medibridge_files`).
- **Sharp Image Pipeline**: Auto-orients medicine photos, strips EXIF metadata (removing camera GPS coordinates), bounds long dimensions to 1600px, and re-compresses to JPEG quality 80.
- **Migration & Cleanup CLI**:
  ```bash
  # Migrate disk uploads to MongoDB GridFS
  npm run storage:migrate

  # Audit and prune unreferenced orphan files
  npm run storage:orphans
  ```

### 5. Automated Retention & Cold Start Mitigation

- **Notification Retention Purge**: Scheduled cleanup automatically purges read notifications older than `NOTIFICATION_RETENTION_DAYS` (default 90 days), while strictly preserving unread notifications.
- **Cold-Start Auto-Retry**: Frontend Axios client automatically intercepts 502/503/504 gateway timeouts from Render free tier, displays an animated `ServerWakingBanner`, and automatically retries requests until the backend is warm.

### 6. Phase 8 Endpoints

#### Analytics API (`/api/admin/analytics/*`)
- `GET /overview` — Executive KPIs with previous-period comparison
- `GET /timeseries?metric=` — Time-bucketed trends (donations, medicines, handovers, etc.)
- `GET /funnel` — End-to-end medicine conversion funnel
- `GET /rejections` — Auto-screening and pharmacist rejection reason distributions
- `GET /expiry` — Priority distribution and 12-month expiry timeline
- `GET /top-medicines` — Top donated vs requested medicine names
- `GET /organizations` — Verified NGO performance benchmarks
- `GET /pharmacists` — Pharmacist turnaround and approval benchmarks
- `GET /geo` — Geo-density coordinates (rounded 2 decimals)
- `GET /system` — Platform infrastructure and health metrics

#### Reports & User Governance
- `GET /api/admin/reports/:type?format=pdf|csv` — Generate compliance PDF or streamed CSV
- `GET /api/admin/users/all` — Paginated user directory with role and status filters
- `PATCH /api/admin/users/:id/status` — Suspend, reactivate, or block user
- `GET /api/admin/audit` — Immutable audit log viewer with masked IPs
- `GET /api/admin/audit/export.csv` — CSV export of system audit trail
- `GET /api/health/ready` — Production readiness probe verifying MongoDB and storage health

---

## ✅ Implementation Checklist (Phases 0 to 8)

- [x] **Phase 0: Project Architecture & Setup** (Monorepo, ESLint, Tailwind v4, Express, Mongoose)
- [x] **Phase 1: Authentication, Authorization & Roles** (JWT, bcrypt, cookie sessions, RBAC)
- [x] **Phase 2: Organization Onboarding & Admin Review** (NGO/Pharmacy registration, license uploads)
- [x] **Phase 3: Notifications & Real-Time Alerts** (In-app notification center, unread counters, email service)
- [x] **Phase 4: Medicine Donations & Automated Safety Screening** (Multi-item donations, expiry rules, ban checks)
- [x] **Phase 5: Pharmacist Verification Workflow** (Claim locking, 6-point checklist, more-info loops)
- [x] **Phase 6: Geospatial Matching & NGO Claims** (2dsphere geo queries, 48-hr reservation holds)
- [x] **Phase 7: Digital QR Passports & Cryptographic Chain of Custody** (HMAC-SHA256 QR, SHA-256 hash chaining, handover passes)
- [x] **Phase 8: Admin Analytics, Security Hardening, Reports & Deployment** (MongoDB aggregations, PDFKit, GridFS, tokenVersion, rate limits, Playwright E2E)

---

## 👥 Roles

- **Donor** — Submit unused, sealed medicines for donation
- **Pharmacist** — Verify medicine quality, safety, and expiry
- **NGO** — Request and receive verified medicines
- **Admin** — Monitor platform activity and manage users

---

## ⚖️ Compliance Notes

- Expired medicines are automatically blocked
- Opened strips, loose tablets, injections, and cold-chain medicines are not accepted
- No medicine is approved without pharmacist verification
- All transfers are tracked with QR-coded chain of custody

---

## 👨‍💻 Project Development Team & Detailed Engineering Contributions

MediBridge was engineered and brought to production by a collaborative, cross-functional 4-member engineering team. Each member had complete technical ownership over specific pillars of the architecture:

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                 MEDIBRIDGE ENGINEERING DIVISION                                  │
├───────────────────────┬───────────────────────┬───────────────────────┬──────────────────────────┤
│      KASIM SHAH       │      SOHEL SHAIKH     │      AMMAR SHAIKH     │      FAIZAN KHATIB       │
│ Lead Backend Architect│ Lead Frontend Engineer│ Lead UI / UX Designer │  Lead QA & Documentation │
│  & Database Engineer  │  & Client Architect   │   & Product Stylist   │     & Security Audit     │
├───────────────────────┼───────────────────────┼───────────────────────┼──────────────────────────┤
│ • Express API Engine  │ • React 18 SPA & Vite │ • Tailwind CSS v4     │ • 17 Jest Suites (169 T) │
│ • MongoDB Atlas & ODM │ • Recharts BI Dash    │ • Healthcare Palette  │ • Playwright E2E Suite   │
│ • SHA-256 Custody Led │ • Leaflet Geo Maps    │ • Glassmorphism UI    │ • CI/CD Actions Pipeline │
│ • HMAC-SHA256 QR Auth │ • html5-qrcode Scanner│ • Framer Motion Micro │ • Crypto Ledger Verifier │
│ • GridFS Cloud Storage│ • Cold-Start Retrier  │ • Responsive 360px-4K │ • Technical Whitepapers  │
│ • tokenVersion Kill   │ • AuthContext & State │ • Printable PDF Design│ • Threat Model Specs     │
└───────────────────────┴───────────────────────┴───────────────────────┴──────────────────────────┘
```

---

### 1. 🛠️ Kasim Shah — Lead Backend Architect & Database Engineer
**Core Responsibility:** Complete architecture, implementation, security hardening, and deployment of the backend RESTful microservices, database persistence layer, and cryptographic engines.

#### Key Architectural Systems Owned:
- **Full RESTful Application Programming Interface (API):**
  - Architected the scalable Node.js (v20+ LTS) and Express.js (v4.21) application server.
  - Implemented centralized asynchronous error handling (`asyncHandler`), uniform JSON response encapsulation (`ApiResponse`), and standardized HTTP error hierarchies (`ApiError`).
  - Configured graceful server shutdown on `SIGTERM`/`SIGINT`, ensuring in-flight database write completions and clean socket closures.
- **Database Modeling & Aggregation Pipelines (MongoDB Atlas):**
  - Designed all 11 Mongoose document schemas (`User`, `Organization`, `Donation`, `Medicine`, `Verification`, `Requirement`, `Claim`, `Transfer`, `CustodyEvent`, `AuditLog`, `JobRun`).
  - Configured high-performance geospatial spherical indexes (`2dsphere`), compound lookup indexes, and TTL expiration indexes.
  - Authored complex aggregation pipelines for hyper-local matching (`$geoNear`) and executive analytics with IST date truncations (`$dateTrunc` in `Asia/Kolkata`).
- **Cryptographic Chain of Custody & Hash Linking Engine:**
  - Designed the append-only mathematical hash-chaining formula:
    $$H_n = \text{SHA-256}\Big(H_{n-1} \mathbin{\Vert} \text{"|"} \mathbin{\Vert} \text{canonicalJSON}(\text{payload})\Big)$$
  - Built the recursive lexicographical key-sorting serializer (`canonicalJSON`) to guarantee deterministic hash parity across platforms.
  - Enforced database-level runtime immutability via Mongoose pre-hooks (`pre('save')`, `pre('updateOne')`, `pre('deleteOne')`) that throw fatal exceptions on historical tampering attempts.
- **Digital Passport & Cryptographic Authentication:**
  - Implemented HMAC-SHA256 digital passport signing for pharmacist-verified medicines.
  - Built the public verification endpoint using constant-time cryptographic buffer comparison (`crypto.timingSafeEqual`) to prevent timing side-channel attacks.
- **Stateful Token Revocation (`tokenVersion`):**
  - Eliminated the classic zombie JWT vulnerability by introducing `tokenVersion` on the User document and JWT payload.
  - Configured atomic increments on account suspension, blocking, or password resets, instantly revoking active sessions across all devices.
- **Dual-Driver Storage Architecture (`storage.service.js`):**
  - Built the abstraction layer supporting seamless switching between local disk storage and cloud MongoDB GridFS (`medibridge_files`).
  - Integrated the non-bypassable Sharp image processing pipeline (auto-orientation, permanent EXIF GPS metadata stripping, 1600px dimension clamping, JPEG q80 re-compression).
  - Authored the zero-downtime storage migration CLI (`npm run storage:migrate -- --delete-local`) and orphan cleaner (`npm run storage:orphans`).
- **Security Hardening & Production Cloud Deployment:**
  - Implemented Helmet CSP/HSTS, HPP parameter pollution protection, NoSQL query injection filtering (`express-mongo-sanitize`), and centralized rate limiters.
  - Configured CSRF origin check middleware verifying incoming `Origin` and `Referer` headers against `CLIENT_URL`.
  - Authored the Render Blueprint (`render.yaml`) and deployed the live backend web service to Render's Singapore region.

---

### 2. 💻 Sohel Shaikh — Lead Frontend Software Engineer
**Core Responsibility:** Architecture, client-side state management, hardware integrations, business intelligence visualizations, and production edge deployment of the React Single Page Application (SPA).

#### Key Client Systems Owned:
- **React 18 Single Page Application Architecture (Vite 6):**
  - Scaffolded the frontend project with React 18.3, Vite 6, and modern ES module chunk splitting.
  - Configured declarative client routing using React Router v7 with strict route guards (`ProtectedRoute`, `RoleBasedRoute`).
  - Implemented code-splitting via `React.lazy()` and `Suspense` skeletons for performance-heavy pages (Analytics, Maps, Scanner).
- **Global State Management & Authentication Lifecycle:**
  - Engineered the centralized `AuthContext` managing user authentication, login persistence, active roles, and silent token validation.
  - Built the Axios client instance with request and response interceptors, handling automatic credential forwarding and standard error parsing.
- **Cold-Start Resilience & High-Availability Fallbacks:**
  - Engineered the cold-start detection interceptor catching 502/503/504 gateway timeouts and slow boot requests (> 8s) from Render's free tier.
  - Built the interactive `ServerWakingBanner` modal that informs users that serverless hosting is waking up, executing an automated polling retry loop every 4 seconds.
  - Implemented the real-time `OfflineBanner` detecting network disconnects via `navigator.onLine` event listeners.
- **Executive Business Intelligence Dashboards (`/admin/analytics`):**
  - Integrated Recharts 2.15 to construct interactive, responsive analytical charts:
    - *Activity Trends:* Dual-area curve showing donation and handover volume over time.
    - *Verification Breakdown:* Stacked bar chart comparing Approvals, Rejections, and Clarifications.
    - *Conversion Funnel:* Step-by-step drop-off visualizer from submission to physical transfer.
    - *Root-Cause Analysis:* Horizontal bar charts categorizing screening and pharmacist rejection codes.
    - *Expiry Risk Forecast:* Priority donut chart and 12-month forward-looking inventory expiry projections.
  - Implemented sticky date range filters (7d, 30d, 90d, YTD, Custom) with URL search parameter bi-directional synchronization.
- **Hardware Scanner & Geospatial Map Integration:**
  - Integrated `html5-qrcode` to enable real-time camera scanning on mobile smartphones and desktop webcams for QR passport verification.
  - Built interactive Leaflet mapping canvases with custom SVG pin markers, 2dsphere radius circles, and OpenStreetMap tile layers.
- **Dynamic Handover Pass Protocol UI:**
  - Implemented the dynamic 15-minute rolling handover OTP countdown timer with visual expiration warnings.
  - Built the NGO handover reception screen featuring the 4-point physical criteria checklist and instant receipt download handlers.
- **Production Edge Deployment (Vercel):**
  - Configured `frontend/vercel.json` with reverse proxy rewrites routing `/api/*` to Render, ensuring first-party cookie compliance.
  - Deployed the production application to Vercel's Global Edge CDN network.

---

### 3. 🎨 Ammar Shaikh — Lead UI / UX Designer & Product Stylist
**Core Responsibility:** Design token ecosystem, visual identity, accessibility compliance (WCAG 2.1 AA), motion design, responsive layout engineering, and vector document styling.

#### Key Design Systems Owned:
- **Tailwind CSS v4 Healthcare Token Ecosystem:**
  - Conceptualized and implemented the bespoke MediBridge design token palette:
    - *Clinical Teal (`#0D9488`):* Represents medical authority, trust, and cleanliness.
    - *Modern Sky (`#0EA5E9`):* Represents digital innovation and fluidity.
    - *Emerald (`#10B981`):* Used exclusively for verified badges, successful handovers, and positive trends.
    - *Amber (`#F59E0B`):* Used for urgent triage alerts and pending pharmacist claims.
    - *Rose (`#F43F5E`):* Used for critical expiry warnings, rejections, and blocked accounts.
- **Glassmorphism & Surface Design:**
  - Crafted light, airy, patient-friendly interfaces using frosted glass navigation bars (`backdrop-blur-md bg-white/70`), soft teal-tinted ambient box-shadows, and double-radius borders (`rounded-2xl` and `rounded-3xl`).
  - Completely eliminated stark dark sections in favor of high-contrast, accessible clinical surfaces.
- **Micro-Interactions & Framer Motion Transitions:**
  - Implemented fluid micro-interactions using Framer Motion 12:
    - Page transition slides and smooth fades between dashboard tabs.
    - Smooth slide-over inspection drawers for user details and audit event payloads.
    - Animated counter numbers (`useCountUp`) on executive KPI cards.
    - Gentle pulsing animations on active handover passes and verification badges.
- **Bento Grid Dashboard Architecture:**
  - Designed ergonomic bento-grid layouts across all 4 role portals (Donor, Pharmacist, NGO, Administrator), ensuring critical action buttons are visible above the fold.
  - Created standardized `StatCard`, `EmptyState`, and `ConfirmDialog` components ensuring uniform visual harmony across the entire app.
- **Mobile-First Responsive Engineering (360px to 4K):**
  - Rigorously tested and optimized every screen across viewport sizes from 360px Android smartphones up to 4K ultra-wide monitors.
  - Conformed strictly to WCAG 2.1 AA contrast requirements and touch target dimensions (minimum 44x44px for touchable icons).
  - Integrated `prefers-reduced-motion` CSS rules to respect users with vestibular sensitivities.
- **Vector Document Typography & Print Formatting:**
  - Designed the visual layout for high-density printable vector A4 2x4 medicine label sticker sheets.
  - Styled official redistribution handover receipts in PDFKit with clean tabular borders, corporate branding, and regulatory compliance disclosures.

---

### 4. 🧪 Faizan Khatib — Lead QA Engineer, Testing & Technical Documentation
**Core Responsibility:** Integration test suites, Playwright end-to-end automation, security hygiene audits, mathematical ledger verification scripts, CI/CD pipeline automation, and technical whitepapers.

#### Key Quality & Documentation Systems Owned:
- **Comprehensive Backend Integration Test Suite (Jest & Supertest):**
  - Authored and maintained **17 integration test suites covering 169 unit and integration tests** achieving a **100% pass rate**:
    - `auth.test.js` — Registration, login lockouts, password resets, and session tokens.
    - `organization.test.js` — NGO and pharmacy onboarding and admin approvals.
    - `donation.test.js` — Multi-item donation submissions and draft lifecycles.
    - `screening.test.js` — Automated 30-day expiry floors and banned drug blacklists.
    - `verification.test.js` & `verificationRules.test.js` — Atomic 60-min claim locks, 6-point checklist, and more-info loops.
    - `matching.test.js` & `geo.test.js` — Geospatial spherical `$geoNear` radius matching.
    - `claims.test.js` — 48-hour reservation holds and claim expiration.
    - `handover.test.js` — 15-minute rolling OTP pass codes and physical reception checklists.
    - `custody.test.js` — SHA-256 hash chaining mathematics and mutation rejection hooks.
    - `qr.test.js` — HMAC-SHA256 digital passport signing and constant-time validation.
    - `analytics.test.js` — Aggregation pipelines, zero-filled series, and variance math.
    - `reports.test.js` — Vector PDFKit platform summaries and formula-neutralized CSV exports.
    - `security.test.js` — Helmet headers, CSRF origin checks, rate limiters, and NoSQL sanitizers.
    - `health.test.js` — Uptime and database readiness probes (`/api/health/ready`).
- **Playwright End-to-End (E2E) Automation Framework:**
  - Engineered the automated Playwright test suite located in `e2e/specs/`:
    - `happy-path.spec.js` — Full lifecycle test from donor submission to pharmacist verification, NGO match, physical handover, and PDF receipt download.
    - `rbac.spec.js` — Role-based access control route protection and unauthorized redirects.
    - `validation.spec.js` — Client and server-side Zod form validation and 5-attempt login lockouts.
    - `security.spec.js` — Foreign Origin header blocking and instant token revocation upon suspension.
    - `responsive.spec.js` — Mobile viewport layout integrity at 360px width.
- **Repository Security & Secret Hygiene Audits:**
  - Developed the automated `npm run security:check` script (`backend/src/scripts/securityCheck.js`) verifying via `git ls-files` that zero `.env` files, uploads, or private keys are tracked in git.
  - Authored the cryptographic ledger audit tool (`npm run custody:verify`) that recalculates the SHA-256 hash chains of every medicine in the database to detect data corruption.
- **Technical Whitepapers & System Documentation:**
  - Authored the comprehensive **[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)** with detailed Mermaid architecture diagrams and state machine specifications.
  - Authored the exhaustive **[`docs/SECURITY.md`](docs/SECURITY.md)** covering threat modeling, cryptographic formulas, and PII protection policies.
  - Authored the step-by-step **[`DEPLOY.md`](DEPLOY.md)** deployment runbook for Atlas, Render, and Vercel.
  - Authored the **[`docs/DEMO.md`](docs/DEMO.md)** evaluator demonstration script guiding reviewers through all 4 user personas.
- **Continuous Integration (CI/CD) Pipeline:**
  - Authored and maintained the GitHub Actions workflow (`.github/workflows/ci.yml`) automating backend test runs, security checks, and frontend production builds on every push and pull request.

---

## 📄 License

This project is for educational and demonstration purposes. Distributed under the **MIT License**.

---

## 🧠 AI Assist Pack (Part 0 Foundation)

MediBridge's **AI Assist Pack** adds free, deterministic, explainable assistive intelligence (`sharp`, MongoDB aggregations, pure-JS distance/statistics, and existing on-device Tesseract) with strict human control:

- **What It Never Does:** Never calls paid APIs or external LLMs, never auto-approves, auto-rejects, or auto-blocks, never alters screening rules, pharmacist checklists, claim holds, handover proofs, or custody transitions, never invents clinical dosing/indications/advice, and never logs medicine photos, OCR text, or chat bodies.
- **Fail-Safe & Timeout Guardrails:** Every assistive helper runs inside `runAssistiveHint()` (`ASSIST_TIMEOUT_MS=300`) so errors or timeouts gracefully omit the hint without ever interrupting submissions, reviews, matching, or handovers.
- **Modular Feature Flags (all default `true`; exposed in `GET /api/public/config` `features`):**
  - `FEATURE_NAME_NORMALIZATION`, `FEATURE_DUP_WARNING`, `FEATURE_PHARMACIST_ASSIST`, `FEATURE_IMAGE_QUALITY`, `FEATURE_MATCH_RANKING`, `FEATURE_ROUTING_SUGGESTIONS`, `FEATURE_ANOMALY_ALERTS`, `FEATURE_LABEL_LANG`, `FEATURE_CATEGORIES`, `FEATURE_HELP_ASSISTANT`, `FEATURE_PHOTO_COMPARE`.
- **Pharmacist Review Requirement:** Reference datasets introduced across the AI Assist Pack require explicit sign-off in [`docs/REVIEW_NEEDED_AI_ASSIST.md`](docs/REVIEW_NEEDED_AI_ASSIST.md).
- **Part 1 — Medicine Name Normalization & Smart Search (`FEATURE_NAME_NORMALIZATION`):**
  - Shared dependency-free `medicineNames.js` (`backend/src/utils/medicineNames.js` mirrored cleanly to `frontend/src/utils/medicineNames.js` via `npm --prefix frontend run sync:medicine-names`): `normalizeName`, `extractStrength`, Jaro-Winkler + Levenshtein + token-set `similarity`, and threshold-guarded `resolveName` (`>= 0.88` auto-resolve, `[0.80, 0.88)` `"Did you mean"` hint only).
  - Curated starter `backend/src/data/brandGenericMap.json` merged with MongoDB `NameAlias` (`namealiases`) behind an auto-invalidating cache, idempotent `npm --prefix backend run backfill:medicine-keys`, generic-equivalent Demand Forecast & `scoreMatch` matching (`"Same active ingredient"`), indexed prefix + bounded fuzzy smart search (`SearchAssistChip` `"Including similar names"`), `/api/requirements/suggest`, and `/admin/names` Admin alias & unmapped-names desk.
- **Part 2 — Early Duplicate & Near-Duplicate Warnings (`FEATURE_DUP_WARNING`):**
  - Donor-only, rate-limited `POST /api/donations/duplicate-check` comparing against the same donor's own non-cancelled items over the last 12 months (`exact`, `likely` for batch distance `<= 1` or curated generic + batch, and `similar`), plus live within-draft duplicate card detection and amber inline Step 1 notices (`DuplicateWarningNotice`) with `"Edit existing"` / `"Continue anyway"` while preserving server submit `DUPLICATE_ITEM` as the authority.

- **Part 3 — Photo Quality Hints (`FEATURE_IMAGE_QUALITY`):**
  - Pure client check (`frontend/src/utils/imageQuality.js` + mirrored `imageQualityCore.js`, ~640px `OffscreenCanvas` downscale) flagging `blurry`, `too_dark`, `too_bright`, `low_contrast`, `glare`, `low_resolution`, and `no_text_detected` with empirically calibrated `sharp` thresholds, paired with non-blocking `"Retake"` / `"Use anyway"` hints (`ImageQualityNotice`) before OCR scans and Step 2 uploads.
  - Server mirror (`backend/src/services/imageQuality.service.js`) in `saveMedicinePhoto()` computes coarse `qualityFlags[]` on `Medicine.photos` without ever rejecting uploads and surfaces `"Photo may be blurry"` (`AssistHint`) to pharmacists during verification.
- **Part 4 — Pharmacist Assist Panel (`FEATURE_PHARMACIST_ASSIST`):**
  - Advisory `"Compare form with photo"` panel ([PharmacistAssistPanel.jsx](file:///d:/MediBridge/frontend/src/components/verification/PharmacistAssistPanel.jsx)) inside `ItemReviewCard` triggered solely by manual click (`"Read the photos"`), running existing on-device Tesseract + `parseMedicineText` / `mergeParsedMedicineResults` across up to 4 authenticated photo blobs with zero external calls and zero persisted OCR output.
  - Pure comparison engine (`frontend/src/utils/pharmacistAssist.js`) highlights character diffs (`O/0`, `I/1` confusion hints), tags low-confidence reads strictly `"Unclear"`, summarizes matching/mismatching/missing counts, flags quality-flagged photos from Part 3, and lists rule-based `"Things to double check"` hints without touching checklist toggles or decision rules (`POST /api/verification/assist-used` logs counts only).
- **Part 5 — Behaviour-Aware Fair Match Ranking (`FEATURE_MATCH_RANKING`):**
  - Precomputed `OrgStats` (`orgstats`, 180-day window from donor-initiated claims + terminal transfers) refreshed by the hourly job and lazily when older than 6 hours (`MATCH_STATS_WINDOW_DAYS=180`, `MATCH_STATS_STALE_HOURS=6`, `MATCH_RESPONSIVENESS_MIN_SAMPLE=5`).
  - Extends `scoreMatch()` with proportional configurable weights (`45/15/15/15/10`, verified sum = `100`, falling back to legacy `50/20/15/15/0` when off), neutral midpoint `5/10` below 5 decided claims so new organizations are never penalized, deterministic tie-breaking (`score -> distance -> name`), positive-only donor reason chips + `"Why this order"` (`OrgResponsivenessBadge`, `WhyThisOrderBanner`), NGO `"Your response stats"` (`NgoDashboard`, `GET /api/ngo/response-stats`), and Admin `Analytics` behavior columns.
- **Part 6 — Expiry-Aware Routing Suggestions (`FEATURE_ROUTING_SUGGESTIONS`):**
  - `suggestRecipients()` (`GET /api/routing/suggestions/:donationId` for owner/admin) ranks top 3 verified organizations within max radius for approved, unreserved, non-expired items expiring within `ROUTING_URGENT_DAYS` (`45` days) with urgency boosts + feasibility hints (`medianResponseHours + ROUTING_PICKUP_MARGIN_HOURS` `24`h only when `>= 5` decided claims), never sending offers or notifications automatically.
  - Donor `"Expiring soon"` card (`ExpiringSoonRoutingCard` on `DonationDetail` & `DonorDashboard`) pre-fills `SelectedNgoDrawer`'s Offer Modal without submitting; NGO **Find Medicines** adds an `"Expiring soon"` chip (`expiringSoon=true`, `sort=expiry_soonest`); Admin `/admin/expiry` renders a read-only `"Expiring unmatched donations"` worklist (`GET /api/admin/routing/worklist`) paired with idempotent grouped hourly notifications (`Medicine.routingAlerts.{d45At,d15At,d7At}`).
- **Part 7 — Admin Anomaly Alerts (`FEATURE_ANOMALY_ALERTS`):**
  - Pure robust statistical detectors (`anomaly.service.js`: `submission_spike`, `rejection_rate_jump`, `requirement_spike`, `slow_organization`, `queue_backlog`, `handover_overdue_concentration`, `failed_login_spike`) evaluated against 28-day baselines with `>= 14` day minimum health checks and MAD/zero-variance fallbacks.
  - Idempotent `AnomalyAlert` (`anomalyalerts`, unique `(type, subject, day)` `dedupKey`, 180-day resolved TTL, auto-resolve on recovery, one grouped admin `ANOMALY_ALERT` notification per warning/critical batch) and `/admin/anomalies` ("Alerts") dashboard with baseline-vs-value charts, deep links, Acknowledge/Resolve notes, and zero PII or auto-enforcement.
- **Part 8 — Label Language Support for OCR (`FEATURE_LABEL_LANG`):**
  - Self-hosts `@tesseract.js-data/hin` (`1357.1 KB` `hin.traineddata.gz`) and `@tesseract.js-data/mar` (`1920.1 KB` `mar.traineddata.gz`) alongside `eng.traineddata.gz` (`2883.7 KB`) via `npm --prefix frontend run ocr:assets` into gitignored `frontend/public/ocr/` with immutable long-lived cache headers in `frontend/vercel.json` and runtime CacheFirst PWA caching in `frontend/src/sw.js`.
  - Adds a lazy `"Label language"` selector in `OcrScanPanel` (`eng` default, `eng+hin`, `eng+mar`) gated behind `FEATURE_LABEL_LANG`, displaying one-time download sizes, metered-connection/IndexedDB caching notices, and an accuracy honesty banner; extends `parseMedicineText` (`normalizeDevanagariDigits`, editable `frontend/src/data/devanagariLabelKeywords.json`) while keeping English-first parsing intact and capping Devanagari/multi-language outputs to `<= 0.74` (`"low/medium, please verify"`, `verifyNotice: "low_medium_verify"`).
- **Part 9 — Auto-Categorization (`FEATURE_CATEGORIES`):**
  - Static, conservative pharmacist-reviewable mapping `backend/src/data/therapeuticClasses.json` (mirrored to `frontend/src/data/therapeuticClasses.json` alongside `therapeuticCategories.js`) mapping 28 unambiguous single-ingredient generics to 8 broad therapeutic classes (`analgesic_antipyretic`, `antibiotic`, `antacid_gastro`, `antihistamine_allergy`, `antidiabetic`, `antihypertensive`, `vitamin_supplement`, `other`) with zero indications/doses and `null` on unknowns.
  - Exposes `GET /api/medicines/category-suggest` and `suggestedCategory` on `/api/medicines/suggest`, optional editable `"Suggested category"` chip & field on `DonateWizard` (`medicine.category` + `categorySource`: `"suggested"` | `"manual"`), an unticked-by-default `"Suggested Category"` row in `OcrResultCard`, pharmacist display badge (`ItemReviewCard`), NGO Find Medicines category filter (`NgoFindMedicines`, `/api/ngo/available?category=...`), and counts-only Admin category analytics (`GET /api/admin/analytics/categories`, `AdminAnalyticsPage`) with `< 3` small-cell privacy suppression and zero effect on auto-screening or verification rules.
- **Part 10 — Rule-Based Help Assistant (`FEATURE_HELP_ASSISTANT`):**
  - Pure deterministic decision-tree + normalized fuzzy/keyword FAQ matcher (`backend/src/utils/helpMatcher.js` + `backend/src/data/helpIntents.json`, using `medicineNames.js` `similarity()`, zero LLMs) behind `HelpWidget` in `DashboardLayout` (`"This is an automated help guide, not medical advice."`, localized across `en`/`hi`/`mr`).
  - Explains the signed-in donor's own stored screening/pharmacist/receipt rejection codes (`SHELF_LIFE_TOO_SHORT`, `PACKAGING_COMPROMISED`, `BATCH_MISMATCH`, etc.) and donation/transfer status machine next steps (`POST /api/help/ask`), provides role-tailored donor/NGO/pharmacist FAQs + top-3 fuzzy fallback + `"Contact admin / Report a problem"` + donor quick-action shortcuts, enforces immediate emergency (`"Call 112"`) and clinical/dosage refusal guardrails, stores zero user message text or PII (`HelpStat` counts + anonymous `POST /api/help/feedback`), and serves Admin counts-only topic stats (`GET /api/admin/help/stats`, `AdminAnalyticsPage`).
- **Part 11 — Admin Side-by-Side Similar Photos & Final Integration (`FEATURE_PHOTO_COMPARE`):**
  - Admin-only endpoint `GET /api/admin/risk/donations/:id/similar-photos` (plus authenticated admin blob streaming on `/api/admin/risk/donations/:donationId/items/:itemId/photos/:photoId/file`, capped at `6` matches, rate limited by `riskLimiter`) renders side-by-side flagged vs matching photos inside `AdminRiskPage` (`SimilarPhotosPanel`, lazy-loaded via `React.lazy`) with Hamming distances, Part 3 `qualityFlags[]`, zoom lightbox, interactive swipe compare slider, and anonymized `DNR-XXXXXX` matching donor references linking to the matching Risk Detail (hidden from pharmacists and disabled cleanly when `FEATURE_PHOTO_COMPARE=false`).
  - Extends `qa:consistency` (`backend/scripts/consistencyCheck.js`) with `ORPHAN_NAME_ALIAS`, `STALE_ORGSTATS`, and `DUPLICATE_ANOMALY_ALERT_DEDUP` checks, and documents dataset heuristics and limitations in [`docs/REVIEW_NEEDED_AI_ASSIST.md`](docs/REVIEW_NEEDED_AI_ASSIST.md).

- **Verification SLA & Governance ([`docs/VERIFICATION_POLICY.md`](docs/VERIFICATION_POLICY.md)):**
  - Global MongoDB aggregation queue sorting (`expiry_soonest`, `sla_first`) across all pages before pagination; append-only `Verification` immutability hooks + pre-create optimistic locking/transactions; `Asia/Kolkata` SLA clock (`VERIFICATION_SLA_HOURS=24`, `VERIFICATION_DUE_SOON_HOURS=4`) pausing automatically on `more_info_requested` and resuming on donor response; idempotent grouped escalation job (`POST /api/internal/jobs/verification-sla`) with manual Admin `Reassign` (force-release); and eligibility-only donor verification appeals (`POST /api/donations/:id/items/:itemId/appeal`, `GET/PATCH /api/admin/verification/appeals`) that never approve medicines without a licensed pharmacist.

---

## 🛡️ Data Integrity, Reliability & Storage Awareness (Phase C)

MediBridge hardens multi-collection state transitions, API idempotency, encrypted Atlas M0 backups, optional privacy-scrubbed error telemetry, and storage-limit governance across free-tier infrastructure:

1. **Multi-Document Transactions & Compensation Fallback ([`docs/audit/INTEGRITY_AUDIT.md`](docs/audit/INTEGRITY_AUDIT.md)):**
   - Startup topology probe detects replica-set ACID transactions (`withTransaction` with majority write concern and retries for `TransientTransactionError` / `UnknownTransactionCommitResult`) and falls back to logged compensation mode only on standalone dev instances.
   - Multi-collection writes (submit donation, pharmacist decision + append-only `Verification`, claim accept/cancel, transfer receive + `InventoryLot`, inventory dispense/write-off/reversal, ratings summary, org approval, user suspend/block) keep conditional atomic guards inside the transaction; `Counter` code generators stay monotonic outside abort scopes so failed attempts never reuse codes.
   - Critical notifications/emails enqueue zero-PII `OutboxEvent` rows inside transactions, flush best-effort post-commit, and retry idempotently in the hourly `JobRun`-locked sweep (`14d` TTL after `done`).

2. **Client `Idempotency-Key` Protection:**
   - Critical mutation routes (`POST /donations/:id/submit`, `/claims`, `/claims/:id/accept|decline|cancel`, `/transfers/:id/handover-token|receive`, `/pickups/:transferId/propose|confirm`, `/disposal/records`, `/inventory/lots/:id/dispense|write-off`, `/ratings`, `/abuse-reports`, `/donations/:id/items/:itemId/appeal`) honor optional `Idempotency-Key` headers (UUID v4, 16–64 chars; always sent by the official frontend).
   - Replaying the same key + canonical body hash returns the stored response (`Idempotent-Replayed: true`); reusing a key with a different body returns `422`; concurrent in-flight keys return `409` (`Retry-After: 2`); handover token issuance stores a `handoverTokenIssued` flag without plaintext tokens and returns `409` on replay. Keys expire via a 24-hour TTL (`idempotencykeys`).

3. **Encrypted Scheduled Backups & Restore Verification ([`docs/BACKUP_RESTORE.md`](docs/BACKUP_RESTORE.md)):**
   - `.github/workflows/backup.yml` runs weekly (`40 20 * * 0` UTC) and via `workflow_dispatch`, enforces private-repo checks, dumps via `mongodump --archive --gzip`, encrypts client-side (`gpg` AES-256) before artifact upload (30d retention, 400 MB size guard), and writes a PII-free SHA-256 manifest.
   - **Required GitHub Secrets:** `MONGODB_URI_BACKUP` (read-only Atlas DB user) and `BACKUP_PASSPHRASE` (`>= 24` chars). Local drill CLI: `npm run backup:local` & `npm run backup:restore-drill` (refuses non-`test` DB URIs).

4. **Optional Privacy-First Sentry Monitoring:**
   - Backend `@sentry/node` and lazy-loaded frontend `@sentry/react` remain disabled unless `SENTRY_DSN` / `VITE_SENTRY_DSN` is set. Tracing defaults to `0`, session replay is off, hidden source maps stay out of `dist/`, `4xx`/offline/SW noise is dropped, and `beforeSend`/`beforeBreadcrumb` scrub cookies, auth/cron/idempotency headers, emails, phones, coordinates, medicine names, batches, codes, and PII while sending only opaque hashed user IDs + roles.

5. **Atlas M0 512 MB Storage Awareness & Retention ([`docs/DATA_RETENTION.md`](docs/DATA_RETENTION.md)):**
   - `GET /api/admin/system/storage` (admin-only, rate-limited, 5-min cached) surfaces live quota usage, GridFS media totals, top 10 collections (`avgObjSize`), daily snapshot trends (`storagesnapshots`, 400d TTL), growth runway (`null` until ≥ 7 snapshots), live photo donation budget (`null` until ≥ 10 donations), weekly threshold alerts (`70%` warn / `85%` critical), failed job/outbox counts, and clickable backup workflow links on `/admin/dashboard` & `/admin/analytics`.
   - CLI audit tools: `npm run storage:report` (read-only), `npm run storage:orphans` (dry-run by default), `npm run qa:consistency` (checks partial-write, outbox, and stuck idempotency invariants), and `npm run qa:custody`.

AI assists, human decides.

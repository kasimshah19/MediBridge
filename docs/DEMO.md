# 🎭 MediBridge Evaluator & Live Demonstration Script

This document provides a complete walkthrough for evaluators and reviewers to experience the full end-to-end lifecycle of MediBridge across its four core roles: **Donor**, **Pharmacist**, **NGO**, and **Admin**.

---

## 🌐 Live URLs & Access

- **Frontend Application**: [https://medi-bridge-taupe.vercel.app](https://medi-bridge-taupe.vercel.app)
- **Backend API**: [https://medibridge-5n0o.onrender.com](https://medibridge-5n0o.onrender.com)
- **API Readiness Check**: [https://medibridge-5n0o.onrender.com/api/health/ready](https://medibridge-5n0o.onrender.com/api/health/ready)

---

## 📋 Evaluation Walkthrough (4 Personas)

```mermaid
flowchart LR
    A["1. Donor\nSubmit & Auto-Screen"] --> B["2. Pharmacist\nClaim & Verify"]
    B --> C["3. NGO\nMatch & Physical Handover"]
    C --> D["4. Admin\nAnalytics & Governance"]
```

---

### Persona 1: The Donor (Medicine Submission & Screening)

1. **Sign Up / Login as Donor**:
   - Navigate to `/register` and choose the **Donor** role.
   - Enter your name, email, and password, or log in with an existing donor account.
2. **Submit a New Donation**:
   - Go to **Donate Medicines** (`/donor/donations/new`).
   - Add Item 1: `Paracetamol 500mg`, sealed strip, batch `PCM-2024`, expiry date at least 6 months in the future.
   - Upload a medicine strip photo (JPEG/PNG). Notice how Sharp automatically removes EXIF/GPS data in the background.
   - Enter your pickup location or use your browser's location.
   - Click **Submit Donation**.
3. **Verify Automated Safety Screening**:
   - View your newly submitted donation on the Donor Dashboard.
   - Note the **Auto-Screening: Passed** badge. The system confirmed expiry > 30 days, verified sealed packaging, and screened against banned drug lists.
4. **Download Printable Labels**:
   - Click **Download Medicine Labels (PDF)** to view the 2x4 printable sticker sheet with batch details and QR placeholders.

#### Demo Tips (On-Device Packaging OCR)
- **What scans well:** Flat medicine strips or flat printed cartons in bright indirect light where the **EXP / MFG / BATCH** stamp fills the frame (cropping tightly around the printed code area helps even more).
- **What scans poorly:** Curved amber bottles, glossy flash glare over foil, inkless embossed crimps, or tiny low-contrast text.
- **Suggested live demo step:** Try scanning one clear strip photo first (`"Scan from photo"`), then show one difficult/blank photo returning no clear match so the donor manually corrects/enters the fields — demonstrating that OCR is strictly an assistive helper and never overrides human or pharmacist screening.

---

### Persona 2: The Licensed Pharmacist (Quality & Expiry Verification)

1. **Login as Pharmacist**:
   - Log in using a verified pharmacist account (or register as a pharmacist with license number and pharmacy name).
2. **Browse the Verification Queue**:
   - Navigate to the **Verification Queue** (`/pharmacist/queue`).
   - You will see the donation submitted in Persona 1 listed with its priority badge (`CRITICAL`, `URGENT`, `NORMAL`).
3. **Claim the Item**:
   - Click **Start Review** on the item.
   - The system locks the item with a 1-hour atomic claim TTL, preventing other pharmacists from reviewing it simultaneously.
   - Observe the donor's privacy: you see only their first name, city, and pincode; **phone number and full address are hidden**.
4. **Complete the 6-Point Inspection Checklist**:
   - Check all 6 physical and regulatory criteria:
     1. Packaging intact and sealed
     2. Expiry date clearly legible and > 30 days
     3. Batch number matches manufacturer format
     4. Storage conditions compliant (ambient room temp)
     5. No physical discoloration, dampness, or damage
     6. Genuine manufacturer labeling
   - Select **Approve** and add optional verification notes.
5. **Inspect Cryptographic QR Passport**:
   - Once approved, the system generates a cryptographically signed HMAC-SHA256 digital passport and writes an immutable `VERIFICATION_APPROVED` event to the custody ledger.
   - Click **View QR Passport** or scan the QR code to open the public verification trace.

---

### Persona 3: The Verified NGO (Geo-Matching & Handover Reception)

1. **Login as NGO**:
   - Log in using a verified NGO account (e.g., Hope Healthcare Foundation).
2. **Post a Medicine Requirement**:
   - Go to **Requirements** (`/ngo/requirements`) and create a requirement for `Paracetamol 500mg` within a 25 km radius.
3. **Discover Geo-Matched Medicines**:
   - Open **Medicine Matches** (`/ngo/matches`).
   - The geospatial matching engine automatically surfaces the verified Paracetamol item based on coordinate proximity and quantity.
4. **Claim & Reserve**:
   - Click **Request Medicine**.
   - The item enters a 48-hour reservation hold, and a scheduled transfer manifest is created.
5. **Physical Handover Execution**:
   - The Donor opens their transfer screen and clicks **Generate Handover Pass** (a rolling single-use code `HND-XXXXXX` valid for 15 minutes).
   - The NGO opens `/ngo/transfers`, inputs the handover pass code, and inspects the physical medicines.
   - Complete the **4-Point Physical Checklist** (sealed packaging, label match, visual condition, temperature compliance).
   - Click **Confirm Reception**.
6. **Download Official Handover Receipt**:
   - Click **Download Handover Receipt (PDF)**. Notice the vector-rendered manifest containing SHA-256 ledger hash prefixes for every accepted item.

---

### Persona 4: The Platform Administrator (Analytics, Security & Reports)

1. **Login as Administrator**:
   - Log in with credentials from `seedAdmin.js` (e.g., `admin@medibridge.org`).
2. **Executive Analytics Dashboard** (`/admin/analytics`):
   - **Date Range Controls**: Toggle presets (`Last 7 Days`, `Last 30 Days`, `Last 90 Days`, `Year to Date`, `All Time`) or pick custom dates.
   - **KPI Overview**: Inspect 11 executive metrics with period-over-period trend percentages (Donations, Medicines, Auto-Screening Pass Rate, Pharmacist Approval Rate, Wastage Prevented Units, Active Donors, etc.).
   - **Interactive Charts**:
     - *Activity Timeseries*: Area chart showing daily, weekly, or monthly donation and handover trends.
     - *Verification Breakdown*: Stacked bar chart comparing Approvals, Rejections, and More-Info requests.
     - *Conversion Funnel*: Step-by-step conversion from Submission -> Screening -> Verification -> Matching -> Handover.
     - *Top Rejection Reasons*: Horizontal bar chart highlighting root causes.
     - *Expiry Risk Forecast*: 12-month projection of inventory expiration.
     - *Top Donated & Requested Medicines*: Direct demand vs supply comparison.
   - **Platform Health Card**: Real-time MongoDB collection counts, unread notifications, failed logins (last 24h), and locked accounts.
3. **User Management & Instant Session Revocation** (`/admin/users`):
   - Filter users by role (`donor`, `pharmacist`, `ngo`, `admin`) and status (`active`, `suspended`, `blocked`).
   - Select a user, click **Change Status**, and choose **Suspend** with a mandatory reason (minimum 10 characters).
   - In the background, `user.tokenVersion` is incremented. If the suspended user makes another request, their session is immediately rejected with 403 Forbidden.
4. **Audit Log & Masked IP Viewer** (`/admin/audit`):
   - Filter immutable audit logs by action, actor, or date range.
   - Notice that client IP addresses have their last octet masked (e.g., `103.21.54.xxx`) for GDPR/privacy compliance.
   - Click **Export CSV** to download a sanitized, UTF-8 BOM CSV with spreadsheet injection neutralization.
5. **Compliance & Platform Reports** (`/admin/reports`):
   - Select **Platform Summary (PDF)** and click **Generate Report**.
   - Download the official A4 vector PDF featuring executive KPI tables, drawn vector trend charts, funnel conversions, and statutory compliance disclaimers.
   - Select **Donations**, **Verifications**, or **Handovers** and export as high-speed streamed CSV.


---

### 2-Minute Demo: Smart Fraud Detection & Risk Monitor

1. **Create a Normal vs. Flagged Donation:**
   - Donor A submits a single standard medicine donation with a clear strip photo -> enters pharmacist queue unflagged (`low` risk).
   - Donor B submits 3 rapid donations in a row with an unusually high unit quantity (`120` strips) and uploads a visually matching copy of Donor A's strip photo -> flagged `high` risk (`DUPLICATE_PHOTO_CROSS_ACCOUNT` + `HIGH_SUBMISSION_VELOCITY` + `UNUSUAL_QUANTITY`), yet the submission still succeeds normally into `under_verification` with Donor B's account staying active.
2. **Pharmacist Triage (`/pharmacist/verification`):**
   - Click **Needs extra attention** (or choose sort **Risk First**) to filter flagged cards showing the neutral `High risk` badge.
   - Open the flagged donation -> point out the calm **Why this was flagged** hint panel and disclaimer (*"This is an automated hint, not a finding."*), with zero cross-donor identities or numeric scores exposed to the pharmacist.
3. **Admin Review & Clear (`/admin/risk`):**
   - Open **Risk monitor** from the Admin sidebar (or the `High-risk to review` card on `/admin/dashboard`).
   - Show the 30-day top-signal bar chart, click **Inspect**, review the score breakdown and donor history, and record a decision (`Cleared — looks normal`) with a 10+ character audit note, pointing out that automated risk hints never suspend or reject automatically.

---

## Demo 5 — Statistical Demand Forecast & Insufficient-Data Safeguards (`/ngo/forecast`, `/admin/forecast`)

> **Viva Note:** AI assists, human decides. This feature is a statistical estimate, not machine learning.

1. **Honest Insufficient-Data Screen (Fresh / Low-History NGO):**
   - Log in as a verified NGO with fewer than 6 months of requirements and open **Demand Forecast** (`/ngo/forecast`) from the sidebar.
   - Highlight the **Data readiness** progress bar (`2 of 6 months recorded`), the advisory disclaimer (`"Statistical estimate based on MediBridge activity. It can be wrong and does not change any matching or approval."`), and confirm zero invented forecast numbers appear when history is insufficient.
2. **Unlocked Statistical Estimate & Prefill (Mature Series):**
   - Once 6+ monthly periods (at least 4 non-zero) exist for a normalized medicine (e.g. `Paracetamol`), show the historical line vs. 3-month moving average chart, the dashed next-period **Estimate** point, rolling **Backtest error (MAPE)** comparison, and click **Create requirement from estimate** to jump straight into `/ngo/requirements` with medicine name and quantity pre-filled.
3. **Admin Platform Supply vs. Demand & Privacy-Safe Cities (`/admin/forecast`):**
   - Switch to **Admin** and open **Demand Forecast** (`/admin/forecast`).
   - Show platform demand vs. verified supply gap, explain why cities with fewer than 3 distinct contributing organizations stay hidden under **Regional overview (Privacy protected)**, and export the anonymized CSV report.

---

## Demo 6 — AI Vision Screening: Full-Form Scan & Multi-Photo Merge (`/donor/donate`)

1. **Multi-Photo Capture (Box Front + Strip Back):**
   - On **Donate Medicines -> Step 1**, click **Scan from photo** (`Tesseract.js` loads lazily on your device; zero external calls).
   - Pick the **box front** photo (`"Dolo 650 / Paracetamol Tablets IP 650 mg / 15 Tablets / Mfd. by: ABC Pharma Ltd"`), click **Add another side**, and pick the **strip back** photo (`"B.No. XY1234 MFG 08/2025 EXP 07/2027"`).
   - Click **Read all 2 photos** and watch sequential progress (`Reading photo 1 of 2...`).
2. **Review Table & One-Click Fill:**
   - Show the extracted review table with high/medium rows ticked by default (name, strength, generic, manufacturer, dosage form tablet, 15 units per pack, batch, expiry, manufacturing) and any low-confidence row unticked (`Possible match, please verify`).
   - Click **Fill the form**: all ticked fields populate in one action with `"Filled by scan, please verify"` badges, while **Donation Quantity** and **Packaging Condition** stay intentionally empty and highlighted (`"Please enter this yourself"`), with cursor focus on quantity.
3. **Human Verification & Pharmacist Transparency:**
   - Enter quantity and choose **Sealed & Intact**, edit one scanned field to show its badge clears immediately (`scan_edited`), advance to Step 2 (both scanned photos auto-attach), and later open **Pharmacist Verification** (`/pharmacist/verification`) to show `"Prefilled by scan"` chips alongside unedited scan values.

---

## Platform Governance Controls (Part 0 Foundation)

- **Zero-Cost Feature Flags (`/api/public/config`):** Inspect `features` in the public config payload (`push`, `emailDigest`, `pickups`, `inventory`, `ratings`, `abuseReports`, `disposal`, `impactPublic`); disabling any `FEATURE_*` env variable hides its UI surface cleanly and returns HTTP `404` on its API routes without affecting core verification, matching, or handover flows.

---

## Demo 7 — Multi-Language Switching (`en`, `hi`, `mr`)

1. **Instant Public & Auth Switching:** On `/`, click the top navbar language switcher and toggle **English → हिन्दी → मराठी**. Confirm instant updates without reload, `<html lang>` changes, and localized **English prevails** banners on `/terms` and `/privacy`.
2. **Account Persistence Across Reloads:** Sign in, switch language from the dashboard topbar or **Profile** (`/profile`) language selector (`PATCH /api/users/me`), reload the browser, and confirm the preferred language remains active across role workflows.
3. **Receipts & Regulatory Consistency:** Open any completed handover or **Admin → Reports**, confirm UI labels render in Hindi/Marathi while downloadable PDF receipts / CSV exports display the English-record note.

---

## Demo 8 — Installable PWA, Offline Shell & Safe Update Prompt

1. **Installability & First-Action Prompt:** Sign in, perform any first action (e.g., save/update profile or draft), and observe the localized **Install MediBridge** prompt (`Android/Desktop` native install button or `iOS Safari` Share + Add to Home Screen visual guide). Notice it stays hidden on `/ngo/handover/scan`, when dismissed (for 30 days), or inside standalone mode.
2. **Offline Resilience Without Unsafe Queuing:** Toggle DevTools **Offline** -> confirm the sticky offline banner renders, cached public routes (`/`, `/about`) remain readable, and Donate/Verify/Handover write buttons are safely disabled.
3. **SW Update / Version Guard:** When a new build is deployed or `GET /api/public/config` advertises a newer `appVersion`, confirm the `"New version available. Reload"` banner updates the active worker only on click.

---

## Demo 9 — Web Push Notification Settings & Daily Email Digest

1. **Opt-In Device Activation (`/profile?tab=notifications`):** Sign in, open **Profile → Notifications**, confirm zero browser permission prompts fire automatically on page load, click **Enable notifications on this device**, accept the browser prompt, and confirm `"This device"` appears under Registered Devices.
2. **Granular Controls & Quiet Hours:** Toggle specific alert categories (`handover`, `safety`, etc.), keep **Quiet hours (22:00 - 07:00 IST)** active, enable **Daily email summary**, and confirm **Security & account emails** stays locked **Always on**.
3. **Logout Cleanup:** Click **Sign out** and confirm only the departing browser's push subscription is removed from the account so another user on a shared browser cannot receive prior alerts.

---

## Demo 10 — Pickup Scheduling, Calendar Export & No-Show Resolution

1. **Negotiate Meeting Time (`/donor/handovers/:id` & `/ngo/handovers/:id`):** After mutual match acceptance, donor sees their preferred time slot hint and proposes 1–3 IST slots (`07:00–21:00 IST`, `30–180` mins); NGO clicks **Confirm slot** on `/ngo/handovers/:id` (or **Matching → Accepted** compact pickup panel).
2. **Calendar Export & Upcoming Dashboard Widget:** Both sides see the **Confirmed pickup slot** countdown, click **Add to calendar (.ics)** to download `handover-TRF-....ics` (title + time + link only), and view the live **Upcoming pickups** card on the Donor and NGO dashboards.
3. **Reschedule & Post-Slot Resolution:** Demonstrate **Reschedule** (limit 2), hourly reminders (`POST /api/internal/jobs/hourly`), and post-meeting **Did the handover happen?** actions (**Done, go to QR handover**, **Reschedule**, **Report no-show**, **Cancel match**), then inspect **Admin → Handovers & Custody → Pickups & No-Shows** for 60-day counters.

---

## Demo 11 — NGO Inventory & Anonymized Dispensing Log (`/ngo/inventory`, `/admin/inventory`)

1. **Handover-to-Inventory Auto-Creation:** Complete a physical handover QR receipt for an NGO (`8` received strips) and open **Inventory** (`/ngo/inventory`) in the NGO sidebar — verify the lot appears automatically sorted by FEFO expiry priority with stock progress bar and policy banner (*"MediBridge records stock for transparency; the organization is responsible for lawful dispensing."*).
2. **Anonymized Dispensing, PII Guard & Reversal:** Click **Dispense**, show that **Confirm dispense** stays disabled until **Licensed practitioner supervision** is ticked, demonstrate that entering a phone number/email in the note returns a `422` privacy guard, submit an anonymized OPD dispense, then open **Log** drawer to inspect the append-only timeline and reverse within 48h.
3. **Write-Off, CSV/PDF Report & Admin Overview:** Write off expired/remaining units (`reasonCode`), download the English CSV or PDF ledger, and switch to **Admin → NGO Inventory** (`/admin/inventory`) to inspect aggregated organization counts with zero patient or beneficiary data.

---

## Demo 12 — Ratings, Anonymized NGO Feedback & Safety Reports (`/ngo/dashboard?tab=feedback`, `/admin/safety`)

1. **Completed Handover Rating & Threshold Privacy:** Complete a handover, submit a donor -> NGO rating (tags + PII-checked comment), and inspect **/donor/nearby** — confirm organizations with fewer than 3 ratings honestly show `"Not enough ratings yet"`; after 3 distinct donor ratings, numeric rating averages and anonymized comments unlock on **NGO Dashboard → Feedback**.
2. **Confidential NGO -> Donor Assessment & Safety Reporting:** On **/ngo/handovers/:id**, submit a confidential NGO -> donor rating (displaying the notice that only MediBridge admins can see it and it never alters risk scores), then click **Report a problem** on the handover, nearby org, claim, donation, or verification screen — observe the prominent `"If anyone is in immediate danger, call 112."` banner and `ABR-YYYY-XXXXXX` tracking code.
3. **Human-Only Admin Safety & Moderation Desk (`/admin/safety`):** Open **Safety reports** in the Admin sidebar, inspect urgent safety reports (`unsafe_or_fake_medicine`, `harassment`), log an internal admin note + update status to `resolved` (deep-linking to Users / Matching / Donations as needed with zero auto-suspension), and test **Hide / Restore rating** in the **Ratings moderation** tab.

---

## Demo 13 — Safe Disposal & Take-Back Flow (`/disposal`, `/admin/disposal-points`)

1. **Honest Empty Public Directory & Guidance (`/disposal`):** Visit `/disposal` from the public footer before points exist and observe `"General guidance only. Follow your local authorities' rules."` paired with the honest empty state (`"No disposal points are listed yet in this area..."`).
2. **Admin Curates & Audits Take-Back Points (`/admin/disposal-points`):** Sign in as Admin, open **Disposal points** in the sidebar, click **Add disposal point**, drop a pin on the map picker with address autofill, record **How this was verified** and **Last verified on** (showing 180-day re-verification reminders when older), and save.
3. **Donor Self-Declared Disposal & Anonymized Admin Log:** Open any donation with a `rejected` or `expired` item on `/donor/donations/:id`, review the **Dispose safely** card, pick the nearby curated point, tick the confirmation checkbox, and submit to mint a `DSP-YYYY-XXXXXX` self-declared record (status transitions to `disposed`, `CUSTODY_EVENT_TYPES.DISPOSED` written), or optionally link a disposal record inside NGO Inventory **Write off**, then inspect **Admin → Disposal → Self-declared records** (`/admin/disposal`).

---

## Demo 14 — Public Impact Dashboard (`/impact` & Home Live Impact Strip)

1. **Honest Zero-State Before Activity:** On a clean database, visit `/` or `/impact` and highlight `"We are just getting started. Be among the first to join"` with direct **Register account**, **Learn how NGOs join**, and **Verify a medicine ID** CTAs (zero placeholder numbers).
2. **Real Platform Aggregates & Safety Rigor:** After completing donations and handovers, show the **Home** Live Impact strip updating from `/api/public/impact`, click **View public impact**, inspect count-up hero totals (`Donor-declared` units, `Self-reported` clinic dispensing, hidden `< 3` city cells), open **Safety rigor** (`"X items were stopped before reaching a patient"`), view the IST monthly bar chart, and expand **How we count** to explain honest measurement boundaries (zero estimated rupee or `"lives saved"` claims).
3. **Share, Export CSV & Multi-Language:** Switch months (`6m`/`12m`/`24m`), click **Copy link**, click **Download data (CSV)** to save `medibridge-impact-12m.csv`, and toggle `English` / `हिन्दी` / `मराठी`.

---

## Demo 15 — Complete 6-Minute Evaluator Flow (Parts 1–8 End-to-End)

| Minute | Feature & Route | Key Evaluator Proof |
| :--- | :--- | :--- |
| **0:00 – 0:45** | **Multi-Language (`en` → `hi` → `mr`)** on `/` | Switch navbar selector without reload; verify Devanagari matras (`Noto Sans Devanagari`) and `<html lang>` change cleanly; check **English prevails** banner on `/terms`. |
| **0:45 – 1:30** | **Install PWA & Offline Shell** on `/` / DevTools | Show Web App Manifest + `sw.js` icons generated via `sharp`, toggle **Offline** -> verify offline banner disables donate/handover writes safely without queuing fake writes. |
| **1:30 – 2:15** | **Web Push Opt-In** on `/profile?tab=notifications` | Confirm zero auto-permission prompt on load, subscribe `"This device"`, show 22:00–07:00 IST quiet hours + `Daily email summary` toggle, and verify sign-out removes only this device. |
| **2:15 – 3:15** | **Pickup Scheduling & QR Handover** on `/donor/handovers/:id` → `/ngo/handovers/:id` | Donor proposes 1–3 IST slots, NGO confirms `PKP-...`, export `.ics` (`MediBridge handover` without address/phone), then complete live QR scan -> `"Verification in progress"` hold -> 4-point receipt. |
| **3:15 – 4:15** | **NGO Inventory & Anonymized Dispense** on `/ngo/inventory` | Show newly created FEFO lot (`qtyReceived = receivedQuantity`), require practitioner confirmation to log an OPD dispense (`piiFilter` blocks phone/email), inspect append-only log + 48h reversal. |
| **4:15 – 5:00** | **Rating & Safety Report** on handover & `/admin/safety` | Submit donor -> NGO rating (hidden under `< 3` threshold), open **Report a problem** showing `"If anyone is in immediate danger, call 112."`, inspect Admin triage desk. |
| **5:00 – 5:30** | **Safe Disposal & Curated Take-Back** on `/donor/donations/:id` & `/disposal` | Declare disposal on a rejected/expired item (`DSP-...`, `DISPOSED` custody event), then browse public curated `/disposal` directory + `"General guidance only"` banner. |
| **5:30 – 6:00** | **Public Impact Dashboard** on `/` → `/impact` | Click Home Live Impact strip -> `/impact`, show count-up hero totals (`Donor-declared`, `Self-reported`), safety stop count, IST chart, **How we count** accordion, and CSV download. |

---

## Demo 16 — AI Assist Pack Overview (Fail-Safe Guardrails & Controls)

1. **Feature Flag Parity (`/api/public/config`):** Inspect the `features` object in `GET /api/public/config` showing all 11 AI Assist toggles enabled by default (`nameNormalization`, `dupWarning`, `pharmacistAssist`, `imageQuality`, `matchRanking`, `routingSuggestions`, `anomalyAlerts`, `labelLang`, `categories`, `helpAssistant`, `photoCompare`).
2. **Honest Human-First Labeling (`AssistHint`):** Show that every assistive element uses standardized `"Suggestion"` / `"Hint"` badges with the disclaimer *"Automated hint. It can be wrong. A person always decides."* — never modifying screening rules, checklists, or safety decisions.

---

## Demo 17 — AI Assist Pack Part 1 (Name Normalization, Smart Search & Admin Aliases)

1. **Typo & Generic Suggest (Donor / NGO):** In **Donate Medicines** or **NGO Requirements**, type a minor typo (`Percetamol`) to see the non-auto-applied **"Did you mean Paracetamol?"** button, or type `Dolo` to see the advisory `Same active ingredient: paracetamol` badge.
2. **Smart Search (`"Including similar names"`):** Search `Crocin` in **NGO Find Medicines** or **My Donations** to find matching `Dolo 650mg` entries linked via active generic `paracetamol`, displaying the `"Including similar names"` `AssistHint` chip.
3. **Admin Alias Dictionary (`/admin/names`):** Open **Medicine names** in the Admin sidebar, review `"Unmapped names"` counts, map an entry with a required review note, verify the audit trail entry, and download the CSV export.

---

## Demo 18 — AI Assist Pack Part 2 (Donor Early Duplicate Warnings)

1. **Duplicate / Near-Duplicate Detection (`/donor/donate` Step 1):** Enter a medicine name, batch number (including 1-character typo or space/hyphen differences), and expiry month matching a previous non-cancelled donation from the same donor.
2. **Amber Inline Banner & Action Links:** Show the amber inline warning displaying the matched `DON-...` code and status, **"Edit existing"** link, and **"Continue anyway"** button on `likely`/`similar` items (while `exact` duplicates warn that the server will reject at submission). Verify intra-draft duplicate card warnings appear immediately as well.

---

## Demo 19 — AI Assist Pack Part 3 (Photo Quality Hints)

1. **Pre-OCR & Step 2 Non-Blocking Quality Warnings (`/donor/donate`):** Select a blurry or dim strip photo in **Scan from photo** or Step 2 photo upload — point out the immediate on-device `ImageQualityNotice` (`"Photo looks blurry — OCR text reading may be unreliable."` before OCR, zero layout shift slot in Step 2) offering **"Retake"** or **"Use anyway"** without ever blocking submission or OCR.
2. **Pharmacist Quality Chip (`/pharmacist/verification`):** Upload a flagged photo via **"Use anyway"**, submit the donation, and open it in the Pharmacist Verification Panel to show the informational **"Photo may be blurry"** `AssistHint` chip underneath that photo thumbnail.

---

## Demo 20 — AI Assist Pack Part 4 (Pharmacist Assist Panel: Photo vs Form)

1. **Manual On-Device Compare (`/pharmacist/verification/:id`):** Open a claimed donation, inspect the **Compare form with photo** panel inside `ItemReviewCard` (showing Part 3 quality hints if present and zero auto-running OCR on mount), and click **Read the photos**.
2. **Character Diff, Confusion Tag & Double-Check Hints:** Observe the summary banner (`"X fields match, Y possible mismatch, Z not found"`), inline character diff highlighting differing characters (with **Possible O/0 reading confusion** when applicable), `"Unclear"` status for low-confidence reads, the **Things to double check** tooltip list (batch/year/name mismatches, dosage-form contradiction, unflagged restricted/cold-chain text), **Zoom** lightbox button, and confirm checklist toggles remain manually controlled and zero OCR readings persist on reload.

---

## Demo 21 — AI Assist Pack Part 5 (Behaviour-Aware Fair Match Ranking)

1. **Fair Donor-Facing Chips & "Why this order" (`/donor/nearby`):** Open Nearby Organizations as a donor -> verify experienced responsive organizations show **"Usually responds within a day"** while newer organizations (< 5 decided claims) fairly receive **"Not enough history yet"** (with neutral `5/10` ranking weight, zero raw percentages or negative labels). Expand **Why this order** to inspect the `45/15/15/15/10` weights and deterministic tie-breakers (`score -> distance -> name`).
2. **NGO & Admin Private Stats (`/ngo/dashboard`, `/admin/analytics`):** Log in as a verified NGO to view **"Your response stats"** (180-day donor offers, acceptance rate, median response hours, handover completion rate, and `< 5` neutrality note), then switch to **Admin → Analytics → Verified Organizations Activity** to inspect the platform-wide `Match Behavior` & `Completion (180d)` columns.

## Demo 22 — AI Assist Pack Part 6 (Expiry-Aware Routing Suggestions)

1. **Donor "Expiring soon" Suggestions (`/donor/donations/:id` & `/donor`):** View an approved donation containing an unreserved medicine expiring within 45 days -> inspect the **Expiring soon** card listing up to 3 matched verified organizations, distances, typical response hours (only when sample ≥ 5), and tight-timeline feasibility warnings -> click **Offer to this organization** to confirm the Offer Modal opens prefilled without automatically submitting any claim.
2. **NGO Chip & Admin Worklist (`/ngo/find`, `/admin/expiry`):** Toggle **Expiring soon** on **Find Medicines** to focus near-expiry offers soonest-first, then open **Admin → Expiry Tracker → Expiring unmatched donations** to inspect codes-only unmatched items and bracket counts.

## Demo 23 — AI Assist Pack Part 7 (Admin Anomaly Alerts)

1. **Admin Alerts Overview (`/admin/anomalies`):** Open **Alerts** in the Admin sidebar -> verify the baseline data-health banner (`Alerts start after 14 days of data: X of 14 days collected`) or empty state (`No unusual activity detected`), inspect alert cards with baseline-vs-value bars, filter by type/severity/status, follow deep links to Verification/Handovers/Users, and acknowledge or resolve an alert with an operator note.

## Demo 24 — AI Assist Pack Part 8 (Hindi & Marathi OCR Label Support)

1. **Lazy Label Language Selector (`/donate`):** Open the on-device Medicine Scanner -> verify `"Label language"` defaults to **English (default)** (`eng`) with zero Hindi/Marathi download -> switch to **English + Hindi** (`eng+hin`) or **English + Marathi** (`eng+mar`), inspect the one-time download size & metered-connection notice, scan a bilingual/Devanagari medicine label, and confirm Devanagari digits (`१२/२०२८`) normalize cleanly while every result shows the `"Low/Medium — please verify"` badge and honesty banner.

## Demo 25 — AI Assist Pack Part 9 (Auto-Categorization)

1. **Donor Suggestion Chip & Unticked OCR Row (`/donate`):** Enter a known medicine (e.g., `Dolo 650`) to see `"Suggested category: Analgesic / Antipyretic"` -> click **Apply suggestion** (`categorySource: suggested`) or override via dropdown (`manual`), or scan a label and inspect the unticked-by-default `"Suggested Category"` row in `OcrResultCard`. Unknown compounds display no suggestion.
2. **Pharmacist, NGO Filter & Admin Analytics:** Inspect the read-only category pill in **Pharmacist Verification**, filter by class (`Antibiotic`, etc.) on **Find Medicines** (`/ngo/find`), and view counts-only category totals with `< 3` small-cell privacy suppression on **Admin → Analytics** (`/admin/analytics`).

## Demo 26 — AI Assist Pack Part 10 (Rule-Based Help Assistant)

1. **Dashboard Help Guide (`HelpWidget` in Topbar):** Click **Help** in the topbar -> inspect the `"This is an automated help guide, not medical advice."` notice -> test `"Why was my donation rejected?"` to see your own stored screening/pharmacist/receipt reason codes (`SHELF_LIFE_TOO_SHORT`, etc.) and click **Was this helpful?**.
2. **Safety Guardrails, Role FAQs & Quick Actions:** Ask a clinical dosage question (`safety_medical_redirect`), an emergency (`"Call 112"`), an unknown phrase (top-3 FAQs + `"Contact admin / Report a problem"`), use donor quick shortcuts (`Open my latest donation`, `Generate handover QR page`, `Find nearby NGOs`), and view Admin counts-only topic breakdown on **Admin → Analytics** (`/admin/analytics`).

## Demo 27 — AI Assist Pack Part 11 (Admin Side-by-Side Similar Photos)

1. **Flagged Duplicate Photo Inspection (`/admin/risk/:donationId`):** Inspect a donation carrying `DUPLICATE_PHOTO_CROSS_ACCOUNT` or `DUPLICATE_PHOTO_SAME_DONOR` -> expand **Similar photos detected** showing the flagged photo beside up to 6 perceptual-hash matches with Hamming distance (`Hamming d=...`), Part 3 image quality chips, anonymized matching donor code (`DNR-XXXXXX`, zero email/phone/name), swipe compare slider, zoom lightbox, and link to the matching donation's Risk Detail.

AI assists, human decides.

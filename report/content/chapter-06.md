# CHAPTER 6: IMPLEMENTATION AND USER INTERFACE WALKTHROUGH

All user interface captures presented in this chapter were recorded against an isolated local MongoDB Memory Replica Set seeded exclusively with synthetic demonstration records (`Demo Donor`, `Demo Pharmacist`, `Demo Care Clinic`, `Sahyog Health Trust`, `Demo Admin`) and programmatically generated blister-pack graphics (`Dhule`, `Maharashtra`). Complete capture metadata across all `46` raw desktop (`1440x900 px`) and mobile (`390x844 px`) views is cataloged in `report/screenshots/SCREENSHOT_LIST.md`.

## 6.1 Public Transparency, QR Passport Verification, and Localization

Unauthenticated citizens inspect compliance criteria, verify approved medicine batches via immutable public QR passport links (`/verify/MED-*`), locate municipal pharmaceutical take-back sites (`/disposal`), and review platform impact counters (`/impact`) (**Figure 6.1** and **Figure 6.2**). Switching languages dynamically translates all `4,636` UI keys into Hindi and Marathi using Noto Sans Devanagari typography (**Figure 6.3**).

[FIG_PAIR src1="screenshots/raw/01-public-home.png" src2="screenshots/raw/03-public-verify.png" num="6.1" caption="Public Interfaces: (a) Landing Hero and Workflow Summary; (b) Public QR Medicine Passport Timeline"]

[FIG_PAIR src1="screenshots/raw/04-public-disposal.png" src2="screenshots/raw/05-public-impact.png" num="6.2" caption="Public Civic Tools: (a) Curated Municipal Safe Disposal Map; (b) Public Impact & Methodology Counters"]

[FIG_PAIR src1="screenshots/raw/08-public-home-hindi.png" src2="screenshots/raw/09-public-disposal-marathi.png" num="6.3" caption="Multilingual Interfaces: (a) Public Landing Page in Hindi; (b) Safe Disposal Center Finder in Marathi"]

## 6.2 Household Donor Portal and On-Device Scan Assist

Authenticated donors manage active submissions, expiring items, offers, and scheduled QR handovers (**Figure 6.4**). Inside Step 1 of `/donor/donate`, typing `"Dolo 650"` resolves normalized keys (`paracetamol`) and suggests therapeutic class `analgesic_antipyretic`, while **Scan from photo** opens the on-device Tesseract.js scanner with **English**, **English + Hindi**, and **English + Marathi** language packs (**Figure 6.5**). Deterministic screening alerts (`SHELF_LIFE_TOO_SHORT`), nearby verified NGO maps, live single-use handover passes, and the rule-based **Help Guide** are shown in **Figure 6.6** and **Figure 6.7**.

[FIG_PAIR src1="screenshots/raw/10-donor-dashboard.png" src2="screenshots/raw/13-donor-donations.png" num="6.4" caption="Donor Workspace: (a) Overview Dashboard with Expiry Alerts; (b) Donations Directory"]

[FIG_PAIR src1="screenshots/raw/11-donor-donate-step1.png" src2="screenshots/raw/12-donor-ocr-scan-panel.png" num="6.5" caption="Donation Intake: (a) Wizard Step 1 with Therapeutic Category Suggestion; (b) On-Device OCR Label Reader"]

[FIG_PAIR src1="screenshots/raw/14-donor-donation-detail.png" src2="screenshots/raw/15-donor-nearby.png" num="6.6" caption="Donor Tracking & Discovery: (a) Batch Detail with Screening Flag; (b) Nearby Verified Clinics Map"]

[FIG_PAIR src1="screenshots/raw/19-donor-handover-qr.png" src2="screenshots/raw/21-donor-help-assistant.png" num="6.7" caption="Donor Coordination: (a) Live Single-Use Handover QR Pass; (b) Deterministic Rule-Based Help Assistant"]

## 6.3 Pharmacist Workbench and NGO / Clinic Operations

Approved pharmacists claim pending batches inside a FIFO queue and audit each item using the mandatory 6-point checklist alongside the opt-in client-side OCR **Compare form with photo** Assist panel (**Figure 6.8**). Verified partner dispensaries search approved local stock (`up to 500 km`, category and `<= 45 days` expiry filters), scan single-use handover tokens (**Figure 6.9**), track clinic FEFO lots, and view baseline-guarded seasonal forecasts (**Figure 6.10**).

[FIG_PAIR src1="screenshots/raw/23-pharmacist-queue.png" src2="screenshots/raw/24-pharmacist-verify-detail.png" num="6.8" caption="Pharmacist Workbench: (a) Pending and Claimed Queue; (b) 6-Point Checklist and Photo-vs-Form Assist Panel"]

[FIG_PAIR src1="screenshots/raw/27-ngo-find-medicines.png" src2="screenshots/raw/30-ngo-handover-scan.png" num="6.9" caption="NGO Supply & Intake: (a) Geo-Filtered Find Medicines; (b) Handover Pass QR/Manual Intake"]

[FIG_PAIR src1="screenshots/raw/31-ngo-inventory.png" src2="screenshots/raw/29-ngo-forecast.png" num="6.10" caption="NGO Dispensary Operations: (a) FEFO Inventory Lot Register; (b) Demand Forecast Baseline View"]

## 6.4 Admin Risk Governance and Mobile Responsiveness

Administrators audit cross-account perceptual hash (`DUPLICATE_PHOTO`) alerts alongside anonymous reference codes and interactive comparison sliders (`35-admin-risk-similar-photos.png`), review hourly z-score anomaly alerts, curate medicine name aliases, inspect analytics charts, and verify `390x844 px` mobile responsiveness (**Figure 6.11** and **Figure 6.12**).

[FIG_PAIR src1="screenshots/raw/34-admin-risk-list.png" src2="screenshots/raw/35-admin-risk-similar-photos.png" num="6.11" caption="Admin Fraud Governance: (a) Risk Monitor Queue; (b) Side-by-Side Perceptual-Hash Photo Comparison"]

[FIG_PAIR src1="screenshots/raw/36-admin-anomalies.png" src2="screenshots/raw/45-mobile-donor-help.png" num="6.12" caption="Platform Alerts & Mobile UX: (a) Hourly Anomaly Alerts Desk; (b) 390x844 px Mobile Help Assistant Drawer"]

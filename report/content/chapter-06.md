# CHAPTER 6: USER INTERFACE AND RESULTS

This chapter presents the implemented UI across Public, Donor, Pharmacist, NGO, and Admin roles using desktop and mobile captures from an isolated test database seeded with a **demonstration dataset** (`Demo Donor`, `Demo Pharmacist`, `Demo Care Clinic`, `Sahyog Health Trust`, `Demo Admin`, city `"Dhule"`, and synthetic `sharp`-generated pack labels; `46` captures indexed in `report/screenshots/SCREENSHOT_LIST.md`).

## 6.1 Public Discovery, Verification Passport, and Localization

Citizens inspect eligibility guidelines, verify approved batches via `/verify/MED-2026-000001`, locate take-back centers (`/disposal`), and view `/impact` (**Figure 6.1**, **Figure 6.2**), with full dynamic switching to Hindi and Marathi (**Figure 6.3**).

[FIG_PAIR src1="screenshots/raw/01-public-home.png" src2="screenshots/raw/03-public-verify.png" num="6.1" caption="Public Portals: (a) Landing Page Hero; (b) Public Verify QR Passport & Custody Record"]

[FIG_PAIR src1="screenshots/raw/04-public-disposal.png" src2="screenshots/raw/05-public-impact.png" num="6.2" caption="Civic Sustainability Views: (a) Municipal Disposal Finder Map; (b) Public Impact & Methodology"]

[FIG_PAIR src1="screenshots/raw/08-public-home-hindi.png" src2="screenshots/raw/09-public-disposal-marathi.png" num="6.3" caption="Multilingual UI: (a) Public Landing Page in Hindi; (b) Disposal Locator in Marathi"]

## 6.2 Donor Portal, OCR Scanner, and Handover Passes

Authenticated donors track donations and expiry alerts from `/donor/dashboard` (**Figure 6.4**). Entering `"Dolo 650"` inside Wizard Step 1 triggers normalized lookup (`paracetamol`) and `analgesic_antipyretic` class suggestion, while **Scan from photo** opens local **Tesseract.js** OCR supporting **English**, **Hindi**, and **Marathi** packs (**Figure 6.5**). Detail views surface `SHELF_LIFE_TOO_SHORT` notices alongside nearby verified clinic maps, single-use handover QR passes, and the rule-based **Help Guide** (**Figure 6.6**, **Figure 6.7**).

[FIG_PAIR src1="screenshots/raw/10-donor-dashboard.png" src2="screenshots/raw/13-donor-donations.png" num="6.4" caption="Donor Workspace: (a) Dashboard & Expiry Alerts; (b) Donations Status Directory"]

[FIG_PAIR src1="screenshots/raw/11-donor-donate-step1.png" src2="screenshots/raw/12-donor-ocr-scan-panel.png" num="6.5" caption="Intake Flow: (a) Donate Wizard Step 1; (b) On-Device OCR Panel with Language Selector"]

[FIG_PAIR src1="screenshots/raw/14-donor-donation-detail.png" src2="screenshots/raw/15-donor-nearby.png" num="6.6" caption="Screening & Proximity: (a) Item Screening Feedback; (b) Nearby Verified NGOs Map"]

[FIG_PAIR src1="screenshots/raw/19-donor-handover-qr.png" src2="screenshots/raw/21-donor-help-assistant.png" num="6.7" caption="Donor Coordination: (a) Live 15-Minute Handover QR Pass; (b) Rule-Based Help Assistant"]

## 6.3 Pharmacist Workbench and NGO Clinic Operations

Licensed pharmacists claim pending donations, inspect flash-glare hints and client-side OCR diffs (**Figure 6.8**), and verify the 6-point checklist. Verified NGOs filter local stock (`<= 45d` expiry), verify handover QR/manual passes, manage FEFO inventory lots, and inspect guarded demand forecasts (**Figure 6.9**, **Figure 6.10**).

[FIG_PAIR src1="screenshots/raw/23-pharmacist-queue.png" src2="screenshots/raw/24-pharmacist-verify-detail.png" num="6.8" caption="Pharmacist Review: (a) Pending Queue; (b) 6-Point Checklist & Photo-vs-Form Assist Panel"]

[FIG_PAIR src1="screenshots/raw/27-ngo-find-medicines.png" src2="screenshots/raw/30-ngo-handover-scan.png" num="6.9" caption="NGO Operations: (a) Find Medicines Geo-Search; (b) Handover Pass Intake Scanner"]

[FIG_PAIR src1="screenshots/raw/31-ngo-inventory.png" src2="screenshots/raw/29-ngo-forecast.png" num="6.10" caption="Dispensary Tools: (a) FEFO Inventory Lot Register; (b) Demand Forecast Baseline Panel"]

## 6.4 Admin Risk Monitoring and Mobile Responsiveness

Admins inspect `DUPLICATE_PHOTO` signals (`dHash` Hamming distance, anonymous donor codes, comparison slider), review hourly statistical anomalies, and verify responsive `390x844 px` drawers (**Figure 6.11**, **Figure 6.12**).

[FIG_PAIR src1="screenshots/raw/34-admin-risk-list.png" src2="screenshots/raw/35-admin-risk-similar-photos.png" num="6.11" caption="Admin Risk Desk: (a) Flagged Queue; (b) Side-by-Side Perceptual-Hash Photo Compare"]

[FIG_PAIR src1="screenshots/raw/36-admin-anomalies.png" src2="screenshots/raw/45-mobile-donor-help.png" num="6.12" caption="Alerts & Mobile UX: (a) Statistical Anomaly Desk; (b) 390x844 px Mobile Help Drawer"]

In summary, end-to-end demonstration captures across all five user roles confirm consistent light healthcare styling, multilingual rendering, non-blocking assistive hints, and responsive layouts.

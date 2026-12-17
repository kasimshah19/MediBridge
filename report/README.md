# MediBridge Final-Year Project Report Build & Verification Guide

This folder contains the reproducible build pipeline and source files for the **MediBridge** Final-Year Project Report (`MediBridge_Final_Report.docx` and `MediBridge_Final_Report.pdf`), built directly from repository analysis (`report/build/ANALYSIS.md`), counted source metrics (`report/build/facts.json`), and isolated demo test captures.

## 1. Prerequisites & Installed Tools
- **Node.js `v24+` & npm**: runs repository fact collection, Mermaid diagram generation, Playwright demo screenshots, CSV table compilation, and orchestration.
- **Mermaid (`report/node_modules/mermaid`, `^13.0.0`)**: installed locally inside `report/` only (`npm --prefix report install mermaid`), zero application package changes.
- **Python `3.13+`**: with `python-docx`, `pymupdf` (`fitz`), `pillow`, and `lxml`.
- **Microsoft Word (`Office 16.0`) / LibreOffice**: updates Word `TOC`, `LOF`, `LOT`, and `PAGE` fields cleanly and exports embedded-font PDF. *(On this Windows host, winget LibreOffice installation timed out, so headless Microsoft Word COM handled TOC refresh and embedded PDF export; no font substitution occurred — Times New Roman & Consolas embedded directly.)*

## 2. Rebuild Commands
Run sequentially from `d:/MediBridge` (`report/package.json`):
```bash
npm --prefix report run report:facts        # Collect repo facts + render logo.png -> report/build/facts.json (append -- --run-tests to execute suites live)
npm --prefix report run report:diagrams     # Render all 19 Mermaid .mmd diagrams -> PNG (240 dpi) + SVG
npm --prefix report run report:screenshots  # Seed isolated MongoMemoryReplSet + capture 46 demo screenshots
npm --prefix report run report:tables       # Export 27 CSV tables into report/tables/
npm --prefix report run report:docx         # Build MediBridge_Final_Report.docx (A4, TNR 12pt, 3cm left binding margin)
npm --prefix report run report:pdf          # Refresh TOC/LOF/LOT/PAGE fields & export MediBridge_Final_Report.pdf
npm --prefix report run report:check        # Assert [30..35] pages, all 9 chapters start at top of new page, TOC sync, fonts & hygiene
```
Or execute the entire pipeline end-to-end:
```bash
npm --prefix report run report:all
```

## 3. Allowed Placeholders & How to Fill Them
Pre-filled details: **Ahinsa Institute of Computer Technology, Dondaicha**, **Dr. Babasaheb Ambedkar Technological University (DBATU), Lonere** (affiliation), **2026-2027** Academic Year, **Miss Harshada Savkare** (Project Guide), **Dr. N. S. Patil** (Principal), and all four team members with 14-digit PRNs (`Fakir Mohammad Kasim Salim Shah` — `23053651251050`, `Mohammad Sohel Jalil Ahmad` — `23053651251048`, `Shaikh Ammar Shaikh Vajid` — `23053651251036`, `Khatib Faizan Attauddin` — `23053651251018`).

The ONLY placeholders permitted in [report.config.json](./config/report.config.json) are:
- `[TO BE FILLED: e.g. Bachelor of Technology in Computer Engineering]` (`degree`)
- `[TO BE FILLED: Department of Computer Engineering]` (`department`)
- `[TO BE FILLED: Head of Department Name]` (`hodName`)
- `[TO BE FILLED]` (`submissionDate`)

After filling these values in `report/config/report.config.json`, rebuild:
```bash
npm --prefix report run report:docx && npm --prefix report run report:pdf && npm --prefix report run report:check
```

## 4. How to Replace or Recapture Screenshots
All `46` captures in [SCREENSHOT_LIST.md](./screenshots/SCREENSHOT_LIST.md) were recorded against an isolated local test database (`MongoMemoryReplSet`) with synthetic accounts and `sharp`-generated pack labels. Run `npm --prefix report run report:screenshots` to regenerate everything cleanly, or overwrite any individual file in `report/screenshots/raw/` (`1440x900` desktop / `390x844` mobile) and re-run `report:docx`, `report:pdf`, and `report:check`.

## 5. Citations Flagged for Verification (`[verify]`)
Before final college binding, verify exact online access dates, statutory clause numbers, and publication details for Chapter 9 IEEE entries:
- `[1]` **Drugs and Cosmetics Act, 1940 and Rules, 1945** (latest CDSCO amendment citation).
- `[2]`, `[3]` **WHO Guidelines for Medicine Donations** (revised 2010) and **CDSCO** domestic pharmaceutical disposal circular title/date.
- `[5]`, `[6]`, `[8]`, `[9]` Official documentation URLs & latest revision years (**OWASP API Top 10**, **W3C WCAG 2.1**, **MongoDB**, **Express**, **React**, **Tesseract.js**, **sharp**, **Workbox**, **Playwright**).
- `[7]` **W. E. Winkler (1990)** exact SAS symposium page range and **Levenshtein (1966)** issue/page range if required by department.

## 6. Discrepancies Found Between Docs and Actual Code
During systematic repository analysis ([ANALYSIS.md](./build/ANALYSIS.md)), we trusted actual source code over outdated documentation and noted five discrepancies:
1. **Auto-Screening Shelf-Life Floor & Risk Decisions:** `docs/ARCHITECTURE.md` (line 81) states `"Expiry < 30d / Unsealed / High Risk"` are auto-rejected; actual code (`backend/src/services/screening.service.js`) enforces default `minShelfLifeDays = 90`, and risk scoring (`risk.service.js`) strictly emits non-blocking admin/pharmacist flags (never auto-rejects).
2. **Photo Compression Output Format:** `docs/TEST_REPORT.md` (line 72) describes `"Sharp WebP"` compression; actual `backend/src/services/storage.service.js` compresses uploaded photos into progressive **JPEG (`quality: 80`, max `1600x1600`)**.
3. **Database & ODM Versions:** `docs/TEST_REPORT.md` refers to Mongoose 8 / `bson@6` (`BUG-08` note); actual `backend/package.json` runs **`mongoose ^9.13.3`** and **`mongodb ^7.9.1`**.
4. **Collection & Test Counts:** `docs/ARCHITECTURE.md` (`9` collections) and `docs/TEST_REPORT.md` (`24` Jest / `3` Vitest suites from `2026-12-08`) predate the Tier-2 and 11-part AI Assist additions; actual codebase (`b48ba11`) contains **`28` Mongoose models**, **`53` Jest suites (`354` tests)**, **`41` Vitest files (`268` tests)**, and **`31` Playwright specs**.
5. **Dual Root README Files:** Both `README.md` (updated `2026-12-09`) and an earlier `README2.md` (`2026-11-21`) exist at repository root; report metrics use verified `facts.json` counts directly from source.

# MediBridge Final-Year Project Report Build & Maintenance Guide

This directory contains the reproducible build pipeline and source artifacts for the **MediBridge** Final-Year Project Report (`MediBridge_Final_Report.docx` and `MediBridge_Final_Report.pdf`), constructed strictly from verified repository counts (`report/build/facts.json`) and isolated demo database captures.

## 1. Prerequisites & Installed Tools
- **Node.js `v24+` & npm**: runs fact extraction, Mermaid diagram rendering, CSV table generation, and Playwright UI screenshot capture.
- **Mermaid (`report/node_modules/mermaid`)**: locally installed inside `report/` with zero modifications to application packages.
- **Python `3.13+`**: with `python-docx`, `pymupdf` (`fitz`), `pillow`, and `lxml`.
- **Microsoft Word (`Office 16.0`)** (primary on this workstation) or **LibreOffice `soffice`** (fallback): refreshes Word TOC, List of Figures, List of Tables, and PAGE fields before exporting embedded-font PDF. *(Note: LibreOffice installation via winget timed out during build setup; headless Microsoft Word COM updated all fields and exported the final PDF.)*

## 2. How to Rebuild Everything
Run scripts sequentially from `d:/MediBridge`:
```bash
npm --prefix report run report:facts        # Collect repo facts -> report/build/facts.json (pass -- --run-tests to execute Jest/Vitest/Lint/i18n/Security)
npm --prefix report run report:diagrams     # Render 19 Mermaid diagrams -> SVG + 240 DPI PNG
npm --prefix report run report:screenshots  # Spin up isolated MongoMemoryReplSet + seed demo users -> capture 46 UI PNGs
npm --prefix report run report:tables       # Export 22 CSV tables into report/tables/
npm --prefix report run report:docx         # Build MediBridge_Final_Report.docx (A4, TNR 12pt, 3cm left binding margin)
npm --prefix report run report:pdf          # Update TOC/LOF/LOT/PAGE fields & export MediBridge_Final_Report.pdf
npm --prefix report run report:check        # Verify page count [30..35], TOC/LOF/LOT sync, font embedding, hygiene & thumbnails
```
Or run the full assembly pipeline with:
```bash
npm --prefix report run report:all
```

## 3. Editing Institutional Placeholders
Edit `report/config/report.config.json` to replace remaining `[TO BE FILLED...]` values before college binding:
- `degree`, `department`, `university`, `academicYear`, `submissionDate`
- `hodName`, `principalName`
- `teamMembers[].enrollmentNumber` for `Kasim Shah`, `Mohammad Sohel`, `Ammar Shaikh`, and `Faizan Khatib`

Pre-filled metadata: `projectTitle`, `collegeName` (`Ahinsa Institute of Technology`), and `guideName` (`Prof. Hindi`). After editing `report/config/report.config.json`, run `npm --prefix report run report:docx && npm --prefix report run report:pdf && npm --prefix report run report:check`.

## 4. Re-Capturing or Replacing Screenshots
Running `npm --prefix report run report:screenshots` clears cookies/storage across role transitions and seeds fresh synthetic demonstration accounts (`demo.donor@example.com`, `demo.pharmacist@example.com`, `demo.clinic@example.com`, `admin@medibridge.org` in local memory only) with `Dhule` demo coordinates and synthetic `sharp`-generated blister-pack graphics. The complete capture index lives in [SCREENSHOT_LIST.md](./screenshots/SCREENSHOT_LIST.md). To replace any single image manually, overwrite the corresponding PNG under `report/screenshots/raw/` and rebuild `.docx` + `.pdf`.

## 5. Citations & Claims Flagged for Student/Guide Manual Verification (`[verify]`)
Before submitting to your university, please review the following external bibliographic details and regulatory references:
- `[1]` Exact Gazette amendment dates/clauses for **Drugs and Cosmetics Act, 1940** and **Drugs and Cosmetics Rules, 1945** cited in academic context.
- `[2]` **CDSCO** public circular citation title/year for unused/expired pharmaceutical household disposal guidelines.
- `[3]–[7], [13]–[14]` Latest online manual URLs / publication years for **MongoDB, Express, React, Tesseract.js, sharp, Workbox, Playwright**.
- `[8]` Verify author pagination details (`pp. 354–359` or exact SAS symposium reference) if required by your department for W. E. Winkler (1990) and V. I. Levenshtein (1966).
- **Compliance & Translation Disclaimer:** Legal/compliance templates (`Terms`, `Privacy`), Hindi/Marathi clinical wording (`4,636` i18n keys), and `devanagariLabelKeywords.json` have been verified technically; confirm native-speaker and faculty/counsel approval if publishing beyond academic demonstration.

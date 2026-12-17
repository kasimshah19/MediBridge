# CHAPTER 8: LIMITATIONS, REGULATORY COMPLIANCE, AND FUTURE SCOPE

## 8.1 Prototype Limitations and Regulatory Caveats

MediBridge is an academic engineering prototype; public citizen deployment requires legal and clinical governance beyond application source code (**Table 8.1**):
1. **Statutory Licensing:** Redistribution of medicines in India is governed by the **Drugs and Cosmetics Act, 1940** and **Rules, 1945**, necessitating formal regulatory approvals and automated state pharmacy council registry checks.
2. **Cold-Chain & Biologics:** Unmonitored domestic storage bars insulin/refrigerated biologics (`COLD_CHAIN_NOT_ACCEPTED`, `INJECTION_NOT_ACCEPTED`).
3. **Localization & Legal Review:** All `4,636` UI strings (`en/hi/mr`), `6` Devanagari OCR keyword groups, and student Terms/Privacy documents require review by native pharmacists and legal counsel before public launch.
4. **Mobile Payload Headroom:** Throttled mobile Lighthouse performance (`67`) highlights optimization potential in Noto Sans Devanagari subsetting.

[TABLE src="tables/table_20_compliance_checklist.csv" num="8.1" caption="Regulatory, Clinical, and Operational Caveats Required Before Public Deployment"]

## 8.2 Disclosure of AI-Assisted Development Tools

In accordance with academic integrity norms, **Google Antigravity** (AI coding assistant) assisted with code scaffolding, test boilerplate generation, Mermaid scripting, and automated report assembly checks. Every architectural invariant, safety boundary, threshold calibration, repository fact audit, and verification run was designed, reviewed, and signed off directly by the student authors (`Kasim Shah`, `Mohammad Sohel`, `Ammar Shaikh`, `Faizan Khatib`) under **Prof. Hindi**. Zero external AI/LLM APIs operate at runtime (`OCR_GEMINI_ENABLED=false`).

## 8.3 Future Scope

Priority future enhancements include: (1) **GS1 DataMatrix 2D barcode decoding** paired with Tesseract OCR; (2) **live state pharmacy council verification APIs**; (3) **BLE hardware temperature loggers** for vetted clinic cold-chain transfers; and (4) **mobile font/asset preloading** to lower throttled 4G LCP below `2,500 ms`.

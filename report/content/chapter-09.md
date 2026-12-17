# CHAPTER 9: REFERENCES AND APPENDICES

This final chapter lists primary IEEE references consulted across regulatory, algorithmic, and open-source domains (`verification notes documented in report/README.md`) alongside repository reference appendices covering API modules, environment flags, technical glossary, and development timeline.

## 9.1 References

1. Government of India, *The Drugs and Cosmetics Act, 1940 and Rules, 1945*, MoHFW, New Delhi.
2. World Health Organization (WHO), *Guidelines for Medicine Donations*, Revised 2010, Geneva.
3. CDSCO, "Guidance on Safe Disposal of Expired/Unused Pharmaceuticals," DGHS, India.
4. M. Jones, J. Bradley, N. Sakimura, "JSON Web Token (JWT)," IETF RFC 7519; H. Krawczyk, "HMAC," RFC 2104.
5. OWASP Foundation, *OWASP API Security Top 10 & File Upload Cheat Sheets*, owasp.org.
6. W3C, "Web Content Accessibility Guidelines (WCAG) 2.1," w3.org/TR/WCAG21, 2018.
7. W. E. Winkler, "String Comparator Metrics," *Proc. ASA*, 1990; V. I. Levenshtein, *Sov. Phys. Dokl.*, 1966.
8. MongoDB, Inc., "`2dsphere` & `$geoNear`," docs.mongodb.com; OpenJS, *Express 4.x*; Meta, *React 18 Docs*.
9. Tesseract OCR / Naptha, `tesseract.js` (`eng/hin/mar`); L. Fuller, `sharp`; Chrome *Workbox*; Microsoft *Playwright*.

## 9.2 Appendix A: API Overview by Module

Across **31 route files** (`backend/src/routes/`), MediBridge exposes **215 handlers** mapped onto **231 endpoints** (**Table 9.1**).

[TABLE src="tables/table_08_rbac_endpoints.csv" num="9.1" caption="Backend API Route Modules, Mounted URL Prefixes, and Handler Counts"]

## 9.3 Appendix B: Environment Variables and Feature Flags

`backend/src/config/env.js` validates **`130` env keys** including **19 fail-closed feature flags** (`HTTP 404` when false, **Table 9.2**).

[TABLE src="tables/table_22_appendix_env_and_flags.csv" num="9.2" caption="Nineteen Fail-Closed Runtime Feature Flags and Exposed Client Keys"]

## 9.4 Appendix C: Glossary

**2dsphere Index:** Spherical MongoDB geo-index for `$geoNear` radius queries. **dHash:** 64-bit gradient image fingerprint compared via Hamming distance (`<= 5`). **FEFO (First-Expired, First-Out):** Dispensary stock allocation prioritizing nearest-valid expiry. **HMAC Token:** Ephemeral single-use handover pass checked without storing plaintext codes. **MAD Fallback:** Robust Median Absolute Deviation (`0.6745 * (x - median) / MAD`) when std equals `0`.

## 9.5 Appendix D: Development Timeline

**Table 9.3** summarizes `93` app commits (`2026-11-11`–`2026-12-15`; captures indexed in `report/screenshots/SCREENSHOT_LIST.md`).

[TABLE src="tables/table_27_timeline_phases.csv" num="9.3" caption="Iterative Development Timeline Reconstructed from Repository Git History"]

In summary, these references and technical appendices anchor every architectural claim, API endpoint, configuration flag, and commit milestone back to primary sources in the MediBridge repository.

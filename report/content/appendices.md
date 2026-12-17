# REFERENCES

[1] Government of India, *The Drugs and Cosmetics Act, 1940 and Drugs and Cosmetics Rules, 1945 (as amended)*, Ministry of Health and Family Welfare, New Delhi, India.

[2] Central Drugs Standard Control Organisation (CDSCO), "Guidelines on Safe Disposal of Expired and Unused Pharmaceuticals," Directorate General of Health Services, New Delhi, India.

[3] MongoDB, Inc., "2dsphere Geospatial Indexes and `$geoNear` Aggregation Pipeline," *MongoDB Manual*, docs.mongodb.com.

[4] OpenJS Foundation & Express Contributors, "Express 4.x Web Framework & Security Best Practices," expressjs.com.

[5] Meta Platforms, Inc., "React 18 Concurrent Rendering & Code-Splitting Documentation," react.dev.

[6] Tesseract OCR & Naptha, "`tesseract.js` WebAssembly Optical Character Recognition Engine (`eng`, `hin`, `mar` Traineddata)," github.com/naptha/tesseract.js.

[7] Lovell Fuller, "`sharp` High-Performance Node.js Image Processing Library (`libvips`)," sharp.pixelplumbing.com.

[8] W. E. Winkler, "String Comparator Metrics and Enhanced Decision Rules in the Fellegi-Sunter Model of Record Linkage," *Proc. Section on Survey Research Methods*, American Statistical Association, 1990.

[9] V. I. Levenshtein, "Binary Codes Capable of Correcting Deletions, Insertions, and Reversals," *Soviet Physics Doklady*, vol. 10, no. 8, pp. 707–710, 1966.

[10] M. Jones, J. Bradley, and N. Sakimura, "JSON Web Token (JWT)," IETF RFC 7519, May 2015.

[11] H. Krawczyk, M. Bellare, and R. Canetti, "HMAC: Keyed-Hashing for Message Authentication," IETF RFC 2104, Feb. 1997.

[12] World Wide Web Consortium (W3C), "Web Content Accessibility Guidelines (WCAG) 2.1," w3.org/TR/WCAG21, 2018.

[13] Google Chrome Team, "Workbox Progressive Web App Caching & Lighthouse Web Vitals Scoring," developer.chrome.com.

[14] Microsoft Corporation, "Playwright Cross-Browser End-to-End Testing & Axe Accessibility Integration," playwright.dev.

# APPENDIX A: ALGORITHMIC FORMULAS AND VERIFIED THRESHOLDS

The key deterministic formulas governing custody tamper-detection, name resolution, image quality triage, and statistical anomaly detection are summarized verbatim from repository source modules:

1. **Custody Hash-Chain Integrity** (`backend/src/models/CustodyEvent.js`):
   `hash_k = SHA-256( hash_{k-1} + "|" + canonicalJSON(payload_k) )`, where `hash_0 = "GENESIS"` and `canonicalJSON` recursively sorts keys lexicographically.
2. **Medicine Name Similarity** (`backend/src/utils/medicineNames.js`):
   `sim(a, b) = max(jaroWinkler(norm(a), norm(b)), levenshteinRatio(norm(a), norm(b)), tokenSetScore(norm(a), norm(b)))`, where `norm()` strips diacritics, strengths (`500mg`, `5ml`, `10%`), and dosage form words. Auto-merge threshold: `>= 0.88`; suggestion band ("Did you mean?"): `[0.80, 0.88)`.
3. **Rolling Spike & Robust MAD Z-Score** (`backend/src/services/anomaly.service.js`):
   Standard baseline: `z = (today - mean_28d) / std_28d`, firing when `z >= 3`, minimum daily volume `>= 5`, and baseline history `>= 14` days. When `std_28d == 0`, MAD fallback evaluates `z = 0.6745 * (today - median) / MAD`.
4. **Calibrated Image Blur & Exposure** (`frontend/src/utils/imageQuality.js`, `backend/src/utils/imageQualityCore.js`):
   Executed on <= `640 px` grayscale buffer using `3x3` discrete Laplacian variance (`< 75` triggers blurry flag when `contrastStd >= 8` and `mean >= 35`); glare flagged above `18%` clipped pixels (`>= 248`); tiny image flagged below `400 px` minimum dimension.

# APPENDIX B: RUNTIME FEATURE FLAGS INVENTORY

MediBridge configures **19 runtime feature flags** via environment variables parsed strictly in `backend/src/config/env.js` and enforced uniformly across routes (`requireFeature(flagKey)`) and frontend UI (`PublicConfigContext`), as itemized in **Table B.1**.

[TABLE src="tables/table_22_appendix_env_and_flags.csv" num="B.1" caption="Complete Inventory of 19 Runtime Feature Flags and Exposed UI Keys"]

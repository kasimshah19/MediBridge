# CHAPTER 7: TESTING, VERIFICATION, AND PERFORMANCE EVALUATION

## 7.1 Automated Verification Matrix

Software quality and safety invariants were continuously verified across backend unit/integration suites (`Jest 29.7.0` + `Supertest` + `mongodb-memory-server`), frontend tests (`Vitest 3.2.7` + `@testing-library/react`), static gates (`ESLint 9.39.5`, `i18n:check`, and `security:check`), and `31` Playwright end-to-end specs (**Table 7.1**).

[TABLE src="tables/table_16_test_suites_summary.csv" num="7.1" caption="Automated Test Suite Results and Verification Gate Summary"]

Playwright suites (**Table 7.2**) validate end-to-end journeys, RBAC guards, QR recovery, offline PWA caching, cross-browser responsive layouts (Chromium, Firefox, WebKit, Pixel 5, iPhone 12, `360px`), `axe-core` accessibility, and feature-flag-off regressions (confirming HTTP `404` and hidden UI controls when disabled).

[TABLE src="tables/table_17_e2e_specs_matrix.csv" num="7.2" caption="Inventory of 31 Playwright End-to-End Specifications Grouped by Verification Domain"]

## 7.2 Adversarial Security, Custody, and Performance Evaluation

Adversarial suites (`Table 4.4`) confirm protection against JWT replay, spoofed MIME uploads, MongoDB operator injection, and cross-donor PII exposure on `/api/donations/duplicate-check` and `/api/admin/risk/donations/:id/similar-photos`. Custody verification validates unbroken SHA-256 chains across generated events, while synthetic `sharp` fixtures verify all `7` image quality flags without falsely rejecting readable packs. Google Lighthouse audits and production Vite build metrics are summarized in **Table 7.3**: desktop landing scores **Performance `93` / A11y `98` / SEO `100`** (`LCP 1,150 ms`), admin analytics scores **Performance `98` / A11y `98`**, heavy `tesseract.js` and `SimilarPhotosPanel` chunks remain strictly lazy-loaded, and throttled mobile landing (`67`, `LCP 5,396 ms`) identifies clear font/asset optimization headroom.

[TABLE src="tables/table_19_lighthouse_metrics.csv" num="7.3" caption="Measured Google Lighthouse Scores and Production Bundle Chunk Sizes"]

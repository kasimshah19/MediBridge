# CHAPTER 7: TESTING AND VALIDATION

This chapter presents MediBridge's testing strategy, verification toolchain, live executed test outcomes, `18` representative automated test cases curated by **[CFG:shortName3]** (Testing and Documentation), security audit coverage, and testing limitations.

## 7.1 Testing Strategy

Quality assurance followed a multi-layered pyramid executed strictly against isolated local in-memory and test databases (`MongoMemoryReplSet` and isolated local Express/Vite previews—never production Atlas data): (1) pure service and utility unit suites, (2) HTTP API integration and race-condition tests (`Supertest`), (3) client component and hook tests (`Vitest`), (4) static i18n, ESLint, custody hash-chain, and secret hygiene scripts, and (5) cross-browser end-to-end Playwright journeys with WCAG accessibility assertions.

## 7.2 Verification Tools

Real testing dependencies verified inside repository `package.json` manifests include **Jest `29.7.0`**, **Supertest `7.0.0`**, **`mongodb-memory-server 11.4.0`**, **Vitest `3.2.7`**, **`@testing-library/react 16.3.3`**, **`@playwright/test 1.50.0`**, **`@axe-core/playwright 4.14.1`**, **ESLint `9.39.5`**, **Autocannon `9.0.0`**, and **Google Lighthouse CLI**.

## 7.3 Real Test, Build, and Performance Results

Live execution of the automated verification suites (`logs captured under report/build/logs/` on commit `b48ba11`) confirmed clean green passes across backend (`53/53` suites, `354/354` tests, `9/9` snapshots), frontend (`41/41` files, `268/268` tests), ESLint (`0` errors), i18n parity (`4,636` keys across `en`/`hi`/`mr`), security checks, and bundle budgets (`index-DqgljjgS.js` `324.55 kB` / `97.92 kB` gzip; lazy `useOcrEngine` `50.00 kB`; lazy `SimilarPhotosPanel` `11.62 kB`; Workbox precache `272` entries) (**Table 7.1**). Open gaps and Lighthouse mobile performance observations are listed honestly in **Table 7.2**.

[TABLE src="tables/table_16_test_suites_summary.csv" num="7.1" caption="Executed Automated Verification Suites, Bundles, and Audit Summary"]

[TABLE src="tables/table_26_known_issues.csv" num="7.2" caption="Known Testing Gaps, Performance Headroom, and Open Configuration Items"]

## 7.4 Representative Test Cases

**Table 7.3** summarizes `18` representative automated test scenarios (`TC-01`–`TC-18`) extracted across our `53` Jest, `41` Vitest, and `31` Playwright specs.

[TABLE src="tables/table_25_test_cases_18.csv" num="7.3" caption="Eighteen Representative Automated Test Cases Across Core Modules and AI Assist"]

## 7.5 Security Testing Summary

Adversarial integration suites verify `401`/`403` enforcement across all protected prefixes, `tokenVersion` immediate revocation, atomic handover token redemption under simulated concurrent requests, rejection of magic-byte spoofed SVGs, NoSQL operator sanitization, production foreign-origin CORS rejection logged to `AuditLog`, CSV formula injection neutralization, cross-donor PII shielding on `/api/donations/duplicate-check`, and strict anonymization on `/api/admin/risk/donations/:id/similar-photos`.

## 7.6 Testing Limitations

First, all automated test suites run against local `MongoMemoryReplSet` instances rather than live cloud Atlas shards, and SMTP/Web Push delivery uses mock/stubbed endpoints offline. Second, multi-browser `Playwright` runs on the full `31`-spec suite (`Table 17` / `e2e/specs/`) are triggered via manual workflow dispatch rather than every pull request due to runtime cost; on current snapshot `b48ba11`, local full `53` Jest + `41` Vitest + `ESLint` + `i18n:check` + `security:check` + Vite build + targeted AI-Assist Playwright matrix (`18/18`) were verified alongside earlier Phase `0–8` load and Lighthouse measurements (`Landing Desktop Perf 93, Mobile Perf 67`).

In summary, multi-tier automated testing led by **[CFG:shortName3]** validates functional correctness, security isolation, and regression safety across MediBridge while documenting mobile and environmental test boundaries clearly.

# Test Notes — Incremental Parts Baseline

## Part 0: Ground Rules, Feature Flags & Central Notification Refactor
- **Scope Verified:**
  - `GET /api/public/config` exposes `features` (`push`, `emailDigest`, `pickups`, `inventory`, `ratings`, `abuseReports`, `disposal`, `impactPublic`), defaulting to `true`.
  - `requireFeature(flagKey)` middleware returns HTTP `404` when a flag is set to `false` and passes through when `true`.
  - `Notification` schema includes optional `i18n: { key, params }` with English `title`/`message` fallback preserved.
  - All existing notification call sites across controllers and services route through central `notify()` / `notifyMany()` in `backend/src/services/notification.service.js`, with PII parameter sanitization (`email`, `phone`, `address`, `token`, coordinates stripped).
  - Frontend `useFeatureEnabled(featureKey)` and `isFeatureEnabled(config, featureKey)` helpers safely read `config.features` (defaulting to `true` before config load or when unflagged).
- **No Fake Data Policy:** Zero placeholder or simulated counters/records introduced; empty-state copy remains honest across UI and tests.

## Part 1: Multi-Language (`en`, `hi`, `mr`, `en-XA`)
- **Automated Static Checks & Lint:**
  - `npm --prefix frontend run i18n:check` validates namespace/key parity, placeholder consistency, and full mapping of all 46 `backend/src/config/errorCodes.js` codes across `en`, `hi`, `mr`, and `en-XA`.
  - Custom ESLint rule `local-i18n/no-hardcoded-jsx-text` (`error`) blocks accidental hardcoded JSX text or UI attribute strings across `src/`.
- **Automated Unit/Component & E2E Coverage:**
  - `frontend/src/test/part1-i18n.test.jsx` exercises `LanguageSwitcher`, `mb_lang` persistence, `<html lang>` synchronization, `user.preferredLanguage > localStorage > navigator` priority, `PATCH /api/users/me` persistence, localized notifications + legacy fallbacks, all 46 API error codes, legal prevailing-English banners, English PDF/CSV notices, and multi-language render smoke checks across `en`/`hi`/`mr`/`en-XA`.
  - `e2e/specs/i18n.spec.js` verifies instant runtime switching, Devanagari typography (`Noto Sans Devanagari`, `lineHeight / fontSize >= 1.4`), `@axe-core/playwright` WCAG AA checks (`critical`/`serious` = 0), and zero horizontal overflow at `1280px` and `360px` (including `en-XA`).
- **Human Review Pending:** Native-speaker clinical/legal review items for Hindi & Marathi medical terms are tracked in [`docs/i18n/REVIEW_NEEDED.md`](i18n/REVIEW_NEEDED.md).

## Part 2: Installable PWA (`vite-plugin-pwa`, Workbox & Offline Shell)
- **Unit Coverage (`frontend/src/test/part2-pwa.test.jsx`):**
  - Verifies `InstallPrompt` visibility gates (unauthenticated, pre-first-action, handover scan route suppression, standalone suppression, 30-day dismissal window, iOS Safari SVG instructions), `UpdatePromptBanner` semver/mid-session API `appVersion` mismatch detection, `OfflineBanner` reactivity, offline axios non-GET rejection (`OFFLINE_ACTION_BLOCKED`), and `clearRuntimeCachesOnLogout()` runtime cache deletion.
- **Backend (`backend/tests/part0-foundation.test.js`):**
  - Asserts `GET /api/public/config` exposes `appVersion`.
- **E2E (`e2e/specs/pwa.spec.js`) & Installability:**
  - Verifies `/manifest.webmanifest`, all generated PNG icons, `/sw.js` registration/controller claim, Chromium CDP `Page.getAppManifest` & `Page.getInstallabilityErrors` (`[]`), non-cached `/api` network fetches, Remember-me cookie integrity & geolocation/nearby map coexistence under active SW, offline app-shell navigation & disabled writes, simulated `appVersion` reload banner, logout runtime cache clearing, and zero unexpected console errors.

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

## Part 3: Web Push & Daily Email Digest (`web-push`, Outbox & Cron)
- **Backend Coverage (`backend/tests/part3-push-digest.test.js`):**
  - Verifies `GET/PATCH /api/users/me/notification-preferences` defaults and non-disableable `transactionalEmail`, `/api/public/config` `vapidPublicKey` & `features.push` gating when keys are set vs. omitted, `/api/push/{subscribe,devices,:id}` LRU device pruning (`PUSH_MAX_DEVICES_PER_USER`), logout-time single-device cleanup, mocked `web-push` (`setWebPushClient`) localized privacy-safe payloads, 404/410 auto-deletion, 503 retry backoff, IST quiet-hours deferral + urgent bypass, daily digest role buckets (`skippedEmpty`, `lastDigestDate` idempotency, `EMAIL_DAILY_LIMIT` enforcement), `x-cron-secret` auth + `JobRun` 409 lock, and HMAC-signed one-click unsubscribe.
- **Frontend Unit Coverage (`frontend/src/test/part3-push-notifications.test.jsx`):**
  - Verifies `NotificationsSettingsTab` hidden push card when VAPID disabled, zero permission auto-prompting on mount, user-triggered permission/subscribe flow, denied & unsupported & iOS Safari non-standalone guidance states, device removal, digest/quiet-hours toggles, and live `hi`/`mr` language switching.
- **E2E Coverage (`e2e/specs/push-notifications.spec.js`):**
  - Uses mocked `Notification` + `PushManager` APIs in headless Chromium against real Express/MongoDB backend: confirms permission is never requested until click, `POST /api/push/subscribe` registers device, preferences persist across reload, `POST /api/auth/logout` deletes that device's subscription on the server, and blocked permission renders guidance banner cleanly.

## Part 4: Pickup Scheduling (`Pickup`, Reminders, ICS & No-Show Handling)
- **Backend Coverage (`backend/tests/part4-pickups.test.js`):**
  - Tests exact IST boundary enforcement (`07:00`/`21:00 IST`, 2h lead time, 14-day horizon, transfer deadline guard, `30–180` min duration, overlap rejection), authorization matrix (donor owner, receiving org owner, admin read-only vs mutate 403, outsider 403), 3-round & 2-reschedule caps, atomic parallel confirm (`Promise.all`: strictly 1 win + 1 `409`), transfer cancel/complete status propagation, idempotent hourly `24h`/`2h` reminders + post-slot `2h` prompt via `asOf` time travel, privacy-safe `.ics` content (zero address/phone), 60-day no-show admin threshold flagging without auto-suspension, and `en`/`hi`/`mr` pickup notification keys.
- **Frontend Unit Coverage (`frontend/src/test/part4-pickups.test.jsx`):**
  - Verifies feature flag gating, preferred time hint, proposal builder + slot submission, incoming slot confirm/ICS export, post-slot no-show modal validation, `en`/`hi`/`mr` switching on `PickupScheduleCard`, and `UpcomingPickupsCard`.
- **E2E Coverage (`e2e/specs/part4-pickups.spec.js`):**
  - Exercises full donor propose -> NGO confirm -> `.ics` download -> NGO dashboard `Upcoming pickups` card -> time-traveled hourly reminder -> reschedule -> post-slot no-show flow, `360px` zero horizontal overflow, `@axe-core/playwright` WCAG AA (`0` critical/serious violations), and `en`/`hi`/`mr` card rendering.

## Part 5: NGO Inventory & Anonymized Dispensing Log
- **Backend Coverage (`backend/tests/part5-inventory.test.js`):**
  - Verifies handover-receipt auto-creation (`qtyReceived` with partial receipt, strict retry idempotency, idempotent `backfillInventoryFromTransfers`), `InventoryMovement` append-only schema immutability, **20-request parallel dispense race** (`Promise.all`: strictly 5 wins + 15 `409` conflicts, `qtyRemaining === 0`, `status === 'empty'`), validation boundaries (`practitionerConfirmed`, future/pre-receive timestamps, expired dispense `409`, PII filter blocking email/phone/URL/12-digit IDs), `DISPENSED`/`WRITTEN_OFF` custody chain integrity (`verifyChain` valid, hidden on public `/api/public/verify/:id`, visible on `/api/admin/custody/:id`), write-off + 48h reversal + parallel double-reversal `409` guard + >48h expiry, cross-org/donor/pharmacist `403` RBAC isolation, formula-safe CSV + PDF report export, zero-PII Admin overview, and idempotent grouped hourly expiry notifications (`<=30d`, `<=7d`, expired).
- **Frontend Unit Coverage (`frontend/src/test/part5-inventory.test.jsx`):**
  - Verifies `NgoInventoryPage` summary, policy banner, practitioner-confirmation dispense button gating, CSV report download, lot movement log drawer & reversal action, and `AdminInventoryPage` localized rendering across `en`, `hi`, and `mr`.
- **E2E Coverage (`e2e/specs/part5-inventory.spec.js`):**
  - Exercises donor -> pharmacist -> NGO handover receipt -> `/ngo/inventory` lot appearance -> practitioner-confirmed dispense -> write-off -> `All lots` verification -> CSV download -> `en`/`hi`/`mr` switching -> `@axe-core/playwright` WCAG AA (`0` critical/serious violations) -> `360px` zero horizontal overflow -> `/admin/inventory` verified organization overview.

## Part 6: Ratings, Feedback & Abuse/Safety Reports
- **Backend Coverage (`backend/tests/part6-ratings-safety.test.js`):**
  - Verifies `piiFilter.js` blocking emails, URLs, Latin and Devanagari (`०-९`) phone numbers, Aadhaar-like 12-digit numbers, and multilingual profanity (`moderationWords.js`) while allowing MediBridge codes (`DON-`/`MED-`/`CLM-`/`TRF-`/`PKP-`/`ABR-`) in safety reports; 14-day rating eligibility & 24-hour edit lock (`409`); `RATING_MIN_PUBLIC=3` gating on `/api/geo/organizations/nearby`, `/api/ratings/my-organization`, `/api/claims`, and `/api/donations/:id`; admin hide/restore recomputing `ratingSummary`; zero leakage of `ngo_to_donor` ratings in any non-admin payload/notification; abuse report target ACL (`404`), admin-target rejection (`403`), daily limit (`429`), open duplicate guard (`409`), grouped urgent admin notification, generic reporter completion notification, and zero automated user suspension or risk alteration.
- **Frontend Unit Coverage (`frontend/src/test/part6-ratings-safety.test.jsx`):**
  - Verifies `OrgRatingBadge` min-3 gate, `ReportProblemButton` mandatory `112` safety banner + 20-char validation + submission, `HandoverRatingCard` submission & NGO confidential disclaimer, `NgoFeedbackPanel` threshold gating + anonymized comment reporting, and `AdminSafetyPage` reports drawer + moderation modal across `en`, `hi`, and `mr`.
- **E2E Coverage (`e2e/specs/part6-ratings-safety.spec.js`):**
  - Exercises donor handover rating -> below-threshold org card notice on `/donor/nearby` -> NGO Feedback tab gate -> private NGO -> donor assessment + safety report (`112` notice) -> verification that donor cannot see NGO -> donor note -> Admin `/admin/safety` report resolution & ratings moderation -> `en`/`hi`/`mr` switching, `@axe-core/playwright` WCAG AA (`0` critical/serious violations), and `360px` mobile zero horizontal overflow.

## Part 7: Safe Disposal & Take-Back Flow
- **Backend Coverage (`backend/tests/part7-disposal.test.js`):**
  - Verifies zero seeded disposal points after `syncDatabaseCollections()`, admin-only CRUD & 180-day `needsReverification` checks + audit logs, public geo search (`$geoNear`, `GEO_RADII_KM` `422` validation, active-only filter, cap `50`, private field stripping, active vs inactive `disposalpoint` reporting ACL), donor `eligible` list, ownership (`403`) & ineligible status (`409` for `approved`/`transferred`), `DISPOSED` custody hash chain with `{ method }` metadata only, `DisposalRecord` append-only schema immutability (`SECURITY_VIOLATION`), NGO write-off creating linked `DisposalRecord`, anonymized `/api/admin/disposal/summary` (`firstName + city` only), and one-time 14-day gentle `disposal_reminder` notification.
- **Frontend Unit Coverage (`frontend/src/test/part7-disposal.test.jsx`):**
  - Verifies `DisposalPage` guidance disclaimer, empty state, and public cards with `"Report incorrect info"`, `SafeDisposalCard` confirmation gating & submission, and `AdminDisposalPage` stale 180-day badge, records tab, and `en`/`hi`/`mr` rendering.
- **E2E Coverage (`e2e/specs/part7-disposal.spec.js`):**
  - Exercises public `/disposal` guidance disclaimer -> Admin creating curated disposal point -> Donor viewing curated point in `Dispose safely` card -> confirming self-declared disposal (`DSP-...`) -> viewing listed point on `/disposal` -> Admin `/admin/disposal` anonymized first-name-only record -> `en`/`hi`/`mr` switching, `@axe-core/playwright` WCAG AA (`0` critical/serious violations), and `360px` zero horizontal overflow.
- **Part 8 Public Impact Dashboard (`backend/tests/part8-impact.test.js`, `frontend/src/test/part8-impact.test.jsx`, `e2e/specs/part8-impact.spec.js`):**
  - Verifies zero-state empty response, exact aggregates (handovers, donor-declared units, safety rejections without receipt double-count, reversed dispense subtraction, self-declared disposals), `< 3` city suppression, `< 5` handovers null avg days, IST month boundary bucketing & zero-fill, 10-minute cache TTL, deep privacy JSON scan, injection-safe CSV, `Home` Live Impact strip -> `/impact`, Recharts rendering, methodology accordion, CSV download, `en`/`hi`/`mr`, `360px` zero overflow, and `@axe-core/playwright` WCAG AA compliance.
- **Part 9 Final Integration & Cross-Browser Verification (`backend/tests/part9-integration.test.js`, extended `backend/scripts/consistencyCheck.js`):**
  - Extends `qa:consistency` for negative stock, movement balance mismatches, active pickups on cancelled transfers, disposed medicines missing `DisposalRecord`, and orphan/suspended `PushSubscription` rows; validates `verifyChain` across `DISPENSED`/`WRITTEN_OFF`/`DISPOSED`; proves logout device-only push removal, `en`/`hi`/`mr` notification key parity, `404` feature-flag isolation across all routes, `runHourlyStartupCatchupIfRequired()` cold-start pickup reminder recovery, and deep PII scans across Part 4–8 API responses.
  - Full regression verified: Backend Jest `42/42` suites (`316/316` tests, `9` snapshots), Frontend Vitest `28/28` files (`217/217` tests), `i18n:check`, ESLint, `security:check`, `vite build`, Chromium Part 0–8 suites, cross-browser/mobile Playwright matrix (`chromium`, `firefox`, `webkit`, `pixel-5`, `iphone-12`, `mobile-360`), and Lighthouse audits (`landing-desktop`, `landing-mobile`, `admin-analytics-desktop`).
- **AI Assist Pack Part 1 (`backend/tests/aiAssistPart1.test.js`, `frontend/src/test/ai-assist-part1.test.jsx`):**
  - Verifies pure library parity (`backend/src/utils/medicineNames.js` mirrored to `frontend/src/utils/medicineNames.js`), strength/dosage/diacritic/Devanagari/emoji/long-string safety, conservative `[0.80, 0.88)` `"Did you mean"` vs `>= 0.88` fuzzy bounds, `backfill:medicine-keys` idempotency, MongoDB `IXSCAN` prefix plan on `medicineKey`, curated/admin-only `scoreMatch` + Demand Forecast brand-to-generic grouping (`paracetamol`), `/api/medicines/suggest` & `/api/requirements/suggest` RBAC & zero PII, smart search across Donor/NGO/Pharmacist/Admin, Admin `/api/admin/name-aliases*` CRUD + required notes + unmapped counts + audit logs + CSV sanitization, `404` when `FEATURE_NAME_NORMALIZATION=false`, `SearchAssistChip`, and `AdminNamesPage` across `en`, `hi`, and `mr`.
  - Regression verified after final edits: Backend Jest `44/44` suites (`328/328` tests, `9/9` snapshots), Frontend Vitest `30/30` files (`222/222` tests), `i18n:check` (`10` namespaces), ESLint (`0` errors), and production `vite build`.
- **AI Assist Pack Part 2 (`backend/tests/aiAssistPart2.test.js`, `frontend/src/test/ai-assist-part2.test.jsx`):**
  - Verifies `POST /api/donations/duplicate-check` across `exact`, `likely` (normalized/1-edit batch distance, curated generic matches), and `similar` tiers, strict same-donor 12-month scope, cancellation & `excludeDonationId` exclusions, `duplicateCheckLimiter` + donor-only RBAC, `404` when `FEATURE_DUP_WARNING=false`, 2,000-item latency check, preserved submit `DUPLICATE_ITEM` rejection authority, intra-draft local detection (`findLocalDraftDuplicates`), and `DuplicateWarningNotice` across `en`, `hi`, and `mr`.
  - Regression verified: Backend Jest `45/45` suites (`331/331` tests, `9/9` snapshots), Frontend Vitest `31/31` files (`225/225` tests, 0 unhandled errors), `i18n:check` (`10` namespaces), ESLint (`0` errors), production `vite build`, and `security:check`.

AI assists, human decides.

# Test Notes — Incremental Parts Baseline

## Part 0: Ground Rules, Feature Flags & Central Notification Refactor
- **Scope Verified:**
  - `GET /api/public/config` exposes `features` (`push`, `emailDigest`, `pickups`, `inventory`, `ratings`, `abuseReports`, `disposal`, `impactPublic`), defaulting to `true`.
  - `requireFeature(flagKey)` middleware returns HTTP `404` when a flag is set to `false` and passes through when `true`.
  - `Notification` schema includes optional `i18n: { key, params }` with English `title`/`message` fallback preserved.
  - All existing notification call sites across controllers and services route through central `notify()` / `notifyMany()` in `backend/src/services/notification.service.js`, with PII parameter sanitization (`email`, `phone`, `address`, `token`, coordinates stripped).
  - Frontend `useFeatureEnabled(featureKey)` and `isFeatureEnabled(config, featureKey)` helpers safely read `config.features` (defaulting to `true` before config load or when unflagged).
- **No Fake Data Policy:** Zero placeholder or simulated counters/records introduced; empty-state copy remains honest across UI and tests.

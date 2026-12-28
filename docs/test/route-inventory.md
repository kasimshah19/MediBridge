# MediBridge Route Inventory

Generated from live route inspection of `backend/src/app.js`, `backend/src/routes/index.js`, `backend/src/routes/*.js`, `backend/src/middleware/featureFlag.middleware.js`, and `frontend/src/routes/AppRoutes.jsx`.

- **Total Backend Route Registrations:** 238 (includes mounted aliases: `/api/verification` & `/api/verifications`, `/api/requirements` & `/api/requests`, `/api/abuse-reports` & `/api/safety-reports`, `/api/admin/system/storage`, and non-production `/api/internal/test/*` fixtures)
- **Total Frontend Routes:** 65

---

## 1. Backend API Routes (238 endpoints)

| # | Method | Path | Allowed Roles / Auth | Rate Limiter | Feature Flag | Source File | Automated Coverage / Baseline Result |
|---|---|---|---|---|---|---|---|
| 1 | `GET` | `/` | Public | `None` | None | `app.js` | **PASS** (app.js (root)) |
| 2 | `GET` | `/api/health` | Public | `globalLimiter` | None | `health.routes.js` | **PASS** (BE:health.test.js, BE:integration/analytics-reports-security.int.test.js, BE:security.test.js +1) |
| 3 | `GET` | `/api/health/ready` | Public | `globalLimiter` | None | `health.routes.js` | **PASS** (E2E: `security.spec.js`) |
| 4 | `POST` | `/api/auth/register` | Public | `globalLimiter + authLimiter` | None | `auth.routes.js` | **PASS** (BE:auth.test.js, BE:integration/auth-org-users.int.test.js, BE:part1-i18n.test.js +3) |
| 5 | `POST` | `/api/auth/login` | Public | `globalLimiter + authLimiter` | None | `auth.routes.js` | **PASS** (BE:auth.test.js, BE:integration/analytics-reports-security.int.test.js, BE:integration/auth-org-users.int.test.js +5) |
| 6 | `POST` | `/api/auth/forgot-password` | Public | `globalLimiter + passwordResetLimiter` | None | `auth.routes.js` | **PASS** (BE:auth.test.js, BE:integration/auth-org-users.int.test.js) |
| 7 | `POST` | `/api/auth/reset-password/:token` | Public | `globalLimiter + passwordResetLimiter` | None | `auth.routes.js` | **PASS** (BE:integration/auth-org-users.int.test.js) |
| 8 | `POST` | `/api/auth/logout` | Public | `globalLimiter` | None | `auth.routes.js` | **PASS** (BE:integration/auth-org-users.int.test.js, BE:integration/remember-me.int.test.js, BE:part3-push-digest.test.js +3) |
| 9 | `GET` | `/api/auth/session` | Public | `globalLimiter` | None | `auth.routes.js` | **PASS** (BE:integration/auth-org-users.int.test.js) |
| 10 | `GET` | `/api/auth/me` | Any authenticated | `globalLimiter` | None | `auth.routes.js` | **PASS** (BE:auth.test.js, BE:integration/auth-org-users.int.test.js, BE:integration/remember-me.int.test.js +3) |
| 11 | `GET` | `/api/auth/test/donor` | donor | `globalLimiter` | None | `auth.routes.js` | **PASS** (BE: `auth.test.js`) |
| 12 | `GET` | `/api/auth/test/pharmacist` | pharmacist | `globalLimiter` | None | `auth.routes.js` | **PASS** (BE: `auth.test.js`) |
| 13 | `GET` | `/api/auth/test/ngo` | ngo | `globalLimiter` | None | `auth.routes.js` | **PASS** (BE: `auth.test.js`) |
| 14 | `GET` | `/api/auth/test/admin` | admin | `globalLimiter` | None | `auth.routes.js` | **PASS** (BE:auth.test.js) |
| 15 | `PATCH` | `/api/users/me` | Any authenticated (self) | `globalLimiter` | None | `user.routes.js` | **PASS** (BE:integration/auth-org-users.int.test.js, BE:integration/remember-me.int.test.js, BE:integration/security-probes.int.test.js +5) |
| 16 | `PATCH` | `/api/users/me/password` | Any authenticated (self) | `globalLimiter` | None | `user.routes.js` | **PASS** (BE:integration/auth-org-users.int.test.js, BE:integration/remember-me.int.test.js) |
| 17 | `GET` | `/api/users/me/audit` | Any authenticated (self) | `globalLimiter` | None | `user.routes.js` | **PASS** (BE:integration/auth-org-users.int.test.js) |
| 18 | `GET` | `/api/users/me/notification-preferences` | Any authenticated (self) | `globalLimiter` | None | `user.routes.js` | **PASS** (BE:part3-push-digest.test.js, E2E:push-notifications.spec.js) |
| 19 | `PATCH` | `/api/users/me/notification-preferences` | Any authenticated (self) | `globalLimiter` | None | `user.routes.js` | **PASS** (BE:part3-push-digest.test.js, E2E:push-notifications.spec.js) |
| 20 | `GET` | `/api/organizations/:orgId/documents/:docId/file` | ngo (owner) / admin | `globalLimiter` | None | `organization.routes.js` | **PASS** (BE:integration/auth-org-users.int.test.js, BE:organization.test.js) |
| 21 | `POST` | `/api/organizations` | ngo | `globalLimiter` | None | `organization.routes.js` | **PASS** (BE:integration/auth-org-users.int.test.js, BE:integration/security-probes.int.test.js, BE:organization.test.js) |
| 22 | `GET` | `/api/organizations/me` | ngo | `globalLimiter` | None | `organization.routes.js` | **PASS** (BE:integration/auth-org-users.int.test.js, BE:integration/security-probes.int.test.js, BE:organization.test.js) |
| 23 | `PATCH` | `/api/organizations/me` | ngo | `globalLimiter` | None | `organization.routes.js` | **PASS** (BE:integration/auth-org-users.int.test.js, BE:integration/security-probes.int.test.js, BE:organization.test.js) |
| 24 | `POST` | `/api/organizations/me/documents` | ngo | `globalLimiter` | None | `organization.routes.js` | **PASS** (BE:integration/auth-org-users.int.test.js, BE:organization.test.js) |
| 25 | `DELETE` | `/api/organizations/me/documents/:docId` | ngo | `globalLimiter` | None | `organization.routes.js` | **PASS** (BE: `integration/routed-endpoints-coverage.int.test.js`) |
| 26 | `POST` | `/api/organizations/me/submit` | ngo | `globalLimiter` | None | `organization.routes.js` | **PASS** (BE:integration/auth-org-users.int.test.js, BE:organization.test.js) |
| 27 | `GET` | `/api/donations/my/summary` | donor | `globalLimiter` | None | `donation.routes.js` | **PASS** (BE:integration/donations-visibility-and-lists.int.test.js) |
| 28 | `GET` | `/api/donations/my` | donor | `globalLimiter` | None | `donation.routes.js` | **PASS** (BE:aiAssistPart1.test.js, BE:integration/donations-visibility-and-lists.int.test.js, BE:integration/risk-detection.int.test.js +3) |
| 29 | `POST` | `/api/donations/duplicate-check` | donor | `globalLimiter + duplicateCheckLimiter` | `FEATURE_DUP_WARNING` | `donation.routes.js` | **PASS** (BE:aiAssistPart11.test.js, BE:aiAssistPart2.test.js) |
| 30 | `GET` | `/api/donations/:donationId/items/:itemId/photos/:photoId/file` | donor (owner) / pharmacist (approved) / admin | `globalLimiter` | None | `donation.routes.js` | **PASS** (BE:donation.test.js, BE:integration/donations-verification-expiry.int.test.js) |
| 31 | `GET` | `/api/donations/:id` | donor (owner) / pharmacist (approved) / admin | `globalLimiter` | None | `donation.routes.js` | **PASS** (BE:aiAssistPart1.test.js, BE:aiAssistPart11.test.js, BE:aiAssistPart2.test.js +16) |
| 32 | `GET` | `/api/donations/:id/labels.pdf` | donor (owner) / admin | `globalLimiter` | None | `donation.routes.js` | **PASS** (BE:integration/geo-claims-custody.int.test.js) |
| 33 | `GET` | `/api/donations/:id/nearby-organizations` | donor (owner) / admin | `globalLimiter` | None | `donation.routes.js` | **PASS** (BE:aiAssistPart5.test.js, BE:integration/geo-claims-custody.int.test.js, BE:integration/services-depth.int.test.js) |
| 34 | `POST` | `/api/donations` | donor | `globalLimiter` | None | `donation.routes.js` | **PASS** (BE:aiAssistPart1.test.js, BE:aiAssistPart11.test.js, BE:aiAssistPart2.test.js +17) |
| 35 | `PATCH` | `/api/donations/:id` | donor | `globalLimiter` | None | `donation.routes.js` | **PASS** (BE:aiAssistPart1.test.js, BE:aiAssistPart11.test.js, BE:aiAssistPart2.test.js +16) |
| 36 | `DELETE` | `/api/donations/:id` | donor | `globalLimiter` | None | `donation.routes.js` | **PASS** (BE:aiAssistPart1.test.js, BE:aiAssistPart11.test.js, BE:aiAssistPart2.test.js +16) |
| 37 | `POST` | `/api/donations/:id/items/:itemId/photos` | donor | `globalLimiter + photoUploadLimiter` | None | `donation.routes.js` | **PASS** (BE:aiAssistPart3.test.js, BE:donation.test.js, BE:integration/donations-verification-expiry.int.test.js +4) |
| 38 | `DELETE` | `/api/donations/:id/items/:itemId/photos/:photoId` | donor | `globalLimiter` | None | `donation.routes.js` | **PASS** (BE:donation.test.js, BE:integration/donations-verification-expiry.int.test.js) |
| 39 | `POST` | `/api/donations/:id/submit` | donor | `globalLimiter + submitLimiter` | None | `donation.routes.js` | **PASS** (BE:aiAssistPart2.test.js, BE:aiAssistPart9.test.js, BE:donation.test.js +3) |
| 40 | `POST` | `/api/donations/:id/cancel` | donor | `globalLimiter` | None | `donation.routes.js` | **PASS** (BE:donation.test.js, BE:integration/donations-verification-expiry.int.test.js) |
| 41 | `POST` | `/api/donations/:id/items/:itemId/respond` | donor | `globalLimiter` | None | `donation.routes.js` | **PASS** (BE:integration/donations-verification-expiry.int.test.js, BE:integration/donations-visibility-and-lists.int.test.js, BE:verification-sla.int.test.js +1) |
| 42 | `POST` | `/api/donations/:id/items/:itemId/appeal` | donor | `globalLimiter + appealLimiter` | None | `donation.routes.js` | **PASS** (BE:verification-appeals.int.test.js) |
| 43 | `GET` | `/api/medicines/suggest` | donor | `globalLimiter + medicineSuggestLimiter` | None | `medicine.routes.js` | **PASS** (BE:aiAssistPart1.test.js, BE:aiAssistPart9.test.js, BE:integration/ocr-placeholder-and-fieldsources.int.test.js) |
| 44 | `GET` | `/api/medicines/category-suggest` | donor,pharmacist,admin | `globalLimiter + medicineSuggestLimiter` | `FEATURE_CATEGORIES` | `medicine.routes.js` | **PASS** (BE:aiAssistPart11.test.js, BE:aiAssistPart9.test.js) |
| 45 | `GET` | `/api/medicines/:medicineId/qr` | donor (owner) / pharmacist (approved) / ngo (claimant) / admin | `globalLimiter` | None | `medicine.routes.js` | **PASS** (BE: `integration/geo-claims-custody.int.test.js`) |
| 46 | `GET` | `/api/medicines/:medicineId` | donor (owner) / pharmacist (approved) / ngo (stakeholder) / admin | `globalLimiter` | None | `medicine.routes.js` | **PASS** (BE:aiAssistPart1.test.js, BE:aiAssistPart11.test.js, BE:aiAssistPart9.test.js +1) |
| 47 | `GET` | `/api/verification/summary` | pharmacist (approved) | `globalLimiter` | None | `verification.routes.js` | **PASS** (BE:integration/risk-detection.int.test.js, BE:integration/services-depth.int.test.js, BE:verification-sla.int.test.js +1) |
| 48 | `GET` | `/api/verification/queue` | pharmacist (approved) | `globalLimiter` | None | `verification.routes.js` | **PASS** (BE:integration/auth-org-users.int.test.js, BE:integration/donations-visibility-and-lists.int.test.js, BE:integration/risk-detection.int.test.js +5) |
| 49 | `GET` | `/api/verification/donations/:id` | pharmacist (approved) | `globalLimiter` | None | `verification.routes.js` | **PASS** (BE:aiAssistPart3.test.js, BE:aiAssistPart9.test.js, BE:integration/donations-verification-expiry.int.test.js +6) |
| 50 | `POST` | `/api/verification/donations/:id/claim` | pharmacist (approved) | `globalLimiter` | None | `verification.routes.js` | **PASS** (BE:integration/donations-verification-expiry.int.test.js, BE:integration/donations-visibility-and-lists.int.test.js, BE:integration/services-depth.int.test.js +3) |
| 51 | `POST` | `/api/verification/donations/:id/release` | pharmacist (approved) | `globalLimiter` | None | `verification.routes.js` | **PASS** (BE:integration/services-depth.int.test.js, BE:verification.test.js) |
| 52 | `POST` | `/api/verification/items/:medicineId/decision` | pharmacist (approved) | `globalLimiter` | None | `verification.routes.js` | **PASS** (BE:integration/donations-verification-expiry.int.test.js, BE:integration/donations-visibility-and-lists.int.test.js, BE:integration/services-depth.int.test.js +3) |
| 53 | `GET` | `/api/verification/history` | pharmacist (approved) | `globalLimiter` | None | `verification.routes.js` | **PASS** (BE:integration/donations-visibility-and-lists.int.test.js, BE:integration/services-depth.int.test.js) |
| 54 | `POST` | `/api/verification/assist-used` | pharmacist (approved) | `globalLimiter + assistAuditLimiter` | `FEATURE_PHARMACIST_ASSIST` | `verification.routes.js` | **PASS** (BE:aiAssistPart4.test.js) |
| 55 | `GET` | `/api/verifications/summary` | pharmacist (approved) | `globalLimiter` | None | `verification.routes.js` | **PASS (Alias of `/api/verification/summary`)** |
| 56 | `GET` | `/api/verifications/queue` | pharmacist (approved) | `globalLimiter` | None | `verification.routes.js` | **PASS (Alias of `/api/verification/queue`)** |
| 57 | `GET` | `/api/verifications/donations/:id` | pharmacist (approved) | `globalLimiter` | None | `verification.routes.js` | **PASS (Alias of `/api/verification/donations/:id`)** |
| 58 | `POST` | `/api/verifications/donations/:id/claim` | pharmacist (approved) | `globalLimiter` | None | `verification.routes.js` | **PASS (Alias of `/api/verification/donations/:id/claim`)** |
| 59 | `POST` | `/api/verifications/donations/:id/release` | pharmacist (approved) | `globalLimiter` | None | `verification.routes.js` | **PASS (Alias of `/api/verification/donations/:id/release`)** |
| 60 | `POST` | `/api/verifications/items/:medicineId/decision` | pharmacist (approved) | `globalLimiter` | None | `verification.routes.js` | **PASS (Alias of `/api/verification/items/:medicineId/decision`)** |
| 61 | `GET` | `/api/verifications/history` | pharmacist (approved) | `globalLimiter` | None | `verification.routes.js` | **PASS (Alias of `/api/verification/history`)** |
| 62 | `POST` | `/api/verifications/assist-used` | pharmacist (approved) | `globalLimiter + assistAuditLimiter` | `FEATURE_PHARMACIST_ASSIST` | `verification.routes.js` | **PASS (Alias of `/api/verification/assist-used`)** |
| 63 | `GET` | `/api/requests/suggest` | ngo (verified) | `globalLimiter + medicineSuggestLimiter` | `FEATURE_NAME_NORMALIZATION` | `requirement.routes.js` | **PASS (Alias of `/api/requirements/suggest`)** |
| 64 | `POST` | `/api/requests` | ngo (verified) | `globalLimiter` | None | `requirement.routes.js` | **PASS (Alias of `/api/requirements`)** |
| 65 | `GET` | `/api/requests/my` | ngo (verified) | `globalLimiter` | None | `requirement.routes.js` | **PASS (Alias of `/api/requirements/my`)** |
| 66 | `GET` | `/api/requests/:id` | Authenticated (ngo owner / admin / donor / verified ngo) | `globalLimiter` | None | `requirement.routes.js` | **PASS (Alias of `/api/requirements/:id`)** |
| 67 | `PATCH` | `/api/requests/:id` | ngo (verified) | `globalLimiter` | None | `requirement.routes.js` | **PASS (Alias of `/api/requirements/:id`)** |
| 68 | `POST` | `/api/requests/:id/close` | ngo (verified) | `globalLimiter` | None | `requirement.routes.js` | **PASS (Alias of `/api/requirements/:id/close`)** |
| 69 | `GET` | `/api/requirements/suggest` | ngo (verified) | `globalLimiter + medicineSuggestLimiter` | `FEATURE_NAME_NORMALIZATION` | `requirement.routes.js` | **PASS** (BE:aiAssistPart1.test.js) |
| 70 | `POST` | `/api/requirements` | ngo (verified) | `globalLimiter` | None | `requirement.routes.js` | **PASS** (BE:aiAssistPart1.test.js, BE:integration/auth-org-users.int.test.js, BE:integration/donations-visibility-and-lists.int.test.js +2) |
| 71 | `GET` | `/api/requirements/my` | ngo (verified) | `globalLimiter` | None | `requirement.routes.js` | **PASS** (BE:integration/auth-org-users.int.test.js, BE:integration/donations-visibility-and-lists.int.test.js, BE:integration/security-probes.int.test.js) |
| 72 | `GET` | `/api/requirements/:id` | Authenticated (ngo owner / admin / donor / verified ngo) | `globalLimiter` | None | `requirement.routes.js` | **PASS** (BE:aiAssistPart1.test.js, BE:integration/auth-org-users.int.test.js, BE:integration/donations-visibility-and-lists.int.test.js +2) |
| 73 | `PATCH` | `/api/requirements/:id` | ngo (verified) | `globalLimiter` | None | `requirement.routes.js` | **PASS** (BE:aiAssistPart1.test.js, BE:integration/auth-org-users.int.test.js, BE:integration/donations-visibility-and-lists.int.test.js +2) |
| 74 | `POST` | `/api/requirements/:id/close` | ngo (verified) | `globalLimiter` | None | `requirement.routes.js` | **PASS** (BE: `integration/routed-endpoints-coverage.int.test.js`) |
| 75 | `POST` | `/api/claims` | donor / ngo (verified) | `globalLimiter` | None | `claim.routes.js` | **PASS** (BE:integration/donations-visibility-and-lists.int.test.js, BE:integration/geo-claims-custody.int.test.js, BE:integration/risk-detection.int.test.js +1) |
| 76 | `GET` | `/api/claims/my` | donor / ngo | `globalLimiter` | None | `claim.routes.js` | **PASS** (BE:integration/donations-visibility-and-lists.int.test.js, BE:integration/risk-detection.int.test.js, BE:integration/security-probes.int.test.js) |
| 77 | `GET` | `/api/claims/:id` | donor (party) / ngo (party) / admin | `globalLimiter` | None | `claim.routes.js` | **PASS** (BE:integration/donations-visibility-and-lists.int.test.js, BE:integration/geo-claims-custody.int.test.js, BE:integration/risk-detection.int.test.js +1) |
| 78 | `GET` | `/api/claims/:id/handover-details` | donor (party) / ngo (party) / admin | `globalLimiter` | None | `claim.routes.js` | **PASS** (BE:integration/donations-visibility-and-lists.int.test.js, BE:integration/geo-claims-custody.int.test.js) |
| 79 | `POST` | `/api/claims/:id/accept` | donor (counterparty) / ngo (verified counterparty) | `globalLimiter` | None | `claim.routes.js` | **PASS** (BE:integration/donations-visibility-and-lists.int.test.js, BE:integration/geo-claims-custody.int.test.js) |
| 80 | `POST` | `/api/claims/:id/decline` | donor (counterparty) / ngo (counterparty) | `globalLimiter` | None | `claim.routes.js` | **PASS** (BE:integration/geo-claims-custody.int.test.js) |
| 81 | `POST` | `/api/claims/:id/withdraw` | donor / ngo (initiator) | `globalLimiter` | None | `claim.routes.js` | **PASS** (BE:integration/geo-claims-custody.int.test.js) |
| 82 | `POST` | `/api/claims/:id/cancel` | donor (party) / ngo (party) / admin | `globalLimiter` | None | `claim.routes.js` | **PASS** (BE:integration/geo-claims-custody.int.test.js) |
| 83 | `GET` | `/api/ngo/summary` | ngo (verified) | `globalLimiter` | None | `ngo.routes.js` | **PASS** (BE: `integration/routed-endpoints-coverage.int.test.js`) |
| 84 | `GET` | `/api/ngo/response-stats` | ngo (verified) | `globalLimiter` | `FEATURE_MATCH_RANKING` | `ngo.routes.js` | **PASS** (BE:aiAssistPart5.test.js) |
| 85 | `GET` | `/api/ngo/available` | ngo (verified) | `globalLimiter` | None | `ngo.routes.js` | **PASS** (BE:aiAssistPart1.test.js, BE:aiAssistPart6.test.js, BE:aiAssistPart9.test.js +6) |
| 86 | `GET` | `/api/geo/organizations/nearby` | Public | `globalLimiter` | None | `geo.routes.js` | **PASS** (BE:aiAssistPart5.test.js, BE:integration/geo-claims-custody.int.test.js, BE:integration/security-probes.int.test.js +2) |
| 87 | `GET` | `/api/transfers/my` | donor / ngo | `globalLimiter` | None | `transfer.routes.js` | **PASS** (BE:integration/donations-visibility-and-lists.int.test.js, BE:integration/risk-detection.int.test.js, BE:integration/security-probes.int.test.js +1) |
| 88 | `POST` | `/api/transfers/handover/lookup` | ngo (verified) | `globalLimiter + lookupLimiter` | None | `transfer.routes.js` | **PASS** (BE:integration/donations-visibility-and-lists.int.test.js, BE:integration/geo-claims-custody.int.test.js, BE:integration/handover-realtime-states.int.test.js +1) |
| 89 | `POST` | `/api/transfers/handover/release` | ngo (scanner holder) | `globalLimiter` | None | `transfer.routes.js` | **PASS** (BE:integration/handover-realtime-states.int.test.js) |
| 90 | `GET` | `/api/transfers/:id` | donor (party) / ngo (party) / admin | `globalLimiter + transferPollLimiter` | None | `transfer.routes.js` | **PASS** (BE:integration/donations-visibility-and-lists.int.test.js, BE:integration/geo-claims-custody.int.test.js, BE:integration/handover-realtime-states.int.test.js +5) |
| 91 | `POST` | `/api/transfers/:id/handover-token` | donor (party) | `globalLimiter + tokenLimiter` | None | `transfer.routes.js` | **PASS** (BE:integration/donations-visibility-and-lists.int.test.js, BE:integration/geo-claims-custody.int.test.js, BE:integration/handover-realtime-states.int.test.js) |
| 92 | `POST` | `/api/transfers/:id/receive` | ngo (verified party) | `globalLimiter` | None | `transfer.routes.js` | **PASS** (BE:integration/donations-visibility-and-lists.int.test.js, BE:integration/geo-claims-custody.int.test.js, BE:integration/handover-realtime-states.int.test.js +1) |
| 93 | `GET` | `/api/transfers/:id/receipt.pdf` | donor (party) / ngo (party) / admin | `globalLimiter` | None | `transfer.routes.js` | **PASS** (BE:integration/geo-claims-custody.int.test.js, BE:integration/security-probes.int.test.js) |
| 94 | `GET` | `/api/pickups/my` | donor / ngo | `globalLimiter` | `FEATURE_PICKUPS` | `pickup.routes.js` | **PASS** (BE:part4-pickups.test.js, BE:part9-integration.test.js) |
| 95 | `GET` | `/api/pickups/:transferId/calendar.ics` | donor (party) / ngo (party) / admin | `globalLimiter` | `FEATURE_PICKUPS` | `pickup.routes.js` | **PASS** (BE:part4-pickups.test.js) |
| 96 | `GET` | `/api/pickups/:transferId` | donor (party) / ngo (party) / admin | `globalLimiter` | `FEATURE_PICKUPS` | `pickup.routes.js` | **PASS** (BE:part4-pickups.test.js, BE:part9-integration.test.js, E2E:part4-pickups.spec.js) |
| 97 | `POST` | `/api/pickups/:transferId/propose` | donor (party) / ngo (party) | `globalLimiter` | `FEATURE_PICKUPS` | `pickup.routes.js` | **PASS** (BE:part4-pickups.test.js) |
| 98 | `POST` | `/api/pickups/:transferId/confirm` | donor (party) / ngo (party) | `globalLimiter` | `FEATURE_PICKUPS` | `pickup.routes.js` | **PASS** (BE:part4-pickups.test.js) |
| 99 | `POST` | `/api/pickups/:transferId/decline` | donor (party) / ngo (party) | `globalLimiter` | `FEATURE_PICKUPS` | `pickup.routes.js` | **PASS** (BE:part4-pickups.test.js) |
| 100 | `POST` | `/api/pickups/:transferId/reschedule` | donor (party) / ngo (party) | `globalLimiter` | `FEATURE_PICKUPS` | `pickup.routes.js` | **PASS** (BE:part4-pickups.test.js) |
| 101 | `POST` | `/api/pickups/:transferId/no-show` | donor (party) / ngo (party) | `globalLimiter` | `FEATURE_PICKUPS` | `pickup.routes.js` | **PASS** (BE:part4-pickups.test.js) |
| 102 | `GET` | `/api/custody/medicines/:medicineId` | Authenticated stakeholder / admin (role-redacted) | `globalLimiter` | None | `custody.routes.js` | **PASS** (BE:integration/services-depth.int.test.js) |
| 103 | `GET` | `/api/custody/donations/:id` | Authenticated stakeholder / admin (role-redacted) | `globalLimiter` | None | `custody.routes.js` | **PASS** (BE:integration/risk-detection.int.test.js, BE:integration/services-depth.int.test.js) |
| 104 | `GET` | `/api/admin/analytics/overview` | admin | `globalLimiter + analyticsLimiter` | None | `analytics.routes.js` | **PASS** (BE:analytics.test.js, BE:integration/analytics-reports-security.int.test.js, BE:integration/risk-detection.int.test.js +1) |
| 105 | `GET` | `/api/admin/analytics/timeseries` | admin | `globalLimiter + analyticsLimiter` | None | `analytics.routes.js` | **PASS** (BE:integration/analytics-reports-security.int.test.js) |
| 106 | `GET` | `/api/admin/analytics/funnel` | admin | `globalLimiter + analyticsLimiter` | None | `analytics.routes.js` | **PASS** (BE:integration/analytics-reports-security.int.test.js) |
| 107 | `GET` | `/api/admin/analytics/rejections` | admin | `globalLimiter + analyticsLimiter` | None | `analytics.routes.js` | **PASS** (BE:integration/analytics-reports-security.int.test.js) |
| 108 | `GET` | `/api/admin/analytics/expiry` | admin | `globalLimiter + analyticsLimiter` | None | `analytics.routes.js` | **PASS** (BE:integration/analytics-reports-security.int.test.js) |
| 109 | `GET` | `/api/admin/analytics/top-medicines` | admin | `globalLimiter + analyticsLimiter` | None | `analytics.routes.js` | **PASS** (BE:integration/analytics-reports-security.int.test.js) |
| 110 | `GET` | `/api/admin/analytics/organizations` | admin | `globalLimiter + analyticsLimiter` | None | `analytics.routes.js` | **PASS** (BE:aiAssistPart5.test.js, BE:integration/analytics-reports-security.int.test.js) |
| 111 | `GET` | `/api/admin/analytics/pharmacists` | admin | `globalLimiter + analyticsLimiter` | None | `analytics.routes.js` | **PASS** (BE:integration/analytics-reports-security.int.test.js) |
| 112 | `GET` | `/api/admin/analytics/geo` | admin | `globalLimiter + analyticsLimiter` | None | `analytics.routes.js` | **PASS** (BE:integration/analytics-reports-security.int.test.js) |
| 113 | `GET` | `/api/admin/analytics/system` | admin | `globalLimiter + analyticsLimiter` | None | `analytics.routes.js` | **PASS** (BE:integration/analytics-reports-security.int.test.js) |
| 114 | `GET` | `/api/admin/analytics/categories` | admin | `globalLimiter + analyticsLimiter` | `FEATURE_CATEGORIES` | `analytics.routes.js` | **PASS** (BE:aiAssistPart11.test.js, BE:aiAssistPart9.test.js) |
| 115 | `GET` | `/api/admin/reports/:type` | admin | `globalLimiter + reportLimiter` | None | `report.routes.js` | **PASS** (BE:integration/analytics-reports-security.int.test.js, BE:integration/risk-detection.int.test.js, BE:integration/security-probes.int.test.js +1) |
| 116 | `GET` | `/api/admin/overview` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/donations-visibility-and-lists.int.test.js, BE:integration/security-probes.int.test.js, BE:integration/services-depth.int.test.js) |
| 117 | `GET` | `/api/admin/donations` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/donations-visibility-and-lists.int.test.js) |
| 118 | `GET` | `/api/admin/donations/:id` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/donations-visibility-and-lists.int.test.js) |
| 119 | `GET` | `/api/admin/organizations/map` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE: `integration/routed-endpoints-coverage.int.test.js`) |
| 120 | `GET` | `/api/admin/organizations` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/auth-org-users.int.test.js, BE:integration/donations-visibility-and-lists.int.test.js, BE:organization.test.js) |
| 121 | `GET` | `/api/admin/organizations/:id` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/auth-org-users.int.test.js, BE:organization.test.js) |
| 122 | `PATCH` | `/api/admin/organizations/:id/review` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/auth-org-users.int.test.js, BE:organization.test.js) |
| 123 | `GET` | `/api/admin/users/all` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/auth-org-users.int.test.js, BE:integration/donations-visibility-and-lists.int.test.js) |
| 124 | `PATCH` | `/api/admin/users/:id/status` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/auth-org-users.int.test.js, BE:security.test.js, BE:verification-append-only.int.test.js) |
| 125 | `GET` | `/api/admin/users` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/auth-org-users.int.test.js, BE:integration/donations-visibility-and-lists.int.test.js, BE:security.test.js +1) |
| 126 | `PATCH` | `/api/admin/users/:id/review` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE: `integration/routed-endpoints-coverage.int.test.js`) |
| 127 | `GET` | `/api/admin/audit/export.csv` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/auth-org-users.int.test.js) |
| 128 | `GET` | `/api/admin/audit` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/auth-org-users.int.test.js, BE:integration/security-probes.int.test.js, BE:security.test.js) |
| 129 | `GET` | `/api/admin/jobs/expiry` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE:expiry.test.js) |
| 130 | `POST` | `/api/admin/jobs/expiry/run` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE:expiry.test.js) |
| 131 | `GET` | `/api/admin/verification/summary` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/services-depth.int.test.js, BE:verification-sla-job.int.test.js, BE:verification-sla.int.test.js) |
| 132 | `GET` | `/api/admin/verification/log` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/services-depth.int.test.js) |
| 133 | `POST` | `/api/admin/verification/donations/:id/force-release` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/donations-verification-expiry.int.test.js, BE:verification-sla.int.test.js, BE:verification.test.js) |
| 134 | `GET` | `/api/admin/verification/appeals` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE:verification-appeals.int.test.js) |
| 135 | `PATCH` | `/api/admin/verification/appeals/:appealId/eligibility` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE:verification-appeals.int.test.js) |
| 136 | `GET` | `/api/admin/matching/summary` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE: `integration/routed-endpoints-coverage.int.test.js`) |
| 137 | `GET` | `/api/admin/claims` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/donations-visibility-and-lists.int.test.js) |
| 138 | `POST` | `/api/admin/claims/:id/cancel` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE: `integration/routed-endpoints-coverage.int.test.js`) |
| 139 | `GET` | `/api/admin/requirements` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/donations-visibility-and-lists.int.test.js) |
| 140 | `GET` | `/api/admin/transfers/summary` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE: `integration/routed-endpoints-coverage.int.test.js`) |
| 141 | `GET` | `/api/admin/transfers` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/donations-visibility-and-lists.int.test.js) |
| 142 | `GET` | `/api/admin/pickups` | admin | `globalLimiter` | `FEATURE_PICKUPS` | `admin.routes.js` | **PASS** (BE:part4-pickups.test.js, BE:part9-integration.test.js) |
| 143 | `GET` | `/api/admin/inventory/overview` | admin | `globalLimiter` | `FEATURE_INVENTORY` | `admin.routes.js` | **PASS** (BE:part5-inventory.test.js, BE:part9-integration.test.js) |
| 144 | `GET` | `/api/admin/ratings` | admin | `globalLimiter` | `FEATURE_RATINGS` | `admin.routes.js` | **PASS** (BE:part6-ratings-safety.test.js) |
| 145 | `PATCH` | `/api/admin/ratings/:id/hide` | admin | `globalLimiter` | `FEATURE_RATINGS` | `admin.routes.js` | **PASS** (BE:part6-ratings-safety.test.js) |
| 146 | `GET` | `/api/admin/abuse-reports` | admin | `globalLimiter` | `FEATURE_ABUSE_REPORTS` | `admin.routes.js` | **PASS (Alias of `/api/admin/safety-reports`; `part6-ratings-safety.test.js`)** |
| 147 | `GET` | `/api/admin/abuse-reports/:id` | admin | `globalLimiter` | `FEATURE_ABUSE_REPORTS` | `admin.routes.js` | **PASS (Alias of `/api/admin/safety-reports/:id`)** |
| 148 | `PATCH` | `/api/admin/abuse-reports/:id` | admin | `globalLimiter` | `FEATURE_ABUSE_REPORTS` | `admin.routes.js` | **PASS (Alias of `/api/admin/safety-reports/:id`; `part6-ratings-safety.test.js`)** |
| 149 | `GET` | `/api/admin/safety-reports` | admin | `globalLimiter` | `FEATURE_ABUSE_REPORTS` | `admin.routes.js` | **PASS** (BE:part6-ratings-safety.test.js) |
| 150 | `GET` | `/api/admin/safety-reports/:id` | admin | `globalLimiter` | `FEATURE_ABUSE_REPORTS` | `admin.routes.js` | **PASS** (BE:part6-ratings-safety.test.js) |
| 151 | `PATCH` | `/api/admin/safety-reports/:id` | admin | `globalLimiter` | `FEATURE_ABUSE_REPORTS` | `admin.routes.js` | **PASS** (BE:part6-ratings-safety.test.js) |
| 152 | `GET` | `/api/admin/disposal-points` | admin | `globalLimiter` | `FEATURE_DISPOSAL` | `admin.routes.js` | **PASS** (BE:part7-disposal.test.js) |
| 153 | `POST` | `/api/admin/disposal-points` | admin | `globalLimiter` | `FEATURE_DISPOSAL` | `admin.routes.js` | **PASS** (BE:part7-disposal.test.js) |
| 154 | `PATCH` | `/api/admin/disposal-points/:id` | admin | `globalLimiter` | `FEATURE_DISPOSAL` | `admin.routes.js` | **PASS** (BE:part7-disposal.test.js) |
| 155 | `DELETE` | `/api/admin/disposal-points/:id` | admin | `globalLimiter` | `FEATURE_DISPOSAL` | `admin.routes.js` | **PASS** (BE:part7-disposal.test.js) |
| 156 | `GET` | `/api/admin/disposal/summary` | admin | `globalLimiter` | `FEATURE_DISPOSAL` | `admin.routes.js` | **PASS** (BE:part7-disposal.test.js, BE:part9-integration.test.js) |
| 157 | `GET` | `/api/admin/custody/:medicineId` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (BE:part5-inventory.test.js) |
| 158 | `POST` | `/api/admin/custody/verify` | admin | `globalLimiter` | None | `admin.routes.js` | **PASS** (E2E: `happy-path.spec.js`) |
| 159 | `GET` | `/api/admin/risk/summary` | admin | `globalLimiter + riskLimiter` | None | `admin.routes.js` | **PASS** (BE: `integration/routed-endpoints-coverage.int.test.js`) |
| 160 | `GET` | `/api/admin/risk/donations` | admin | `globalLimiter + riskLimiter` | None | `admin.routes.js` | **PASS** (BE:aiAssistPart11.test.js, BE:integration/risk-detection.int.test.js) |
| 161 | `GET` | `/api/admin/risk/donations/:id` | admin | `globalLimiter + riskLimiter` | None | `admin.routes.js` | **PASS** (BE:aiAssistPart11.test.js, BE:integration/risk-detection.int.test.js) |
| 162 | `GET` | `/api/admin/risk/donations/:id/similar-photos` | admin | `globalLimiter + riskLimiter` | `FEATURE_PHOTO_COMPARE` | `admin.routes.js` | **PASS** (BE:aiAssistPart11.test.js) |
| 163 | `GET` | `/api/admin/risk/donations/:donationId/items/:itemId/photos/:photoId/file` | admin | `globalLimiter + riskLimiter` | `FEATURE_PHOTO_COMPARE` | `admin.routes.js` | **PASS** (BE:aiAssistPart11.test.js) |
| 164 | `PATCH` | `/api/admin/risk/donations/:id/review` | admin | `globalLimiter + riskActionLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/risk-detection.int.test.js) |
| 165 | `POST` | `/api/admin/risk/donations/:id/review` | admin | `globalLimiter + riskActionLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/risk-detection.int.test.js) |
| 166 | `POST` | `/api/admin/risk/donations/:id/recompute` | admin | `globalLimiter + riskActionLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/risk-detection.int.test.js) |
| 167 | `GET` | `/api/admin/risk/donors/:donorId` | admin | `globalLimiter + riskLimiter` | None | `admin.routes.js` | **PASS** (BE: `integration/routed-endpoints-coverage.int.test.js`) |
| 168 | `GET` | `/api/admin/forecast/summary` | admin | `globalLimiter + forecastLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/forecast.int.test.js) |
| 169 | `GET` | `/api/admin/forecast/medicines` | admin | `globalLimiter + forecastLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/forecast.int.test.js) |
| 170 | `GET` | `/api/admin/forecast/medicines/:nameKey` | admin | `globalLimiter + forecastLimiter` | None | `admin.routes.js` | **PASS** (BE: `integration/routed-endpoints-coverage.int.test.js`) |
| 171 | `GET` | `/api/admin/forecast/geo` | admin | `globalLimiter + forecastLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/forecast.int.test.js) |
| 172 | `GET` | `/api/admin/forecast/export.csv` | admin | `globalLimiter + forecastLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/forecast.int.test.js) |
| 173 | `GET` | `/api/admin/name-aliases` | admin | `globalLimiter` | `FEATURE_NAME_NORMALIZATION` | `admin.routes.js` | **PASS** (BE:aiAssistPart1.test.js) |
| 174 | `GET` | `/api/admin/name-aliases/unmapped` | admin | `globalLimiter` | `FEATURE_NAME_NORMALIZATION` | `admin.routes.js` | **PASS** (BE:aiAssistPart1.test.js) |
| 175 | `GET` | `/api/admin/name-aliases/audit` | admin | `globalLimiter` | `FEATURE_NAME_NORMALIZATION` | `admin.routes.js` | **PASS** (BE:aiAssistPart1.test.js) |
| 176 | `GET` | `/api/admin/name-aliases/export.csv` | admin | `globalLimiter` | `FEATURE_NAME_NORMALIZATION` | `admin.routes.js` | **PASS** (BE:aiAssistPart1.test.js) |
| 177 | `POST` | `/api/admin/name-aliases` | admin | `globalLimiter` | `FEATURE_NAME_NORMALIZATION` | `admin.routes.js` | **PASS** (BE:aiAssistPart1.test.js) |
| 178 | `PATCH` | `/api/admin/name-aliases/:id` | admin | `globalLimiter` | `FEATURE_NAME_NORMALIZATION` | `admin.routes.js` | **PASS** (BE:aiAssistPart1.test.js) |
| 179 | `PATCH` | `/api/admin/name-aliases/:id/status` | admin | `globalLimiter` | `FEATURE_NAME_NORMALIZATION` | `admin.routes.js` | **PASS** (BE:aiAssistPart1.test.js) |
| 180 | `GET` | `/api/admin/routing/worklist` | admin | `globalLimiter + analyticsLimiter` | `FEATURE_ROUTING_SUGGESTIONS` | `admin.routes.js` | **PASS** (BE:aiAssistPart11.test.js, BE:aiAssistPart6.test.js) |
| 181 | `GET` | `/api/admin/anomalies` | admin | `globalLimiter + analyticsLimiter` | `FEATURE_ANOMALY_ALERTS` | `admin.routes.js` | **PASS** (BE:aiAssistPart11.test.js, BE:aiAssistPart7.test.js) |
| 182 | `PATCH` | `/api/admin/anomalies/:id` | admin | `globalLimiter + riskActionLimiter` | `FEATURE_ANOMALY_ALERTS` | `admin.routes.js` | **PASS** (BE:aiAssistPart7.test.js) |
| 183 | `GET` | `/api/admin/help/stats` | admin | `globalLimiter + analyticsLimiter` | `FEATURE_HELP_ASSISTANT` | `admin.routes.js` | **PASS** (BE:aiAssistPart10.test.js, BE:aiAssistPart11.test.js) |
| 183a | `GET` | `/api/admin/system/storage` | admin | `globalLimiter + analyticsLimiter` | None | `admin.routes.js` | **PASS** (BE:integration/phaseC-storage-visibility.int.test.js) |
| 184 | `GET` | `/api/notifications` | Any authenticated (self) | `globalLimiter` | None | `notification.routes.js` | **PASS** (BE:integration/donations-visibility-and-lists.int.test.js, BE:integration/security-probes.int.test.js, BE:part6-ratings-safety.test.js) |
| 185 | `PATCH` | `/api/notifications/read-all` | Any authenticated (self) | `globalLimiter` | None | `notification.routes.js` | **PASS** (BE: `integration/routed-endpoints-coverage.int.test.js`) |
| 186 | `DELETE` | `/api/notifications` | Any authenticated (self) | `globalLimiter` | None | `notification.routes.js` | **PASS** (BE:integration/donations-visibility-and-lists.int.test.js, BE:integration/security-probes.int.test.js, BE:part6-ratings-safety.test.js) |
| 187 | `PATCH` | `/api/notifications/:id/read` | Any authenticated (self) | `globalLimiter` | None | `notification.routes.js` | **PASS** (BE: `integration/routed-endpoints-coverage.int.test.js`) |
| 188 | `DELETE` | `/api/notifications/:id` | Any authenticated (self) | `globalLimiter` | None | `notification.routes.js` | **PASS** (BE: `integration/routed-endpoints-coverage.int.test.js`) |
| 189 | `POST` | `/api/push/subscribe` | Any authenticated (self) | `globalLimiter` | `FEATURE_PUSH` | `push.routes.js` | **PASS** (BE:part3-push-digest.test.js, E2E:push-notifications.spec.js) |
| 190 | `DELETE` | `/api/push/subscribe` | Any authenticated (self) | `globalLimiter` | `FEATURE_PUSH` | `push.routes.js` | **PASS** (BE:part3-push-digest.test.js, E2E:push-notifications.spec.js) |
| 191 | `GET` | `/api/push/devices` | Any authenticated (self) | `globalLimiter` | `FEATURE_PUSH` | `push.routes.js` | **PASS** (BE:part3-push-digest.test.js, BE:part9-integration.test.js) |
| 192 | `DELETE` | `/api/push/devices/:id` | Any authenticated (self) | `globalLimiter` | `FEATURE_PUSH` | `push.routes.js` | **PASS** (BE: `integration/routed-endpoints-coverage.int.test.js`) |
| 193 | `GET` | `/api/geocode/search` | Any authenticated (self) | `globalLimiter + geocodeLimiter` | None | `geocode.routes.js` | **PASS** (BE:geocode.test.js, BE:integration/services-depth.int.test.js, E2E:leaflet-maps-app-wide.spec.js) |
| 194 | `GET` | `/api/geocode/reverse` | Any authenticated (self) | `globalLimiter + geocodeLimiter` | None | `geocode.routes.js` | **PASS** (BE:geocode.test.js, BE:integration/services-depth.int.test.js, E2E:donations-visibility-admin.spec.js +1) |
| 195 | `GET` | `/api/public/stats` | Public | `globalLimiter` | None | `public.routes.js` | **PASS** (BE: `integration/routed-endpoints-coverage.int.test.js`) |
| 196 | `GET` | `/api/public/impact` | Public | `globalLimiter + publicVerifyLimiter` | `FEATURE_IMPACT_PUBLIC` | `public.routes.js` | **PASS** (BE:part8-impact.test.js, BE:part9-integration.test.js, E2E:part8-impact.spec.js) |
| 197 | `GET` | `/api/public/impact.csv` | Public | `globalLimiter + publicVerifyLimiter` | `FEATURE_IMPACT_PUBLIC` | `public.routes.js` | **PASS** (BE:part8-impact.test.js) |
| 198 | `GET` | `/api/public/organizations` | Public | `globalLimiter` | None | `public.routes.js` | **PASS** (BE:organization.test.js) |
| 199 | `GET` | `/api/public/config` | Public | `globalLimiter` | None | `public.routes.js` | **PASS** (BE:aiAssistPart0.test.js, BE:donation.test.js, BE:integration/forecast.int.test.js +10) |
| 200 | `GET` | `/api/public/disposal-points` | Public | `globalLimiter + publicVerifyLimiter` | `FEATURE_DISPOSAL` | `public.routes.js` | **PASS** (BE:part7-disposal.test.js, BE:part9-integration.test.js) |
| 201 | `GET` | `/api/public/verify/:medicineId` | Public | `globalLimiter` | None | `public.routes.js` | **PASS** (BE:integration/geo-claims-custody.int.test.js, BE:part5-inventory.test.js, E2E:resilience.spec.js) |
| 202 | `GET` | `/api/public/digest/unsubscribe` | Public | `globalLimiter` | None | `public.routes.js` | **PASS** (BE:part3-push-digest.test.js) |
| 203 | `POST` | `/api/public/digest/unsubscribe` | Public | `globalLimiter` | None | `public.routes.js` | **PASS** (BE:part3-push-digest.test.js) |
| 204 | `GET` | `/api/expiry/summary` | donor / pharmacist (approved) / admin | `globalLimiter` | None | `expiry.routes.js` | **PASS** (BE:expiry.test.js, BE:integration/donations-verification-expiry.int.test.js) |
| 205 | `GET` | `/api/expiry/items` | donor / pharmacist (approved) / admin | `globalLimiter` | None | `expiry.routes.js` | **PASS** (BE:expiry.test.js, BE:integration/donations-verification-expiry.int.test.js, BE:integration/donations-visibility-and-lists.int.test.js) |
| 206 | `GET` | `/api/expiry/timeline` | donor / pharmacist (approved) / admin | `globalLimiter` | None | `expiry.routes.js` | **PASS** (BE:integration/donations-verification-expiry.int.test.js) |
| 207 | `GET` | `/api/forecast/ngo/summary` | ngo (verified) | `globalLimiter + forecastLimiter` | None | `forecast.routes.js` | **PASS** (BE:integration/forecast.int.test.js) |
| 208 | `GET` | `/api/forecast/ngo/medicines` | ngo (verified) | `globalLimiter + forecastLimiter` | None | `forecast.routes.js` | **PASS** (BE:integration/forecast.int.test.js) |
| 209 | `GET` | `/api/forecast/ngo/medicines/:nameKey` | ngo (verified) | `globalLimiter + forecastLimiter` | None | `forecast.routes.js` | **PASS** (BE:integration/forecast.int.test.js) |
| 210 | `GET` | `/api/inventory/summary` | ngo | `globalLimiter` | `FEATURE_INVENTORY` | `inventory.routes.js` | **PASS** (BE:part5-inventory.test.js) |
| 211 | `GET` | `/api/inventory/report` | ngo | `globalLimiter` | `FEATURE_INVENTORY` | `inventory.routes.js` | **PASS** (BE:part5-inventory.test.js) |
| 212 | `GET` | `/api/inventory/lots` | ngo | `globalLimiter` | `FEATURE_INVENTORY` | `inventory.routes.js` | **PASS** (BE:part5-inventory.test.js, BE:part7-disposal.test.js, BE:part9-integration.test.js) |
| 213 | `GET` | `/api/inventory/lots/:id` | ngo | `globalLimiter` | `FEATURE_INVENTORY` | `inventory.routes.js` | **PASS** (BE:part5-inventory.test.js, BE:part7-disposal.test.js) |
| 214 | `POST` | `/api/inventory/lots/:id/dispense` | ngo | `globalLimiter` | `FEATURE_INVENTORY` | `inventory.routes.js` | **PASS** (BE:part5-inventory.test.js) |
| 215 | `POST` | `/api/inventory/lots/:id/write-off` | ngo | `globalLimiter` | `FEATURE_INVENTORY` | `inventory.routes.js` | **PASS** (BE:part5-inventory.test.js, BE:part7-disposal.test.js) |
| 216 | `POST` | `/api/inventory/movements/:id/reverse` | ngo | `globalLimiter` | `FEATURE_INVENTORY` | `inventory.routes.js` | **PASS** (BE:part5-inventory.test.js) |
| 217 | `GET` | `/api/ratings/pending` | donor / ngo | `globalLimiter` | `FEATURE_RATINGS` | `rating.routes.js` | **PASS** (BE:part6-ratings-safety.test.js) |
| 218 | `GET` | `/api/ratings/my-organization` | ngo | `globalLimiter` | `FEATURE_RATINGS` | `rating.routes.js` | **PASS** (BE:part6-ratings-safety.test.js, BE:part9-integration.test.js) |
| 219 | `GET` | `/api/ratings/transfer/:transferId` | donor (party) / ngo (party) / admin | `globalLimiter` | `FEATURE_RATINGS` | `rating.routes.js` | **PASS** (BE:part6-ratings-safety.test.js) |
| 220 | `POST` | `/api/ratings` | donor,ngo | `globalLimiter` | `FEATURE_RATINGS` | `rating.routes.js` | **PASS** (BE:part6-ratings-safety.test.js, BE:part9-integration.test.js) |
| 221 | `PATCH` | `/api/ratings/:id` | donor,ngo | `globalLimiter` | `FEATURE_RATINGS` | `rating.routes.js` | **PASS** (BE:part6-ratings-safety.test.js, BE:part9-integration.test.js) |
| 222 | `GET` | `/api/abuse-reports/my` | Authenticated (reporter) | `globalLimiter` | `FEATURE_ABUSE_REPORTS` | `abuseReport.routes.js` | **PASS** (BE:part6-ratings-safety.test.js) |
| 223 | `POST` | `/api/abuse-reports` | Authenticated (reporter) | `globalLimiter` | `FEATURE_ABUSE_REPORTS` | `abuseReport.routes.js` | **PASS** (BE:part6-ratings-safety.test.js, BE:part7-disposal.test.js) |
| 224 | `GET` | `/api/safety-reports/my` | Authenticated (reporter) | `globalLimiter` | `FEATURE_ABUSE_REPORTS` | `abuseReport.routes.js` | **PASS** (BE:part9-integration.test.js) |
| 225 | `POST` | `/api/safety-reports` | Authenticated (reporter) | `globalLimiter` | `FEATURE_ABUSE_REPORTS` | `abuseReport.routes.js` | **PASS** (BE:part9-integration.test.js) |
| 226 | `GET` | `/api/disposal/eligible` | donor | `globalLimiter` | `FEATURE_DISPOSAL` | `disposal.routes.js` | **PASS** (BE:part7-disposal.test.js) |
| 227 | `GET` | `/api/disposal/records/my` | donor,ngo | `globalLimiter` | `FEATURE_DISPOSAL` | `disposal.routes.js` | **PASS** (BE: `integration/routed-endpoints-coverage.int.test.js`) |
| 228 | `POST` | `/api/disposal/records` | donor | `globalLimiter` | `FEATURE_DISPOSAL` | `disposal.routes.js` | **PASS** (BE:part7-disposal.test.js) |
| 229 | `GET` | `/api/routing/suggestions/:donationId` | donor,admin | `globalLimiter + analyticsLimiter` | `FEATURE_ROUTING_SUGGESTIONS` | `routing.routes.js` | **PASS** (BE:aiAssistPart6.test.js) |
| 230 | `POST` | `/api/help/ask` | donor / ngo / pharmacist / admin (role-scoped) | `globalLimiter + helpAskLimiter` | `FEATURE_HELP_ASSISTANT` | `help.routes.js` | **PASS** (BE:aiAssistPart10.test.js, BE:aiAssistPart11.test.js) |
| 231 | `POST` | `/api/help/feedback` | Any authenticated user | `globalLimiter + helpAskLimiter` | `FEATURE_HELP_ASSISTANT` | `help.routes.js` | **PASS** (BE:aiAssistPart10.test.js) |
| 232 | `POST` | `/api/internal/jobs/expiry` | Internal Cron (`x-cron-secret`) | `globalLimiter + internalJobLimiter` | None | `internal.routes.js` | **PASS** (BE:expiry.test.js, BE:integration/donations-verification-expiry.int.test.js, BE:integration/security-probes.int.test.js) |
| 233 | `POST` | `/api/internal/jobs/daily-digest` | Internal Cron (`x-cron-secret`) | `globalLimiter + internalJobLimiter` | None | `internal.routes.js` | **PASS** (BE:part3-push-digest.test.js) |
| 234 | `POST` | `/api/internal/jobs/hourly` | Internal Cron (`x-cron-secret`) | `globalLimiter + internalJobLimiter` | None | `internal.routes.js` | **PASS** (BE:part3-push-digest.test.js) |
| 235 | `POST` | `/api/internal/jobs/verification-sla` | Internal Cron (`x-cron-secret`) | `globalLimiter + internalJobLimiter` | None | `internal.routes.js` | **PASS** (BE:verification-sla-job.int.test.js) |
| 236 | `POST` | `/api/internal/test/backdate-requirement` | Dev/Test Only (`NODE_ENV!=production`, `ALLOW_DEV_TIME_TRAVEL=true`, `x-cron-secret`) | `globalLimiter` | None | `internal.routes.js` | **PASS** (E2E: `forecast.spec.js`) |
| 237 | `POST` | `/api/internal/test/backdate-donation` | Dev/Test Only (`NODE_ENV!=production`, `ALLOW_DEV_TIME_TRAVEL=true`, `x-cron-secret`) | `globalLimiter` | None | `internal.routes.js` | **PASS** (E2E: `verification-sla-governance.spec.js`) |

---

## 2. Frontend Routes (65 routes)

| # | Path | Allowed Roles / Guard | Component | Automated Coverage / Baseline Result |
|---|---|---|---|---|
| 1 | `/` | Public (PublicLayout) | `Home` | **PASS** (FE:part2-pwa.test.jsx, FE:part3-push-notifications.test.jsx, FE:part8-impact.test.jsx +2) |
| 2 | `/for-ngos` | Public (PublicLayout) | `ForNgos` | **PASS** (FE:part8-impact.test.jsx, E2E:accessibility.spec.js, E2E:app-wide-google-maps.spec.js +3) |
| 3 | `/about` | Public (PublicLayout) | `About` | **PASS** (FE:forecast-ui.test.jsx, E2E:accessibility.spec.js, E2E:app-wide-google-maps.spec.js +5) |
| 4 | `/terms` | Public (PublicLayout) | `Terms` | **PASS** (FE:ai-assist-part1.test.jsx, FE:part1-i18n.test.jsx, E2E:full-roles-and-visuals.spec.js +2) |
| 5 | `/privacy` | Public (PublicLayout) | `Privacy` | **PASS** (FE:part1-i18n.test.jsx, E2E:full-roles-and-visuals.spec.js, E2E:i18n.spec.js +2) |
| 6 | `/unauthorized` | Public (PublicLayout) | `Unauthorized` | **PASS** (FE:routes-auth-forms.test.jsx) |
| 7 | `/verify` | Public (PublicLayout) | `VerifyPage` | **PASS** (FE:part8-impact.test.jsx, E2E:accessibility.spec.js, E2E:audit-fixes.spec.js +6) |
| 8 | `/verify/:medicineId` | Public (PublicLayout) | `VerifyPage` | **PASS** (E2E:happy-path.spec.js, E2E:resilience.spec.js) |
| 9 | `/disposal` | Public (PublicLayout) | `DisposalPage` | **PASS** (FE:ai-assist-part10.test.jsx, FE:ai-assist-part6.test.jsx, FE:part7-disposal.test.jsx +1) |
| 10 | `/impact` | Public (PublicLayout) | `ImpactPage` | **PASS** (FE:part8-impact.test.jsx, E2E:part8-impact.spec.js) |
| 11 | `/login` | Unauthenticated only (PublicOnlyRoute) | `Login` | **PASS** (FE:part1-i18n.test.jsx, FE:remember-me.test.jsx, FE:routes-auth-forms.test.jsx +9) |
| 12 | `/register` | Unauthenticated only (PublicOnlyRoute) | `Register` | **PASS** (FE:part2-pwa.test.jsx, FE:part8-impact.test.jsx, FE:routes-auth-forms.test.jsx +15) |
| 13 | `/forgot-password` | Unauthenticated only (PublicOnlyRoute) | `ForgotPassword` | **PASS** (FE:routes-auth-forms.test.jsx) |
| 14 | `/reset-password/:token` | Unauthenticated only (PublicOnlyRoute) | `ResetPassword` | **PASS** (FE:routes-auth-forms.test.jsx, E2E:audit-fixes.spec.js) |
| 15 | `/approval-pending` | Any authenticated (ProtectedRoute) | `ApprovalPending` | **PASS** (FE:routes-auth-forms.test.jsx, E2E:resilience.spec.js) |
| 16 | `/profile` | Any authenticated (ProtectedRoute) | `Profile` | **PASS** (FE:part1-all-pages-i18n.test.jsx, E2E:accessibility.spec.js, E2E:audit-fixes.spec.js +3) |
| 17 | `/notifications` | Any authenticated (ProtectedRoute) | `NotificationsPage` | **PASS** (E2E:audit-fixes.spec.js, E2E:full-roles-and-visuals.spec.js, E2E:responsive.spec.js) |
| 18 | `/donor/dashboard` | donor, admin | `DonorDashboard` | **PASS** (FE:donations-list-and-admin.test.jsx, FE:handover-realtime.test.jsx, FE:part1-all-pages-i18n.test.jsx +9) |
| 19 | `/donor/donate` | donor, admin | `DonateWizard` | **PASS** (FE:ai-assist-part2.test.jsx, FE:ai-assist-part3.test.jsx, FE:ai-assist-part9.test.jsx +14) |
| 20 | `/donor/donate/:id` | donor, admin | `DonateWizard` | **PASS** (FE:ai-assist-part2.test.jsx, FE:ai-assist-part3.test.jsx, FE:ai-assist-part9.test.jsx +4) |
| 21 | `/donor/donations` | donor, admin | `MyDonations` | **PASS** (FE:ai-assist-part2.test.jsx, FE:ai-assist-part6.test.jsx, FE:donations-list-and-admin.test.jsx +12) |
| 22 | `/donor/donations/:id` | donor, admin | `DonationDetail` | **PASS** (FE:ai-assist-part2.test.jsx, FE:ai-assist-part4.test.jsx, FE:ai-assist-part6.test.jsx +9) |
| 23 | `/donor/expiry` | donor, admin | `DonorExpiry` | **PASS** (E2E:accessibility.spec.js, E2E:full-roles-and-visuals.spec.js) |
| 24 | `/donor/nearby` | donor, admin | `DonorNearby` | **PASS** (FE:ai-assist-part10.test.jsx, FE:google-maps-app-wide.test.jsx, FE:ngo-offer-guidance.test.jsx +11) |
| 25 | `/donor/matches` | donor, admin | `DonorMatches` | **PASS** (FE:ngo-offer-guidance.test.jsx, E2E:full-roles-and-visuals.spec.js) |
| 26 | `/donor/handovers` | donor, admin | `DonorHandoversPage` | **PASS** (FE:handover-realtime.test.jsx, FE:ngo-offer-guidance.test.jsx, E2E:audit-fixes.spec.js +4) |
| 27 | `/donor/handovers/:id` | donor, admin | `DonorHandoverDetailPage` | **PASS** (FE:handover-realtime.test.jsx, FE:ngo-offer-guidance.test.jsx, E2E:handover-realtime.spec.js +2) |
| 28 | `/pharmacist/dashboard` | pharmacist, admin | `PharmacistDashboard` | **PASS** (FE:audit-regressions.test.jsx, E2E:audit-fixes.spec.js, E2E:full-roles-and-visuals.spec.js) |
| 29 | `/pharmacist/verification` | pharmacist, admin | `VerificationQueue` | **PASS** (FE:ai-assist-part4.test.jsx, FE:risk-ui.test.jsx, FE:routes-auth-forms.test.jsx +9) |
| 30 | `/pharmacist/verification/:donationId` | pharmacist, admin | `VerificationDetail` | **PASS** (FE:ai-assist-part4.test.jsx, FE:risk-ui.test.jsx, E2E:ai-assist-part4.spec.js +2) |
| 31 | `/pharmacist/history` | pharmacist, admin | `PharmacistHistory` | **PASS** (E2E:audit-fixes.spec.js, E2E:full-roles-and-visuals.spec.js) |
| 32 | `/pharmacist/expiry` | pharmacist, admin | `PharmacistExpiry` | **PASS** (E2E:accessibility.spec.js, E2E:full-roles-and-visuals.spec.js) |
| 33 | `/ngo/dashboard` | ngo, admin | `NgoDashboard` | **PASS** (FE:ai-assist-part5.test.jsx, E2E:audit-fixes.spec.js, E2E:full-roles-and-visuals.spec.js +2) |
| 34 | `/ngo/onboarding` | ngo, admin | `NgoOnboarding` | **PASS** (FE:google-maps-app-wide.test.jsx, FE:routes-auth-forms.test.jsx, FE:wizards-and-axios.test.jsx +2) |
| 35 | `/ngo/requirements` | ngo, admin | `NgoRequirements` | **PASS** (FE:forecast-ui.test.jsx, FE:routes-auth-forms.test.jsx, FE:wizards-and-axios.test.jsx +3) |
| 36 | `/ngo/forecast` | ngo, admin | `NgoForecastPage` | **PASS** (FE:forecast-ui.test.jsx, E2E:forecast.spec.js) |
| 37 | `/ngo/find` | ngo, admin | `NgoFindMedicines` | **PASS** (FE:ai-assist-part6.test.jsx, FE:ai-assist-part9.test.jsx, FE:radius-500km.test.jsx +6) |
| 38 | `/ngo/matches` | ngo, admin | `NgoMatches` | **PASS** (E2E:app-wide-google-maps.spec.js, E2E:full-roles-and-visuals.spec.js) |
| 39 | `/ngo/handovers` | ngo, admin | `NgoHandoversPage` | **PASS** (FE:part2-pwa.test.jsx, E2E:audit-fixes.spec.js, E2E:full-roles-and-visuals.spec.js +3) |
| 40 | `/ngo/handovers/:id` | ngo, admin | `NgoHandoverDetailPage` | **PASS** (FE:part2-pwa.test.jsx, E2E:audit-fixes.spec.js, E2E:i18n.spec.js +2) |
| 41 | `/ngo/handover/scan` | ngo, admin | `NgoHandoverScanPage` | **PASS** (FE:handover-realtime.test.jsx, FE:part2-pwa.test.jsx, FE:wizards-and-axios.test.jsx +5) |
| 42 | `/ngo/handover-scan` | ngo, admin | `NgoHandoverScanPage` | **PASS** (FE:handover-realtime.test.jsx, FE:wizards-and-axios.test.jsx) |
| 43 | `/ngo/inventory` | ngo, admin | `NgoInventoryPage` | **PASS** (FE:part5-inventory.test.jsx, E2E:part5-inventory.spec.js) |
| 44 | `/admin/dashboard` | admin | `AdminDashboard` | **PASS** (FE:audit-regressions.test.jsx, FE:donations-list-and-admin.test.jsx, E2E:audit-fixes.spec.js +2) |
| 45 | `/admin/analytics` | admin | `AdminAnalyticsPage` | **PASS** (FE:ai-assist-part10.test.jsx, FE:ai-assist-part5.test.jsx, FE:ai-assist-part9.test.jsx +10) |
| 46 | `/admin/forecast` | admin | `AdminForecastPage` | **PASS** (FE:forecast-ui.test.jsx, E2E:forecast.spec.js) |
| 47 | `/admin/risk` | admin | `AdminRiskPage` | **PASS** (FE:ai-assist-part11.test.jsx, FE:risk-ui.test.jsx, E2E:ai-assist-part11.spec.js +1) |
| 48 | `/admin/risk/:donationId` | admin | `AdminRiskPage` | **PASS** (FE:ai-assist-part11.test.jsx, FE:risk-ui.test.jsx, E2E:ai-assist-part11.spec.js +1) |
| 49 | `/admin/anomalies` | admin | `AdminAnomaliesPage` | **PASS** (FE:ai-assist-part7.test.jsx) |
| 50 | `/admin/safety` | admin | `AdminSafetyPage` | **PASS** (FE:part6-ratings-safety.test.jsx, E2E:part6-ratings-safety.spec.js) |
| 51 | `/admin/reports` | admin | `AdminReportsPage` | **PASS** (FE:part1-i18n.test.jsx, E2E:accessibility.spec.js, E2E:full-roles-and-visuals.spec.js +1) |
| 52 | `/admin/users` | admin | `AdminUsersPage` | **PASS** (FE:part6-ratings-safety.test.jsx, FE:routes-auth-forms.test.jsx, E2E:accessibility.spec.js +18) |
| 53 | `/admin/organizations` | admin | `AdminOrganizations` | **PASS** (E2E:app-wide-google-maps.spec.js, E2E:donor-ngo-guidance.spec.js, E2E:forecast.spec.js +10) |
| 54 | `/admin/pharmacists` | admin | `AdminPharmacists` | **PASS** (E2E:full-roles-and-visuals.spec.js) |
| 55 | `/admin/donations` | admin | `AdminDonations` | **PASS** (FE:donations-list-and-admin.test.jsx, E2E:audit-fixes.spec.js, E2E:donations-visibility-admin.spec.js) |
| 56 | `/admin/verification` | admin | `AdminVerification` | **PASS** (FE:ai-assist-part7.test.jsx, E2E:full-roles-and-visuals.spec.js, E2E:verification-sla-governance.spec.js) |
| 57 | `/admin/expiry` | admin | `AdminExpiry` | **PASS** (FE:ai-assist-part6.test.jsx, E2E:full-roles-and-visuals.spec.js) |
| 58 | `/admin/matching` | admin | `AdminMatching` | **PASS** (FE:part6-ratings-safety.test.jsx, E2E:app-wide-google-maps.spec.js, E2E:audit-fixes.spec.js +2) |
| 59 | `/admin/handovers` | admin | `AdminHandoversPage` | **PASS** (E2E:audit-fixes.spec.js, E2E:full-roles-and-visuals.spec.js) |
| 60 | `/admin/disposal-points` | admin | `AdminDisposalPage` | **PASS** (FE:part7-disposal.test.jsx, E2E:part7-disposal.spec.js) |
| 61 | `/admin/disposal` | admin | `AdminDisposalPage` | **PASS** (FE:part7-disposal.test.jsx, E2E:part7-disposal.spec.js) |
| 62 | `/admin/inventory` | admin | `AdminInventoryPage` | **PASS** (FE:part5-inventory.test.jsx, E2E:part5-inventory.spec.js) |
| 63 | `/admin/names` | admin | `AdminNamesPage` | **PASS** (FE:ai-assist-part1.test.jsx) |
| 64 | `/admin/audit` | admin | `AdminAuditPage` | **PASS** (E2E:accessibility.spec.js, E2E:full-roles-and-visuals.spec.js, E2E:responsive.spec.js) |
| 65 | `*` | Public (PublicLayout) | `NotFound` | **PASS** (FE:part1-all-pages-i18n.test.jsx across `en`/`hi`/`mr`/`en-XA`) |

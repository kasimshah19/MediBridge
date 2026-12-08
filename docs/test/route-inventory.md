# MediBridge Route Inventory

Generated from direct inspection of `backend/src/app.js`, `backend/src/routes/index.js`, `backend/src/routes/*.js`, and `frontend/src/routes/AppRoutes.jsx`.

---

## 1. Backend API Routes (`backend/src/routes/`)

Base prefix: `/api` (plus root `GET /` in `backend/src/app.js`).

| # | Method | Path | Middleware / Auth | Allowed Roles / Access Scope | Source File |
|---|---|---|---|---|---|
| 1 | `GET` | `/` | None | Public (API welcome JSON) | `src/app.js` |
| 2 | `GET` | `/api/health` | None | Public | `health.routes.js` |
| 3 | `GET` | `/api/health/ready` | None | Public | `health.routes.js` |
| 4 | `POST` | `/api/auth/register` | `authLimiter`, `validate(registerSchema)` | Public (`donor`, `pharmacist`, `ngo` only; `admin` blocked) | `auth.routes.js` |
| 5 | `POST` | `/api/auth/login` | `authLimiter`, `validate(loginSchema)` | Public | `auth.routes.js` |
| 6 | `POST` | `/api/auth/forgot-password` | `authLimiter`, `validate(forgotPasswordSchema)` | Public | `auth.routes.js` |
| 7 | `POST` | `/api/auth/reset-password/:token` | `authLimiter`, `validate(resetPasswordSchema)` | Public (single-use token) | `auth.routes.js` |
| 8 | `POST` | `/api/auth/logout` | `protect` | Any authenticated user | `auth.routes.js` |
| 9 | `GET` | `/api/auth/me` | `protect` | Any authenticated user | `auth.routes.js` |
| 10 | `GET` | `/api/auth/test/donor` | `protect`, `authorizeRoles('donor')` | `donor` | `auth.routes.js` |
| 11 | `GET` | `/api/auth/test/pharmacist` | `protect`, `authorizeRoles('pharmacist')` | `pharmacist` | `auth.routes.js` |
| 12 | `GET` | `/api/auth/test/ngo` | `protect`, `authorizeRoles('ngo')` | `ngo` | `auth.routes.js` |
| 13 | `GET` | `/api/auth/test/admin` | `protect`, `authorizeRoles('admin')` | `admin` | `auth.routes.js` |
| 14 | `PATCH` | `/api/users/me` | `protect`, `validate(updateProfileSchema)` | Any authenticated user | `user.routes.js` |
| 15 | `PATCH` | `/api/users/me/password` | `protect`, `validate(changePasswordSchema)` | Any authenticated user | `user.routes.js` |
| 16 | `GET` | `/api/users/me/audit` | `protect` | Any authenticated user (self only) | `user.routes.js` |
| 17 | `GET` | `/api/organizations/:orgId/documents/:docId/file` | `protect` | Owner NGO or `admin` (controller-enforced) | `organization.routes.js` |
| 18 | `POST` | `/api/organizations` | `protect`, `authorizeRoles('ngo')`, `validate(createOrganizationSchema)` | `ngo` | `organization.routes.js` |
| 19 | `GET` | `/api/organizations/me` | `protect`, `authorizeRoles('ngo')` | `ngo` | `organization.routes.js` |
| 20 | `PATCH` | `/api/organizations/me` | `protect`, `authorizeRoles('ngo')`, `validate(updateOrganizationSchema)` | `ngo` | `organization.routes.js` |
| 21 | `POST` | `/api/organizations/me/documents` | `protect`, `authorizeRoles('ngo')`, `uploadDocumentMiddleware('file')`, `validate(uploadDocumentSchema)` | `ngo` | `organization.routes.js` |
| 22 | `DELETE` | `/api/organizations/me/documents/:docId` | `protect`, `authorizeRoles('ngo')` | `ngo` | `organization.routes.js` |
| 23 | `POST` | `/api/organizations/me/submit` | `protect`, `authorizeRoles('ngo')` | `ngo` | `organization.routes.js` |
| 24 | `GET` | `/api/donations/:donationId/items/:itemId/photos/:photoId/file` | `protect` | Owner donor, `admin`, or approved `pharmacist` (controller-enforced) | `donation.routes.js` |
| 25 | `GET` | `/api/donations/:id` | `protect` | Owner donor, `admin`, or approved `pharmacist` (controller-enforced) | `donation.routes.js` |
| 26 | `GET` | `/api/donations/:id/labels.pdf` | `protect` | Owner donor or `admin` (controller-enforced) | `donation.routes.js` |
| 27 | `GET` | `/api/donations/:id/nearby-organizations` | `protect` | Owner donor or `admin` (controller-enforced) | `donation.routes.js` |
| 28 | `POST` | `/api/donations` | `protect`, `authorizeRoles('donor')`, `validate(createDonationSchema)` | `donor` | `donation.routes.js` |
| 29 | `GET` | `/api/donations/my/summary` | `protect`, `authorizeRoles('donor')` | `donor` | `donation.routes.js` |
| 30 | `GET` | `/api/donations/my` | `protect`, `authorizeRoles('donor')` | `donor` | `donation.routes.js` |
| 31 | `PATCH` | `/api/donations/:id` | `protect`, `authorizeRoles('donor')`, `validate(updateDonationSchema)` | `donor` (owner) | `donation.routes.js` |
| 32 | `DELETE` | `/api/donations/:id` | `protect`, `authorizeRoles('donor')` | `donor` (owner draft only) | `donation.routes.js` |
| 33 | `POST` | `/api/donations/:id/items/:itemId/photos` | `protect`, `authorizeRoles('donor')`, `photoUploadLimiter`, `uploadPhotoMiddleware('photo')` | `donor` (owner) | `donation.routes.js` |
| 34 | `DELETE` | `/api/donations/:id/items/:itemId/photos/:photoId` | `protect`, `authorizeRoles('donor')` | `donor` (owner) | `donation.routes.js` |
| 35 | `POST` | `/api/donations/:id/submit` | `protect`, `authorizeRoles('donor')`, `submitLimiter` | `donor` (owner) | `donation.routes.js` |
| 36 | `POST` | `/api/donations/:id/cancel` | `protect`, `authorizeRoles('donor')`, `validate(cancelDonationSchema)` | `donor` (owner) | `donation.routes.js` |
| 37 | `POST` | `/api/donations/:id/items/:itemId/respond` | `protect`, `authorizeRoles('donor')`, `validate(donorRespondSchema)` | `donor` (owner) | `donation.routes.js` |
| 38 | `GET` | `/api/medicines/:medicineId/qr` | `authenticate` | Owner donor, `admin`, approved `pharmacist`, or claimed/transferred NGO (controller-enforced) | `medicine.routes.js` |
| 39 | `GET` | `/api/medicines/:medicineId` | `authenticate` | Authorized stakeholders (controller-enforced) | `medicine.routes.js` |
| 40 | `GET` | `/api/verification/summary` (+ `/api/verifications/summary`) | `protect`, `requireApprovedPharmacist` | Approved `pharmacist` | `verification.routes.js` |
| 41 | `GET` | `/api/verification/queue` (+ `/api/verifications/queue`) | `protect`, `requireApprovedPharmacist`, `validate(queueQuerySchema, 'query')` | Approved `pharmacist` | `verification.routes.js` |
| 42 | `GET` | `/api/verification/donations/:id` (+ `/api/verifications/donations/:id`) | `protect`, `requireApprovedPharmacist` | Approved `pharmacist` | `verification.routes.js` |
| 43 | `POST` | `/api/verification/donations/:id/claim` (+ `/api/verifications/donations/:id/claim`) | `protect`, `requireApprovedPharmacist` | Approved `pharmacist` | `verification.routes.js` |
| 44 | `POST` | `/api/verification/donations/:id/release` (+ `/api/verifications/donations/:id/release`) | `protect`, `requireApprovedPharmacist` | Approved `pharmacist` | `verification.routes.js` |
| 45 | `POST` | `/api/verification/items/:medicineId/decision` (+ `/api/verifications/items/:medicineId/decision`) | `protect`, `requireApprovedPharmacist`, `validate(decisionSchema)` | Approved `pharmacist` | `verification.routes.js` |
| 46 | `GET` | `/api/verification/history` (+ `/api/verifications/history`) | `protect`, `requireApprovedPharmacist`, `validate(historyQuerySchema, 'query')` | Approved `pharmacist` | `verification.routes.js` |
| 47 | `POST` | `/api/requirements` (+ `/api/requests`) | `authenticate`, `requireVerifiedNgo`, `validate(createRequirementSchema, 'body')` | Verified `ngo` | `requirement.routes.js` |
| 48 | `GET` | `/api/requirements/my` (+ `/api/requests/my`) | `authenticate`, `requireVerifiedNgo` | Verified `ngo` | `requirement.routes.js` |
| 49 | `GET` | `/api/requirements/:id` (+ `/api/requests/:id`) | `authenticate` | Authenticated (owner NGO / admin / matching access in controller) | `requirement.routes.js` |
| 50 | `PATCH` | `/api/requirements/:id` (+ `/api/requests/:id`) | `authenticate`, `requireVerifiedNgo`, `validate(updateRequirementSchema, 'body')` | Verified `ngo` (owner) | `requirement.routes.js` |
| 51 | `POST` | `/api/requirements/:id/close` (+ `/api/requests/:id/close`) | `authenticate`, `requireVerifiedNgo`, `validate(closeRequirementSchema, 'body')` | Verified `ngo` (owner) | `requirement.routes.js` |
| 52 | `POST` | `/api/claims` | `authenticate`, `validate(createClaimSchema, 'body')` | `donor` or verified `ngo` (controller-enforced) | `claim.routes.js` |
| 53 | `GET` | `/api/claims/my` | `authenticate` | `donor` or `ngo` | `claim.routes.js` |
| 54 | `GET` | `/api/claims/:id` | `authenticate` | Participating `donor`, `ngo`, or `admin` | `claim.routes.js` |
| 55 | `GET` | `/api/claims/:id/handover-details` | `authenticate` | Participating `donor` / `ngo` after acceptance (`admin`) | `claim.routes.js` |
| 56 | `POST` | `/api/claims/:id/accept` | `authenticate`, `validate(claimAcceptSchema, 'body')` | Counterparty (`donor` or verified `ngo`) | `claim.routes.js` |
| 57 | `POST` | `/api/claims/:id/decline` | `authenticate`, `validate(claimDeclineSchema, 'body')` | Counterparty | `claim.routes.js` |
| 58 | `POST` | `/api/claims/:id/withdraw` | `authenticate` | Initiator | `claim.routes.js` |
| 59 | `POST` | `/api/claims/:id/cancel` | `authenticate`, `validate(claimCancelSchema, 'body')` | Participating party / `admin` | `claim.routes.js` |
| 60 | `GET` | `/api/ngo/summary` | `authenticate`, `requireVerifiedNgo` | Verified `ngo` | `ngo.routes.js` |
| 61 | `GET` | `/api/ngo/available` | `authenticate`, `requireVerifiedNgo` | Verified `ngo` | `ngo.routes.js` |
| 62 | `GET` | `/api/geo/organizations/nearby` | `validate(nearbyQuerySchema, 'query')` | Note: currently unauthenticated route (check `geo.controller.js`) | `geo.routes.js` |
| 63 | `GET` | `/api/transfers/my` | `authenticate` | `donor` or `ngo` | `transfer.routes.js` |
| 64 | `POST` | `/api/transfers/handover/lookup` | `authenticate` | Verified `ngo` | `transfer.routes.js` |
| 65 | `GET` | `/api/transfers/:id` | `authenticate` | Participating `donor`, `ngo`, or `admin` | `transfer.routes.js` |
| 66 | `POST` | `/api/transfers/:id/handover-token` | `authenticate` | Participating `donor` | `transfer.routes.js` |
| 67 | `POST` | `/api/transfers/:id/receive` | `authenticate` | Participating verified `ngo` | `transfer.routes.js` |
| 68 | `GET` | `/api/transfers/:id/receipt.pdf` | `authenticate` | Participating `donor`, `ngo`, or `admin` | `transfer.routes.js` |
| 69 | `GET` | `/api/custody/medicines/:medicineId` | `authenticate` | Stakeholder / `admin` | `custody.routes.js` |
| 70 | `GET` | `/api/custody/donations/:id` | `authenticate` | Stakeholder / `admin` | `custody.routes.js` |
| 71 | `GET` | `/api/admin/overview` | `protect`, `authorizeRoles('admin')` | `admin` | `admin.routes.js` |
| 72 | `GET` | `/api/admin/organizations/map` | `protect`, `authorizeRoles('admin')` | `admin` | `admin.routes.js` |
| 73 | `GET` | `/api/admin/organizations` | `protect`, `authorizeRoles('admin')` | `admin` | `admin.routes.js` |
| 74 | `GET` | `/api/admin/organizations/:id` | `protect`, `authorizeRoles('admin')` | `admin` | `admin.routes.js` |
| 75 | `PATCH` | `/api/admin/organizations/:id/review` | `protect`, `authorizeRoles('admin')`, `validate(reviewOrgSchema)` | `admin` | `admin.routes.js` |
| 76 | `GET` | `/api/admin/users/all` | `protect`, `authorizeRoles('admin')` | `admin` | `admin.routes.js` |
| 77 | `PATCH` | `/api/admin/users/:id/status` | `protect`, `authorizeRoles('admin')`, `validate(updateUserStatusSchema)` | `admin` | `admin.routes.js` |
| 78 | `GET` | `/api/admin/users` | `protect`, `authorizeRoles('admin')` | `admin` | `admin.routes.js` |
| 79 | `PATCH` | `/api/admin/users/:id/review` | `protect`, `authorizeRoles('admin')`, `validate(reviewUserSchema)` | `admin` | `admin.routes.js` |
| 80 | `GET` | `/api/admin/audit/export.csv` | `protect`, `authorizeRoles('admin')` | `admin` | `admin.routes.js` |
| 81 | `GET` | `/api/admin/audit` | `protect`, `authorizeRoles('admin')` | `admin` | `admin.routes.js` |
| 82 | `GET` | `/api/admin/jobs/expiry` | `protect`, `authorizeRoles('admin')` | `admin` | `admin.routes.js` |
| 83 | `POST` | `/api/admin/jobs/expiry/run` | `protect`, `authorizeRoles('admin')`, `validate(runJobSchema)` | `admin` | `admin.routes.js` |
| 84 | `GET` | `/api/admin/verification/summary` | `protect`, `authorizeRoles('admin')` | `admin` | `admin.routes.js` |
| 85 | `GET` | `/api/admin/verification/log` | `protect`, `authorizeRoles('admin')` | `admin` | `admin.routes.js` |
| 86 | `POST` | `/api/admin/verification/donations/:id/force-release` | `protect`, `authorizeRoles('admin')` | `admin` | `admin.routes.js` |
| 87 | `GET` | `/api/admin/matching/summary` | `protect`, `authorizeRoles('admin')` | `admin` | `admin.routes.js` |
| 88 | `GET` | `/api/admin/claims` | `protect`, `authorizeRoles('admin')` | `admin` | `admin.routes.js` |
| 89 | `POST` | `/api/admin/claims/:id/cancel` | `protect`, `authorizeRoles('admin')`, `validate(claimCancelSchema)` | `admin` | `admin.routes.js` |
| 90 | `GET` | `/api/admin/requirements` | `protect`, `authorizeRoles('admin')` | `admin` | `admin.routes.js` |
| 91 | `GET` | `/api/admin/transfers/summary` | `protect`, `authorizeRoles('admin')` | `admin` | `admin.routes.js` |
| 92 | `GET` | `/api/admin/transfers` | `protect`, `authorizeRoles('admin')` | `admin` | `admin.routes.js` |
| 93 | `GET` | `/api/admin/custody/:medicineId` | `protect`, `authorizeRoles('admin')` | `admin` | `admin.routes.js` |
| 94 | `POST` | `/api/admin/custody/verify` | `protect`, `authorizeRoles('admin')` | `admin` | `admin.routes.js` |
| 95 | `GET` | `/api/admin/analytics/overview` | `protect`, `authorize('admin')`, `analyticsLimiter` | `admin` | `analytics.routes.js` |
| 96 | `GET` | `/api/admin/analytics/timeseries` | `protect`, `authorize('admin')`, `analyticsLimiter` | `admin` | `analytics.routes.js` |
| 97 | `GET` | `/api/admin/analytics/funnel` | `protect`, `authorize('admin')`, `analyticsLimiter` | `admin` | `analytics.routes.js` |
| 98 | `GET` | `/api/admin/analytics/rejections` | `protect`, `authorize('admin')`, `analyticsLimiter` | `admin` | `analytics.routes.js` |
| 99 | `GET` | `/api/admin/analytics/expiry` | `protect`, `authorize('admin')`, `analyticsLimiter` | `admin` | `analytics.routes.js` |
| 100 | `GET` | `/api/admin/analytics/top-medicines` | `protect`, `authorize('admin')`, `analyticsLimiter` | `admin` | `analytics.routes.js` |
| 101 | `GET` | `/api/admin/analytics/organizations` | `protect`, `authorize('admin')`, `analyticsLimiter` | `admin` | `analytics.routes.js` |
| 102 | `GET` | `/api/admin/analytics/pharmacists` | `protect`, `authorize('admin')`, `analyticsLimiter` | `admin` | `analytics.routes.js` |
| 103 | `GET` | `/api/admin/analytics/geo` | `protect`, `authorize('admin')`, `analyticsLimiter` | `admin` | `analytics.routes.js` |
| 104 | `GET` | `/api/admin/analytics/system` | `protect`, `authorize('admin')`, `analyticsLimiter` | `admin` | `analytics.routes.js` |
| 105 | `GET` | `/api/admin/reports/:type` | `protect`, `authorize('admin')`, `reportLimiter` | `admin` | `report.routes.js` |
| 106 | `GET` | `/api/notifications` | `protect` | Any authenticated user (self) | `notification.routes.js` |
| 107 | `PATCH` | `/api/notifications/read-all` | `protect` | Any authenticated user (self) | `notification.routes.js` |
| 108 | `DELETE` | `/api/notifications` | `protect` | Any authenticated user (self read) | `notification.routes.js` |
| 109 | `PATCH` | `/api/notifications/:id/read` | `protect` | Any authenticated user (self) | `notification.routes.js` |
| 110 | `DELETE` | `/api/notifications/:id` | `protect` | Any authenticated user (self) | `notification.routes.js` |
| 111 | `GET` | `/api/geocode/search` | `protect`, `geocodeLimiter` | Any authenticated user | `geocode.routes.js` |
| 112 | `GET` | `/api/geocode/reverse` | `protect`, `geocodeLimiter` | Any authenticated user | `geocode.routes.js` |
| 113 | `GET` | `/api/public/stats` | None | Public | `public.routes.js` |
| 114 | `GET` | `/api/public/organizations` | None | Public | `public.routes.js` |
| 115 | `GET` | `/api/public/config` | None | Public | `public.routes.js` |
| 116 | `GET` | `/api/public/verify/:medicineId` | None | Public (token/query gated for full reveal) | `public.routes.js` |
| 117 | `GET` | `/api/expiry/summary` | `protect` | `donor`, `admin`, approved `pharmacist` (controller-scoped) | `expiry.routes.js` |
| 118 | `GET` | `/api/expiry/items` | `protect`, `validate(expiryQuerySchema, 'query')` | `donor`, `admin`, approved `pharmacist` (controller-scoped) | `expiry.routes.js` |
| 119 | `GET` | `/api/expiry/timeline` | `protect` | `donor`, `admin`, approved `pharmacist` (controller-scoped) | `expiry.routes.js` |
| 120 | `POST` | `/api/internal/jobs/expiry` | `internalJobLimiter`, `verifyCronSecret` | Internal Cron (`x-cron-secret` timing-safe check) | `internal.routes.js` |

*(Note: `request.routes.js` is an empty legacy stub; `/api/requests` mounts `requirement.routes.js` directly.)*

---

## 2. Frontend Routes (`frontend/src/routes/AppRoutes.jsx`)

| # | Path | Layout / Guard | Allowed Roles | Component |
|---|---|---|---|---|
| 1 | `/` | `PublicLayout` | Public | `Home` |
| 2 | `/for-ngos` | `PublicLayout` | Public | `ForNgos` |
| 3 | `/about` | `PublicLayout` | Public | `About` |
| 4 | `/terms` | `PublicLayout` | Public | `Terms` |
| 5 | `/privacy` | `PublicLayout` | Public | `Privacy` |
| 6 | `/unauthorized` | `PublicLayout` | Public | `Unauthorized` |
| 7 | `/verify` | `PublicLayout` | Public | `VerifyPage` |
| 8 | `/verify/:medicineId` | `PublicLayout` | Public | `VerifyPage` |
| 9 | `/login` | `PublicOnlyRoute` | Unauthenticated only (redirects to dashboard if signed in) | `Login` |
| 10 | `/register` | `PublicOnlyRoute` | Unauthenticated only | `Register` |
| 11 | `/forgot-password` | `PublicOnlyRoute` | Unauthenticated only | `ForgotPassword` |
| 12 | `/reset-password/:token` | `PublicOnlyRoute` | Unauthenticated only | `ResetPassword` |
| 13 | `/approval-pending` | `ProtectedRoute` | Any authenticated user | `ApprovalPending` |
| 14 | `/profile` | `ProtectedRoute` + `DashboardLayout` | Any authenticated user | `Profile` |
| 15 | `/notifications` | `ProtectedRoute` + `DashboardLayout` | Any authenticated user | `NotificationsPage` |
| 16 | `/donor/dashboard` | `ProtectedRoute(['donor', 'admin'])` | `donor`, `admin` | `DonorDashboard` |
| 17 | `/donor/donate` | `ProtectedRoute(['donor', 'admin'])` | `donor`, `admin` | `DonateWizard` |
| 18 | `/donor/donate/:id` | `ProtectedRoute(['donor', 'admin'])` | `donor`, `admin` | `DonateWizard` |
| 19 | `/donor/donations` | `ProtectedRoute(['donor', 'admin'])` | `donor`, `admin` | `MyDonations` |
| 20 | `/donor/donations/:id` | `ProtectedRoute(['donor', 'admin'])` | `donor`, `admin` | `DonationDetail` |
| 21 | `/donor/expiry` | `ProtectedRoute(['donor', 'admin'])` | `donor`, `admin` | `DonorExpiry` |
| 22 | `/donor/nearby` | `ProtectedRoute(['donor', 'admin'])` | `donor`, `admin` | `DonorNearby` |
| 23 | `/donor/matches` | `ProtectedRoute(['donor', 'admin'])` | `donor`, `admin` | `DonorMatches` |
| 24 | `/donor/handovers` | `ProtectedRoute(['donor', 'admin'])` | `donor`, `admin` | `DonorHandoversPage` |
| 25 | `/donor/handovers/:id` | `ProtectedRoute(['donor', 'admin'])` | `donor`, `admin` | `DonorHandoverDetailPage` |
| 26 | `/pharmacist/dashboard` | `ProtectedRoute(['pharmacist', 'admin'])` | `pharmacist`, `admin` | `PharmacistDashboard` |
| 27 | `/pharmacist/verification` | `ProtectedRoute(['pharmacist', 'admin'])` | `pharmacist`, `admin` | `VerificationQueue` |
| 28 | `/pharmacist/verification/:donationId` | `ProtectedRoute(['pharmacist', 'admin'])` | `pharmacist`, `admin` | `VerificationDetail` |
| 29 | `/pharmacist/history` | `ProtectedRoute(['pharmacist', 'admin'])` | `pharmacist`, `admin` | `PharmacistHistory` |
| 30 | `/pharmacist/expiry` | `ProtectedRoute(['pharmacist', 'admin'])` | `pharmacist`, `admin` | `PharmacistExpiry` |
| 31 | `/ngo/dashboard` | `ProtectedRoute(['ngo', 'admin'])` | `ngo`, `admin` | `NgoDashboard` |
| 32 | `/ngo/onboarding` | `ProtectedRoute(['ngo', 'admin'])` | `ngo`, `admin` | `NgoOnboarding` |
| 33 | `/ngo/requirements` | `ProtectedRoute(['ngo', 'admin'])` | `ngo`, `admin` | `NgoRequirements` |
| 34 | `/ngo/find` | `ProtectedRoute(['ngo', 'admin'])` | `ngo`, `admin` | `NgoFindMedicines` |
| 35 | `/ngo/matches` | `ProtectedRoute(['ngo', 'admin'])` | `ngo`, `admin` | `NgoMatches` |
| 36 | `/ngo/handovers` | `ProtectedRoute(['ngo', 'admin'])` | `ngo`, `admin` | `NgoHandoversPage` |
| 37 | `/ngo/handovers/:id` | `ProtectedRoute(['ngo', 'admin'])` | `ngo`, `admin` | `NgoHandoverDetailPage` |
| 38 | `/ngo/handover/scan` | `ProtectedRoute(['ngo', 'admin'])` | `ngo`, `admin` | `NgoHandoverScanPage` |
| 39 | `/admin/dashboard` | `ProtectedRoute(['admin'])` | `admin` | `AdminDashboard` |
| 40 | `/admin/analytics` | `ProtectedRoute(['admin'])` | `admin` | `AdminAnalyticsPage` |
| 41 | `/admin/reports` | `ProtectedRoute(['admin'])` | `admin` | `AdminReportsPage` |
| 42 | `/admin/users` | `ProtectedRoute(['admin'])` | `admin` | `AdminUsersPage` |
| 43 | `/admin/organizations` | `ProtectedRoute(['admin'])` | `admin` | `AdminOrganizations` |
| 44 | `/admin/pharmacists` | `ProtectedRoute(['admin'])` | `admin` | `AdminPharmacists` |
| 45 | `/admin/verification` | `ProtectedRoute(['admin'])` | `admin` | `AdminVerification` |
| 46 | `/admin/expiry` | `ProtectedRoute(['admin'])` | `admin` | `AdminExpiry` |
| 47 | `/admin/matching` | `ProtectedRoute(['admin'])` | `admin` | `AdminMatching` |
| 48 | `/admin/handovers` | `ProtectedRoute(['admin'])` | `admin` | `AdminHandoversPage` |
| 49 | `/admin/audit` | `ProtectedRoute(['admin'])` | `admin` | `AdminAuditPage` |
| 50 | `*` | `PublicLayout` | Public (404 fallback) | `NotFound` |

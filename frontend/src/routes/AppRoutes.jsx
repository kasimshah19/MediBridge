import { lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import PublicLayout from '../layouts/PublicLayout';
import DashboardLayout from '../layouts/DashboardLayout';
import ProtectedRoute from '../components/common/ProtectedRoute';
import PublicOnlyRoute from '../components/common/PublicOnlyRoute';

/**
 * Wraps React.lazy so stale hashed chunk failures after a new Vercel deploy
 * automatically trigger a single clean page reload to fetch the latest manifest.
 */
const lazyWithRetry = (importer) =>
  lazy(async () => {
    const reloadKey = 'mb_chunk_reloaded';
    try {
      const mod = await importer();
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(reloadKey);
      }
      return mod;
    } catch (err) {
      const msg = err?.message || '';
      const isChunkError =
        /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS|ChunkLoadError/i.test(
          msg
        );
      if (isChunkError && typeof sessionStorage !== 'undefined' && !sessionStorage.getItem(reloadKey)) {
        sessionStorage.setItem(reloadKey, '1');
        window.location.reload();
        return new Promise(() => {});
      }
      throw err;
    }
  });

// Eagerly loaded landing & core public pages for fastest initial paint
import Home from '../pages/public/Home';
import NotFound from '../pages/public/NotFound';
import Unauthorized from '../pages/public/Unauthorized';

// Lazy-loaded public & auth pages
const ForNgos = lazyWithRetry(() => import('../pages/public/ForNgos'));
const About = lazyWithRetry(() => import('../pages/public/About'));
const Terms = lazyWithRetry(() => import('../pages/public/Terms'));
const Privacy = lazyWithRetry(() => import('../pages/public/Privacy'));
const VerifyPage = lazyWithRetry(() => import('../pages/public/VerifyPage'));
const DisposalPage = lazyWithRetry(() => import('../pages/public/DisposalPage'));
const ImpactPage = lazyWithRetry(() => import('../pages/public/ImpactPage'));

const Login = lazyWithRetry(() => import('../pages/auth/Login'));
const Register = lazyWithRetry(() => import('../pages/auth/Register'));
const ForgotPassword = lazyWithRetry(() => import('../pages/auth/ForgotPassword'));
const ResetPassword = lazyWithRetry(() => import('../pages/auth/ResetPassword'));
const ApprovalPending = lazyWithRetry(() => import('../pages/auth/ApprovalPending'));

// Shared user pages
const Profile = lazyWithRetry(() => import('../pages/user/Profile'));
const NotificationsPage = lazyWithRetry(() => import('../pages/user/NotificationsPage'));

// Donor pages (DonateWizard & DonorNearby lazy-load dropzone/map switches)
const DonorDashboard = lazyWithRetry(() => import('../pages/donor/DonorDashboard'));
const DonateWizard = lazyWithRetry(() => import('../pages/donor/DonateWizard'));
const MyDonations = lazyWithRetry(() => import('../pages/donor/MyDonations'));
const DonationDetail = lazyWithRetry(() => import('../pages/donor/DonationDetail'));
const DonorExpiry = lazyWithRetry(() => import('../pages/donor/DonorExpiry'));
const DonorNearby = lazyWithRetry(() => import('../pages/donor/DonorNearby'));
const DonorMatches = lazyWithRetry(() => import('../pages/donor/DonorMatches'));
const DonorHandoversPage = lazyWithRetry(() => import('../pages/donor/DonorHandoversPage'));
const DonorHandoverDetailPage = lazyWithRetry(() => import('../pages/donor/DonorHandoverDetailPage'));

// Pharmacist pages
const PharmacistDashboard = lazyWithRetry(() => import('../pages/pharmacist/PharmacistDashboard'));
const VerificationQueue = lazyWithRetry(() => import('../pages/pharmacist/VerificationQueue'));
const VerificationDetail = lazyWithRetry(() => import('../pages/pharmacist/VerificationDetail'));
const PharmacistHistory = lazyWithRetry(() => import('../pages/pharmacist/PharmacistHistory'));
const PharmacistExpiry = lazyWithRetry(() => import('../pages/pharmacist/PharmacistExpiry'));

// NGO pages (FindMedicines uses Google Maps view; HandoverScan uses html5-qrcode camera scanner)
const NgoDashboard = lazyWithRetry(() => import('../pages/ngo/NgoDashboard'));
const NgoOnboarding = lazyWithRetry(() => import('../pages/ngo/NgoOnboarding'));
const NgoRequirements = lazyWithRetry(() => import('../pages/ngo/NgoRequirements'));
const NgoForecastPage = lazyWithRetry(() => import('../pages/ngo/NgoForecastPage'));
const NgoFindMedicines = lazyWithRetry(() => import('../pages/ngo/NgoFindMedicines'));
const NgoMatches = lazyWithRetry(() => import('../pages/ngo/NgoMatches'));
const NgoHandoversPage = lazyWithRetry(() => import('../pages/ngo/NgoHandoversPage'));
const NgoHandoverScanPage = lazyWithRetry(() => import('../pages/ngo/NgoHandoverScanPage'));
const NgoHandoverDetailPage = lazyWithRetry(() => import('../pages/ngo/NgoHandoverDetailPage'));
const NgoInventoryPage = lazyWithRetry(() => import('../pages/ngo/NgoInventoryPage'));

// Admin pages (Analytics uses Recharts + Google Maps density layer)
const AdminDashboard = lazyWithRetry(() => import('../pages/admin/AdminDashboard'));
const AdminAnalyticsPage = lazyWithRetry(() => import('../pages/admin/AdminAnalyticsPage'));
const AdminForecastPage = lazyWithRetry(() => import('../pages/admin/AdminForecastPage'));
const AdminRiskPage = lazyWithRetry(() => import('../pages/admin/AdminRiskPage'));
const AdminAnomaliesPage = lazyWithRetry(() => import('../pages/admin/AdminAnomaliesPage'));
const AdminSafetyPage = lazyWithRetry(() => import('../pages/admin/AdminSafetyPage'));
const AdminDisposalPage = lazyWithRetry(() => import('../pages/admin/AdminDisposalPage'));
const AdminReportsPage = lazyWithRetry(() => import('../pages/admin/AdminReportsPage'));
const AdminUsersPage = lazyWithRetry(() => import('../pages/admin/AdminUsersPage'));
const AdminOrganizations = lazyWithRetry(() => import('../pages/admin/AdminOrganizations'));
const AdminPharmacists = lazyWithRetry(() => import('../pages/admin/AdminPharmacists'));
const AdminDonations = lazyWithRetry(() => import('../pages/admin/AdminDonations'));
const AdminExpiry = lazyWithRetry(() => import('../pages/admin/AdminExpiry'));
const AdminVerification = lazyWithRetry(() => import('../pages/admin/AdminVerification'));
const AdminMatching = lazyWithRetry(() => import('../pages/admin/AdminMatching'));
const AdminHandoversPage = lazyWithRetry(() => import('../pages/admin/AdminHandoversPage'));
const AdminInventoryPage = lazyWithRetry(() => import('../pages/admin/AdminInventoryPage'));
const AdminNamesPage = lazyWithRetry(() => import('../pages/admin/AdminNamesPage'));
const AdminAuditPage = lazyWithRetry(() => import('../pages/admin/AdminAuditPage'));

function RouteSkeleton() {
  const { t } = useTranslation('common');
  return (
    <div
      role="status"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6"
      aria-busy="true"
      aria-label={t('actions.loadingPage', { defaultValue: 'Loading page' })}
    >
      <div className="h-8 w-56 bg-[#EFEFEF] rounded-xl" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="h-28 bg-white rounded-xl border border-neutral-900/8" />
        <div className="h-28 bg-white rounded-xl border border-neutral-900/8" />
        <div className="h-28 bg-white rounded-xl border border-neutral-900/8" />
        <div className="h-28 bg-white rounded-xl border border-neutral-900/8" />
      </div>
      <div className="h-72 bg-white rounded-xl border border-neutral-900/8" />
    </div>
  );
}

export default function AppRoutes() {
  return (
    <Suspense fallback={<RouteSkeleton />}>
      <Routes>
        {/* 1. Public Layout Routes */}
        <Route element={<PublicLayout />}>
          <Route path="/" element={<Home />} />
          <Route path="/for-ngos" element={<ForNgos />} />
          <Route path="/about" element={<About />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/unauthorized" element={<Unauthorized />} />
          <Route path="/verify" element={<VerifyPage />} />
          <Route path="/verify/:medicineId" element={<VerifyPage />} />
          <Route path="/disposal" element={<DisposalPage />} />
          <Route path="/impact" element={<ImpactPage />} />
        </Route>

        {/* 2. Public-Only Auth Routes (Redirects to dashboard if signed in) */}
        <Route element={<PublicOnlyRoute />}>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password/:token" element={<ResetPassword />} />
        </Route>

        {/* 3. Protected Routes for All Authenticated Users */}
        <Route element={<ProtectedRoute />}>
          <Route path="/approval-pending" element={<ApprovalPending />} />

          {/* Dashboard Shell Routes */}
          <Route element={<DashboardLayout />}>
            <Route path="/profile" element={<Profile />} />
            <Route path="/notifications" element={<NotificationsPage />} />

            {/* Role-Guarded Dashboards */}
            <Route element={<ProtectedRoute allowedRoles={['donor', 'admin']} />}>
              <Route path="/donor/dashboard" element={<DonorDashboard />} />
              <Route path="/donor/donate" element={<DonateWizard />} />
              <Route path="/donor/donate/:id" element={<DonateWizard />} />
              <Route path="/donor/donations" element={<MyDonations />} />
              <Route path="/donor/donations/:id" element={<DonationDetail />} />
              <Route path="/donor/expiry" element={<DonorExpiry />} />
              <Route path="/donor/nearby" element={<DonorNearby />} />
              <Route path="/donor/matches" element={<DonorMatches />} />
              <Route path="/donor/handovers" element={<DonorHandoversPage />} />
              <Route path="/donor/handovers/:id" element={<DonorHandoverDetailPage />} />
            </Route>

            <Route element={<ProtectedRoute allowedRoles={['pharmacist', 'admin']} />}>
              <Route path="/pharmacist/dashboard" element={<PharmacistDashboard />} />
              <Route path="/pharmacist/verification" element={<VerificationQueue />} />
              <Route path="/pharmacist/verification/:donationId" element={<VerificationDetail />} />
              <Route path="/pharmacist/history" element={<PharmacistHistory />} />
              <Route path="/pharmacist/expiry" element={<PharmacistExpiry />} />
            </Route>

            <Route element={<ProtectedRoute allowedRoles={['ngo', 'admin']} />}>
              <Route path="/ngo/dashboard" element={<NgoDashboard />} />
              <Route path="/ngo/onboarding" element={<NgoOnboarding />} />
              <Route path="/ngo/requirements" element={<NgoRequirements />} />
              <Route path="/ngo/forecast" element={<NgoForecastPage />} />
              <Route path="/ngo/find" element={<NgoFindMedicines />} />
              <Route path="/ngo/matches" element={<NgoMatches />} />
              <Route path="/ngo/handovers" element={<NgoHandoversPage />} />
              <Route path="/ngo/handovers/:id" element={<NgoHandoverDetailPage />} />
              <Route path="/ngo/handover/scan" element={<NgoHandoverScanPage />} />
              <Route path="/ngo/handover-scan" element={<NgoHandoverScanPage />} />
              <Route path="/ngo/inventory" element={<NgoInventoryPage />} />
            </Route>

            <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
              <Route path="/admin/dashboard" element={<AdminDashboard />} />
              <Route path="/admin/analytics" element={<AdminAnalyticsPage />} />
              <Route path="/admin/forecast" element={<AdminForecastPage />} />
              <Route path="/admin/risk" element={<AdminRiskPage />} />
              <Route path="/admin/risk/:donationId" element={<AdminRiskPage />} />
              <Route path="/admin/anomalies" element={<AdminAnomaliesPage />} />
              <Route path="/admin/safety" element={<AdminSafetyPage />} />
              <Route path="/admin/reports" element={<AdminReportsPage />} />
              <Route path="/admin/users" element={<AdminUsersPage />} />
              <Route path="/admin/organizations" element={<AdminOrganizations />} />
              <Route path="/admin/pharmacists" element={<AdminPharmacists />} />
              <Route path="/admin/donations" element={<AdminDonations />} />
              <Route path="/admin/verification" element={<AdminVerification />} />
              <Route path="/admin/expiry" element={<AdminExpiry />} />
              <Route path="/admin/matching" element={<AdminMatching />} />
              <Route path="/admin/handovers" element={<AdminHandoversPage />} />
              <Route path="/admin/disposal-points" element={<AdminDisposalPage />} />
              <Route path="/admin/disposal" element={<AdminDisposalPage />} />
              <Route path="/admin/inventory" element={<AdminInventoryPage />} />
              <Route path="/admin/names" element={<AdminNamesPage />} />
              <Route path="/admin/audit" element={<AdminAuditPage />} />
            </Route>
          </Route>
        </Route>

        {/* 4. Global 404 Catch-All */}
        <Route element={<PublicLayout />}>
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

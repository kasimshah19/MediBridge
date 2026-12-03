import { lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';
import PublicLayout from '../layouts/PublicLayout';
import DashboardLayout from '../layouts/DashboardLayout';
import ProtectedRoute from '../components/common/ProtectedRoute';
import PublicOnlyRoute from '../components/common/PublicOnlyRoute';

// Eagerly loaded landing & core public pages for fastest initial paint
import Home from '../pages/public/Home';
import NotFound from '../pages/public/NotFound';
import Unauthorized from '../pages/public/Unauthorized';

// Lazy-loaded public & auth pages
const ForNgos = lazy(() => import('../pages/public/ForNgos'));
const About = lazy(() => import('../pages/public/About'));
const Terms = lazy(() => import('../pages/public/Terms'));
const Privacy = lazy(() => import('../pages/public/Privacy'));
const VerifyPage = lazy(() => import('../pages/public/VerifyPage'));

const Login = lazy(() => import('../pages/auth/Login'));
const Register = lazy(() => import('../pages/auth/Register'));
const ForgotPassword = lazy(() => import('../pages/auth/ForgotPassword'));
const ResetPassword = lazy(() => import('../pages/auth/ResetPassword'));
const ApprovalPending = lazy(() => import('../pages/auth/ApprovalPending'));

// Shared user pages
const Profile = lazy(() => import('../pages/user/Profile'));
const NotificationsPage = lazy(() => import('../pages/user/NotificationsPage'));

// Donor pages (DonateWizard & DonorNearby pull heavy dropzone/leaflet chunks)
const DonorDashboard = lazy(() => import('../pages/donor/DonorDashboard'));
const DonateWizard = lazy(() => import('../pages/donor/DonateWizard'));
const MyDonations = lazy(() => import('../pages/donor/MyDonations'));
const DonationDetail = lazy(() => import('../pages/donor/DonationDetail'));
const DonorExpiry = lazy(() => import('../pages/donor/DonorExpiry'));
const DonorNearby = lazy(() => import('../pages/donor/DonorNearby'));
const DonorMatches = lazy(() => import('../pages/donor/DonorMatches'));
const DonorHandoversPage = lazy(() => import('../pages/donor/DonorHandoversPage'));
const DonorHandoverDetailPage = lazy(() => import('../pages/donor/DonorHandoverDetailPage'));

// Pharmacist pages
const PharmacistDashboard = lazy(() => import('../pages/pharmacist/PharmacistDashboard'));
const VerificationQueue = lazy(() => import('../pages/pharmacist/VerificationQueue'));
const VerificationDetail = lazy(() => import('../pages/pharmacist/VerificationDetail'));
const PharmacistHistory = lazy(() => import('../pages/pharmacist/PharmacistHistory'));
const PharmacistExpiry = lazy(() => import('../pages/pharmacist/PharmacistExpiry'));

// NGO pages (FindMedicines uses Leaflet map; HandoverScan uses html5-qrcode camera scanner)
const NgoDashboard = lazy(() => import('../pages/ngo/NgoDashboard'));
const NgoOnboarding = lazy(() => import('../pages/ngo/NgoOnboarding'));
const NgoRequirements = lazy(() => import('../pages/ngo/NgoRequirements'));
const NgoFindMedicines = lazy(() => import('../pages/ngo/NgoFindMedicines'));
const NgoMatches = lazy(() => import('../pages/ngo/NgoMatches'));
const NgoHandoversPage = lazy(() => import('../pages/ngo/NgoHandoversPage'));
const NgoHandoverScanPage = lazy(() => import('../pages/ngo/NgoHandoverScanPage'));
const NgoHandoverDetailPage = lazy(() => import('../pages/ngo/NgoHandoverDetailPage'));

// Admin pages (Analytics uses Recharts + Leaflet)
const AdminDashboard = lazy(() => import('../pages/admin/AdminDashboard'));
const AdminAnalyticsPage = lazy(() => import('../pages/admin/AdminAnalyticsPage'));
const AdminReportsPage = lazy(() => import('../pages/admin/AdminReportsPage'));
const AdminUsersPage = lazy(() => import('../pages/admin/AdminUsersPage'));
const AdminOrganizations = lazy(() => import('../pages/admin/AdminOrganizations'));
const AdminPharmacists = lazy(() => import('../pages/admin/AdminPharmacists'));
const AdminExpiry = lazy(() => import('../pages/admin/AdminExpiry'));
const AdminVerification = lazy(() => import('../pages/admin/AdminVerification'));
const AdminMatching = lazy(() => import('../pages/admin/AdminMatching'));
const AdminHandoversPage = lazy(() => import('../pages/admin/AdminHandoversPage'));
const AdminAuditPage = lazy(() => import('../pages/admin/AdminAuditPage'));

function RouteSkeleton() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 animate-pulse" aria-busy="true" aria-label="Loading page">
      <div className="h-8 w-56 bg-teal-900/10 rounded-xl" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="h-28 bg-white/80 rounded-2xl border border-teal-900/10" />
        <div className="h-28 bg-white/80 rounded-2xl border border-teal-900/10" />
        <div className="h-28 bg-white/80 rounded-2xl border border-teal-900/10" />
        <div className="h-28 bg-white/80 rounded-2xl border border-teal-900/10" />
      </div>
      <div className="h-72 bg-white/80 rounded-2xl border border-teal-900/10" />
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
              <Route path="/ngo/find" element={<NgoFindMedicines />} />
              <Route path="/ngo/matches" element={<NgoMatches />} />
              <Route path="/ngo/handovers" element={<NgoHandoversPage />} />
              <Route path="/ngo/handovers/:id" element={<NgoHandoverDetailPage />} />
              <Route path="/ngo/handover/scan" element={<NgoHandoverScanPage />} />
            </Route>

            <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
              <Route path="/admin/dashboard" element={<AdminDashboard />} />
              <Route path="/admin/analytics" element={<AdminAnalyticsPage />} />
              <Route path="/admin/reports" element={<AdminReportsPage />} />
              <Route path="/admin/users" element={<AdminUsersPage />} />
              <Route path="/admin/organizations" element={<AdminOrganizations />} />
              <Route path="/admin/pharmacists" element={<AdminPharmacists />} />
              <Route path="/admin/verification" element={<AdminVerification />} />
              <Route path="/admin/expiry" element={<AdminExpiry />} />
              <Route path="/admin/matching" element={<AdminMatching />} />
              <Route path="/admin/handovers" element={<AdminHandoversPage />} />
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

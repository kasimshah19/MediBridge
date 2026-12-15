import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  LayoutDashboard,
  User,
  Heart,
  Package,
  PackagePlus,
  Clock,
  ClipboardCheck,
  ShieldCheck,
  Building2,
  QrCode,
  Users,
  FileText,
  LogOut,
  Stethoscope,
  MapPin,
  HeartHandshake,
  Search,
  FilePlus,
  BarChart3,
  FileSpreadsheet,
  ShieldAlert,
  Bell,
  Boxes,
  Flag,
  Recycle,
  BookOpen,
} from 'lucide-react';
import { useAuth, getDashboardPathForUser } from '../../context/AuthContext';
import { useFeatureEnabled } from '../../hooks/usePublicConfig';
import Logo from '../common/Logo';
import Badge from '../ui/Badge';
import { cn } from '../../utils/cn';

export default function Sidebar({ mobileOpen = false, onCloseMobile = () => {} }) {
  const { t } = useTranslation('common');
  const { user, logout } = useAuth();
  const { enabled: inventoryEnabled } = useFeatureEnabled('inventory');
  const { enabled: nameNormEnabled } = useFeatureEnabled('nameNormalization');
  const { enabled: anomalyAlertsEnabled } = useFeatureEnabled('anomalyAlerts');
  const location = useLocation();

  if (!user) return null;

  const dashboardPath = getDashboardPathForUser(user);
  const roleLabel = t(`roles.${user.role}`, { defaultValue: user.role });

  const primaryNav = [
    {
      name: t('nav.dashboard'),
      path: dashboardPath,
      icon: LayoutDashboard,
      active: location.pathname === dashboardPath,
    },
    {
      name: t('nav.profileAndSecurity'),
      path: '/profile',
      icon: User,
      active: location.pathname === '/profile',
    },
    {
      name: t('nav.notifications'),
      path: '/notifications',
      icon: Bell,
      active: location.pathname === '/notifications',
    },
  ];

  const roleNav = [];

  if (user.role === 'admin') {
    roleNav.push(
      { name: t('nav.analytics'), path: '/admin/analytics', icon: BarChart3, active: location.pathname.startsWith('/admin/analytics') },
      { name: t('nav.demandForecast'), path: '/admin/forecast', icon: BarChart3, active: location.pathname.startsWith('/admin/forecast') },
      { name: t('nav.riskMonitor'), path: '/admin/risk', icon: ShieldAlert, active: location.pathname.startsWith('/admin/risk') },
      ...(anomalyAlertsEnabled
        ? [{ name: t('nav.alerts'), path: '/admin/anomalies', icon: Bell, active: location.pathname.startsWith('/admin/anomalies') }]
        : []),
      { name: t('nav.safetyReports'), path: '/admin/safety', icon: Flag, active: location.pathname.startsWith('/admin/safety') },
      { name: t('nav.reports'), path: '/admin/reports', icon: FileSpreadsheet, active: location.pathname.startsWith('/admin/reports') },
      { name: t('nav.users'), path: '/admin/users', icon: Users, active: location.pathname.startsWith('/admin/users') },
      { name: t('nav.organizations'), path: '/admin/organizations', icon: Building2, active: location.pathname.startsWith('/admin/organizations') },
      { name: t('nav.pharmacists'), path: '/admin/pharmacists', icon: Stethoscope, active: location.pathname.startsWith('/admin/pharmacists') },
      { name: t('nav.matching'), path: '/admin/matching', icon: HeartHandshake, active: location.pathname.startsWith('/admin/matching') },
      { name: t('nav.expiryTracker'), path: '/admin/expiry', icon: Clock, active: location.pathname.startsWith('/admin/expiry') },
      { name: t('nav.verificationLog'), path: '/admin/verification', icon: ClipboardCheck, active: location.pathname.startsWith('/admin/verification') },
      { name: t('nav.donations'), path: '/admin/donations', icon: Heart, active: location.pathname.startsWith('/admin/donations') },
      { name: t('nav.handoversAndCustody'), path: '/admin/handovers', icon: ShieldCheck, active: location.pathname.startsWith('/admin/handovers') },
      { name: t('nav.disposalPoints'), path: '/admin/disposal-points', icon: Recycle, active: location.pathname.startsWith('/admin/disposal') },
      ...(inventoryEnabled
        ? [{ name: t('nav.inventoryOverview'), path: '/admin/inventory', icon: Boxes, active: location.pathname.startsWith('/admin/inventory') }]
        : []),
      ...(nameNormEnabled
        ? [{ name: t('nav.medicineNames'), path: '/admin/names', icon: BookOpen, active: location.pathname.startsWith('/admin/names') }]
        : []),
      { name: t('nav.auditLog'), path: '/admin/audit', icon: ShieldAlert, active: location.pathname.startsWith('/admin/audit') }
    );
  }

  if (user.role === 'pharmacist') {
    roleNav.push(
      { name: t('nav.verificationQueue'), path: '/pharmacist/verification', icon: ClipboardCheck, active: location.pathname.startsWith('/pharmacist/verification') },
      { name: t('nav.verificationHistory'), path: '/pharmacist/history', icon: FileText, active: location.pathname.startsWith('/pharmacist/history') },
      { name: t('nav.expiryTracker'), path: '/pharmacist/expiry', icon: Clock, active: location.pathname.startsWith('/pharmacist/expiry') }
    );
  }

  if (user.role === 'ngo') {
    roleNav.push(
      { name: t('nav.findMedicines'), path: '/ngo/find', icon: Search, active: location.pathname.startsWith('/ngo/find') },
      { name: t('nav.requirements'), path: '/ngo/requirements', icon: FilePlus, active: location.pathname.startsWith('/ngo/requirements') },
      { name: t('nav.demandForecast'), path: '/ngo/forecast', icon: BarChart3, active: location.pathname.startsWith('/ngo/forecast') },
      { name: t('nav.matching'), path: '/ngo/matches', icon: HeartHandshake, active: location.pathname.startsWith('/ngo/matches') },
      { name: t('nav.handovers'), path: '/ngo/handovers', icon: Package, active: location.pathname === '/ngo/handovers' || location.pathname.startsWith('/ngo/handovers/') },
      { name: t('nav.scanHandoverQr'), path: '/ngo/handover/scan', icon: QrCode, active: location.pathname.startsWith('/ngo/handover/scan') },
      ...(inventoryEnabled && (user.organizationId?.verificationStatus ? user.organizationId.verificationStatus === 'verified' : Boolean(user.organizationId))
        ? [{ name: t('nav.inventory'), path: '/ngo/inventory', icon: Boxes, active: location.pathname.startsWith('/ngo/inventory') }]
        : []),
      { name: t('nav.organizationSetup'), path: '/ngo/onboarding', icon: Building2, active: location.pathname === '/ngo/onboarding' }
    );
  }

  if (user.role === 'donor') {
    roleNav.push(
      { name: t('nav.donateMedicines'), path: '/donor/donate', icon: PackagePlus, active: location.pathname.startsWith('/donor/donate') },
      { name: t('nav.myDonations'), path: '/donor/donations', icon: Heart, active: location.pathname.startsWith('/donor/donations') },
      { name: t('nav.nearbyOrganizations'), path: '/donor/nearby', icon: MapPin, active: location.pathname.startsWith('/donor/nearby') },
      { name: t('nav.matching'), path: '/donor/matches', icon: HeartHandshake, active: location.pathname.startsWith('/donor/matches') },
      { name: t('nav.handovers'), path: '/donor/handovers', icon: Package, active: location.pathname.startsWith('/donor/handovers') },
      { name: t('nav.expiryTracker'), path: '/donor/expiry', icon: Clock, active: location.pathname.startsWith('/donor/expiry') },
      { name: t('nav.safeDisposal'), path: '/disposal', icon: Recycle, active: location.pathname.startsWith('/disposal') }
    );
  }

  const renderLink = (item) => {
    const Icon = item.icon;
    return (
      <Link
        key={item.path}
        to={item.path}
        onClick={onCloseMobile}
        className={cn(
          'flex items-center gap-2.5 h-9 px-3 rounded-lg text-[13px] transition-colors duration-150',
          item.active
            ? 'bg-[#F4F4F5] text-[#171717] font-medium border border-neutral-900/8'
            : 'text-[#525252] font-normal hover:bg-[#F4F4F5]/70 hover:text-[#171717] border border-transparent'
        )}
      >
        <span className="w-4 flex items-center justify-center shrink-0">
          <Icon
            size={16}
            strokeWidth={1.5}
            className={item.active ? 'text-[#0F766E]' : 'text-text-muted'}
          />
        </span>
        <span className="truncate">{item.name}</span>
      </Link>
    );
  };

  return (
    <>
      {mobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-neutral-950/30 lg:hidden"
        />
      )}

      <aside
        className={cn(
          'fixed top-0 bottom-0 left-0 z-40 w-64 bg-white border-r border-neutral-900/8 flex flex-col justify-between transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] lg:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="p-4 flex-1 overflow-y-auto">
          <div className="h-10 flex items-center px-2 mb-4">
            <Logo size="md" />
          </div>

          <div className="space-y-0.5">
            <p className="text-xs font-medium text-text-muted px-3 pt-2 pb-2">
              {t('nav.workspaceSection')}
            </p>
            {primaryNav.map(renderLink)}
          </div>

          {roleNav.length > 0 && (
            <div className="space-y-0.5 mt-6">
              <p className="text-xs font-medium text-text-muted px-3 pb-2 capitalize">
                {t('nav.roleToolsSection', { role: roleLabel })}
              </p>
              {roleNav.map(renderLink)}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-neutral-900/8 bg-[#FAFAFA]">
          <div className="flex items-center gap-2.5 mb-3">
            <div className="w-8 h-8 rounded-lg bg-[#171717] flex items-center justify-center text-white text-xs font-medium shrink-0">
              {user.name?.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-medium text-[#171717] truncate">{user.name}</p>
              <Badge
                color={
                  user.role === 'admin'
                    ? 'danger'
                    : user.role === 'pharmacist'
                    ? 'info'
                    : user.role === 'ngo'
                    ? 'warning'
                    : 'success'
                }
                dot
                className="mt-0.5 capitalize"
              >
                {roleLabel}
              </Badge>
            </div>
          </div>

          <button
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 h-8 px-3 rounded-lg text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2] transition-colors border border-neutral-900/8 bg-white"
          >
            <LogOut size={14} strokeWidth={1.5} />
            <span>{t('actions.signOut')}</span>
          </button>
        </div>
      </aside>
    </>
  );
}

import { Link, useLocation } from 'react-router-dom';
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
} from 'lucide-react';
import { useAuth, getDashboardPathForUser } from '../../context/AuthContext';
import Logo from '../common/Logo';
import Badge from '../ui/Badge';
import { cn } from '../../utils/cn';

export default function Sidebar({ mobileOpen = false, onCloseMobile = () => {} }) {
  const { user, logout } = useAuth();
  const location = useLocation();

  if (!user) return null;

  const dashboardPath = getDashboardPathForUser(user);

  const primaryNav = [
    {
      name: 'Dashboard',
      path: dashboardPath,
      icon: LayoutDashboard,
      active: location.pathname === dashboardPath,
    },
    {
      name: 'Profile & security',
      path: '/profile',
      icon: User,
      active: location.pathname === '/profile',
    },
    {
      name: 'Notifications',
      path: '/notifications',
      icon: Bell,
      active: location.pathname === '/notifications',
    },
  ];

  const roleNav = [];

  if (user.role === 'admin') {
    roleNav.push(
      { name: 'Analytics', path: '/admin/analytics', icon: BarChart3, active: location.pathname.startsWith('/admin/analytics') },
      { name: 'Demand Forecast', path: '/admin/forecast', icon: BarChart3, active: location.pathname.startsWith('/admin/forecast') },
      { name: 'Risk monitor', path: '/admin/risk', icon: ShieldAlert, active: location.pathname.startsWith('/admin/risk') },
      { name: 'Reports', path: '/admin/reports', icon: FileSpreadsheet, active: location.pathname.startsWith('/admin/reports') },
      { name: 'Users', path: '/admin/users', icon: Users, active: location.pathname.startsWith('/admin/users') },
      { name: 'Organizations', path: '/admin/organizations', icon: Building2, active: location.pathname.startsWith('/admin/organizations') },
      { name: 'Pharmacists', path: '/admin/pharmacists', icon: Stethoscope, active: location.pathname.startsWith('/admin/pharmacists') },
      { name: 'Matching & claims', path: '/admin/matching', icon: HeartHandshake, active: location.pathname.startsWith('/admin/matching') },
      { name: 'Expiry tracker', path: '/admin/expiry', icon: Clock, active: location.pathname.startsWith('/admin/expiry') },
      { name: 'Verification log', path: '/admin/verification', icon: ClipboardCheck, active: location.pathname.startsWith('/admin/verification') },
      { name: 'Donations', path: '/admin/donations', icon: Heart, active: location.pathname.startsWith('/admin/donations') },
      { name: 'Handovers & custody', path: '/admin/handovers', icon: ShieldCheck, active: location.pathname.startsWith('/admin/handovers') },
      { name: 'Audit trail', path: '/admin/audit', icon: ShieldAlert, active: location.pathname.startsWith('/admin/audit') }
    );
  }

  if (user.role === 'pharmacist') {
    roleNav.push(
      { name: 'Verification queue', path: '/pharmacist/verification', icon: ClipboardCheck, active: location.pathname.startsWith('/pharmacist/verification') },
      { name: 'My history', path: '/pharmacist/history', icon: FileText, active: location.pathname.startsWith('/pharmacist/history') },
      { name: 'Expiry tracker', path: '/pharmacist/expiry', icon: Clock, active: location.pathname.startsWith('/pharmacist/expiry') }
    );
  }

  if (user.role === 'ngo') {
    roleNav.push(
      { name: 'Find medicines', path: '/ngo/find', icon: Search, active: location.pathname.startsWith('/ngo/find') },
      { name: 'Requirements', path: '/ngo/requirements', icon: FilePlus, active: location.pathname.startsWith('/ngo/requirements') },
      { name: 'Demand Forecast', path: '/ngo/forecast', icon: BarChart3, active: location.pathname.startsWith('/ngo/forecast') },
      { name: 'Matches & claims', path: '/ngo/matches', icon: HeartHandshake, active: location.pathname.startsWith('/ngo/matches') },
      { name: 'Handovers', path: '/ngo/handovers', icon: Package, active: location.pathname === '/ngo/handovers' || location.pathname.startsWith('/ngo/handovers/') },
      { name: 'Scan handover', path: '/ngo/handover/scan', icon: QrCode, active: location.pathname.startsWith('/ngo/handover/scan') },
      { name: 'Organization profile', path: '/ngo/onboarding', icon: Building2, active: location.pathname === '/ngo/onboarding' }
    );
  }

  if (user.role === 'donor') {
    roleNav.push(
      { name: 'Donate medicines', path: '/donor/donate', icon: PackagePlus, active: location.pathname.startsWith('/donor/donate') },
      { name: 'My donations', path: '/donor/donations', icon: Heart, active: location.pathname.startsWith('/donor/donations') },
      { name: 'Nearby NGOs', path: '/donor/nearby', icon: MapPin, active: location.pathname.startsWith('/donor/nearby') },
      { name: 'Matches & claims', path: '/donor/matches', icon: HeartHandshake, active: location.pathname.startsWith('/donor/matches') },
      { name: 'Handovers', path: '/donor/handovers', icon: Package, active: location.pathname.startsWith('/donor/handovers') },
      { name: 'Expiry tracker', path: '/donor/expiry', icon: Clock, active: location.pathname.startsWith('/donor/expiry') }
    );
  }

  const renderLink = (item) => {
    const Icon = item.icon;
    return (
      <Link
        key={item.name}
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
              Workspace
            </p>
            {primaryNav.map(renderLink)}
          </div>

          {roleNav.length > 0 && (
            <div className="space-y-0.5 mt-6">
              <p className="text-xs font-medium text-text-muted px-3 pb-2 capitalize">
                {user.role} tools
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
                {user.role}
              </Badge>
            </div>
          </div>

          <button
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 h-8 px-3 rounded-lg text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2] transition-colors border border-neutral-900/8 bg-white"
          >
            <LogOut size={14} strokeWidth={1.5} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>
    </>
  );
}

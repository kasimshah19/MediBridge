import { useState } from 'react';
import { Outlet, Link } from 'react-router-dom';
import { Menu, User, LogOut, ChevronDown } from 'lucide-react';
import Sidebar from '../components/layout/Sidebar';
import NotificationsBell from '../components/common/NotificationsBell';
import { useAuth } from '../context/AuthContext';
import Badge from '../components/ui/Badge';
import usePageMeta from '../hooks/usePageMeta';

export default function DashboardLayout() {
  usePageMeta({ noIndex: true });
  const { user, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);

  return (
    <div className="min-h-screen flex bg-[#FAFAFA] text-[#171717]">
      <Sidebar
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-neutral-900/8 px-4 sm:px-6 lg:px-8 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#525252] hover:bg-[#F4F4F5] hover:text-[#171717] transition-colors"
              aria-label="Open menu"
            >
              <Menu size={18} strokeWidth={1.5} />
            </button>
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-medium text-[#525252]">
                MediBridge
              </span>
              <Badge color="neutral" dot className="capitalize">
                {user?.role || 'User'}
              </Badge>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <NotificationsBell />

            <div className="relative">
              <button
                aria-label="Account menu"
                aria-expanded={userDropdownOpen}
                onKeyDown={(event) => { if (event.key === 'Escape') setUserDropdownOpen(false); }}
                onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                className="flex items-center gap-2.5 py-1 pl-2 pr-2.5 rounded-lg hover:bg-[#F4F4F5] transition-colors border border-transparent hover:border-neutral-900/8"
              >
                <div className="text-right hidden sm:block">
                  <p className="text-[13px] font-medium text-[#171717] leading-tight">
                    {user?.name}
                  </p>
                  <p className="text-xs text-text-muted capitalize leading-tight">
                    {user?.role}
                  </p>
                </div>
                <div className="w-7 h-7 rounded-lg bg-[#171717] text-white text-xs font-medium flex items-center justify-center shrink-0">
                  {user?.name?.charAt(0).toUpperCase()}
                </div>
                <ChevronDown size={14} strokeWidth={1.5} className="text-text-muted" />
              </button>

              {userDropdownOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setUserDropdownOpen(false)}
                  />
                  <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-hover border border-neutral-900/10 p-1.5 z-40 space-y-0.5">
                    <div className="px-3 py-2 border-b border-neutral-900/8 mb-1">
                      <p className="text-[13px] font-medium text-[#171717] truncate">
                        {user?.name}
                      </p>
                      <p className="text-xs text-text-muted truncate">{user?.email}</p>
                    </div>
                    <Link
                      to="/profile"
                      onClick={() => setUserDropdownOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] text-[#525252] hover:bg-[#F4F4F5] hover:text-[#171717] transition-colors"
                    >
                      <User size={16} strokeWidth={1.5} className="text-text-muted" />
                      <span>My profile</span>
                    </Link>
                    <button
                      onClick={() => {
                        setUserDropdownOpen(false);
                        logout();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] text-[#DC2626] hover:bg-[#FEF2F2] transition-colors"
                    >
                      <LogOut size={16} strokeWidth={1.5} />
                      <span>Sign out</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto outline-none">
          <div className="max-w-[1440px] mx-auto w-full">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

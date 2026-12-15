import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Menu, X, User, LayoutDashboard, LogOut, ChevronDown } from 'lucide-react';
import Logo from '../common/Logo';
import LanguageSwitcher from '../common/LanguageSwitcher';
import Button from '../ui/Button';
import { useAuth, getDashboardPathForUser } from '../../context/AuthContext';
import { cn } from '../../utils/cn';

export default function Navbar() {
  const { t } = useTranslation('common');
  const { user, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const location = useLocation();

  const navLinks = [
    { name: t('nav.home'), path: '/' },
    { name: t('nav.howItWorks'), path: '/#how-it-works' },
    { name: t('nav.forNgos'), path: '/for-ngos' },
    { name: t('nav.verifyQr'), path: '/verify' },
    { name: t('nav.impact'), path: '/impact' },
    { name: t('nav.about'), path: '/about' },
  ];

  const dashboardPath = getDashboardPathForUser(user);

  const isActive = (path) => {
    if (path.startsWith('/#')) return false;
    return location.pathname === path;
  };

  return (
    <header className="sticky top-0 z-40 w-full bg-[#F7F6F2]/95 border-b border-neutral-900/8">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          <div className="shrink-0">
            <Logo size="md" />
          </div>

          <nav className="hidden md:flex items-center gap-5 lg:gap-6" aria-label={t('nav.mainNavAria')}>
            {navLinks.map((item) =>
              item.path.startsWith('/#') ? (
                <a
                  key={item.path}
                  href={item.path}
                  className="text-sm font-normal text-[#525252] hover:text-[#171717] transition-colors whitespace-nowrap"
                >
                  {item.name}
                </a>
              ) : (
                <Link
                  key={item.path}
                  to={item.path}
                  className={cn(
                    'text-sm transition-colors whitespace-nowrap',
                    isActive(item.path)
                      ? 'text-[#171717] font-medium'
                      : 'text-[#525252] font-normal hover:text-[#171717]'
                  )}
                >
                  {item.name}
                </Link>
              )
            )}
          </nav>

          <div className="hidden md:flex items-center gap-3">
            <LanguageSwitcher variant="compact" />
            {!user ? (
              <>
                <Link
                  to="/login"
                  className="text-sm font-medium text-[#525252] hover:text-[#171717] transition-colors"
                >
                  {t('actions.signIn')}
                </Link>
                <Link to="/register">
                  <Button variant="primary" size="sm">
                    {t('nav.donateAction')}
                  </Button>
                </Link>
              </>
            ) : (
              <div className="relative">
                <button
                  onClick={() => setDropdownOpen(!dropdownOpen)}
                  className="flex items-center gap-2.5 py-1 pl-2.5 pr-2 rounded-lg hover:bg-black/5 transition-colors border border-neutral-900/8 bg-white"
                >
                  <div className="text-right">
                    <p className="text-xs font-medium text-[#171717] leading-tight">{user.name}</p>
                    <p className="text-xs text-text-muted capitalize leading-tight">
                      {t(`roles.${user.role}`, { defaultValue: user.role })}
                    </p>
                  </div>
                  <div className="w-7 h-7 rounded-md bg-[#171717] text-white text-xs font-medium flex items-center justify-center">
                    {user.name?.charAt(0).toUpperCase()}
                  </div>
                  <ChevronDown size={14} strokeWidth={1.5} className="text-text-muted" />
                </button>

                {dropdownOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setDropdownOpen(false)}
                    />
                    <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-hover border border-neutral-900/10 p-1.5 z-40 space-y-0.5">
                      <div className="px-3 py-2 border-b border-neutral-900/8 mb-1">
                        <p className="text-[13px] font-medium text-[#171717] truncate">{user.name}</p>
                        <p className="text-xs text-text-muted truncate">{user.email}</p>
                      </div>
                      <Link
                        to={dashboardPath}
                        onClick={() => setDropdownOpen(false)}
                        className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] text-[#525252] hover:bg-[#F4F4F5] hover:text-[#171717] transition-colors"
                      >
                        <LayoutDashboard size={16} strokeWidth={1.5} className="text-text-muted" />
                        <span>{t('nav.dashboard')}</span>
                      </Link>
                      <Link
                        to="/profile"
                        onClick={() => setDropdownOpen(false)}
                        className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] text-[#525252] hover:bg-[#F4F4F5] hover:text-[#171717] transition-colors"
                      >
                        <User size={16} strokeWidth={1.5} className="text-text-muted" />
                        <span>{t('nav.profileAndSecurity')}</span>
                      </Link>
                      <button
                        onClick={() => {
                          setDropdownOpen(false);
                          logout();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] text-[#DC2626] hover:bg-[#FEF2F2] transition-colors"
                      >
                        <LogOut size={16} strokeWidth={1.5} />
                        <span>{t('actions.signOut')}</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="flex md:hidden items-center gap-2">
            <LanguageSwitcher variant="compact" />
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-lg text-[#525252] hover:bg-black/5 transition-colors"
              aria-label={t('nav.toggleMenuAria')}
            >
              {mobileMenuOpen ? <X size={20} strokeWidth={1.5} /> : <Menu size={20} strokeWidth={1.5} />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden py-4 border-t border-neutral-900/8 bg-white rounded-b-xl px-4 space-y-1 shadow-soft">
            {navLinks.map((item) =>
              item.path.startsWith('/#') ? (
                <a
                  key={item.path}
                  href={item.path}
                  onClick={() => setMobileMenuOpen(false)}
                  className="block py-2 text-sm text-[#525252] hover:text-[#171717]"
                >
                  {item.name}
                </a>
              ) : (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setMobileMenuOpen(false)}
                  className="block py-2 text-sm text-[#525252] hover:text-[#171717]"
                >
                  {item.name}
                </Link>
              )
            )}
            <div className="pt-3 mt-2 border-t border-neutral-900/8 flex flex-col gap-2">
              {!user ? (
                <>
                  <Link to="/login" onClick={() => setMobileMenuOpen(false)}>
                    <Button variant="outline" size="sm" className="w-full">
                      {t('actions.signIn')}
                    </Button>
                  </Link>
                  <Link to="/register" onClick={() => setMobileMenuOpen(false)}>
                    <Button variant="primary" size="sm" className="w-full">
                      {t('nav.donateAction')}
                    </Button>
                  </Link>
                </>
              ) : (
                <>
                  <Link to={dashboardPath} onClick={() => setMobileMenuOpen(false)}>
                    <Button variant="primary" size="sm" className="w-full">
                      {t('nav.dashboard')}
                    </Button>
                  </Link>
                  <Link to="/profile" onClick={() => setMobileMenuOpen(false)}>
                    <Button variant="outline" size="sm" className="w-full">
                      {t('nav.profile')}
                    </Button>
                  </Link>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      logout();
                    }}
                    className="w-full text-[#DC2626] hover:bg-[#FEF2F2]"
                  >
                    {t('actions.signOut')}
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </header>
  );
}

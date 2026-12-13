import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ShieldCheck, QrCode, HeartHandshake } from 'lucide-react';
import Logo from '../components/common/Logo';
import LanguageSwitcher from '../components/common/LanguageSwitcher';
import { AuthEditorialArtwork } from '../components/illustrations/EditorialArtwork';

export default function AuthLayout({
  children,
  heading,
  subheading,
  artwork,
}) {
  const { t } = useTranslation(['auth', 'common']);

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-[#F7F6F2]">
      {/* Left Editorial & Verification Slip Panel */}
      <div className="w-full lg:w-[46%] xl:w-[44%] flex flex-col justify-between p-4 sm:p-10 lg:p-12 bg-[#14201E] text-[#EDEDED]">
        <div className="flex flex-wrap items-center justify-between gap-2 lg:mb-0">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/12 border border-white/10 text-xs font-medium text-[#EDEDED] transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft size={16} strokeWidth={1.5} />
            <span>{t('common:actions.backToHome')}</span>
          </Link>
          <div className="flex items-center gap-2 shrink-0">
            <LanguageSwitcher variant="compact" inverted />
            <div className="lg:hidden">
              <Logo size="sm" to="/" inverted />
            </div>
          </div>
        </div>

        <div className="hidden lg:flex flex-col my-auto py-8 max-w-md">
          <div className="mb-8">
            <Logo size="md" to="/" inverted />
          </div>

          <h2 className="text-3xl font-medium leading-[1.15] tracking-[-0.02em] text-white mb-3">
            {t('auth:layout.headline')}
          </h2>
          <p className={`text-sm text-[#A3B1AE] leading-relaxed ${artwork ? '' : 'mb-8'}`}>
            {t('auth:layout.subtitle')}
          </p>

          {artwork && <AuthEditorialArtwork variant={artwork} />}

          <div className="space-y-3">
            <div className="flex items-center gap-3 text-[13px] text-[#D4DCD9]">
              <ShieldCheck size={16} strokeWidth={1.5} className="text-[#5EEAD4] shrink-0" />
              <span>{t('auth:layout.badgeSafety')}</span>
            </div>
            <div className="flex items-center gap-3 text-[13px] text-[#D4DCD9]">
              <QrCode size={16} strokeWidth={1.5} className="text-[#5EEAD4] shrink-0" />
              <span>{t('auth:layout.badgeCustody')}</span>
            </div>
            <div className="flex items-center gap-3 text-[13px] text-[#D4DCD9]">
              <HeartHandshake size={16} strokeWidth={1.5} className="text-[#5EEAD4] shrink-0" />
              <span>{t('auth:layout.badgeImpact')}</span>
            </div>
          </div>
        </div>

        <div className="text-xs text-[#859491] hidden lg:block">
          {t('auth:layout.exchangeFooter')}
        </div>
      </div>

      {/* Right Column: Clean Form Card */}
      <main id="main-content" tabIndex={-1} className="flex-1 flex flex-col justify-start lg:justify-center items-center p-4 sm:p-8 lg:p-12 overflow-y-auto outline-none">
        <div className="w-full max-w-md lg:my-auto">
          <div className="bg-white rounded-2xl p-6 sm:p-8 border border-neutral-900/10 shadow-soft">
            <div className="flex justify-center mb-5">
              <Logo size="md" to="/" />
            </div>

            <div className="text-center mb-6">
              <h1 className="text-2xl font-medium text-[#171717] tracking-[-0.01em]">
                {heading}
              </h1>
              {subheading && (
                <p className="text-sm text-[#525252] mt-1.5 leading-relaxed">
                  {subheading}
                </p>
              )}
            </div>

            {children}

            <div className="mt-8 pt-5 border-t border-neutral-900/8 text-center text-xs text-text-muted leading-relaxed">
              {t('auth:layout.termsNoticeBefore')}
              <Link to="/terms" className="text-[#0F766E] font-medium hover:underline">
                {t('auth:layout.termsLink')}
              </Link>
              {t('auth:layout.termsAnd')}
              <Link to="/privacy" className="text-[#0F766E] font-medium hover:underline">
                {t('auth:layout.privacyLink')}
              </Link>
              {t('auth:layout.termsAfter')}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

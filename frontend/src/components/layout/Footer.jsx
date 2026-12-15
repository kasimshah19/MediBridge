import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Logo from '../common/Logo';

export default function Footer() {
  const { t } = useTranslation('common');

  return (
    <footer className="border-t border-neutral-900/8 bg-[#F7F6F2] mt-auto">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-8">
          <div className="md:col-span-2 space-y-3">
            <Logo size="md" />
            <p className="text-sm text-[#525252] max-w-md leading-relaxed">
              {t('footer.description')}
            </p>
          </div>

          <div>
            <h5 className="text-xs font-medium text-[#171717] mb-3">{t('footer.platform')}</h5>
            <ul className="space-y-2 text-sm text-[#525252]">
              <li><Link to="/#how-it-works" className="hover:text-[#171717] transition-colors">{t('footer.howItWorks')}</Link></li>
              <li><Link to="/verify" className="hover:text-[#171717] transition-colors">{t('footer.verifyQr')}</Link></li>
              <li><Link to="/impact" className="hover:text-[#171717] transition-colors">{t('footer.impact')}</Link></li>
              <li><Link to="/disposal" className="hover:text-[#171717] transition-colors">{t('footer.safeDisposal')}</Link></li>
              <li><Link to="/for-ngos" className="hover:text-[#171717] transition-colors">{t('footer.forNgos')}</Link></li>
              <li><Link to="/about" className="hover:text-[#171717] transition-colors">{t('footer.about')}</Link></li>
              <li><Link to="/register" className="hover:text-[#171717] transition-colors">{t('footer.register')}</Link></li>
            </ul>
          </div>

          <div>
            <h5 className="text-xs font-medium text-[#171717] mb-3">{t('footer.legal')}</h5>
            <ul className="space-y-2 text-sm text-[#525252]">
              <li><Link to="/terms" className="hover:text-[#171717] transition-colors">{t('footer.terms')}</Link></li>
              <li><Link to="/privacy" className="hover:text-[#171717] transition-colors">{t('footer.privacy')}</Link></li>
              <li className="text-text-muted">{t('footer.sealedOnly')}</li>
              <li className="text-text-muted">{t('footer.minShelfLife')}</li>
            </ul>
          </div>
        </div>

        <div className="pt-8 border-t border-neutral-900/8">
          <div className="p-4 rounded-xl bg-white border border-neutral-900/8 text-xs text-[#525252] leading-relaxed mb-6">
            <strong className="font-medium text-[#171717]">{t('footer.regulatoryPrefix')}</strong>{' '}
            {t('footer.regulatoryBody')}
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between text-xs text-text-muted gap-4">
            <p>{t('footer.copyright', { year: new Date().getFullYear() })}</p>
            <p>{t('footer.taglineBottom')}</p>
          </div>
        </div>
      </div>
    </footer>
  );
}

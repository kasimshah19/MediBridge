import { useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { Globe, ChevronDown } from 'lucide-react';
import AuthContext from '../../context/AuthContext';
import {
  SUPPORTED_LANGUAGES,
  LANGUAGE_STORAGE_KEY,
  normalizeLanguageCode,
} from '../../i18n';

/**
 * Accessible language selector rendering native scripts ("English", "हिन्दी", "मराठी").
 * Updates i18next + <html lang> + localStorage immediately and persists via PATCH /users/me when signed in.
 */
export default function LanguageSwitcher({ variant = 'compact', inverted = false, className = '' }) {
  const { i18n, t } = useTranslation('common');
  const auth = useContext(AuthContext);
  const current = normalizeLanguageCode(i18n.language);

  const handleSelectLanguage = async (code) => {
    if (auth?.updateLanguage) {
      await auth.updateLanguage(code);
      return;
    }
    await i18n.changeLanguage(code);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, code);
      } catch {
        // ignore storage errors
      }
    }
  };

  if (variant === 'full') {
    return (
      <div
        role="group"
        aria-label={t('language.selectLabel', { defaultValue: 'Preferred language' })}
        className={`flex flex-wrap gap-2 ${className}`}
        data-testid="language-switcher-full"
      >
        {SUPPORTED_LANGUAGES.map((lang) => {
          const active = current === lang.code;
          return (
            <button
              key={lang.code}
              type="button"
              onClick={() => handleSelectLanguage(lang.code)}
              aria-pressed={active}
              data-testid={`lang-btn-${lang.code}`}
              className={`min-h-[44px] px-4 py-2 rounded-lg text-sm font-medium border transition-colors focus-ring ${
                active
                  ? 'bg-[#0F766E] text-white border-[#0F766E]'
                  : 'bg-white text-[#171717] border-neutral-900/15 hover:bg-[#F4F4F5]'
              }`}
            >
              {lang.nativeLabel}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <label
      className={`relative inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs transition-colors ${
        inverted
          ? 'bg-[#1F2D2A] border-white/15 text-[#EDEDED]'
          : 'bg-white border-neutral-900/12 text-[#171717]'
      } ${className}`}
    >
      <Globe size={14} strokeWidth={1.6} aria-hidden="true" className="shrink-0 opacity-80" />
      <select
        aria-label={t('language.selectLabel', { defaultValue: 'Select language' })}
        data-testid="language-switcher"
        value={SUPPORTED_LANGUAGES.some((l) => l.code === current) ? current : 'en'}
        onChange={(e) => handleSelectLanguage(e.target.value)}
        className={`appearance-none bg-transparent text-xs font-medium outline-none cursor-pointer pr-4 py-0.5 ${
          inverted
            ? 'text-white [&>option]:bg-white [&>option]:text-[#171717]'
            : 'text-[#171717]'
        }`}
      >
        {SUPPORTED_LANGUAGES.map((lang) => (
          <option key={lang.code} value={lang.code}>
            {lang.nativeLabel}
          </option>
        ))}
      </select>
      <ChevronDown size={12} strokeWidth={1.75} aria-hidden="true" className="pointer-events-none absolute right-2 opacity-75" />
    </label>
  );
}

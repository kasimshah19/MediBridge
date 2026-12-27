import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

export const SUPPORTED_LANGUAGES = [
  { code: 'en', nativeLabel: 'English', shortLabel: 'EN', htmlLang: 'en', intlLocale: 'en-IN' },
  { code: 'hi', nativeLabel: 'हिन्दी', shortLabel: 'हि', htmlLang: 'hi', intlLocale: 'hi-IN-u-nu-latn' },
  { code: 'mr', nativeLabel: 'मराठी', shortLabel: 'म', htmlLang: 'mr', intlLocale: 'mr-IN-u-nu-latn' },
];

export const LANGUAGE_STORAGE_KEY = 'mb_lang';
export const NAMESPACES = [
  'common',
  'auth',
  'donor',
  'pharmacist',
  'ngo',
  'admin',
  'public',
  'errors',
  'notifications',
  'emails-preview',
];

const localeLoaders = import.meta.glob('../locales/*/*.json');

const lazyViteBackend = {
  type: 'backend',
  init() {},
  read(language, namespace, callback) {
    const cleanLng = language === 'en-XA' ? 'en-XA' : String(language || 'en').split('-')[0];
    const key = `../locales/${cleanLng}/${namespace}.json`;
    const fallbackKey = `../locales/en/${namespace}.json`;
    const loader = localeLoaders[key] || localeLoaders[fallbackKey];
    if (!loader) {
      return callback(null, {});
    }
    loader()
      .then((mod) => callback(null, mod?.default || mod || {}))
      .catch((err) => callback(err, false));
  },
};

export function normalizeLanguageCode(raw) {
  if (!raw || typeof raw !== 'string') return 'en';
  if (raw === 'en-XA') return 'en-XA';
  const base = raw.toLowerCase().split('-')[0];
  if (base === 'hi' || base === 'mr' || base === 'en') return base;
  return 'en';
}

let devanagariFontsRequested = false;

function ensureDevanagariFontsLoaded() {
  if (devanagariFontsRequested || typeof window === 'undefined') return;
  devanagariFontsRequested = true;
  Promise.all([
    import('@fontsource/noto-sans-devanagari/400.css'),
    import('@fontsource/noto-sans-devanagari/500.css'),
    import('@fontsource/noto-sans-devanagari/600.css'),
    import('@fontsource/noto-sans-devanagari/700.css'),
  ]).catch(() => {});
}

export function applyDocumentLanguage(lng) {
  if (typeof document === 'undefined') return;
  const normalized = normalizeLanguageCode(lng);
  const htmlEl = document.documentElement;
  if (normalized === 'en-XA') {
    htmlEl.lang = 'en';
    htmlEl.setAttribute('data-pseudo-locale', 'en-XA');
  } else {
    htmlEl.lang = normalized;
    htmlEl.removeAttribute('data-pseudo-locale');
    if (normalized === 'hi' || normalized === 'mr') {
      ensureDevanagariFontsLoaded();
    }
  }
}

export function getIntlLocale(lng) {
  const normalized = normalizeLanguageCode(lng || i18n.language);
  const found = SUPPORTED_LANGUAGES.find((l) => l.code === normalized);
  return found?.intlLocale || 'en-IN';
}

export function syncUserPreferredLanguage(preferredLanguage) {
  if (!preferredLanguage) return;
  const activeStored =
    typeof localStorage !== 'undefined' ? localStorage.getItem(LANGUAGE_STORAGE_KEY) : null;
  // Preserve explicit pseudo-locale during QA layout testing
  if (activeStored === 'en-XA') return;
  const target = normalizeLanguageCode(preferredLanguage);
  if (i18n.language !== target) {
    i18n.changeLanguage(target);
  } else {
    applyDocumentLanguage(target);
  }
}

if (!i18n.isInitialized) {
  i18n
    .use(lazyViteBackend)
    .use(LanguageDetector)
    .use(initReactI18next)
    .init({
      fallbackLng: 'en',
      supportedLngs: ['en', 'hi', 'mr', 'en-XA'],
      nonExplicitSupportedLngs: true,
      ns: ['common', 'errors', 'notifications'],
      defaultNS: 'common',
      fallbackNS: 'common',
      load: 'all',
      detection: {
        order: ['querystring', 'localStorage', 'navigator'],
        lookupQuerystring: 'lang',
        lookupLocalStorage: LANGUAGE_STORAGE_KEY,
        caches: ['localStorage'],
      },
      interpolation: {
        escapeValue: false,
      },
      react: {
        useSuspense: false,
      },
    });
}

applyDocumentLanguage(i18n.language || 'en');
i18n.on('languageChanged', (lng) => {
  applyDocumentLanguage(lng);
});

export default i18n;

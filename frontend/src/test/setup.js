import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import i18n from '../i18n';

// Preload all locale JSON bundles synchronously in Vitest so useTranslation
// renders final text on initial mount without waiting for async dynamic imports.
const eagerLocales = import.meta.glob('../locales/*/*.json', { eager: true });
for (const [filePath, mod] of Object.entries(eagerLocales)) {
  const match = filePath.match(/\.\.\/locales\/([^/]+)\/([^/]+)\.json$/);
  if (match) {
    const [, lng, ns] = match;
    const bundle = mod?.default || mod || {};
    i18n.addResourceBundle(lng, ns, bundle, true, true);
  }
}

afterEach(async () => {
  cleanup();
  vi.clearAllMocks();
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem('mb_lang');
  }
  if (i18n.language !== 'en') {
    await i18n.changeLanguage('en');
  }
});

if (typeof window !== 'undefined' && !window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

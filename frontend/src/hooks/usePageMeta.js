import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Custom hook to update document title, meta descriptions, and robots indexation per route & language.
 *
 * @param {object} options
 * @param {string} [options.title] - Page title prefix (or translated string)
 * @param {string} [options.titleKey] - Optional i18n key for page title
 * @param {string} [options.description] - Page meta description
 * @param {string} [options.descriptionKey] - Optional i18n key for meta description
 * @param {boolean} [options.noIndex] - Whether to set noindex, nofollow (for auth & private dashboards)
 * @param {string} [options.ogImage] - Open Graph preview image URL
 */
export function usePageMeta({
  title,
  titleKey,
  description,
  descriptionKey,
  noIndex = false,
  ogImage = '/og-image.svg',
} = {}) {
  const neededNamespaces = ['common'];
  for (const key of [titleKey, descriptionKey]) {
    if (typeof key === 'string' && key.includes(':')) {
      const ns = key.split(':')[0];
      if (ns && !neededNamespaces.includes(ns)) {
        neededNamespaces.push(ns);
      }
    }
  }
  const { t, i18n } = useTranslation(neededNamespaces);

  useEffect(() => {
    const appName = t('common:brandName', { defaultValue: 'MediBridge' });
    const resolvedTitle = titleKey ? t(titleKey, { defaultValue: title || '' }) : title;
    const defaultTagline = t('common:defaultPageTitleTagline', {
      defaultValue: 'Medicine Donation & Verification Platform',
    });
    document.title = resolvedTitle ? `${resolvedTitle} | ${appName}` : `${appName} - ${defaultTagline}`;

    const resolvedDescription = descriptionKey
      ? t(descriptionKey, { defaultValue: description || '' })
      : description ||
        t('common:defaultMetaDescription', {
          defaultValue:
            'MediBridge is an enterprise medicine donation, pharmacist verification, and healthcare redistribution platform.',
        });

    let descMeta = document.querySelector('meta[name="description"]');
    if (!descMeta) {
      descMeta = document.createElement('meta');
      descMeta.setAttribute('name', 'description');
      document.head.appendChild(descMeta);
    }
    descMeta.setAttribute('content', resolvedDescription);

    let robotsMeta = document.querySelector('meta[name="robots"]');
    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.setAttribute('name', 'robots');
      document.head.appendChild(robotsMeta);
    }
    robotsMeta.setAttribute('content', noIndex ? 'noindex, nofollow' : 'index, follow');

    const setOgMeta = (property, content) => {
      let ogTag = document.querySelector(`meta[property="${property}"]`);
      if (!ogTag) {
        ogTag = document.createElement('meta');
        ogTag.setAttribute('property', property);
        document.head.appendChild(ogTag);
      }
      ogTag.setAttribute('content', content);
    };

    setOgMeta('og:title', document.title);
    setOgMeta('og:description', resolvedDescription);
    setOgMeta('og:image', ogImage);
    setOgMeta('og:type', 'website');
  }, [title, titleKey, description, descriptionKey, noIndex, ogImage, i18n.language, t]);
}

export default usePageMeta;

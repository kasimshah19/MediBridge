import { useTranslation } from 'react-i18next';
import usePageMeta from '../../hooks/usePageMeta';

export default function Terms() {
  const { t, i18n } = useTranslation(['public', 'common']);
  usePageMeta({ title: t('public:terms.pageTitle') });
  const prohibitedList = t('public:terms.s2Items', { returnObjects: true }) || [];

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl sm:text-4xl font-medium text-[#171717] tracking-[-0.015em]">
          {t('public:terms.title')}
        </h1>
        <p className="text-xs text-text-muted custody-stamp">
          {t('public:terms.updated')}
        </p>
      </div>

      {i18n.language && i18n.language !== 'en' && (
        <div
          role="note"
          data-testid="legal-english-prevails"
          className="p-4 rounded-xl bg-[#FFFBEB] border border-[#B45309]/25 text-xs text-[#92400E] leading-relaxed font-medium"
        >
          {t('common:banners.englishPrevails')}
        </div>
      )}

      <div className="p-4 rounded-xl bg-white border border-neutral-900/8 text-xs text-[#525252] leading-relaxed">
        <strong className="font-medium text-[#171717]">{t('public:terms.noticeBold')}</strong>{' '}
        {t('public:terms.noticeBody')}
      </div>

      <div className="space-y-6 text-sm text-[#525252] leading-relaxed">
        <section className="space-y-2">
          <h2 className="text-lg font-medium text-[#171717]">{t('public:terms.s1Title')}</h2>
          <p>{t('public:terms.s1Body')}</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-medium text-[#171717]">{t('public:terms.s2Title')}</h2>
          <p>{t('public:terms.s2Intro')}</p>
          <ul className="list-disc pl-5 space-y-1 text-sm">
            {(Array.isArray(prohibitedList) ? prohibitedList : []).map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-medium text-[#171717]">{t('public:terms.s3Title')}</h2>
          <p>{t('public:terms.s3Body')}</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-medium text-[#171717]">{t('public:terms.s4Title')}</h2>
          <p>{t('public:terms.s4Body')}</p>
        </section>
      </div>
    </div>
  );
}

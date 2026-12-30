import { useTranslation } from 'react-i18next';
import usePageMeta from '../../hooks/usePageMeta';

export default function Privacy() {
  const { t, i18n } = useTranslation(['public', 'common']);
  usePageMeta({ title: t('public:privacy.pageTitle') });

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl sm:text-4xl font-medium text-[#171717] tracking-[-0.015em]">
          {t('public:privacy.title')}
        </h1>
        <p className="text-xs text-text-muted custody-stamp">
          {t('public:privacy.updated')}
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
        <strong className="font-medium text-[#171717]">{t('public:privacy.noticeBold')}</strong>{' '}
        {t('public:privacy.noticeBody')}
      </div>

      <div className="space-y-6 text-sm text-[#525252] leading-relaxed">
        <section className="space-y-2">
          <h2 className="text-lg font-medium text-[#171717]">{t('public:privacy.s1Title')}</h2>
          <p>{t('public:privacy.s1Body')}</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-medium text-[#171717]">{t('public:privacy.s2Title')}</h2>
          <p>{t('public:privacy.s2Body')}</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-medium text-[#171717]">{t('public:privacy.s3Title')}</h2>
          <p>{t('public:privacy.s3Body')}</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-medium text-[#171717]">{t('public:privacy.s4Title')}</h2>
          <p>
            {t('public:privacy.s4Before')}
            <code className="custody-stamp text-xs bg-[#F4F4F5] px-1.5 py-0.5 rounded">mb_token</code>
            {t('public:privacy.s4After')}
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-medium text-[#171717]">{t('public:privacy.s5Title')}</h2>
          <p>{t('public:privacy.s5Body1')}</p>
          <p>{t('public:privacy.s5Body2')}</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-medium text-[#171717]">{t('public:privacy.s6Title')}</h2>
          <p>{t('public:privacy.s6Body1')}</p>
          <p>{t('public:privacy.s6Body2')}</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-medium text-[#171717]">{t('public:privacy.s7Title')}</h2>
          <p>{t('public:privacy.s7Body1')}</p>
          <p>{t('public:privacy.s7Body2')}</p>
        </section>
      </div>
    </div>
  );
}

import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FileQuestion, ArrowLeft } from 'lucide-react';
import Button from '../../components/ui/Button';
import usePageMeta from '../../hooks/usePageMeta';

export default function NotFound() {
  const { t } = useTranslation('public');
  usePageMeta({ title: t('notFound.pageTitle'), noIndex: true });

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-16">
      <div className="max-w-md w-full text-center space-y-5 bg-white p-8 rounded-2xl border border-neutral-900/8 shadow-soft">
        <div className="w-12 h-12 rounded-xl bg-[#F4F4F5] border border-neutral-900/8 text-[#525252] flex items-center justify-center mx-auto">
          <FileQuestion className="w-6 h-6" strokeWidth={1.5} />
        </div>
        <div className="space-y-1.5">
          <span className="custody-stamp text-xs text-text-muted">{t('notFound.code')}</span>
          <h2 className="text-2xl font-medium text-[#171717]">{t('notFound.title')}</h2>
          <p className="text-sm text-[#525252] leading-relaxed">
            {t('notFound.desc')}
          </p>
        </div>
        <div>
          <Link to="/">
            <Button variant="primary" size="md" className="w-full">
              <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
              {t('notFound.returnHome')}
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

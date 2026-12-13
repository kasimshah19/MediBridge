import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ShieldX, ArrowLeft, Home } from 'lucide-react';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import { useAuth, getDashboardPathForUser } from '../../context/AuthContext';
import usePageMeta from '../../hooks/usePageMeta';

export default function Unauthorized() {
  const { t } = useTranslation(['public', 'common']);
  usePageMeta({ title: t('public:unauthorized.pageTitle'), noIndex: true });
  const { user } = useAuth();
  const dashboardPath = getDashboardPathForUser(user);
  const roleLabel = user?.role
    ? t(`common:roles.${user.role}`, { defaultValue: user.role })
    : t('public:unauthorized.guest');

  return (
    <div className="min-h-[75vh] flex items-center justify-center p-4">
      <Card className="max-w-md w-full text-center p-8">
        <div className="w-12 h-12 rounded-xl bg-[#FEF2F2] text-[#DC2626] border border-[#DC2626]/20 flex items-center justify-center mx-auto mb-4">
          <ShieldX size={22} strokeWidth={1.5} />
        </div>

        <span className="custody-stamp text-xs text-[#DC2626]">{t('public:unauthorized.code')}</span>

        <h2 className="text-2xl font-medium text-[#171717] mt-1.5 mb-2">
          {t('public:unauthorized.title')}
        </h2>

        <p className="text-sm text-[#525252] leading-relaxed mb-6">
          {t('public:unauthorized.desc', { role: roleLabel })}
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link to={dashboardPath} className="w-full sm:w-auto">
            <Button variant="primary" size="md" className="w-full">
              <Home size={16} strokeWidth={1.5} />
              <span>{t('public:unauthorized.goDashboard')}</span>
            </Button>
          </Link>
          <Link to="/" className="w-full sm:w-auto">
            <Button variant="outline" size="md" className="w-full">
              <ArrowLeft size={16} strokeWidth={1.5} />
              <span>{t('public:unauthorized.home')}</span>
            </Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}

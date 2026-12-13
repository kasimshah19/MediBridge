import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { ShieldAlert, LogOut, User as UserIcon, RefreshCw } from 'lucide-react';
import { PendingReviewArtwork } from '../../components/illustrations/EditorialArtwork';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import Logo from '../../components/common/Logo';
import LanguageSwitcher from '../../components/common/LanguageSwitcher';
import usePageMeta from '../../hooks/usePageMeta';
import { Link } from 'react-router-dom';

export default function ApprovalPending() {
  const { t } = useTranslation(['auth', 'common']);
  usePageMeta({ title: t('auth:approvalPending.pageTitle'), noIndex: true });
  const { user, logout, refreshUser } = useAuth();
  const isRejected = user?.approvalStatus === 'rejected';
  const roleLabel = user?.role ? t(`common:roles.${user.role}`, { defaultValue: user.role }) : '';

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-[#FAFAFA]">
      <div className="w-full max-w-lg">
        <div className="flex items-center justify-between mb-6">
          <Logo size="lg" to="/" />
          <LanguageSwitcher variant="compact" />
        </div>

        <Card className="text-center p-8">
          <div className="mb-5 flex justify-center">
            {isRejected ? (
              <div className="w-12 h-12 rounded-xl border flex items-center justify-center bg-[#FEF2F2] border-[#DC2626]/20 text-[#DC2626]">
                <ShieldAlert size={22} strokeWidth={1.5} />
              </div>
            ) : <PendingReviewArtwork />}
          </div>

          <div className="mb-3">
            <Badge color={isRejected ? 'danger' : 'warning'} dot>
              {isRejected ? t('auth:approvalPending.badgeRejected') : t('auth:approvalPending.badgePending')}
            </Badge>
          </div>

          <h2 className="text-2xl font-medium text-[#171717] mb-2">
            {isRejected ? t('auth:approvalPending.titleRejected') : t('auth:approvalPending.titlePending')}
          </h2>

          <p className="text-sm text-[#525252] leading-relaxed max-w-md mx-auto mb-6">
            {isRejected
              ? t('auth:approvalPending.descRejected', { role: roleLabel })
              : t('auth:approvalPending.descPending', { role: roleLabel })}
          </p>

          {isRejected && user?.approvalNote && (
            <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#DC2626]/20 text-left text-xs text-[#991B1B] mb-6">
              <p className="font-medium mb-1">{t('auth:approvalPending.noteTitle')}</p>
              <p className="leading-relaxed">{user.approvalNote}</p>
            </div>
          )}

          <div className="p-4 rounded-xl bg-[#FAFAFA] border border-neutral-900/8 text-left text-xs space-y-2 mb-6">
            <div className="flex justify-between py-1 border-b border-neutral-900/8">
              <span className="text-text-muted">{t('auth:approvalPending.roleLabel')}</span>
              <span className="font-medium text-[#171717] capitalize">{roleLabel}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-neutral-900/8">
              <span className="text-text-muted">{t('auth:approvalPending.emailLabel')}</span>
              <span className="font-medium text-[#171717]">{user?.email}</span>
            </div>
            {user?.pharmacistProfile?.licenseNumber && (
              <div className="flex justify-between py-1 border-b border-neutral-900/8">
                <span className="text-text-muted">{t('auth:approvalPending.licenseLabel')}</span>
                <span className="custody-stamp font-medium text-[#171717]">
                  {user.pharmacistProfile.licenseNumber}
                </span>
              </div>
            )}
            {user?.ngoContact?.organizationName && (
              <div className="flex justify-between py-1">
                <span className="text-text-muted">{t('auth:approvalPending.orgLabel')}</span>
                <span className="font-medium text-[#171717]">{user.ngoContact.organizationName}</span>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
            <Button variant="outline" size="sm" onClick={refreshUser} className="w-full sm:w-auto">
              <RefreshCw size={14} strokeWidth={1.5} />
              <span>{t('auth:approvalPending.checkStatus')}</span>
            </Button>

            <Link to="/profile" className="w-full sm:w-auto">
              <Button variant="secondary" size="sm" className="w-full">
                <UserIcon size={14} strokeWidth={1.5} />
                <span>{t('auth:approvalPending.profile')}</span>
              </Button>
            </Link>

            <Button
              variant="ghost"
              size="sm"
              onClick={logout}
              className="w-full sm:w-auto text-[#DC2626] hover:bg-[#FEF2F2]"
            >
              <LogOut size={14} strokeWidth={1.5} />
              <span>{t('common:actions.signOut')}</span>
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

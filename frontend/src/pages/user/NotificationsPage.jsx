import RequestError from '../../components/ui/RequestError';
import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  CheckCircle2,
  Trash2,
  Clock,
  ExternalLink,
} from 'lucide-react';
import notificationApi from '../../api/notification.api';
import { useAuth } from '../../context/AuthContext';
import usePageMeta from '../../hooks/usePageMeta';
import PendingRatingsBanner from '../../components/safety/PendingRatingsBanner';
import { formatDateTimeIST } from '../../utils/format';
import { getLocalizedNotification } from '../../utils/notifyI18n';
import { getApiErrorMessage } from '../../utils/apiError';
import Spinner from '../../components/ui/Spinner';
import EmptyState from '../../components/ui/EmptyState';

export default function NotificationsPage() {
  const { user } = useAuth();
  const { t, i18n } = useTranslation(['notifications', 'common']);
  usePageMeta({ title: t('notifications:title'), noIndex: true });

  const [notifications, setNotifications] = useState([]);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [typeFilter, setTypeFilter] = useState('');
  const requestSequence = useRef(0);
  useEffect(() => () => { requestSequence.current += 1; }, []);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const loadNotifications = async () => {
    const request = ++requestSequence.current;
    try {
      setLoading(true);
      setError(null);
      const res = await notificationApi.getNotifications({
        page,
        limit: 15,
        unreadOnly,
        type: typeFilter || undefined,
      });
      if (request !== requestSequence.current) return;
      setNotifications(res.data.notifications || []);
      setUnreadCount(res.data.unreadCount || 0);
      setTotal(res.data.total || 0);
      setTotalPages(res.data.totalPages || 1);
    } catch (err) {
      if (request !== requestSequence.current) return;
      setError(getApiErrorMessage(err, t('notifications:loadErrorFallback')));
    } finally {
      if (request === requestSequence.current) setLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications();
  }, [page, unreadOnly, typeFilter]);

  const handleMarkAsRead = async (id) => {
    try {
      await notificationApi.markAsRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n._id === id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((c) => Math.max(c - 1, 0));
    } catch (err) {
      console.error('Failed to mark notification as read:', err);
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      await notificationApi.markAllAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch (err) {
      console.error('Failed to mark all as read:', err);
    }
  };

  const handleDelete = async (id) => {
    try {
      await notificationApi.deleteNotification(id);
      setNotifications((prev) => prev.filter((n) => n._id !== id));
      setTotal((c) => Math.max(c - 1, 0));
    } catch (err) {
      console.error('Failed to delete notification:', err);
    }
  };

  const handleClearRead = async () => {
    try {
      await notificationApi.clearReadNotifications();
      loadNotifications();
    } catch (err) {
      console.error('Failed to clear read notifications:', err);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-medium text-[#171717] leading-[1.15]">
            {t('notifications:title')}
          </h1>
          <p className="text-sm text-[#525252] mt-1">
            {t('notifications:pageSubtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <button
              onClick={handleMarkAllAsRead}
              disabled={loading || !!error}
              className="text-xs font-medium h-8 px-3 rounded-lg border border-neutral-900/10 bg-white text-[#171717] hover:bg-[#F4F4F5] transition-colors"
            >
              {t('notifications:markAllRead')}
            </button>
          )}

          <button
            onClick={handleClearRead}
            disabled={loading || !!error}
            className="text-xs font-medium h-8 px-3 rounded-lg border border-neutral-900/10 bg-white text-[#525252] hover:bg-[#F4F4F5] transition-colors"
          >
            {t('notifications:clearRead')}
          </button>
        </div>
      </div>

      {['donor', 'ngo'].includes(user?.role) && <PendingRatingsBanner role={user.role} />}

      {/* Tabs & Type Filter */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium">
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setUnreadOnly(false);
              setPage(1);
            }}
            className={`h-8 px-3.5 rounded-lg transition-colors tabular-nums ${
              !unreadOnly
                ? 'bg-[#171717] text-white'
                : 'bg-white border border-neutral-900/10 text-[#525252] hover:text-[#171717]'
            }`}
          >
            {t('notifications:allCount', { count: loading || error ? '—' : total })}
          </button>
          <button
            onClick={() => {
              setUnreadOnly(true);
              setPage(1);
            }}
            className={`h-8 px-3.5 rounded-lg transition-colors flex items-center gap-1.5 tabular-nums ${
              unreadOnly
                ? 'bg-[#171717] text-white'
                : 'bg-white border border-neutral-900/10 text-[#525252] hover:text-[#171717]'
            }`}
          >
            <span>{t('notifications:unreadLabel')}</span>
            {!loading && !error && unreadCount > 0 && (
              <span className="px-1.5 py-0.5 bg-[#0F766E] text-white text-xs rounded">
                {unreadCount}
              </span>
            )}
          </button>
        </div>

        <select
          aria-label={t('notifications:filterCategoryAria')}
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value);
            setPage(1);
          }}
          className="h-8 px-3 rounded-lg border border-neutral-900/12 bg-white text-[#171717] text-xs font-normal outline-none focus:border-[#0F766E]"
        >
          <option value="">{t('notifications:categories.all')}</option>
          <option value="verification">{t('notifications:categories.verification')}</option>
          <option value="expiry_warning">{t('notifications:categories.expiry_warning')}</option>
          <option value="expiry_critical">{t('notifications:categories.expiry_critical')}</option>
          <option value="expiry_expired">{t('notifications:categories.expiry_expired')}</option>
          <option value="claim_received">{t('notifications:categories.claim_received')}</option>
          <option value="handover_reminder">{t('notifications:categories.handover_reminder')}</option>
          <option value="system">{t('notifications:categories.system')}</option>
        </select>
      </div>

      {/* Notifications List */}
      <div className="bg-white rounded-xl border border-neutral-900/8 shadow-soft divide-y divide-neutral-900/8 overflow-hidden">
        {loading ? (
          <div className="p-12 flex justify-center">
            <Spinner size="md" />
          </div>
        ) : error ? (
          <RequestError title={t('notifications:loadErrorTitle')} message={error} onRetry={loadNotifications} />
        ) : notifications.length === 0 ? (
          <div className="p-6">
            <EmptyState
              variant="inset"
              title={unreadOnly ? t('notifications:emptyUnreadTitle') : t('notifications:emptyPageTitle')}
              description={t('notifications:emptyPageDesc')}
            />
          </div>
        ) : (
          notifications.map((item) => {
            const localized = getLocalizedNotification(item, t);
            return (
            <div
              key={item._id}
              className={`p-4 sm:p-5 flex items-start justify-between gap-4 transition-colors ${
                !item.isRead ? 'bg-[#F0FDFA]/40' : 'hover:bg-[#FAFAFA]'
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                    !item.isRead
                      ? 'bg-[#0F766E] text-white'
                      : 'bg-[#F4F4F5] text-text-muted'
                  }`}
                >
                  <Bell size={16} strokeWidth={1.5} />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-[#171717]">{localized.title}</span>
                    {!item.isRead && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[#0F766E] inline-block" />
                    )}
                  </div>
                  <p className="text-sm text-[#525252] leading-relaxed">{localized.message}</p>
                  <div className="flex items-center gap-3 pt-1 text-xs text-text-muted">
                    <span className="flex items-center gap-1 custody-stamp">
                      <Clock size={12} strokeWidth={1.5} />
                      {formatDateTimeIST(item.createdAt, i18n.language)}
                    </span>

                    {(item.link ||
                      ['handover_qr_scanned', 'handover_qr_cancelled'].includes(item.type)) && (
                      <Link
                        to={item.link || '/donor/handovers'}
                        onClick={() => !item.isRead && handleMarkAsRead(item._id)}
                        className="text-[#0F766E] font-medium hover:underline inline-flex items-center gap-1"
                      >
                        <span>{t('notifications:details')}</span>
                        <ExternalLink size={12} strokeWidth={1.5} />
                      </Link>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {!item.isRead && (
                  <button
                    onClick={() => handleMarkAsRead(item._id)}
                    className="p-1.5 text-text-muted hover:text-[#0F766E] rounded-lg hover:bg-[#F4F4F5] transition-colors"
                    title={t('notifications:markRead')}
                    aria-label={t('notifications:markRead')}
                  >
                    <CheckCircle2 size={16} strokeWidth={1.5} />
                  </button>
                )}
                <button
                  onClick={() => handleDelete(item._id)}
                  className="p-1.5 text-text-muted hover:text-[#DC2626] rounded-lg hover:bg-[#F4F4F5] transition-colors"
                  title={t('notifications:deleteAria')}
                  aria-label={t('notifications:deleteAria')}
                >
                  <Trash2 size={16} strokeWidth={1.5} />
                </button>
              </div>
            </div>
            );
          })
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex justify-between items-center text-xs text-text-muted px-1">
          <span className="tabular-nums">
            {t('common:pagination.pageOf', { page, total: totalPages })}
          </span>
          <div className="flex gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(p - 1, 1))}
              className="h-8 px-3 border border-neutral-900/10 rounded-lg bg-white text-[#171717] disabled:opacity-40"
            >
              {t('common:pagination.previous')}
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(p + 1, totalPages))}
              className="h-8 px-3 border border-neutral-900/10 rounded-lg bg-white text-[#171717] disabled:opacity-40"
            >
              {t('common:pagination.next')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

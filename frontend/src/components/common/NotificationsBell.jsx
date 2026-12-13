import { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  CheckCheck,
  Clock,
  ExternalLink,
  AlertTriangle,
  AlertCircle,
  XCircle,
  CheckCircle2,
  HelpCircle,
  RotateCcw,
} from 'lucide-react';
import {
  getNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
} from '../../api/notification.api';
import { getLocalizedNotification } from '../../utils/notifyI18n';
import { getIntlLocale } from '../../i18n';

// Format relative time
function formatRelativeTime(dateString, t, language) {
  if (!dateString) return '';
  const date = new Date(dateString);
  const now = new Date();
  const diffInSeconds = Math.floor((now - date) / 1000);

  if (diffInSeconds < 60) return t('notifications:justNow');
  const diffInMinutes = Math.floor(diffInSeconds / 60);
  if (diffInMinutes < 60) return t('notifications:minutesAgo', { count: diffInMinutes });
  const diffInHours = Math.floor(diffInMinutes / 60);
  if (diffInHours < 24) return t('notifications:hoursAgo', { count: diffInHours });
  const diffInDays = Math.floor(diffInHours / 24);
  if (diffInDays < 7) return t('notifications:daysAgo', { count: diffInDays });

  return date.toLocaleDateString(getIntlLocale(language), {
    month: 'short',
    day: 'numeric',
  });
}

export default function NotificationsBell() {
  const { t, i18n } = useTranslation(['notifications', 'common']);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const dropdownRef = useRef(null);
  const navigate = useNavigate();

  const fetchNotifications = async () => {
    try {
      const res = await getNotifications(20);
      if (res?.data) {
        setNotifications(res.data.notifications || []);
        setUnreadCount(res.data.unreadCount || 0);
      }
    } catch {
      // Silently catch polling errors
    }
  };

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 60000);
    const onLoggedOut = () => {
      clearInterval(interval);
      setNotifications([]);
      setUnreadCount(0);
      setOpen(false);
    };
    window.addEventListener('api-logged-out', onLoggedOut);
    return () => {
      clearInterval(interval);
      window.removeEventListener('api-logged-out', onLoggedOut);
    };
  }, []);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    if (open) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const handleMarkAllRead = async () => {
    try {
      setLoading(true);
      await markAllNotificationsAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // Ignore
    } finally {
      setLoading(false);
    }
  };

  const handleNotificationClick = async (notif) => {
    try {
      if (!notif.isRead) {
        await markNotificationAsRead(notif._id);
        setNotifications((prev) =>
          prev.map((n) => (n._id === notif._id ? { ...n, isRead: true } : n))
        );
        setUnreadCount((prev) => Math.max(0, prev - 1));
      }
      setOpen(false);
      const targetLink =
        notif.link ||
        (['handover_qr_scanned', 'handover_qr_cancelled', 'handover_completed'].includes(
          notif.type
        )
          ? '/donor/handovers'
          : null);
      if (targetLink) {
        navigate(targetLink);
      }
    } catch {
      // Ignore
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setOpen(!open)}
        className="relative p-2 rounded-lg hover:bg-[#F4F4F5] text-[#525252] hover:text-[#171717] transition-colors border border-transparent hover:border-neutral-900/8"
        aria-label={t('notifications:bellAria')}
      >
        <Bell size={18} strokeWidth={1.5} />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 flex items-center justify-center min-w-[16px] h-4 px-1 text-[11px] font-medium tabular-nums text-white bg-[#DC2626] rounded-full">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-xl shadow-hover border border-neutral-900/10 z-40 overflow-hidden flex flex-col max-h-[480px]">
          <div className="px-4 py-3 border-b border-neutral-900/8 flex items-center justify-between bg-[#FAFAFA]">
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-medium text-[#171717]">{t('notifications:title')}</span>
              {unreadCount > 0 && (
                <span className="px-1.5 py-0.5 text-xs font-mono tabular-nums bg-[#F4F4F5] text-[#171717] border border-neutral-900/8 rounded">
                  {t('notifications:unreadBadge', { count: unreadCount })}
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                onClick={handleMarkAllRead}
                disabled={loading}
                className="text-xs font-medium text-[#0F766E] hover:text-[#115E59] flex items-center gap-1 hover:underline"
              >
                <CheckCheck size={14} strokeWidth={1.5} />
                {t('notifications:markAllRead')}
              </button>
            )}
          </div>

          <div className="overflow-y-auto divide-y divide-neutral-900/8 flex-1">
            {notifications.length === 0 ? (
              <div className="p-8 text-center text-text-muted">
                <Bell size={24} strokeWidth={1.5} className="mx-auto mb-2 text-text-muted" />
                <p className="text-[13px] font-medium text-[#171717]">{t('notifications:emptyBellTitle')}</p>
                <p className="text-xs text-text-muted mt-0.5">
                  {t('notifications:emptyBellDesc')}
                </p>
              </div>
            ) : (
              notifications.map((notif) => {
                const localized = getLocalizedNotification(notif, t);
                return (
                <div
                  key={notif._id}
                  onClick={() => handleNotificationClick(notif)}
                  className={`p-3.5 hover:bg-[#FAFAFA] transition-colors cursor-pointer flex items-start gap-3 ${
                    !notif.isRead ? 'bg-[#F0FDFA]/50' : ''
                  }`}
                >
                  <div className="mt-0.5 shrink-0">
                    {notif.type === 'expiry_expired' || notif.type === 'verification_rejected' ? (
                      <span className="p-1 rounded-md bg-[#FEF2F2] text-[#DC2626] block">
                        <XCircle size={14} strokeWidth={1.5} />
                      </span>
                    ) : notif.type === 'verification_approved' ||
                      notif.type === 'handover_qr_scanned' ||
                      notif.type === 'handover_completed' ? (
                      <span className="p-1 rounded-md bg-[#F0FDF4] text-success block">
                        <CheckCircle2 size={14} strokeWidth={1.5} />
                      </span>
                    ) : notif.type === 'verification_more_info' ||
                      notif.type === 'handover_qr_cancelled' ? (
                      <span className="p-1 rounded-md bg-[#FFFBEB] text-[#B45309] block">
                        <HelpCircle size={14} strokeWidth={1.5} />
                      </span>
                    ) : notif.type === 'verification_claim_expired' || notif.type === 'verification_reassigned' ? (
                      <span className="p-1 rounded-md bg-[#F4F4F5] text-[#525252] block">
                        <RotateCcw size={14} strokeWidth={1.5} />
                      </span>
                    ) : notif.type === 'expiry_critical' ? (
                      <span className="p-1 rounded-md bg-[#FEF2F2] text-[#DC2626] block">
                        <AlertTriangle size={14} strokeWidth={1.5} />
                      </span>
                    ) : notif.type === 'expiry_warning' ? (
                      <span className="p-1 rounded-md bg-[#FFFBEB] text-[#B45309] block">
                        <AlertCircle size={14} strokeWidth={1.5} />
                      </span>
                    ) : !notif.isRead ? (
                      <span className="w-2 h-2 rounded-full bg-[#0F766E] block mt-1.5" />
                    ) : (
                      <span className="w-2 h-2 rounded-full bg-neutral-300 block mt-1.5" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={`text-[13px] text-[#171717] ${!notif.isRead ? 'font-medium' : 'font-normal'}`}>
                      {localized.title}
                    </p>
                    <p className="text-xs text-[#525252] mt-0.5 leading-relaxed line-clamp-2">
                      {localized.message}
                    </p>
                    <div className="flex items-center gap-2 mt-1.5 text-xs text-text-muted">
                      <Clock size={12} strokeWidth={1.5} />
                      <span>{formatRelativeTime(notif.createdAt, t, i18n.language)}</span>
                      {notif.link && (
                        <span className="flex items-center gap-1 text-[#0F766E] font-medium ml-auto">
                          {t('notifications:details')} <ExternalLink size={11} strokeWidth={1.5} />
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                );
              })
            )}
          </div>

          <div className="px-4 py-2.5 border-t border-neutral-900/8 bg-[#FAFAFA] text-center">
            <Link
              to="/notifications"
              onClick={() => setOpen(false)}
              className="text-xs font-medium text-[#0F766E] hover:text-[#115E59] hover:underline inline-flex items-center gap-1"
            >
              <span>{t('notifications:viewAll')}</span>
              <ExternalLink size={12} strokeWidth={1.5} />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}


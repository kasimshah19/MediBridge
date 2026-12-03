import { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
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
  ShieldCheck,
  RotateCcw,
} from 'lucide-react';
import {
  getNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
} from '../../api/notification.api';

// Format relative time
function formatRelativeTime(dateString) {
  if (!dateString) return '';
  const date = new Date(dateString);
  const now = new Date();
  const diffInSeconds = Math.floor((now - date) / 1000);

  if (diffInSeconds < 60) return 'Just now';
  const diffInMinutes = Math.floor(diffInSeconds / 60);
  if (diffInMinutes < 60) return `${diffInMinutes}m ago`;
  const diffInHours = Math.floor(diffInMinutes / 60);
  if (diffInHours < 24) return `${diffInHours}h ago`;
  const diffInDays = Math.floor(diffInHours / 24);
  if (diffInDays < 7) return `${diffInDays}d ago`;

  return date.toLocaleDateString('en-IN', {
    month: 'short',
    day: 'numeric',
  });
}

export default function NotificationsBell() {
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
    return () => clearInterval(interval);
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
      if (notif.link) {
        navigate(notif.link);
      }
    } catch {
      // Ignore
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Bell Button */}
      <button
        onClick={() => setOpen(!open)}
        className="relative p-2 rounded-full hover:bg-slate-100/80 text-text-body hover:text-teal-800 transition-colors border border-transparent hover:border-slate-200"
        aria-label="View notifications"
      >
        <Bell size={18} />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-extrabold text-white bg-rose-500 rounded-full shadow-sm animate-pulse">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {/* Notifications Dropdown */}
      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-hover border border-teal-900/10 z-40 overflow-hidden flex flex-col max-h-[480px]">
          {/* Header */}
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-text-heading">Notifications</span>
              {unreadCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold bg-teal-100 text-teal-800 rounded-full">
                  {unreadCount} new
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                onClick={handleMarkAllRead}
                disabled={loading}
                className="text-[11px] font-semibold text-teal-700 hover:text-teal-900 flex items-center gap-1 hover:underline"
              >
                <CheckCheck size={13} />
                Mark all as read
              </button>
            )}
          </div>

          {/* List */}
          <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
            {notifications.length === 0 ? (
              <div className="p-8 text-center text-text-muted">
                <Bell size={28} className="mx-auto mb-2 opacity-30 text-teal-600" />
                <p className="text-xs font-semibold text-text-heading">No notifications yet</p>
                <p className="text-[11px] text-text-muted mt-0.5">
                  You're all caught up on system updates.
                </p>
              </div>
            ) : (
              notifications.map((notif) => (
                <div
                  key={notif._id}
                  onClick={() => handleNotificationClick(notif)}
                  className={`p-3.5 hover:bg-teal-50/40 transition-colors cursor-pointer flex items-start gap-3 ${
                    !notif.isRead ? 'bg-teal-50/20' : ''
                  }`}
                >
                  <div className="mt-0.5 flex-shrink-0">
                    {notif.type === 'expiry_expired' || notif.type === 'verification_rejected' ? (
                      <span className="p-1 rounded-md bg-rose-100 text-rose-700 block">
                        <XCircle size={13} />
                      </span>
                    ) : notif.type === 'verification_approved' ? (
                      <span className="p-1 rounded-md bg-emerald-100 text-emerald-700 block">
                        <CheckCircle2 size={13} />
                      </span>
                    ) : notif.type === 'verification_more_info' ? (
                      <span className="p-1 rounded-md bg-amber-100 text-amber-700 block">
                        <HelpCircle size={13} />
                      </span>
                    ) : notif.type === 'verification_claim_expired' || notif.type === 'verification_reassigned' ? (
                      <span className="p-1 rounded-md bg-sky-100 text-sky-700 block">
                        <RotateCcw size={13} />
                      </span>
                    ) : notif.type === 'expiry_critical' ? (
                      <span className="p-1 rounded-md bg-rose-100 text-rose-600 block">
                        <AlertTriangle size={13} />
                      </span>
                    ) : notif.type === 'expiry_warning' ? (
                      <span className="p-1 rounded-md bg-amber-100 text-amber-600 block">
                        <AlertCircle size={13} />
                      </span>
                    ) : !notif.isRead ? (
                      <span className="w-2 h-2 rounded-full bg-teal-600 block shadow-sm mt-1" />
                    ) : (
                      <span className="w-2 h-2 rounded-full bg-slate-200 block mt-1" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={`text-xs font-semibold text-text-heading ${!notif.isRead ? 'font-bold text-teal-950' : ''}`}>
                      {notif.title}
                    </p>
                    <p className="text-[11px] text-text-body mt-0.5 leading-relaxed line-clamp-2">
                      {notif.message}
                    </p>
                    <div className="flex items-center gap-2 mt-1.5 text-[10px] text-text-muted">
                      <Clock size={11} />
                      <span>{formatRelativeTime(notif.createdAt)}</span>
                      {notif.link && (
                        <span className="flex items-center gap-0.5 text-teal-700 font-medium ml-auto">
                          View details <ExternalLink size={9} />
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Footer: View all */}
          <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/70 text-center">
            <Link
              to="/notifications"
              onClick={() => setOpen(false)}
              className="text-xs font-semibold text-teal-700 hover:text-teal-900 hover:underline inline-flex items-center gap-1"
            >
              <span>View all notifications</span>
              <ExternalLink size={11} />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}


import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Users,
  Search,
  Ban,
  Eye,
  Building2,
  Pill,
  Package,
} from 'lucide-react';
import adminUsersApi from '../../api/adminUsers.api';
import auditApi from '../../api/audit.api';
import usePageMeta from '../../hooks/usePageMeta';
import { formatDateIST, formatDateTimeIST } from '../../utils/format';
import { useAuth } from '../../context/AuthContext';
import Spinner from '../../components/ui/Spinner';
import Drawer from '../../components/ui/Drawer';
import { getApiErrorMessage } from '../../utils/apiError';

export default function AdminUsersPage() {
  const { t } = useTranslation(['admin', 'common']);
  usePageMeta({ title: t('admin:users.pageTitle'), noIndex: true });
  const { user: currentAdmin } = useAuth();

  const [activeTab, setActiveTab] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState([]);
  const [counts, setCounts] = useState({});
  const [totalPages, setTotalPages] = useState(1);
  const [totalUsers, setTotalUsers] = useState(0);

  // User Drawer & audit trail
  const [selectedUser, setSelectedUser] = useState(null);
  const [userAuditLogs, setUserAuditLogs] = useState([]);
  const [loadingAudit, setLoadingAudit] = useState(false);

  useEffect(() => {
    if (!selectedUser?._id) {
      setUserAuditLogs([]);
      return;
    }
    let cancelled = false;
    setLoadingAudit(true);
    auditApi
      .getAuditLogs({ userId: selectedUser._id, limit: 5 })
      .then((res) => {
        if (!cancelled) setUserAuditLogs(res?.data?.logs || []);
      })
      .catch(() => {
        if (!cancelled) setUserAuditLogs([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingAudit(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedUser]);

  // Status Action Modal
  const [statusDialog, setStatusDialog] = useState({
    isOpen: false,
    user: null,
    action: null, // 'suspend', 'reactivate', 'block'
    reason: '',
    error: null,
    loading: false,
  });

  const loadUsers = async () => {
    try {
      setLoading(true);
      const params = {
        page,
        limit: 10,
        search: searchTerm.trim() || undefined,
      };

      if (activeTab === 'suspended_blocked') {
        params.accountStatus = 'suspended,blocked';
      } else if (activeTab !== 'all') {
        params.role = activeTab;
      }

      const res = await adminUsersApi.getAllUsers(params);
      setUsers(res.data.users || []);
      setTotalPages(res.data.totalPages || 1);
      setTotalUsers(res.data.total || 0);
      setCounts(res.data.counts || {});
    } catch (err) {
      console.error('Failed to load users:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, [activeTab, page]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    loadUsers();
  };

  const openStatusAction = (user, action) => {
    setStatusDialog({
      isOpen: true,
      user,
      action,
      reason: '',
      error: null,
      loading: false,
    });
  };

  const handleStatusSubmit = async () => {
    const { user, action, reason } = statusDialog;
    if (['suspend', 'block'].includes(action) && reason.trim().length < 10) {
      setStatusDialog((prev) => ({
        ...prev,
        error: t('admin:users.statusModal.reasonMinLength'),
      }));
      return;
    }

    try {
      setStatusDialog((prev) => ({ ...prev, loading: true, error: null }));
      await adminUsersApi.updateUserStatus(user._id, {
        action,
        reason: reason.trim(),
      });

      setStatusDialog({ isOpen: false, user: null, action: null, reason: '', error: null, loading: false });
      loadUsers();
    } catch (err) {
      setStatusDialog((prev) => ({
        ...prev,
        loading: false,
        error: getApiErrorMessage(err, t('admin:users.statusModal.updateFailed')),
      }));
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-5">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 flex items-center gap-2">
              <Users className="w-6 h-6 text-primary-700" />
              <span>{t('admin:users.title')}</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              {t('admin:users.subtitle')}
            </p>
          </div>

          <form onSubmit={handleSearchSubmit} className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={t('admin:users.searchPlaceholder')}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm outline-none focus:border-teal-500 focus:bg-white transition"
            />
          </form>
        </div>

        {/* Tab Controls */}
        <div className="flex items-center gap-2 mt-5 pt-4 border-t border-slate-100 overflow-x-auto text-xs font-semibold">
          {[
            { id: 'all', label: t('admin:users.tabs.all', { count: totalUsers }) },
            { id: 'donor', label: t('admin:users.tabs.donor', { count: counts.donors || 0 }) },
            { id: 'pharmacist', label: t('admin:users.tabs.pharmacist', { count: counts.pharmacists || 0 }) },
            { id: 'ngo', label: t('admin:users.tabs.ngo', { count: counts.ngos || 0 }) },
            { id: 'suspended_blocked', label: t('admin:users.tabs.suspended_blocked', { count: (counts.suspended || 0) + (counts.blocked || 0) }) },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                setActiveTab(tab.id);
                setPage(1);
              }}
              className={`px-3.5 py-1.5 rounded-lg whitespace-nowrap transition ${
                activeTab === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="record-table overflow-x-auto" role="region" aria-label={t('admin:users.table.regionAria')} tabIndex={0}>
          <table role="table" className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100 text-xs ">
              <tr>
                <th className="py-3.5 px-4">{t('admin:users.table.user')}</th>
                <th className="py-3.5 px-4">{t('admin:users.table.role')}</th>
                <th className="py-3.5 px-4">{t('admin:users.table.status')}</th>
                <th className="py-3.5 px-4">{t('admin:users.table.activity')}</th>
                <th className="py-3.5 px-4">{t('admin:users.table.joinedLastLogin')}</th>
                <th className="py-3.5 px-4 text-right">{t('admin:users.table.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="text-center py-12">
                    <Spinner size="md" />
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-12 text-text-muted">
                    {t('admin:users.table.empty')}
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isSelf = u._id === currentAdmin?._id;
                  const isOtherAdmin = u.role === 'admin' && !isSelf;

                  return (
                    <tr key={u._id} className="hover:bg-slate-50/60 transition">
                      {/* Name & Email */}
                      <td data-label={t('admin:users.table.user')} className="py-3.5 px-4">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-semibold text-slate-900">{u.name}</span>
                          <button type="button" onClick={() => setSelectedUser(u)} className="md:hidden shrink-0 px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium focus-ring">{t('admin:users.table.inspect')}</button>
                        </div>
                        <div className="text-xs text-slate-500">{u.email}</div>
                      </td>

                      {/* Role */}
                      <td data-label={t('admin:users.table.role')} className="py-3.5 px-4">
                        <span className="capitalize font-medium text-slate-700 bg-slate-100 px-2.5 py-0.5 rounded-full text-xs">
                          {t(`common:roles.${u.role}`, { defaultValue: u.role })}
                        </span>
                      </td>

                      {/* Status */}
                      <td data-label={t('admin:users.table.status')} className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                            u.accountStatus === 'active'
                              ? 'bg-emerald-100 text-emerald-800'
                              : u.accountStatus === 'suspended'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-red-100 text-red-800'
                          }`}
                        >
                          {t(`common:statuses.${u.accountStatus}`, { defaultValue: u.accountStatus })}
                        </span>
                      </td>

                      {/* Role Activity */}
                      <td data-label={t('admin:users.table.activity')} className="py-3.5 px-4 text-xs">
                        {u.role === 'donor' && (
                          <span className="text-slate-600 flex items-center gap-1">
                            <Package className="w-3.5 h-3.5 text-text-muted" />
                            {t('admin:users.table.donationsCount', { count: u.donationsCount || 0 })}
                          </span>
                        )}
                        {u.role === 'pharmacist' && (
                          <span className="text-slate-600 flex items-center gap-1">
                            <Pill className="w-3.5 h-3.5 text-text-muted" />
                            {t('admin:users.table.decisionsCount', { count: u.decisionsCount || 0 })}
                          </span>
                        )}
                        {u.role === 'ngo' && (
                          <span className="text-slate-600 flex items-center gap-1">
                            <Building2 className="w-3.5 h-3.5 text-text-muted" />
                            {u.organizationName || t('admin:users.table.affiliatedClinic')}
                          </span>
                        )}
                        {u.role === 'admin' && <span className="text-text-muted">{t('admin:users.table.systemAdmin')}</span>}
                      </td>

                      {/* Joined / Last Login */}
                      <td data-label={t('admin:users.table.joinedLastLogin')} className="py-3.5 px-4 text-xs text-slate-500">
                        <div>{formatDateIST(u.createdAt)}</div>
                        <div className="text-xs text-text-muted">
                          {t('admin:users.table.loginPrefix', {
                            date: u.lastLoginAt ? formatDateIST(u.lastLoginAt) : t('admin:users.table.never'),
                          })}
                        </div>
                      </td>

                      {/* Actions */}
                      <td data-label={t('admin:users.table.actions')} data-record-action="true" className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => setSelectedUser(u)}
                            className="hidden md:inline-flex p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition"
                            title={t('admin:users.table.viewDetailsTitle')}
                            aria-label={t('admin:users.table.viewDetailsTitle')}
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {/* Security Actions (Forbidden on Self or Other Admins) */}
                          {!isSelf && !isOtherAdmin && (
                            <>
                              {u.accountStatus === 'active' ? (
                                <button
                                  onClick={() => openStatusAction(u, 'suspend')}
                                  className="px-2 py-1 text-xs font-medium text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-lg transition"
                                >
                                  {t('admin:users.table.suspend')}
                                </button>
                              ) : (
                                <button
                                  onClick={() => openStatusAction(u, 'reactivate')}
                                  className="px-2 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition"
                                >
                                  {t('admin:users.table.reactivate')}
                                </button>
                              )}

                              {u.accountStatus !== 'blocked' && (
                                <button
                                  onClick={() => openStatusAction(u, 'block')}
                                  className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition"
                                  title={t('admin:users.table.blockTitle')}
                                  aria-label={t('admin:users.table.blockTitle')}
                                >
                                  <Ban className="w-4 h-4" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="p-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>
              {t('admin:users.pagination.summary', { page, totalPages })}
            </span>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(p - 1, 1))}
                className="px-3 py-1.5 border border-slate-200 rounded-lg disabled:opacity-40"
              >
                {t('admin:users.pagination.previous')}
              </button>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(p + 1, totalPages))}
                className="px-3 py-1.5 border border-slate-200 rounded-lg disabled:opacity-40"
              >
                {t('admin:users.pagination.next')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* User Details Drawer */}
      <Drawer
        isOpen={Boolean(selectedUser)}
        onClose={() => setSelectedUser(null)}
        title={t('admin:users.drawer.title')}
      >
        {selectedUser && (
          <div className="space-y-5 text-sm">
            <div>
              <span className="text-xs text-text-muted">{t('admin:users.drawer.fullName')}</span>
              <div className="font-semibold text-slate-900 text-base">{selectedUser.name}</div>
            </div>

            <div>
              <span className="text-xs text-text-muted">{t('admin:users.drawer.emailAddress')}</span>
              <div className="text-slate-700 font-mono text-xs">{selectedUser.email}</div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <span className="text-xs text-text-muted">{t('admin:users.drawer.role')}</span>
                <div className="font-semibold capitalize text-slate-800">
                  {t(`common:roles.${selectedUser.role}`, { defaultValue: selectedUser.role })}
                </div>
              </div>
              <div>
                <span className="text-xs text-text-muted">{t('admin:users.drawer.accountStatus')}</span>
                <div>
                  <span className="capitalize font-semibold text-slate-800">
                    {t(`common:statuses.${selectedUser.accountStatus}`, { defaultValue: selectedUser.accountStatus })}
                  </span>
                </div>
              </div>
            </div>

            {selectedUser.statusReason && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
                <span className="font-semibold block mb-1">{t('admin:users.drawer.statusReason')}</span>
                {selectedUser.statusReason}
              </div>
            )}

            <div className="border-t border-slate-100 pt-4 space-y-2 text-xs text-slate-500">
              <div>{t('admin:users.drawer.joined', { date: formatDateTimeIST(selectedUser.createdAt) })}</div>
              <div>
                {t('admin:users.drawer.lastActive', {
                  date: selectedUser.lastLoginAt ? formatDateTimeIST(selectedUser.lastLoginAt) : t('admin:users.table.never'),
                })}
              </div>
              <div>{t('admin:users.drawer.userId')} <span className="font-mono text-xs">{selectedUser._id}</span></div>
            </div>

            <div className="border-t border-slate-100 pt-4">
              <h4 className="text-xs font-semibold  text-slate-500 mb-2">
                {t('admin:users.drawer.auditTitle')}
              </h4>
              {loadingAudit ? (
                <div className="py-3"><Spinner size="sm" /></div>
              ) : userAuditLogs.length === 0 ? (
                <p className="text-xs text-text-muted">{t('admin:users.drawer.noAudit')}</p>
              ) : (
                <ul className="space-y-2 text-xs">
                  {userAuditLogs.map((log) => (
                    <li key={log._id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="font-semibold text-slate-800 font-mono text-xs">{log.action}</div>
                      <div className="text-xs text-slate-500 mt-0.5 flex justify-between">
                        <span>{formatDateTimeIST(log.createdAt)}</span>
                        <span className="font-mono">{log.ip}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* Status Confirmation Modal */}
      {statusDialog.isOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40  flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-100">
            <h3 className="text-lg font-semibold text-slate-900 mb-2 capitalize">
              {statusDialog.action === 'suspend'
                ? t('admin:users.statusModal.titleSuspend')
                : statusDialog.action === 'block'
                ? t('admin:users.statusModal.titleBlock')
                : t('admin:users.statusModal.titleReactivate')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 mb-4 leading-relaxed">
              {t('admin:users.statusModal.confirmLeadPrefix')}{' '}
              <strong>{t(`admin:users.actionsLabels.${statusDialog.action}`, { defaultValue: statusDialog.action })}</strong>{' '}
              {t('admin:users.statusModal.confirmLeadSuffix')}{' '}
              <strong>{statusDialog.user?.name}</strong>?
              {statusDialog.action === 'suspend' && ` ${t('admin:users.statusModal.suspendNote')}`}
              {statusDialog.action === 'block' && ` ${t('admin:users.statusModal.blockNote')}`}
            </p>

            {['suspend', 'block'].includes(statusDialog.action) && (
              <div className="mb-4">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('admin:users.statusModal.reasonLabel')}
                </label>
                <textarea
                  rows={3}
                  value={statusDialog.reason}
                  onChange={(e) =>
                    setStatusDialog((prev) => ({ ...prev, reason: e.target.value }))
                  }
                  placeholder={t('admin:users.statusModal.placeholder')}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:border-teal-500 focus:bg-white"
                />
              </div>
            )}

            {statusDialog.error && (
              <div className="text-xs text-red-600 bg-red-50 p-2.5 rounded-lg mb-4">
                {statusDialog.error}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                onClick={() =>
                  setStatusDialog({ isOpen: false, user: null, action: null, reason: '', error: null, loading: false })
                }
                className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
              >
                {t('admin:users.statusModal.cancel')}
              </button>
              <button
                onClick={handleStatusSubmit}
                disabled={statusDialog.loading}
                className={`px-4 py-2 rounded-xl text-xs font-semibold text-white transition ${
                  statusDialog.action === 'block'
                    ? 'bg-red-600 hover:bg-red-700'
                    : statusDialog.action === 'suspend'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                {statusDialog.loading
                  ? t('admin:users.statusModal.updating')
                  : t('admin:users.statusModal.confirmAction', {
                      action: t(`admin:users.actionsLabels.${statusDialog.action}`, { defaultValue: statusDialog.action }),
                    })}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

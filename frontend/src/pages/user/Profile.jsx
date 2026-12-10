import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  User,
  Shield,
  Activity,
  Lock,
  Phone,
  Mail,
  MapPin,
  FileBadge,
  Building2,
  CheckCircle2,
  Clock,
  KeyRound,
  LogIn,
  LogOut,
  UserCheck,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { updateMe, changePassword, getMyAuditLogs } from '../../api/user.api';
import { INDIAN_STATES, CITY_SUGGESTIONS, normalizeIndianStateName } from '../../components/maps/indiaGeo';
import Card from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import EmptyState from '../../components/ui/EmptyState';

const profileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters'),
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian phone number'),
  area: z.string().trim().max(80, 'Area cannot exceed 80 characters').optional(),
  city: z.string().trim().min(2, 'City is required'),
  district: z.string().trim().max(80, 'District cannot exceed 80 characters').optional(),
  state: z.string().trim().optional(),
  pincode: z
    .string()
    .trim()
    .regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit Indian PIN code')
    .optional()
    .or(z.literal('')),
  address: z.string().trim().optional(),
  licenseNumber: z.string().trim().optional(),
  pharmacyName: z.string().trim().optional(),
  registrationState: z.string().trim().optional(),
  organizationName: z.string().trim().optional(),
  designation: z.string().trim().optional(),
});

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z
      .string()
      .min(8, 'Password must be at least 8 characters long')
      .regex(/[A-Z]/, 'Must contain at least one letter')
      .regex(/[a-z]/, 'Must contain at least one lowercase letter')
      .regex(/[0-9]/, 'Must contain at least one number'),
    confirmPassword: z.string().min(1, 'Please confirm your new password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export default function Profile() {
  const { user, refreshUser } = useAuth();
  const [activeTab, setActiveTab] = useState('details'); // 'details' | 'security' | 'activity'
  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [saveLoading, setSaveLoading] = useState(false);
  const [pwdLoading, setPwdLoading] = useState(false);

  // Profile Form
  const {
    register: registerProfile,
    handleSubmit: handleProfileSubmit,
    formState: { errors: profileErrors },
    reset: resetProfile,
  } = useForm({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: user?.name || '',
      phone: user?.phone || '',
      area: user?.area || '',
      city: user?.city || '',
      district: user?.district || '',
      state: normalizeIndianStateName(user?.state) || user?.state || '',
      pincode: user?.pincode || '',
      address: user?.address || '',
      licenseNumber: user?.pharmacistProfile?.licenseNumber || '',
      pharmacyName: user?.pharmacistProfile?.pharmacyName || '',
      registrationState: user?.pharmacistProfile?.registrationState || '',
      organizationName: user?.ngoContact?.organizationName || '',
      designation: user?.ngoContact?.designation || '',
    },
  });

  // Keep form in sync when user loads
  useEffect(() => {
    if (user) {
      resetProfile({
        name: user.name || '',
        phone: user.phone || '',
        area: user.area || '',
        city: user.city || '',
        district: user.district || '',
        state: normalizeIndianStateName(user.state) || user.state || '',
        pincode: user.pincode || '',
        address: user.address || '',
        licenseNumber: user.pharmacistProfile?.licenseNumber || '',
        pharmacyName: user.pharmacistProfile?.pharmacyName || '',
        registrationState: user.pharmacistProfile?.registrationState || '',
        organizationName: user.ngoContact?.organizationName || '',
        designation: user.ngoContact?.designation || '',
      });
    }
  }, [user, resetProfile]);

  // Password Form
  const {
    register: registerPassword,
    handleSubmit: handlePasswordSubmit,
    formState: { errors: pwdErrors },
    reset: resetPassword,
  } = useForm({
    resolver: zodResolver(passwordSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  // Fetch real audit logs when Activity tab selected
  useEffect(() => {
    if (activeTab === 'activity') {
      setLogsLoading(true);
      getMyAuditLogs()
        .then((res) => {
          setLogs(res.data?.logs || []);
        })
        .catch(() => {
          toast.error('Unable to load activity history');
        })
        .finally(() => {
          setLogsLoading(false);
        });
    }
  }, [activeTab]);

  const onSaveProfile = async (values) => {
    setSaveLoading(true);
    try {
      const payload = {
        name: values.name,
        phone: values.phone,
        area: values.area || '',
        city: values.city,
        district: values.district || '',
        state: normalizeIndianStateName(values.state) || values.state || '',
        pincode: values.pincode || '',
        address: values.address,
      };

      if (user?.role === 'pharmacist') {
        payload.pharmacistProfile = {
          licenseNumber: values.licenseNumber,
          pharmacyName: values.pharmacyName,
          registrationState: values.registrationState,
        };
      }

      if (user?.role === 'ngo') {
        payload.ngoContact = {
          organizationName: values.organizationName,
          designation: values.designation,
        };
      }

      await updateMe(payload);
      await refreshUser();
      toast.success('Profile details updated successfully');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update profile');
    } finally {
      setSaveLoading(false);
    }
  };

  const onChangePassword = async (values) => {
    setPwdLoading(true);
    try {
      await changePassword(values);
      toast.success('Password updated successfully');
      resetPassword();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update password');
    } finally {
      setPwdLoading(false);
    }
  };

  const getActionIcon = (action) => {
    switch (action) {
      case 'LOGIN_SUCCESS':
        return <LogIn size={14} className="text-emerald-700" />;
      case 'LOGIN_FAILED':
        return <Shield size={14} className="text-rose-600" />;
      case 'LOGOUT':
        return <LogOut size={14} className="text-slate-500" />;
      case 'PASSWORD_CHANGED':
      case 'PASSWORD_RESET_DONE':
        return <KeyRound size={14} className="text-sky-600" />;
      case 'PROFILE_UPDATED':
        return <UserCheck size={14} className="text-primary-700" />;
      default:
        return <Activity size={14} className="text-primary-700" />;
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <Card className="p-6">
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
          <div className="w-16 h-16 rounded-xl bg-[#171717] text-white text-2xl font-medium flex items-center justify-center shrink-0">
            {user?.name?.charAt(0).toUpperCase()}
          </div>

          <div className="flex-1 text-center sm:text-left space-y-1.5">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
              <h1 className="text-xl font-medium text-[#171717]">
                {user?.name}
              </h1>
              <Badge color="info" className="capitalize">
                {user?.role}
              </Badge>
              <Badge
                color={
                  user?.accountStatus === 'active'
                    ? 'success'
                    : user?.accountStatus === 'suspended'
                    ? 'warning'
                    : 'danger'
                }
                dot
                className="capitalize"
              >
                {user?.accountStatus}
              </Badge>
              {user?.approvalStatus && user?.approvalStatus !== 'not_required' && (
                <Badge
                  color={user?.approvalStatus === 'approved' ? 'success' : 'warning'}
                  className="capitalize"
                >
                  Verification: {user?.approvalStatus}
                </Badge>
              )}
            </div>

            <p className="text-xs text-text-muted flex items-center justify-center sm:justify-start gap-2">
              <span className="inline-flex items-center gap-1.5">
                <Mail size={13} strokeWidth={1.5} />
                <span>{user?.email}</span>
              </span>
              <span>·</span>
              <span className="inline-flex items-center gap-1.5 custody-stamp">
                <Phone size={13} strokeWidth={1.5} />
                <span>{user?.phone || 'No phone recorded'}</span>
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 mt-6 pt-4 border-t border-neutral-900/8 overflow-x-auto">
          <button
            onClick={() => setActiveTab('details')}
            className={`flex items-center gap-2 h-8 px-3 rounded-lg text-[13px] font-medium transition-colors ${
              activeTab === 'details'
                ? 'bg-[#F4F4F5] text-[#171717] border border-neutral-900/8'
                : 'text-[#525252] hover:text-[#171717] hover:bg-[#FAFAFA]'
            }`}
          >
            <User size={15} strokeWidth={1.5} />
            <span>Profile details</span>
          </button>

          <button
            onClick={() => setActiveTab('security')}
            className={`flex items-center gap-2 h-8 px-3 rounded-lg text-[13px] font-medium transition-colors ${
              activeTab === 'security'
                ? 'bg-[#F4F4F5] text-[#171717] border border-neutral-900/8'
                : 'text-[#525252] hover:text-[#171717] hover:bg-[#FAFAFA]'
            }`}
          >
            <Lock size={15} strokeWidth={1.5} />
            <span>Security & password</span>
          </button>

          <button
            onClick={() => setActiveTab('activity')}
            className={`flex items-center gap-2 h-8 px-3 rounded-lg text-[13px] font-medium transition-colors ${
              activeTab === 'activity'
                ? 'bg-[#F4F4F5] text-[#171717] border border-neutral-900/8'
                : 'text-[#525252] hover:text-[#171717] hover:bg-[#FAFAFA]'
            }`}
          >
            <Activity size={15} strokeWidth={1.5} />
            <span>Audit & login activity</span>
          </button>
        </div>
      </Card>

      {activeTab === 'details' && (
        <Card className="p-6">
          <h3 className="text-base font-medium text-[#171717] mb-4">
            Personal information
          </h3>

          <form onSubmit={handleProfileSubmit(onSaveProfile)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="profile-name" className="block text-[13px] font-medium text-[#171717] mb-1.5">
                  Full name
                </label>
                <input
                  id="profile-name"
                  type="text"
                  {...registerProfile('name')}
                  className="w-full h-10 px-3 rounded-lg border border-neutral-900/12 bg-white text-sm text-[#171717] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                />
                {profileErrors.name && (
                  <p className="text-xs text-[#DC2626] mt-1">{profileErrors.name.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="profile-email" className="block text-[13px] font-medium text-[#171717] mb-1.5">
                  Email (immutable)
                </label>
                <input
                  id="profile-email"
                  type="email"
                  disabled
                  value={user?.email || ''}
                  className="w-full h-10 px-3 rounded-lg border border-neutral-900/8 bg-[#F4F4F5] text-sm text-text-muted cursor-not-allowed"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label htmlFor="profile-phone" className="block text-[13px] font-medium text-[#171717] mb-1.5">
                  Mobile number
                </label>
                <input
                  id="profile-phone"
                  type="tel"
                  {...registerProfile('phone')}
                  className="w-full h-10 px-3 rounded-lg border border-neutral-900/12 bg-white text-sm text-[#171717] custody-stamp focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                />
                {profileErrors.phone && (
                  <p className="text-xs text-[#DC2626] mt-1">{profileErrors.phone.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="profile-area" className="block text-[13px] font-medium text-[#171717] mb-1.5">
                  Area / Village
                </label>
                <input
                  id="profile-area"
                  type="text"
                  maxLength={80}
                  {...registerProfile('area')}
                  placeholder="e.g. Dondaicha"
                  className="w-full h-10 px-3 rounded-lg border border-neutral-900/12 bg-white text-sm text-[#171717] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                />
              </div>

              <div>
                <label htmlFor="profile-city" className="block text-[13px] font-medium text-[#171717] mb-1.5">
                  City / Town
                </label>
                <input
                  id="profile-city"
                  type="text"
                  list="profile-city-suggestions"
                  {...registerProfile('city')}
                  className="w-full h-10 px-3 rounded-lg border border-neutral-900/12 bg-white text-sm text-[#171717] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                />
                <datalist id="profile-city-suggestions">
                  {CITY_SUGGESTIONS.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                {profileErrors.city && (
                  <p className="text-xs text-[#DC2626] mt-1">{profileErrors.city.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="profile-district" className="block text-[13px] font-medium text-[#171717] mb-1.5">
                  District
                </label>
                <input
                  id="profile-district"
                  type="text"
                  maxLength={80}
                  {...registerProfile('district')}
                  placeholder="e.g. Dhule"
                  className="w-full h-10 px-3 rounded-lg border border-neutral-900/12 bg-white text-sm text-[#171717] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                />
              </div>

              <div>
                <label htmlFor="profile-state" className="block text-[13px] font-medium text-[#171717] mb-1.5">
                  State
                </label>
                <select
                  id="profile-state"
                  {...registerProfile('state')}
                  className="w-full h-10 px-3 rounded-lg border border-neutral-900/12 bg-white text-sm text-[#171717] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                >
                  <option value="">Select state or UT...</option>
                  {INDIAN_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="profile-pincode" className="block text-[13px] font-medium text-[#171717] mb-1.5">
                  Pincode
                </label>
                <input
                  id="profile-pincode"
                  type="text"
                  maxLength={6}
                  inputMode="numeric"
                  {...registerProfile('pincode')}
                  placeholder="e.g. 425408"
                  className="w-full h-10 px-3 rounded-lg border border-neutral-900/12 bg-white text-sm text-[#171717] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                />
                {profileErrors.pincode && (
                  <p className="text-xs text-[#DC2626] mt-1">{profileErrors.pincode.message}</p>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="profile-address" className="block text-[13px] font-medium text-[#171717] mb-1.5">
                Street address
              </label>
              <textarea
                id="profile-address"
                rows={2}
                {...registerProfile('address')}
                className="w-full px-3 py-2 rounded-lg border border-neutral-900/12 bg-white text-sm text-[#171717] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
              />
            </div>

            {user?.role === 'pharmacist' && (
              <div className="p-4 rounded-xl bg-[#FAFAFA] border border-neutral-900/8 space-y-3 mt-4">
                <div className="flex items-center gap-2 text-xs font-medium text-[#171717]">
                  <FileBadge size={15} strokeWidth={1.5} className="text-[#0F766E]" />
                  <span>Pharmacist license information</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="profile-license" className="block text-xs font-medium text-[#525252] mb-1">
                      Pharmacy license number
                    </label>
                    <input
                      id="profile-license"
                      type="text"
                      {...registerProfile('licenseNumber')}
                      className="w-full h-9 px-3 rounded-lg border border-neutral-900/12 bg-white text-xs text-[#171717] custody-stamp"
                    />
                  </div>
                  <div>
                    <label htmlFor="profile-pharmacy" className="block text-xs font-medium text-[#525252] mb-1">
                      Pharmacy establishment
                    </label>
                    <input
                      id="profile-pharmacy"
                      type="text"
                      {...registerProfile('pharmacyName')}
                      className="w-full h-9 px-3 rounded-lg border border-neutral-900/12 bg-white text-xs text-[#171717]"
                    />
                  </div>
                </div>
              </div>
            )}

            {user?.role === 'ngo' && (
              <div className="p-4 rounded-xl bg-[#FAFAFA] border border-neutral-900/8 space-y-3 mt-4">
                <div className="flex items-center gap-2 text-xs font-medium text-[#171717]">
                  <Building2 size={15} strokeWidth={1.5} className="text-[#0F766E]" />
                  <span>Organization contact profile</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="profile-org-name" className="block text-xs font-medium text-[#525252] mb-1">
                      Organization name
                    </label>
                    <input
                      id="profile-org-name"
                      type="text"
                      {...registerProfile('organizationName')}
                      className="w-full h-9 px-3 rounded-lg border border-neutral-900/12 bg-white text-xs text-[#171717]"
                    />
                  </div>
                  <div>
                    <label htmlFor="profile-designation" className="block text-xs font-medium text-[#525252] mb-1">
                      Designation
                    </label>
                    <input
                      id="profile-designation"
                      type="text"
                      {...registerProfile('designation')}
                      className="w-full h-9 px-3 rounded-lg border border-neutral-900/12 bg-white text-xs text-[#171717]"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <Button type="submit" variant="primary" size="md" loading={saveLoading}>
                <CheckCircle2 size={15} strokeWidth={1.5} />
                <span>Save changes</span>
              </Button>
            </div>
          </form>
        </Card>
      )}

      {activeTab === 'security' && (
        <Card className="p-6">
          <h3 className="text-base font-medium text-[#171717] mb-1">
            Change password
          </h3>
          <p className="text-xs text-text-muted mb-6">
            Use at least 8 characters with uppercase, lowercase, and a number
          </p>

          <form onSubmit={handlePasswordSubmit(onChangePassword)} className="space-y-4 max-w-md">
            <div>
              <label className="block text-[13px] font-medium text-[#171717] mb-1.5">
                Current password
              </label>
              <input
                type="password"
                {...registerPassword('currentPassword')}
                placeholder="Current password"
                className="w-full h-10 px-3 rounded-lg border border-neutral-900/12 bg-white text-sm text-[#171717] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
              />
              {pwdErrors.currentPassword && (
                <p className="text-xs text-[#DC2626] mt-1">
                  {pwdErrors.currentPassword.message}
                </p>
              )}
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#171717] mb-1.5">
                New password
              </label>
              <input
                type="password"
                {...registerPassword('newPassword')}
                placeholder="Minimum 8 characters"
                className="w-full h-10 px-3 rounded-lg border border-neutral-900/12 bg-white text-sm text-[#171717] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
              />
              {pwdErrors.newPassword && (
                <p className="text-xs text-[#DC2626] mt-1">{pwdErrors.newPassword.message}</p>
              )}
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#171717] mb-1.5">
                Confirm new password
              </label>
              <input
                type="password"
                {...registerPassword('confirmPassword')}
                placeholder="Re-enter new password"
                className="w-full h-10 px-3 rounded-lg border border-neutral-900/12 bg-white text-sm text-[#171717] focus:outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
              />
              {pwdErrors.confirmPassword && (
                <p className="text-xs text-[#DC2626] mt-1">
                  {pwdErrors.confirmPassword.message}
                </p>
              )}
            </div>

            <div className="pt-2">
              <Button type="submit" variant="primary" size="md" loading={pwdLoading}>
                <KeyRound size={15} strokeWidth={1.5} />
                <span>Update password</span>
              </Button>
            </div>
          </form>
        </Card>
      )}

      {activeTab === 'activity' && (
        <Card className="p-6">
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-neutral-900/8">
            <div>
              <h3 className="text-base font-medium text-[#171717]">
                Security and activity log
              </h3>
              <p className="text-xs text-text-muted mt-0.5">
                Last 20 recorded account actions
              </p>
            </div>
            <Badge color="info" dot>Audit trail</Badge>
          </div>

          {logsLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2">
              <Spinner size="md" />
              <p className="text-xs text-text-muted">Loading audit logs</p>
            </div>
          ) : logs.length === 0 ? (
            <EmptyState
              icon={Activity}
              title="No activity logged"
              description="Sign-ins, password updates, and donation actions appear here."
            />
          ) : (
            <div className="divide-y divide-neutral-900/8">
              {logs.map((log) => (
                <div key={log._id} className="py-3 flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="p-2 rounded-lg bg-[#F4F4F5] border border-neutral-900/8 mt-0.5 shrink-0">
                      {getActionIcon(log.action)}
                    </div>
                    <div>
                      <p className="text-xs font-medium text-[#171717] custody-stamp">
                        {log.action}
                      </p>
                      <p className="text-xs text-text-muted">
                        IP: {log.ip || 'Local'} · Agent:{' '}
                        {log.userAgent ? log.userAgent.split(' ')[0] : 'System'}
                      </p>
                    </div>
                  </div>
                  <div className="text-right text-xs text-text-muted custody-stamp shrink-0">
                    <div className="flex items-center gap-1 justify-end">
                      <Clock size={12} strokeWidth={1.5} />
                      <span>{new Date(log.createdAt).toLocaleTimeString()}</span>
                    </div>
                    <span>{new Date(log.createdAt).toLocaleDateString()}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}


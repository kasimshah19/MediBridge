import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  BellOff,
  Mail,
  Moon,
  ShieldAlert,
  Smartphone,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Info,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  getNotificationPreferences,
  updateNotificationPreferences,
} from '../../api/user.api';
import {
  listPushDevices,
  deletePushDevice,
} from '../../api/push.api';
import {
  getPushEnvironmentState,
  getCurrentPushEndpointHash,
  enablePushOnThisDevice,
  disablePushOnThisDevice,
} from '../../pwa/pushClient';
import { usePublicConfig } from '../../hooks/usePublicConfig';
import { getIntlLocale } from '../../i18n';
import { getApiErrorMessage } from '../../utils/apiError';
import Card from '../ui/Card';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Spinner from '../ui/Spinner';

const ALL_CATEGORIES = ['match', 'handover', 'verification', 'expiry', 'safety', 'system'];

const DEFAULT_PREFS = {
  push: { enabled: false, categories: [...ALL_CATEGORIES] },
  emailDigest: { enabled: false, frequency: 'daily' },
  transactionalEmail: true,
  quietHours: { enabled: true, startHour: 22, endHour: 7 },
};

export default function NotificationsSettingsTab() {
  const { t, i18n } = useTranslation(['auth', 'common']);
  const { config } = usePublicConfig();
  const intlLocale = getIntlLocale(i18n.language);

  const pushFeatureAvailable = Boolean(
    config?.features?.push && typeof config?.vapidPublicKey === 'string' && config.vapidPublicKey.trim()
  );

  const [prefs, setPrefs] = useState(DEFAULT_PREFS);
  const [devices, setDevices] = useState([]);
  const [currentEndpointHash, setCurrentEndpointHash] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [removingDeviceId, setRemovingDeviceId] = useState(null);
  const [pushEnv, setPushEnv] = useState(() => getPushEnvironmentState());

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const prefRes = await getNotificationPreferences();
      const loadedPrefs = prefRes?.data?.notificationPrefs;
      if (loadedPrefs) {
        setPrefs({
          push: {
            enabled: Boolean(loadedPrefs.push?.enabled),
            categories: Array.isArray(loadedPrefs.push?.categories)
              ? loadedPrefs.push.categories
              : [...ALL_CATEGORIES],
          },
          emailDigest: {
            enabled: Boolean(loadedPrefs.emailDigest?.enabled),
            frequency: loadedPrefs.emailDigest?.frequency || 'daily',
          },
          transactionalEmail: true,
          quietHours: {
            enabled: loadedPrefs.quietHours?.enabled ?? true,
            startHour: loadedPrefs.quietHours?.startHour ?? 22,
            endHour: loadedPrefs.quietHours?.endHour ?? 7,
          },
        });
      }

      const envState = getPushEnvironmentState();
      setPushEnv(envState);

      if (pushFeatureAvailable) {
        const hash = envState.supported ? await getCurrentPushEndpointHash().catch(() => '') : '';
        setCurrentEndpointHash(hash);
        const devRes = await listPushDevices(hash).catch(() => null);
        setDevices(devRes?.data?.devices || []);
      } else {
        setDevices([]);
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('auth:profile.notifications.loadError')));
    } finally {
      setLoading(false);
    }
  }, [pushFeatureAvailable]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const patchPreferences = async (patchPayload) => {
    setSaving(true);
    try {
      const res = await updateNotificationPreferences(patchPayload);
      const updated = res?.data?.notificationPrefs;
      if (updated) {
        setPrefs({
          push: {
            enabled: Boolean(updated.push?.enabled),
            categories: Array.isArray(updated.push?.categories)
              ? updated.push.categories
              : [...ALL_CATEGORIES],
          },
          emailDigest: {
            enabled: Boolean(updated.emailDigest?.enabled),
            frequency: updated.emailDigest?.frequency || 'daily',
          },
          transactionalEmail: true,
          quietHours: {
            enabled: updated.quietHours?.enabled ?? true,
            startHour: updated.quietHours?.startHour ?? 22,
            endHour: updated.quietHours?.endHour ?? 7,
          },
        });
      }
      toast.success(t('auth:profile.notifications.saved'));
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('auth:profile.notifications.saveError')));
    } finally {
      setSaving(false);
    }
  };

  const handleEnablePushOnDevice = async () => {
    setPushBusy(true);
    try {
      const result = await enablePushOnThisDevice({
        vapidPublicKey: config?.vapidPublicKey,
        language: i18n.language,
      });
      await patchPreferences({
        push: {
          enabled: true,
          categories: prefs.push.categories,
        },
      });
      const newHash = result?.endpointHash || (await getCurrentPushEndpointHash().catch(() => ''));
      setCurrentEndpointHash(newHash);
      setPushEnv(getPushEnvironmentState());
      const devRes = await listPushDevices(newHash).catch(() => null);
      if (devRes?.data?.devices) {
        setDevices(devRes.data.devices);
      }
      toast.success(t('auth:profile.notifications.pushEnabledToast'));
    } catch (err) {
      setPushEnv(getPushEnvironmentState());
      if (err?.code === 'permission_denied') {
        toast.error(t('auth:profile.notifications.permissionDeniedHint'));
      } else if (err?.code === 'permission_dismissed') {
        toast(t('auth:profile.notifications.permissionDismissed'));
      } else {
        toast.error(getApiErrorMessage(err, t('auth:profile.notifications.pushEnableError')));
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisablePushOnDevice = async () => {
    setPushBusy(true);
    try {
      await disablePushOnThisDevice();
      setCurrentEndpointHash('');
      const devRes = await listPushDevices('').catch(() => null);
      setDevices(devRes?.data?.devices || []);
      toast.success(t('auth:profile.notifications.pushDisabledDeviceToast'));
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('auth:profile.notifications.pushDisableError')));
    } finally {
      setPushBusy(false);
    }
  };

  const handleRemoveDevice = async (deviceId) => {
    setRemovingDeviceId(deviceId);
    try {
      const target = devices.find((d) => d.id === deviceId);
      if (target?.currentDevice) {
        await disablePushOnThisDevice();
        setCurrentEndpointHash('');
      } else {
        await deletePushDevice(deviceId);
      }
      setDevices((prev) => prev.filter((d) => d.id !== deviceId));
      toast.success(t('auth:profile.notifications.deviceRemovedToast'));
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('auth:profile.notifications.deviceRemoveError')));
    } finally {
      setRemovingDeviceId(null);
    }
  };

  const handleToggleCategory = (categoryKey) => {
    const exists = prefs.push.categories.includes(categoryKey);
    const nextCategories = exists
      ? prefs.push.categories.filter((c) => c !== categoryKey)
      : [...prefs.push.categories, categoryKey];
    patchPreferences({
      push: {
        enabled: prefs.push.enabled,
        categories: nextCategories,
      },
    });
  };

  const handleTogglePushGlobal = () => {
    patchPreferences({
      push: {
        enabled: !prefs.push.enabled,
        categories: prefs.push.categories,
      },
    });
  };

  const handleToggleQuietHours = () => {
    patchPreferences({
      quietHours: {
        enabled: !prefs.quietHours.enabled,
        startHour: prefs.quietHours.startHour,
        endHour: prefs.quietHours.endHour,
      },
    });
  };

  const handleToggleDigest = () => {
    patchPreferences({
      emailDigest: {
        enabled: !prefs.emailDigest.enabled,
        frequency: 'daily',
      },
    });
  };

  if (loading) {
    return (
      <Card className="p-8 flex justify-center">
        <Spinner label={t('auth:profile.notifications.loading')} />
      </Card>
    );
  }

  const isCurrentDeviceRegistered = Boolean(
    currentEndpointHash || devices.some((d) => d.currentDevice)
  );

  return (
    <div className="space-y-6" data-testid="notifications-settings-tab">
      {pushFeatureAvailable && (
        <Card className="p-6 space-y-5" data-testid="push-settings-card">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-[#F0FDFA] text-[#0F766E] border border-[#0F766E]/20 shrink-0">
                <Bell size={18} strokeWidth={1.5} />
              </div>
              <div>
                <h3 className="text-base font-medium text-[#171717]">
                  {t('auth:profile.notifications.pushTitle')}
                </h3>
                <p className="text-sm text-[#737373] mt-0.5">
                  {t('auth:profile.notifications.pushDesc')}
                </p>
              </div>
            </div>

            {pushEnv.supported && pushEnv.permission !== 'denied' && (
              <div className="flex items-center gap-2">
                {isCurrentDeviceRegistered ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={pushBusy}
                    onClick={handleDisablePushOnDevice}
                    data-testid="disable-push-device-btn"
                  >
                    <BellOff size={15} className="mr-1.5" />
                    {t('auth:profile.notifications.disableOnDevice')}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    loading={pushBusy}
                    onClick={handleEnablePushOnDevice}
                    data-testid="enable-push-btn"
                  >
                    <Bell size={15} className="mr-1.5" />
                    {t('auth:profile.notifications.enableOnDevice')}
                  </Button>
                )}
              </div>
            )}
          </div>

          {pushEnv.requiresIosInstall && (
            <div
              className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm"
              data-testid="push-ios-guidance"
            >
              <Info size={18} className="shrink-0 mt-0.5 text-amber-700" />
              <p>{t('auth:profile.notifications.iosGuidance')}</p>
            </div>
          )}

          {!pushEnv.requiresIosInstall && !pushEnv.supported && (
            <div
              className="flex items-start gap-3 p-4 rounded-xl bg-[#FAFAFA] border border-neutral-900/10 text-[#525252] text-sm"
              data-testid="push-unsupported-banner"
            >
              <Info size={18} className="shrink-0 mt-0.5 text-[#737373]" />
              <p>{t('auth:profile.notifications.unsupportedHint')}</p>
            </div>
          )}

          {pushEnv.supported && pushEnv.permission === 'denied' && (
            <div
              className="flex items-start gap-3 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-sm"
              data-testid="push-denied-banner"
            >
              <AlertTriangle size={18} className="shrink-0 mt-0.5 text-rose-700" />
              <p>{t('auth:profile.notifications.permissionDeniedHint')}</p>
            </div>
          )}

          {pushEnv.supported && pushEnv.permission === 'granted' && isCurrentDeviceRegistered && (
            <div
              className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F0FDFA] border border-[#0F766E]/20 text-sm text-[#0F766E]"
              data-testid="push-enabled-banner"
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 size={16} />
                <span>{t('auth:profile.notifications.activeOnDevice')}</span>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-[#171717]">
                <input
                  type="checkbox"
                  checked={prefs.push.enabled}
                  disabled={saving}
                  onChange={handleTogglePushGlobal}
                  data-testid="push-master-toggle"
                  className="h-4 w-4 rounded border-neutral-300 text-[#0F766E] focus:ring-[#0F766E]"
                />
                <span>{t('auth:profile.notifications.allowPushAlerts')}</span>
              </label>
            </div>
          )}

          <div>
            <p className="text-xs font-medium text-[#525252] mb-2.5">
              {t('auth:profile.notifications.categoriesTitle')}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {ALL_CATEGORIES.map((categoryKey) => {
                const checked = prefs.push.categories.includes(categoryKey);
                return (
                  <label
                    key={categoryKey}
                    className="flex items-start justify-between gap-3 p-3 rounded-lg border border-neutral-900/10 hover:bg-[#FAFAFA] cursor-pointer"
                  >
                    <div>
                      <div className="text-sm font-medium text-[#171717]">
                        {t(`auth:profile.notifications.categories.${categoryKey}.label`)}
                      </div>
                      <div className="text-xs text-[#737373]">
                        {t(`auth:profile.notifications.categories.${categoryKey}.desc`)}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={saving}
                      onChange={() => handleToggleCategory(categoryKey)}
                      data-testid={`push-category-${categoryKey}`}
                      className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-[#0F766E] focus:ring-[#0F766E]"
                    />
                  </label>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-neutral-900/8">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-start gap-2.5">
                <Moon size={16} className="text-[#525252] mt-0.5 shrink-0" />
                <div>
                  <div className="text-sm font-medium text-[#171717]">
                    {t('auth:profile.notifications.quietHoursTitle')}
                  </div>
                  <div className="text-xs text-[#737373]">
                    {t('auth:profile.notifications.quietHoursDesc')}
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.quietHours.enabled}
                disabled={saving}
                onChange={handleToggleQuietHours}
                aria-label={t('auth:profile.notifications.quietHoursTitle')}
                data-testid="quiet-hours-toggle"
                className="h-4 w-4 rounded border-neutral-300 text-[#0F766E] focus:ring-[#0F766E]"
              />
            </div>
          </div>

          {devices.length > 0 && (
            <div className="pt-3 border-t border-neutral-900/8 space-y-2.5" data-testid="push-devices-list">
              <p className="text-xs font-medium text-[#525252]">
                {t('auth:profile.notifications.devicesTitle')}
              </p>
              <div className="space-y-2">
                {devices.map((device) => (
                  <div
                    key={device.id}
                    data-testid={`push-device-row-${device.id}`}
                    className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[#FAFAFA] border border-neutral-900/8"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Smartphone size={16} className="text-[#525252] shrink-0" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-medium text-[#171717] truncate">
                            {device.browserLabel}
                          </span>
                          {device.currentDevice && (
                            <Badge variant="success">
                              {t('auth:profile.notifications.thisDevice')}
                            </Badge>
                          )}
                        </div>
                        <div className="text-xs text-[#737373]">
                          {t('auth:profile.notifications.addedOn', {
                            date: new Date(device.createdAt).toLocaleDateString(intlLocale, {
                              timeZone: 'Asia/Kolkata',
                            }),
                          })}
                        </div>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      loading={removingDeviceId === device.id}
                      onClick={() => handleRemoveDevice(device.id)}
                      data-testid={`remove-device-btn-${device.id}`}
                    >
                      <Trash2 size={14} className="mr-1" />
                      {t('auth:profile.notifications.removeDevice')}
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}

      <Card className="p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-[#F0FDFA] text-[#0F766E] border border-[#0F766E]/20 shrink-0">
              <Mail size={18} strokeWidth={1.5} />
            </div>
            <div>
              <h3 className="text-base font-medium text-[#171717]">
                {t('auth:profile.notifications.digestTitle')}
              </h3>
              <p className="text-sm text-[#737373] mt-0.5">
                {t('auth:profile.notifications.digestDesc')}
              </p>
            </div>
          </div>

          <input
            type="checkbox"
            checked={prefs.emailDigest.enabled}
            disabled={saving}
            onChange={handleToggleDigest}
            aria-label={t('auth:profile.notifications.digestTitle')}
            data-testid="email-digest-toggle"
            className="mt-1 h-4 w-4 rounded border-neutral-300 text-[#0F766E] focus:ring-[#0F766E]"
          />
        </div>

        <div className="pt-3 border-t border-neutral-900/8 flex items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <ShieldAlert size={16} className="text-[#525252] mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-medium text-[#171717]">
                {t('auth:profile.notifications.transactionalTitle')}
              </div>
              <div className="text-xs text-[#737373]">
                {t('auth:profile.notifications.transactionalDesc')}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Badge variant="neutral">{t('auth:profile.notifications.alwaysOn')}</Badge>
            <input
              type="checkbox"
              checked
              disabled
              readOnly
              aria-label={t('auth:profile.notifications.transactionalTitle')}
              data-testid="transactional-email-toggle"
              className="h-4 w-4 rounded border-neutral-300 text-[#0F766E] opacity-60 cursor-not-allowed"
            />
          </div>
        </div>
      </Card>
    </div>
  );
}

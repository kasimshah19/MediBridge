import i18n from '../i18n';

/**
 * Resolves localized title & message for an in-app notification object.
 * Uses `notification.i18n?.key` (mapped to `notifications:<subkey>.title|message`)
 * with interpolation params when available, cleanly falling back to stored English strings.
 */
export function getLocalizedNotification(notification, tFn) {
  const translate = tFn || i18n.t.bind(i18n);
  const rawKey = notification?.i18n?.key;
  const params = notification?.i18n?.params || {};

  if (typeof rawKey === 'string' && rawKey.startsWith('notifications.')) {
    const subKey = rawKey.slice('notifications.'.length);
    const titleKey = `notifications:${subKey}.title`;
    const msgKey = `notifications:${subKey}.message`;

    if (i18n.exists(titleKey) || i18n.exists(msgKey)) {
      return {
        title: i18n.exists(titleKey)
          ? translate(titleKey, { ...params, defaultValue: notification?.title || '' })
          : notification?.title || translate('notifications:fallbackTitle'),
        message: i18n.exists(msgKey)
          ? translate(msgKey, { ...params, defaultValue: notification?.message || '' })
          : notification?.message || translate('notifications:fallbackMessage'),
      };
    }
  }

  return {
    title: notification?.title || translate('notifications:fallbackTitle'),
    message: notification?.message || translate('notifications:fallbackMessage'),
  };
}

export default getLocalizedNotification;

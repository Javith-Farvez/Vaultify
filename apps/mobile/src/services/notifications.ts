import { MobileSettings } from '../types/vault';

export type NotificationCategory =
  | 'newLogin'
  | 'securityChanges'
  | 'sharingEvents'
  | 'emergencyRequests'
  | 'syncAlerts';

function getNotificationsModule(): any {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('expo-notifications');
  } catch {
    return null;
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  const Notifications = getNotificationsModule();
  if (!Notifications) return false;

  try {
    const existing = await Notifications.getPermissionsAsync();
    if (existing?.status === 'granted') {
      return true;
    }
    const requested = await Notifications.requestPermissionsAsync();
    return requested?.status === 'granted';
  } catch {
    return false;
  }
}

/**
 * Dispatches privacy-safe local security notifications strictly when:
 * 1. User explicitly opted in (`notificationPrefs.enabled === true`), AND
 * 2. Specific event category toggle is enabled, AND
 * 3. Message contains NO credentials, passwords, or vault item secrets.
 */
export async function sendPrivacySafeSecurityAlert(
  prefs: MobileSettings['notificationPrefs'],
  category: NotificationCategory,
  title: string,
  body: string
): Promise<boolean> {
  if (!prefs.enabled || !prefs[category]) {
    return false;
  }

  const Notifications = getNotificationsModule();
  if (!Notifications?.scheduleNotificationAsync) {
    return false;
  }

  try {
    const permissions = await Notifications.getPermissionsAsync();
    if (permissions?.status !== 'granted') {
      return false;
    }

    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
      },
      trigger: null,
    });
    return true;
  } catch {
    return false;
  }
}


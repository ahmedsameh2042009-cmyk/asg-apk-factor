import { Platform } from 'react-native';
import type { Task } from '../types';

export function canUseNotifications(): boolean {
  return Platform.OS === 'ios' || Platform.OS === 'android';
}

/** Request notification permission (native only). Returns true when granted. */
export async function ensurePermission(): Promise<boolean> {
  if (!canUseNotifications()) return false;
  try {
    const Notifications = require('expo-notifications');
    const settings = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: true, allowSound: true, allowCriticalAlerts: false },
    });
    return !!(settings.granted || settings.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL);
  } catch {
    return false;
  }
}

export async function notificationPermissionGranted(): Promise<boolean> {
  if (!canUseNotifications()) return false;
  try {
    const Notifications = require('expo-notifications');
    const settings = await Notifications.getPermissionsAsync();
    return !!(settings.granted || settings.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL);
  } catch {
    return false;
  }
}

export async function configureHandler(): Promise<void> {
  if (!canUseNotifications()) return;
  try {
    const Notifications = require('expo-notifications');
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  } catch {
    /* ignore */
  }
}

/** Reconcile scheduled local notifications with the task list. */
export async function syncReminders(
  tasks: Task[],
  labels: { due: (t: Task) => string; title: string },
): Promise<number> {
  if (!canUseNotifications()) return 0;
  let scheduled = 0;
  try {
    const Notifications = require('expo-notifications');
    await Notifications.cancelAllScheduledNotificationsAsync();
    const now = Date.now();
    for (const t of tasks) {
      if (t.done) continue;
      if (!t.reminder || !t.dueAt || t.dueAt <= now) continue;
      await Notifications.scheduleNotificationAsync({
        content: {
          title: labels.title,
          body: `${t.title} — ${labels.due(t)}`,
          sound: true,
        },
        trigger: { type: 'date', date: new Date(t.dueAt) },
      });
      scheduled++;
    }
  } catch {
    /* scheduling unsupported — in-app reminders still work */
  }
  return scheduled;
}

import { Capacitor } from '@capacitor/core';
import {
  LocalNotifications,
  Weekday,
  type LocalNotificationSchema,
  type PermissionStatus,
} from '@capacitor/local-notifications';
import type { NotificationSettings } from '../types';
import { resolveNotificationSettings } from './storage';

export const NOTIFICATION_TITLE = 'Wahyu Finansial';
export const DAILY_REMINDER_BODY = 'Waktunya catat pemasukan & pengeluaran hari ini.';
export const WEEKLY_BACKUP_BODY = 'Saatnya Export JSON agar data keuangan tetap aman.';

export const DAILY_ALL_NOTIFICATION_ID = 7100;
export const DAILY_WEEKDAY_ID_BASE = 7100;
export const WEEKLY_BACKUP_NOTIFICATION_ID = 7201;

export const APP_NOTIFICATION_IDS: readonly number[] = [
  DAILY_ALL_NOTIFICATION_ID,
  DAILY_WEEKDAY_ID_BASE + Weekday.Sunday,
  DAILY_WEEKDAY_ID_BASE + Weekday.Monday,
  DAILY_WEEKDAY_ID_BASE + Weekday.Tuesday,
  DAILY_WEEKDAY_ID_BASE + Weekday.Wednesday,
  DAILY_WEEKDAY_ID_BASE + Weekday.Thursday,
  DAILY_WEEKDAY_ID_BASE + Weekday.Friday,
  DAILY_WEEKDAY_ID_BASE + Weekday.Saturday,
  WEEKLY_BACKUP_NOTIFICATION_ID,
];

export const WEEKDAYS_WITHOUT_TUESDAY: readonly Weekday[] = [
  Weekday.Monday,
  Weekday.Wednesday,
  Weekday.Thursday,
  Weekday.Friday,
  Weekday.Saturday,
  Weekday.Sunday,
];

export const WEEKLY_BACKUP_SCHEDULE = {
  weekday: Weekday.Sunday,
  hour: 20,
  minute: 30,
} as const;

export type NotificationSyncResult =
  | { status: 'web-noop'; scheduledCount: 0 }
  | { status: 'disabled'; scheduledCount: 0 }
  | { status: 'scheduled'; scheduledCount: number }
  | { status: 'denied'; scheduledCount: 0 }
  | { status: 'error'; scheduledCount: 0; error: string };

export interface LocalNotificationDeps {
  isNative: () => boolean;
  requestPermissions: () => Promise<PermissionStatus>;
  cancel: (ids: readonly number[]) => Promise<void>;
  schedule: (notifications: LocalNotificationSchema[]) => Promise<void>;
}

const TIME_HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isNativeNotificationPlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function parseTimeHHMM(time: string): { hour: number; minute: number } {
  const match = TIME_HHMM_RE.exec(time);
  if (!match) {
    return { hour: 20, minute: 0 };
  }
  return {
    hour: Number(match[1]),
    minute: Number(match[2]),
  };
}

export function buildScheduledNotifications(
  rawSettings?: NotificationSettings,
): LocalNotificationSchema[] {
  const settings = resolveNotificationSettings(rawSettings);
  const items: LocalNotificationSchema[] = [];

  if (settings.dailyReminderEnabled) {
    const { hour, minute } = parseTimeHHMM(settings.dailyReminderTime);
    if (settings.skipTuesday) {
      for (const weekday of WEEKDAYS_WITHOUT_TUESDAY) {
        items.push({
          id: DAILY_WEEKDAY_ID_BASE + weekday,
          title: NOTIFICATION_TITLE,
          body: DAILY_REMINDER_BODY,
          autoCancel: true,
          // Inexact alarm avoids opening Android's exact-alarm system settings screen on API 31+.
          isExactNotification: false,
          schedule: {
            on: { weekday, hour, minute },
            repeats: true,
            allowWhileIdle: true,
          },
        });
      }
    } else {
      items.push({
        id: DAILY_ALL_NOTIFICATION_ID,
        title: NOTIFICATION_TITLE,
        body: DAILY_REMINDER_BODY,
        autoCancel: true,
        isExactNotification: false,
        schedule: {
          on: { hour, minute },
          repeats: true,
          allowWhileIdle: true,
        },
      });
    }
  }

  if (settings.weeklyBackupEnabled) {
    items.push({
      id: WEEKLY_BACKUP_NOTIFICATION_ID,
      title: NOTIFICATION_TITLE,
      body: WEEKLY_BACKUP_BODY,
      autoCancel: true,
      isExactNotification: false,
      schedule: {
        on: {
          weekday: WEEKLY_BACKUP_SCHEDULE.weekday,
          hour: WEEKLY_BACKUP_SCHEDULE.hour,
          minute: WEEKLY_BACKUP_SCHEDULE.minute,
        },
        repeats: true,
        allowWhileIdle: true,
      },
    });
  }

  return items;
}

const DEFAULT_NOTIFICATION_DEPS: LocalNotificationDeps = {
  isNative: isNativeNotificationPlatform,
  requestPermissions: () => LocalNotifications.requestPermissions(),
  async cancel(ids) {
    await LocalNotifications.cancel({
      notifications: ids.map((id) => ({ id })),
    });
  },
  async schedule(notifications) {
    await LocalNotifications.schedule({ notifications });
  },
};

export async function cancelAppNotifications(
  deps: LocalNotificationDeps = DEFAULT_NOTIFICATION_DEPS,
): Promise<void> {
  if (!deps.isNative()) return;
  try {
    await deps.cancel(APP_NOTIFICATION_IDS);
  } catch {
    // Ignore cancel errors on unsupported runtimes
  }
}

export async function syncLocalNotifications(
  rawSettings?: NotificationSettings,
  deps: LocalNotificationDeps = DEFAULT_NOTIFICATION_DEPS,
): Promise<NotificationSyncResult> {
  if (!deps.isNative()) {
    return { status: 'web-noop', scheduledCount: 0 };
  }

  const notifications = buildScheduledNotifications(rawSettings);

  try {
    if (notifications.length === 0) {
      await deps.cancel(APP_NOTIFICATION_IDS);
      return { status: 'disabled', scheduledCount: 0 };
    }

    const permission = await deps.requestPermissions();
    await deps.cancel(APP_NOTIFICATION_IDS);

    if (permission.display !== 'granted') {
      return { status: 'denied', scheduledCount: 0 };
    }

    await deps.schedule(notifications);
    return { status: 'scheduled', scheduledCount: notifications.length };
  } catch (err) {
    return {
      status: 'error',
      scheduledCount: 0,
      error: err instanceof Error ? err.message : 'Gagal menjadwalkan notifikasi lokal.',
    };
  }
}

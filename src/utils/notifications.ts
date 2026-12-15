import { Capacitor } from '@capacitor/core';
import {
  LocalNotifications,
  Weekday,
  type Channel,
  type LocalNotificationSchema,
  type PermissionStatus,
} from '@capacitor/local-notifications';
import type { NotificationSettings, NotificationSoundMode } from '../types';
import { DEFAULT_NOTIFICATION_SETTINGS, resolveNotificationSettings } from './storage';

export const NOTIFICATION_TITLE = DEFAULT_NOTIFICATION_SETTINGS.dailyReminderTitle;
export const DAILY_REMINDER_BODY = DEFAULT_NOTIFICATION_SETTINGS.dailyReminderBody;
export const WEEKLY_BACKUP_TITLE = DEFAULT_NOTIFICATION_SETTINGS.weeklyBackupTitle;
export const WEEKLY_BACKUP_BODY = DEFAULT_NOTIFICATION_SETTINGS.weeklyBackupBody;

export const CHANNEL_SOUND_ID = 'wahyu-reminder-sound';
export const CHANNEL_SILENT_ID = 'wahyu-reminder-silent';

export const NOTIFICATION_CHANNELS: readonly Channel[] = [
  {
    id: CHANNEL_SOUND_ID,
    name: 'Pengingat Bersuara',
    description: 'Pengingat catat keuangan & backup dengan suara bawaan HP',
    importance: 4,
    vibration: true,
  },
  {
    id: CHANNEL_SILENT_ID,
    name: 'Pengingat Hening',
    description: 'Pengingat catat keuangan & backup hening tanpa suara',
    importance: 2,
    vibration: false,
  },
];

export const DAILY_ALL_NOTIFICATION_ID = 7100;
export const DAILY_WEEKDAY_ID_BASE = 7100;
export const WEEKLY_BACKUP_NOTIFICATION_ID = 7201;
export const TEST_NOTIFICATION_ID = 7901;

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

export const TEST_NOTIFICATION_DELAY_MS = 5000;

export type NotificationSyncResult =
  | { status: 'web-noop'; scheduledCount: 0 }
  | { status: 'disabled'; scheduledCount: 0 }
  | { status: 'scheduled'; scheduledCount: number }
  | { status: 'denied'; scheduledCount: 0 }
  | { status: 'error'; scheduledCount: 0; error: string };

export type TestNotificationResult =
  | { status: 'web-noop' }
  | { status: 'scheduled' }
  | { status: 'denied' }
  | { status: 'error'; error: string };

export interface LocalNotificationDeps {
  isNative: () => boolean;
  requestPermissions: () => Promise<PermissionStatus>;
  createChannel: (channel: Channel) => Promise<void>;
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

export function resolveNotificationChannelId(soundMode: NotificationSoundMode): string {
  return soundMode === 'silent' ? CHANNEL_SILENT_ID : CHANNEL_SOUND_ID;
}

export function parseTimeHHMM(
  time: string,
  fallback: { hour: number; minute: number } = { hour: 20, minute: 0 },
): { hour: number; minute: number } {
  const match = TIME_HHMM_RE.exec(time);
  if (!match) {
    return fallback;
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
  const channelId = resolveNotificationChannelId(settings.soundMode);
  const items: LocalNotificationSchema[] = [];

  if (settings.dailyReminderEnabled && settings.dailyReminderDays.length > 0) {
    const { hour, minute } = parseTimeHHMM(settings.dailyReminderTime);
    if (settings.dailyReminderDays.length === 7) {
      items.push({
        id: DAILY_ALL_NOTIFICATION_ID,
        title: settings.dailyReminderTitle,
        body: settings.dailyReminderBody,
        channelId,
        autoCancel: true,
        // Inexact alarm avoids opening Android's exact-alarm system settings screen on API 31+.
        isExactNotification: false,
        schedule: {
          on: { hour, minute },
          repeats: true,
          allowWhileIdle: true,
        },
      });
    } else {
      for (const weekday of settings.dailyReminderDays) {
        items.push({
          id: DAILY_WEEKDAY_ID_BASE + weekday,
          title: settings.dailyReminderTitle,
          body: settings.dailyReminderBody,
          channelId,
          autoCancel: true,
          isExactNotification: false,
          schedule: {
            on: { weekday: weekday as Weekday, hour, minute },
            repeats: true,
            allowWhileIdle: true,
          },
        });
      }
    }
  }

  if (settings.weeklyBackupEnabled) {
    const { hour, minute } = parseTimeHHMM(settings.weeklyBackupTime, { hour: 20, minute: 30 });
    items.push({
      id: WEEKLY_BACKUP_NOTIFICATION_ID,
      title: settings.weeklyBackupTitle,
      body: settings.weeklyBackupBody,
      channelId,
      autoCancel: true,
      isExactNotification: false,
      schedule: {
        on: {
          weekday: settings.weeklyBackupDay as Weekday,
          hour,
          minute,
        },
        repeats: true,
        allowWhileIdle: true,
      },
    });
  }

  return items;
}

export function buildTestNotification(
  rawSettings?: NotificationSettings,
  now: Date = new Date(),
): LocalNotificationSchema {
  const settings = resolveNotificationSettings(rawSettings);
  const useWeeklyCopy = !settings.dailyReminderEnabled && settings.weeklyBackupEnabled;
  return {
    id: TEST_NOTIFICATION_ID,
    title: useWeeklyCopy ? settings.weeklyBackupTitle : settings.dailyReminderTitle,
    body: useWeeklyCopy ? settings.weeklyBackupBody : settings.dailyReminderBody,
    channelId: resolveNotificationChannelId(settings.soundMode),
    autoCancel: true,
    isExactNotification: false,
    schedule: {
      at: new Date(now.getTime() + TEST_NOTIFICATION_DELAY_MS),
      allowWhileIdle: true,
    },
  };
}

const DEFAULT_NOTIFICATION_DEPS: LocalNotificationDeps = {
  isNative: isNativeNotificationPlatform,
  requestPermissions: () => LocalNotifications.requestPermissions(),
  createChannel: (channel) => LocalNotifications.createChannel(channel),
  async cancel(ids) {
    await LocalNotifications.cancel({
      notifications: ids.map((id) => ({ id })),
    });
  },
  async schedule(notifications) {
    await LocalNotifications.schedule({ notifications });
  },
};

export async function ensureNotificationChannels(
  deps: LocalNotificationDeps = DEFAULT_NOTIFICATION_DEPS,
): Promise<void> {
  if (!deps.isNative()) return;
  for (const channel of NOTIFICATION_CHANNELS) {
    await deps.createChannel(channel);
  }
}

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

    await ensureNotificationChannels(deps);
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

export async function sendTestNotification(
  rawSettings?: NotificationSettings,
  deps: LocalNotificationDeps = DEFAULT_NOTIFICATION_DEPS,
  now: Date = new Date(),
): Promise<TestNotificationResult> {
  if (!deps.isNative()) {
    return { status: 'web-noop' };
  }

  try {
    const permission = await deps.requestPermissions();
    if (permission.display !== 'granted') {
      return { status: 'denied' };
    }

    await ensureNotificationChannels(deps);
    await deps.cancel([TEST_NOTIFICATION_ID]);
    await deps.schedule([buildTestNotification(rawSettings, now)]);
    return { status: 'scheduled' };
  } catch (err) {
    return {
      status: 'error',
      error: err instanceof Error ? err.message : 'Gagal mengirim tes notifikasi.',
    };
  }
}

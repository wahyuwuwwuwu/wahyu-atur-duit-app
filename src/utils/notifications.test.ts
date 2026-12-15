import {
  Weekday,
  type Channel,
  type LocalNotificationSchema,
} from '@capacitor/local-notifications';
import { describe, expect, it, vi } from 'vitest';
import {
  APP_NOTIFICATION_IDS,
  buildScheduledNotifications,
  buildTestNotification,
  CHANNEL_SILENT_ID,
  CHANNEL_SOUND_ID,
  DAILY_ALL_NOTIFICATION_ID,
  DAILY_REMINDER_BODY,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_TITLE,
  parseTimeHHMM,
  resolveNotificationChannelId,
  sendTestNotification,
  syncLocalNotifications,
  TEST_NOTIFICATION_DELAY_MS,
  TEST_NOTIFICATION_ID,
  WEEKLY_BACKUP_BODY,
  WEEKLY_BACKUP_NOTIFICATION_ID,
  WEEKLY_BACKUP_TITLE,
  type LocalNotificationDeps,
} from './notifications';

function createMockDeps(
  overrides: {
    isNative?: () => boolean;
    requestPermissions?: ReturnType<typeof vi.fn<LocalNotificationDeps['requestPermissions']>>;
    createChannel?: ReturnType<typeof vi.fn<LocalNotificationDeps['createChannel']>>;
    cancel?: ReturnType<typeof vi.fn<LocalNotificationDeps['cancel']>>;
    schedule?: ReturnType<typeof vi.fn<LocalNotificationDeps['schedule']>>;
  } = {},
) {
  return {
    isNative: overrides.isNative ?? (() => true),
    requestPermissions:
      overrides.requestPermissions ??
      vi.fn<LocalNotificationDeps['requestPermissions']>(async () => ({ display: 'granted' })),
    createChannel:
      overrides.createChannel ??
      vi.fn<LocalNotificationDeps['createChannel']>(async (_channel: Channel) => {}),
    cancel: overrides.cancel ?? vi.fn<LocalNotificationDeps['cancel']>(async () => {}),
    schedule:
      overrides.schedule ??
      vi.fn<LocalNotificationDeps['schedule']>(async (_items: LocalNotificationSchema[]) => {}),
  };
}

describe('channels, time parsing, and schedule building', () => {
  it('defines sound (importance 4) and silent (importance 2) Android channels', () => {
    expect(NOTIFICATION_CHANNELS).toHaveLength(2);
    const soundChannel = NOTIFICATION_CHANNELS.find((c) => c.id === CHANNEL_SOUND_ID);
    const silentChannel = NOTIFICATION_CHANNELS.find((c) => c.id === CHANNEL_SILENT_ID);
    expect(soundChannel).toMatchObject({
      id: 'wahyu-reminder-sound',
      name: 'Pengingat Bersuara',
      importance: 4,
      vibration: true,
    });
    expect(silentChannel).toMatchObject({
      id: 'wahyu-reminder-silent',
      name: 'Pengingat Hening',
      importance: 2,
      vibration: false,
    });
    expect(resolveNotificationChannelId('default')).toBe(CHANNEL_SOUND_ID);
    expect(resolveNotificationChannelId('silent')).toBe(CHANNEL_SILENT_ID);
  });

  it('parses valid HH:mm strings and falls back safely', () => {
    expect(parseTimeHHMM('07:05')).toEqual({ hour: 7, minute: 5 });
    expect(parseTimeHHMM('23:59')).toEqual({ hour: 23, minute: 59 });
    expect(parseTimeHHMM('invalid')).toEqual({ hour: 20, minute: 0 });
  });

  it('returns no notifications when reminders are disabled, omitted, or no days are active', () => {
    expect(buildScheduledNotifications(undefined)).toEqual([]);
    expect(
      buildScheduledNotifications({
        dailyReminderEnabled: true,
        dailyReminderTime: '20:00',
        dailyReminderDays: [],
        weeklyBackupEnabled: false,
      }),
    ).toEqual([]);
  });

  it('schedules 6 weekday notifications skipping Tuesday by default or with legacy skipTuesday', () => {
    const items = buildScheduledNotifications({
      dailyReminderEnabled: true,
      dailyReminderTime: '19:45',
      skipTuesday: true,
      weeklyBackupEnabled: false,
    });

    expect(items).toHaveLength(6);
    const weekdays = items.map((n) => n.schedule?.on?.weekday);
    expect(weekdays).toEqual([
      Weekday.Sunday,
      Weekday.Monday,
      Weekday.Wednesday,
      Weekday.Thursday,
      Weekday.Friday,
      Weekday.Saturday,
    ]);
    expect(weekdays).not.toContain(Weekday.Tuesday);

    for (const item of items) {
      expect(APP_NOTIFICATION_IDS).toContain(item.id);
      expect(item.title).toBe(NOTIFICATION_TITLE);
      expect(item.body).toBe(DAILY_REMINDER_BODY);
      expect(item.channelId).toBe(CHANNEL_SOUND_ID);
      expect(item.isExactNotification).toBe(false);
      expect(item.schedule?.repeats).toBe(true);
      expect(item.schedule?.on?.hour).toBe(19);
      expect(item.schedule?.on?.minute).toBe(45);
    }
  });

  it('schedules custom daily days, custom text, and silent channel when configured', () => {
    const items = buildScheduledNotifications({
      dailyReminderEnabled: true,
      dailyReminderTime: '21:10',
      dailyReminderDays: [Weekday.Monday, Weekday.Wednesday, Weekday.Friday],
      dailyReminderTitle: 'Rekap Harian',
      dailyReminderBody: 'Catat pemasukan hari ini ya.',
      weeklyBackupEnabled: false,
      soundMode: 'silent',
    });

    expect(items).toHaveLength(3);
    expect(items.map((n) => n.schedule?.on?.weekday)).toEqual([
      Weekday.Monday,
      Weekday.Wednesday,
      Weekday.Friday,
    ]);
    for (const item of items) {
      expect(item.title).toBe('Rekap Harian');
      expect(item.body).toBe('Catat pemasukan hari ini ya.');
      expect(item.channelId).toBe(CHANNEL_SILENT_ID);
      expect(item.schedule?.on?.hour).toBe(21);
      expect(item.schedule?.on?.minute).toBe(10);
    }
  });

  it('schedules a single repeating daily notification when all 7 days are active or legacy skipTuesday is false', () => {
    const items = buildScheduledNotifications({
      dailyReminderEnabled: true,
      dailyReminderTime: '21:15',
      skipTuesday: false,
      weeklyBackupEnabled: false,
    });

    expect(items).toHaveLength(1);
    expect(items[0].id).toBe(DAILY_ALL_NOTIFICATION_ID);
    expect(items[0].schedule?.on).toEqual({ hour: 21, minute: 15 });
    expect(items[0].schedule?.repeats).toBe(true);
  });

  it('schedules weekly backup with custom day, time, title, body, and default fallback copy', () => {
    const defaultBackup = buildScheduledNotifications({
      dailyReminderEnabled: false,
      dailyReminderTime: '20:00',
      weeklyBackupEnabled: true,
    });
    expect(defaultBackup).toHaveLength(1);
    expect(defaultBackup[0]).toMatchObject({
      id: WEEKLY_BACKUP_NOTIFICATION_ID,
      title: WEEKLY_BACKUP_TITLE,
      body: WEEKLY_BACKUP_BODY,
      channelId: CHANNEL_SOUND_ID,
      schedule: {
        on: { weekday: Weekday.Sunday, hour: 20, minute: 30 },
        repeats: true,
        allowWhileIdle: true,
      },
    });

    const customBackup = buildScheduledNotifications({
      dailyReminderEnabled: false,
      dailyReminderTime: '20:00',
      weeklyBackupEnabled: true,
      weeklyBackupDay: Weekday.Saturday,
      weeklyBackupTime: '18:15',
      weeklyBackupTitle: 'Backup Mingguan',
      weeklyBackupBody: 'Export JSON ke penyimpanan aman.',
      soundMode: 'silent',
    });
    expect(customBackup[0]).toMatchObject({
      id: WEEKLY_BACKUP_NOTIFICATION_ID,
      title: 'Backup Mingguan',
      body: 'Export JSON ke penyimpanan aman.',
      channelId: CHANNEL_SILENT_ID,
      schedule: {
        on: { weekday: Weekday.Saturday, hour: 18, minute: 15 },
        repeats: true,
        allowWhileIdle: true,
      },
    });
  });

  it('builds a 5-second test notification using selected copy and sound channel', () => {
    const now = new Date('2026-12-15T11:00:00.000Z');
    const dailyTest = buildTestNotification(
      {
        dailyReminderEnabled: true,
        dailyReminderTime: '20:00',
        dailyReminderTitle: 'Judul Tes',
        dailyReminderBody: 'Isi Tes Harian',
        weeklyBackupEnabled: false,
        soundMode: 'silent',
      },
      now,
    );
    expect(dailyTest.id).toBe(TEST_NOTIFICATION_ID);
    expect(dailyTest.title).toBe('Judul Tes');
    expect(dailyTest.body).toBe('Isi Tes Harian');
    expect(dailyTest.channelId).toBe(CHANNEL_SILENT_ID);
    expect(dailyTest.schedule?.at?.getTime()).toBe(now.getTime() + TEST_NOTIFICATION_DELAY_MS);

    const weeklyOnlyTest = buildTestNotification(
      {
        dailyReminderEnabled: false,
        dailyReminderTime: '20:00',
        weeklyBackupEnabled: true,
        weeklyBackupTitle: 'Backup Tes',
        weeklyBackupBody: 'Isi Backup Tes',
        soundMode: 'default',
      },
      now,
    );
    expect(weeklyOnlyTest.title).toBe('Backup Tes');
    expect(weeklyOnlyTest.body).toBe('Isi Backup Tes');
    expect(weeklyOnlyTest.channelId).toBe(CHANNEL_SOUND_ID);
  });
});

describe('syncLocalNotifications & sendTestNotification', () => {
  it('are safe no-ops on web/browser without calling native APIs', async () => {
    const deps = createMockDeps({ isNative: () => false });
    const syncRes = await syncLocalNotifications(
      {
        dailyReminderEnabled: true,
        dailyReminderTime: '20:00',
        weeklyBackupEnabled: true,
      },
      deps,
    );
    const testRes = await sendTestNotification(
      {
        dailyReminderEnabled: true,
        dailyReminderTime: '20:00',
        weeklyBackupEnabled: false,
      },
      deps,
    );

    expect(syncRes).toEqual({ status: 'web-noop', scheduledCount: 0 });
    expect(testRes).toEqual({ status: 'web-noop' });
    expect(deps.requestPermissions).not.toHaveBeenCalled();
    expect(deps.createChannel).not.toHaveBeenCalled();
    expect(deps.cancel).not.toHaveBeenCalled();
    expect(deps.schedule).not.toHaveBeenCalled();
  });

  it('cancels existing app IDs without requesting permission when all reminders are disabled', async () => {
    const deps = createMockDeps();
    const res = await syncLocalNotifications(
      {
        dailyReminderEnabled: false,
        dailyReminderTime: '20:00',
        weeklyBackupEnabled: false,
      },
      deps,
    );

    expect(res).toEqual({ status: 'disabled', scheduledCount: 0 });
    expect(deps.requestPermissions).not.toHaveBeenCalled();
    expect(deps.createChannel).not.toHaveBeenCalled();
    expect(deps.cancel).toHaveBeenCalledWith(APP_NOTIFICATION_IDS);
    expect(deps.schedule).not.toHaveBeenCalled();
  });

  it('creates both channels, cancels old schedules, and schedules reminders on native Android', async () => {
    const deps = createMockDeps();
    const res = await syncLocalNotifications(
      {
        dailyReminderEnabled: true,
        dailyReminderTime: '20:00',
        dailyReminderDays: [1, 2, 4, 5, 6, 7],
        weeklyBackupEnabled: true,
        soundMode: 'default',
      },
      deps,
    );

    expect(res).toEqual({ status: 'scheduled', scheduledCount: 7 });
    expect(deps.requestPermissions).toHaveBeenCalledTimes(1);
    expect(deps.cancel).toHaveBeenCalledWith(APP_NOTIFICATION_IDS);
    expect(deps.createChannel).toHaveBeenCalledTimes(2);
    expect(deps.createChannel.mock.calls.map((c) => c[0].id)).toEqual([
      CHANNEL_SOUND_ID,
      CHANNEL_SILENT_ID,
    ]);
    expect(deps.schedule).toHaveBeenCalledTimes(1);
    expect(deps.schedule.mock.calls[0][0]).toHaveLength(7);
  });

  it('skips scheduling when permission is denied', async () => {
    const deps = createMockDeps({
      requestPermissions: vi.fn(async () => ({ display: 'denied' as const })),
    });
    const syncRes = await syncLocalNotifications(
      {
        dailyReminderEnabled: true,
        dailyReminderTime: '20:00',
        weeklyBackupEnabled: false,
      },
      deps,
    );
    const testRes = await sendTestNotification(
      {
        dailyReminderEnabled: true,
        dailyReminderTime: '20:00',
        weeklyBackupEnabled: false,
      },
      deps,
    );

    expect(syncRes).toEqual({ status: 'denied', scheduledCount: 0 });
    expect(testRes).toEqual({ status: 'denied' });
    expect(deps.createChannel).not.toHaveBeenCalled();
    expect(deps.schedule).not.toHaveBeenCalled();
  });

  it('schedules a 5-second test notification on native Android with selected sound channel', async () => {
    const deps = createMockDeps();
    const now = new Date('2026-12-15T11:20:00.000Z');
    const res = await sendTestNotification(
      {
        dailyReminderEnabled: true,
        dailyReminderTime: '20:00',
        dailyReminderTitle: 'Halo Wahyu',
        dailyReminderBody: 'Waktunya catat transaksi.',
        weeklyBackupEnabled: false,
        soundMode: 'silent',
      },
      deps,
      now,
    );

    expect(res).toEqual({ status: 'scheduled' });
    expect(deps.requestPermissions).toHaveBeenCalledTimes(1);
    expect(deps.createChannel).toHaveBeenCalledTimes(2);
    expect(deps.cancel).toHaveBeenCalledWith([TEST_NOTIFICATION_ID]);
    expect(deps.schedule).toHaveBeenCalledTimes(1);
    const scheduledItem = deps.schedule.mock.calls[0][0][0];
    expect(scheduledItem.id).toBe(TEST_NOTIFICATION_ID);
    expect(scheduledItem.channelId).toBe(CHANNEL_SILENT_ID);
    expect(scheduledItem.title).toBe('Halo Wahyu');
    expect(scheduledItem.body).toBe('Waktunya catat transaksi.');
    expect(scheduledItem.schedule?.at?.getTime()).toBe(now.getTime() + 5000);
  });

  it('returns error status cleanly if native bridge throws', async () => {
    const deps = createMockDeps({
      schedule: vi.fn(async () => {
        throw new Error('Bridge error');
      }),
    });
    const res = await syncLocalNotifications(
      {
        dailyReminderEnabled: true,
        dailyReminderTime: '20:00',
        weeklyBackupEnabled: false,
      },
      deps,
    );

    expect(res).toEqual({
      status: 'error',
      scheduledCount: 0,
      error: 'Bridge error',
    });
  });
});

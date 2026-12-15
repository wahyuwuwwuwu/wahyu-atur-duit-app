import { Weekday, type LocalNotificationSchema } from '@capacitor/local-notifications';
import { describe, expect, it, vi } from 'vitest';
import {
  APP_NOTIFICATION_IDS,
  buildScheduledNotifications,
  DAILY_ALL_NOTIFICATION_ID,
  DAILY_REMINDER_BODY,
  NOTIFICATION_TITLE,
  parseTimeHHMM,
  syncLocalNotifications,
  WEEKLY_BACKUP_BODY,
  WEEKLY_BACKUP_NOTIFICATION_ID,
  type LocalNotificationDeps,
} from './notifications';

function createMockDeps(
  overrides: {
    isNative?: () => boolean;
    requestPermissions?: ReturnType<typeof vi.fn<LocalNotificationDeps['requestPermissions']>>;
    cancel?: ReturnType<typeof vi.fn<LocalNotificationDeps['cancel']>>;
    schedule?: ReturnType<typeof vi.fn<LocalNotificationDeps['schedule']>>;
  } = {},
) {
  return {
    isNative: overrides.isNative ?? (() => true),
    requestPermissions:
      overrides.requestPermissions ?? vi.fn<LocalNotificationDeps['requestPermissions']>(async () => ({ display: 'granted' })),
    cancel: overrides.cancel ?? vi.fn<LocalNotificationDeps['cancel']>(async () => {}),
    schedule:
      overrides.schedule ?? vi.fn<LocalNotificationDeps['schedule']>(async (_items: LocalNotificationSchema[]) => {}),
  };
}

describe('parseTimeHHMM & buildScheduledNotifications', () => {
  it('parses valid HH:mm strings and falls back safely to 20:00', () => {
    expect(parseTimeHHMM('07:05')).toEqual({ hour: 7, minute: 5 });
    expect(parseTimeHHMM('23:59')).toEqual({ hour: 23, minute: 59 });
    expect(parseTimeHHMM('invalid')).toEqual({ hour: 20, minute: 0 });
  });

  it('returns no notifications when both reminders are disabled or omitted', () => {
    expect(buildScheduledNotifications(undefined)).toEqual([]);
    expect(
      buildScheduledNotifications({
        dailyReminderEnabled: false,
        dailyReminderTime: '20:00',
        skipTuesday: true,
        weeklyBackupEnabled: false,
      }),
    ).toEqual([]);
  });

  it('schedules 6 weekday notifications skipping Tuesday when skipTuesday is true', () => {
    const items = buildScheduledNotifications({
      dailyReminderEnabled: true,
      dailyReminderTime: '19:45',
      skipTuesday: true,
      weeklyBackupEnabled: false,
    });

    expect(items).toHaveLength(6);
    const weekdays = items.map((n) => n.schedule?.on?.weekday);
    expect(weekdays).toEqual([
      Weekday.Monday,
      Weekday.Wednesday,
      Weekday.Thursday,
      Weekday.Friday,
      Weekday.Saturday,
      Weekday.Sunday,
    ]);
    expect(weekdays).not.toContain(Weekday.Tuesday);

    for (const item of items) {
      expect(APP_NOTIFICATION_IDS).toContain(item.id);
      expect(item.title).toBe(NOTIFICATION_TITLE);
      expect(item.body).toBe(DAILY_REMINDER_BODY);
      expect(item.body).not.toMatch(/Rp|\d/i);
      expect(item.isExactNotification).toBe(false);
      expect(item.schedule?.repeats).toBe(true);
      expect(item.schedule?.on?.hour).toBe(19);
      expect(item.schedule?.on?.minute).toBe(45);
    }
  });

  it('schedules a single repeating daily notification when skipTuesday is false', () => {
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

  it('schedules weekly backup reminder every Sunday at 20:30 with privacy-safe text', () => {
    const items = buildScheduledNotifications({
      dailyReminderEnabled: true,
      dailyReminderTime: '20:00',
      skipTuesday: true,
      weeklyBackupEnabled: true,
    });

    expect(items).toHaveLength(7);
    const backup = items.find((n) => n.id === WEEKLY_BACKUP_NOTIFICATION_ID);
    expect(backup).toBeDefined();
    expect(backup?.title).toBe(NOTIFICATION_TITLE);
    expect(backup?.body).toBe(WEEKLY_BACKUP_BODY);
    expect(backup?.body).not.toMatch(/Rp|\d/i);
    expect(backup?.schedule?.on).toEqual({
      weekday: Weekday.Sunday,
      hour: 20,
      minute: 30,
    });
    expect(backup?.schedule?.repeats).toBe(true);
  });
});

describe('syncLocalNotifications', () => {
  it('is a safe no-op on web/browser without calling native APIs', async () => {
    const deps = createMockDeps({ isNative: () => false });
    const res = await syncLocalNotifications(
      {
        dailyReminderEnabled: true,
        dailyReminderTime: '20:00',
        skipTuesday: true,
        weeklyBackupEnabled: true,
      },
      deps,
    );

    expect(res).toEqual({ status: 'web-noop', scheduledCount: 0 });
    expect(deps.requestPermissions).not.toHaveBeenCalled();
    expect(deps.cancel).not.toHaveBeenCalled();
    expect(deps.schedule).not.toHaveBeenCalled();
  });

  it('cancels existing app IDs without requesting permission when all reminders are disabled', async () => {
    const deps = createMockDeps();
    const res = await syncLocalNotifications(
      {
        dailyReminderEnabled: false,
        dailyReminderTime: '20:00',
        skipTuesday: true,
        weeklyBackupEnabled: false,
      },
      deps,
    );

    expect(res).toEqual({ status: 'disabled', scheduledCount: 0 });
    expect(deps.requestPermissions).not.toHaveBeenCalled();
    expect(deps.cancel).toHaveBeenCalledWith(APP_NOTIFICATION_IDS);
    expect(deps.schedule).not.toHaveBeenCalled();
  });

  it('requests permission, cancels old schedules, and schedules new notifications on native Android', async () => {
    const deps = createMockDeps();
    const res = await syncLocalNotifications(
      {
        dailyReminderEnabled: true,
        dailyReminderTime: '20:00',
        skipTuesday: true,
        weeklyBackupEnabled: true,
      },
      deps,
    );

    expect(res).toEqual({ status: 'scheduled', scheduledCount: 7 });
    expect(deps.requestPermissions).toHaveBeenCalledTimes(1);
    expect(deps.cancel).toHaveBeenCalledWith(APP_NOTIFICATION_IDS);
    expect(deps.schedule).toHaveBeenCalledTimes(1);
    expect(deps.schedule.mock.calls[0][0]).toHaveLength(7);
  });

  it('cancels old schedules and skips scheduling when notification permission is denied', async () => {
    const deps = createMockDeps({
      requestPermissions: vi.fn(async () => ({ display: 'denied' as const })),
    });
    const res = await syncLocalNotifications(
      {
        dailyReminderEnabled: true,
        dailyReminderTime: '20:00',
        skipTuesday: true,
        weeklyBackupEnabled: false,
      },
      deps,
    );

    expect(res).toEqual({ status: 'denied', scheduledCount: 0 });
    expect(deps.cancel).toHaveBeenCalledWith(APP_NOTIFICATION_IDS);
    expect(deps.schedule).not.toHaveBeenCalled();
  });

  it('returns error status cleanly if native scheduling throws', async () => {
    const deps = createMockDeps({
      schedule: vi.fn(async () => {
        throw new Error('Bridge error');
      }),
    });
    const res = await syncLocalNotifications(
      {
        dailyReminderEnabled: true,
        dailyReminderTime: '20:00',
        skipTuesday: false,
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

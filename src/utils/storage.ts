import {
  cloneDefaultCategories,
  LEGACY_UNEXPECTED_TO_CATEGORY_ID,
} from '../data/seedCategories';
import { cloneSeedTargets } from '../data/seedTargets';
import {
  CATEGORY_COLOR_PRESETS,
  CATEGORY_ICON_KEYS,
  CATEGORY_TYPES,
  DAY_STATUSES,
  LEGACY_SCHEMA_VERSION,
  NOTIFICATION_SOUND_MODES,
  SCHEMA_VERSION,
  TARGET_LAYOUTS,
  THEMES,
  TRANSACTION_TYPES,
  UNEXPECTED_CATEGORIES,
  type AppData,
  type AppDataV1,
  type AppSettings,
  type Category,
  type CategoryColorPreset,
  type CategoryIconKey,
  type CategoryType,
  type DailyLog,
  type DailyTargetPhase,
  type DayStatus,
  type FinancialTarget,
  type HiatusRange,
  type NotificationSettings,
  type NotificationSoundMode,
  type ResolvedNotificationSettings,
  type TargetLayout,
  type ThemeMode,
  type Transaction,
  type TransactionType,
  type UnexpectedCategory,
  type UnexpectedExpense,
  type ValidationResult,
  type Wallet,
} from '../types';
import { calculateDailyLogSummary } from './finance';
import { isValidTargetImageDataUrl, MAX_IMAGE_DATA_URL_LENGTH } from './image';

export const STORAGE_KEY = 'wahyu-atur-duit:v1';
export const CORRUPTED_BACKUP_KEY = 'wahyu-atur-duit:v1:corrupted-backup';

export const ALL_WEEKDAYS: readonly number[] = [1, 2, 3, 4, 5, 6, 7];
export const DEFAULT_DAILY_REMINDER_DAYS: readonly number[] = [1, 2, 4, 5, 6, 7];

export const DEFAULT_NOTIFICATION_SETTINGS: ResolvedNotificationSettings = {
  dailyReminderEnabled: false,
  dailyReminderTime: '20:00',
  dailyReminderDays: [...DEFAULT_DAILY_REMINDER_DAYS],
  skipTuesday: true,
  dailyReminderTitle: 'Wahyu Finansial',
  dailyReminderBody: 'Waktunya catat pemasukan & pengeluaran hari ini.',
  weeklyBackupEnabled: false,
  weeklyBackupDay: 1,
  weeklyBackupTime: '20:30',
  weeklyBackupTitle: 'Backup Wahyu Finansial',
  weeklyBackupBody: 'Saatnya Export JSON agar data keuangan tetap aman.',
  soundMode: 'default',
};

function isWeekdayNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 7;
}

function normalizeReminderDays(days: readonly number[]): number[] {
  const unique = new Set<number>();
  for (const day of days) {
    if (isWeekdayNumber(day)) unique.add(day);
  }
  return Array.from(unique).sort((a, b) => a - b);
}

export function resolveNotificationSettings(
  notifications?: NotificationSettings,
): ResolvedNotificationSettings {
  const dailyReminderDays =
    notifications?.dailyReminderDays !== undefined
      ? normalizeReminderDays(notifications.dailyReminderDays)
      : notifications?.skipTuesday === false
        ? [...ALL_WEEKDAYS]
        : [...DEFAULT_DAILY_REMINDER_DAYS];

  const dailyReminderTitle = notifications?.dailyReminderTitle?.trim()
    ? notifications.dailyReminderTitle.trim()
    : DEFAULT_NOTIFICATION_SETTINGS.dailyReminderTitle;
  const dailyReminderBody = notifications?.dailyReminderBody?.trim()
    ? notifications.dailyReminderBody.trim()
    : DEFAULT_NOTIFICATION_SETTINGS.dailyReminderBody;
  const weeklyBackupTitle = notifications?.weeklyBackupTitle?.trim()
    ? notifications.weeklyBackupTitle.trim()
    : DEFAULT_NOTIFICATION_SETTINGS.weeklyBackupTitle;
  const weeklyBackupBody = notifications?.weeklyBackupBody?.trim()
    ? notifications.weeklyBackupBody.trim()
    : DEFAULT_NOTIFICATION_SETTINGS.weeklyBackupBody;

  return {
    dailyReminderEnabled:
      notifications?.dailyReminderEnabled ?? DEFAULT_NOTIFICATION_SETTINGS.dailyReminderEnabled,
    dailyReminderTime:
      notifications?.dailyReminderTime && isValidTimeHHMM(notifications.dailyReminderTime)
        ? notifications.dailyReminderTime
        : DEFAULT_NOTIFICATION_SETTINGS.dailyReminderTime,
    dailyReminderDays,
    skipTuesday: !dailyReminderDays.includes(3),
    dailyReminderTitle,
    dailyReminderBody,
    weeklyBackupEnabled:
      notifications?.weeklyBackupEnabled ?? DEFAULT_NOTIFICATION_SETTINGS.weeklyBackupEnabled,
    weeklyBackupDay: isWeekdayNumber(notifications?.weeklyBackupDay)
      ? notifications.weeklyBackupDay
      : DEFAULT_NOTIFICATION_SETTINGS.weeklyBackupDay,
    weeklyBackupTime:
      notifications?.weeklyBackupTime && isValidTimeHHMM(notifications.weeklyBackupTime)
        ? notifications.weeklyBackupTime
        : DEFAULT_NOTIFICATION_SETTINGS.weeklyBackupTime,
    weeklyBackupTitle,
    weeklyBackupBody,
    soundMode:
      notifications?.soundMode && NOTIFICATION_SOUND_MODE_SET.has(notifications.soundMode)
        ? notifications.soundMode
        : DEFAULT_NOTIFICATION_SETTINGS.soundMode,
  };
}

export const DEFAULT_DAILY_TARGET_PHASES: readonly DailyTargetPhase[] = [
  {
    id: 'phase-1',
    label: 'Fase 1 (Ngebut)',
    startDate: '2026-12-20',
    endDate: '2026-12-25',
    dailyTarget: 200000,
  },
  {
    id: 'phase-2',
    label: 'Fase 2 (Transisi)',
    startDate: '2026-12-26',
    endDate: '2026-12-31',
    dailyTarget: 150000,
  },
  {
    id: 'phase-3',
    label: 'Fase 3 (Standar)',
    startDate: '2027-01-01',
    endDate: '2027-02-06',
    dailyTarget: 120000,
  },
];

export const DEFAULT_WEEKLY_OFF_DAYS: readonly number[] = [5];

export const DEFAULT_HIATUS_RANGES: readonly HiatusRange[] = [
  {
    id: 'hiatus-growclie',
    label: 'Hiatus Narik (Fokus GrowClie)',
    startDate: '2027-02-07',
    endDate: '2027-03-14',
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  dailyTarget: 120000,
  targetActiveDays: 42,
  theme: 'light',
  targetLayout: '2-col',
  merintisStartDate: '2026-12-20',
  merintisTotalDays: 42,
};

export const DEFAULT_WALLETS: readonly Wallet[] = [
  { id: 'jago', name: 'Bank Jago', group: 'Brankas Target', balance: 0, note: '', updatedAt: '' },
  {
    id: 'seabank',
    name: 'SeaBank',
    group: 'Operasional & Transit',
    balance: 0,
    note: '',
    updatedAt: '',
  },
  {
    id: 'shopeepay',
    name: 'ShopeePay',
    group: 'Operasional & Transit',
    balance: 0,
    note: '',
    updatedAt: '',
  },
  { id: 'cash', name: 'Cash', group: 'Tunai Harian', balance: 0, note: '', updatedAt: '' },
  {
    id: 'other',
    name: 'Lainnya (DANA / GoPay)',
    group: 'Cadangan Lain',
    balance: 0,
    note: '',
    updatedAt: '',
  },
];

const DAY_STATUS_SET = new Set<string>(DAY_STATUSES);
const UNEXPECTED_CATEGORY_SET = new Set<string>(UNEXPECTED_CATEGORIES);
const THEME_SET = new Set<string>(THEMES);
const TARGET_LAYOUT_SET = new Set<string>(TARGET_LAYOUTS);
const TRANSACTION_TYPE_SET = new Set<string>(TRANSACTION_TYPES);
const CATEGORY_TYPE_SET = new Set<string>(CATEGORY_TYPES);
const CATEGORY_ICON_SET = new Set<string>(CATEGORY_ICON_KEYS);
const CATEGORY_COLOR_SET = new Set<string>(CATEGORY_COLOR_PRESETS);
const NOTIFICATION_SOUND_MODE_SET = new Set<string>(NOTIFICATION_SOUND_MODES);

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_HHMM_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatLocalIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function formatLocalIsoTimestamp(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  const hours = pad2(date.getHours());
  const minutes = pad2(date.getMinutes());
  const seconds = pad2(date.getSeconds());

  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absOffset = Math.abs(offsetMinutes);
  const offsetHours = pad2(Math.floor(absOffset / 60));
  const offsetMins = pad2(absOffset % 60);

  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}${sign}${offsetHours}:${offsetMins}`;
}

export function getBackupFilename(date: Date = new Date()): string {
  return `wahyu-finansial-${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}.json`;
}

export function createDefaultAppData(now: Date = new Date()): AppData {
  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: formatLocalIsoTimestamp(now),
    settings: {
      ...DEFAULT_SETTINGS,
      merintisStartDate: DEFAULT_SETTINGS.merintisStartDate || formatLocalIsoDate(now),
      dailyTargetPhases: DEFAULT_DAILY_TARGET_PHASES.map((phase) => ({ ...phase })),
      weeklyOffDays: [...DEFAULT_WEEKLY_OFF_DAYS],
      hiatusRanges: DEFAULT_HIATUS_RANGES.map((range) => ({ ...range })),
    },
    wallets: DEFAULT_WALLETS.map((wallet) => ({ ...wallet })),
    targets: cloneSeedTargets(),
    categories: cloneDefaultCategories(),
    transactions: [],
    dailyLogs: [],
    unexpectedExpenses: [],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  return (
    parsed.getUTCFullYear() === y &&
    parsed.getUTCMonth() === m - 1 &&
    parsed.getUTCDate() === d
  );
}

function isValidTimeHHMM(value: unknown): value is string {
  return typeof value === 'string' && TIME_HHMM_RE.test(value);
}

function fail(error: string): ValidationResult<never> {
  return { ok: false, error };
}

function validateWallets(raw: unknown): ValidationResult<Wallet[]> {
  if (!Array.isArray(raw)) {
    return fail('Field wallets harus berupa array.');
  }
  if (raw.length === 0) {
    return fail('Minimal harus ada 1 dompet.');
  }
  const walletIds = new Set<string>();
  const walletNames = new Set<string>();
  const wallets: Wallet[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!isRecord(item)) return fail(`wallets[${i}] harus berupa objek.`);
    if (!isNonEmptyString(item.id)) return fail(`wallets[${i}].id tidak boleh kosong.`);
    const cleanId = item.id.trim();
    if (walletIds.has(cleanId)) return fail(`wallets[${i}].id duplikat: "${cleanId}".`);
    if (!isNonEmptyString(item.name)) return fail(`wallets[${i}].name tidak boleh kosong.`);
    const normName = item.name.trim().toLowerCase();
    if (walletNames.has(normName)) {
      return fail(`wallets[${i}].name duplikat: "${item.name.trim()}".`);
    }
    if (!isNonEmptyString(item.group)) return fail(`wallets[${i}].group tidak boleh kosong.`);
    if (!isNonNegativeInt(item.balance)) {
      return fail(`wallets[${i}].balance harus bilangan bulat >= 0.`);
    }
    if (typeof item.note !== 'string') return fail(`wallets[${i}].note harus string.`);
    if (typeof item.updatedAt !== 'string') return fail(`wallets[${i}].updatedAt harus string.`);
    walletIds.add(cleanId);
    walletNames.add(normName);
    wallets.push({
      id: cleanId,
      name: item.name.trim(),
      group: item.group.trim(),
      balance: item.balance,
      note: item.note,
      updatedAt: item.updatedAt,
    });
  }
  return { ok: true, data: wallets };
}

function validateTargets(raw: unknown): ValidationResult<FinancialTarget[]> {
  if (!Array.isArray(raw)) {
    return fail('Field targets harus berupa array.');
  }
  const targetIds = new Set<string>();
  const targets: FinancialTarget[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!isRecord(item)) return fail(`targets[${i}] harus berupa objek.`);
    if (!isNonEmptyString(item.id)) return fail(`targets[${i}].id tidak boleh kosong.`);
    if (targetIds.has(item.id)) return fail(`targets[${i}].id duplikat: "${item.id}".`);
    if (!isNonNegativeInt(item.order)) {
      return fail(`targets[${i}].order harus bilangan bulat >= 0.`);
    }
    if (!isNonEmptyString(item.name)) return fail(`targets[${i}].name tidak boleh kosong.`);
    if (typeof item.deadline !== 'string') return fail(`targets[${i}].deadline harus string.`);
    if (!isNonNegativeInt(item.amount)) {
      return fail(`targets[${i}].amount harus bilangan bulat >= 0.`);
    }
    if (typeof item.executed !== 'boolean') return fail(`targets[${i}].executed harus boolean.`);
    if (item.executedAt !== null && typeof item.executedAt !== 'string') {
      return fail(`targets[${i}].executedAt harus string atau null.`);
    }
    if (item.imageDataUrl !== undefined) {
      if (typeof item.imageDataUrl !== 'string' || !isValidTargetImageDataUrl(item.imageDataUrl)) {
        return fail(
          `targets[${i}].imageDataUrl harus data URL gambar (jpeg/png/webp base64) maksimal ${Math.round(MAX_IMAGE_DATA_URL_LENGTH / 1000)}KB.`,
        );
      }
    }
    if (item.note !== undefined && typeof item.note !== 'string') {
      return fail(`targets[${i}].note harus string.`);
    }
    if (item.paidFromVault !== undefined && typeof item.paidFromVault !== 'boolean') {
      return fail(`targets[${i}].paidFromVault harus boolean.`);
    }
    if (item.actualPaidAmount !== undefined && !isNonNegativeInt(item.actualPaidAmount)) {
      return fail(`targets[${i}].actualPaidAmount harus bilangan bulat >= 0.`);
    }
    if (item.onHold !== undefined && typeof item.onHold !== 'boolean') {
      return fail(`targets[${i}].onHold harus boolean.`);
    }
    targetIds.add(item.id);
    const target: FinancialTarget = {
      id: item.id,
      order: item.order,
      name: item.name,
      deadline: item.deadline,
      amount: item.amount,
      executed: item.executed,
      executedAt: item.executedAt,
    };
    if (item.imageDataUrl !== undefined) {
      target.imageDataUrl = item.imageDataUrl;
    }
    if (item.note !== undefined) {
      target.note = item.note;
    }
    if (item.paidFromVault !== undefined) {
      target.paidFromVault = item.paidFromVault;
    }
    if (item.actualPaidAmount !== undefined) {
      target.actualPaidAmount = item.actualPaidAmount;
    }
    if (item.onHold !== undefined) {
      target.onHold = item.onHold;
    }
    targets.push(target);
  }
  return { ok: true, data: targets };
}

function validateDailyLogs(raw: unknown): ValidationResult<DailyLog[]> {
  if (!Array.isArray(raw)) {
    return fail('Field dailyLogs harus berupa array.');
  }
  const logIds = new Set<string>();
  const logDates = new Set<string>();
  const dailyLogs: DailyLog[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!isRecord(item)) return fail(`dailyLogs[${i}] harus berupa objek.`);
    if (!isNonEmptyString(item.id)) return fail(`dailyLogs[${i}].id tidak boleh kosong.`);
    if (logIds.has(item.id)) return fail(`dailyLogs[${i}].id duplikat: "${item.id}".`);
    if (!isValidIsoDate(item.date)) {
      return fail(`dailyLogs[${i}].date harus tanggal valid YYYY-MM-DD.`);
    }
    if (logDates.has(item.date)) {
      return fail(`dailyLogs[${i}].date duplikat: "${item.date}".`);
    }
    if (typeof item.dayStatus !== 'string' || !DAY_STATUS_SET.has(item.dayStatus)) {
      return fail(`dailyLogs[${i}].dayStatus tidak valid.`);
    }
    if (!isNonNegativeInt(item.shopeeIncome)) {
      return fail(`dailyLogs[${i}].shopeeIncome harus bilangan bulat >= 0.`);
    }
    if (!isNonNegativeInt(item.extraIncome)) {
      return fail(`dailyLogs[${i}].extraIncome harus bilangan bulat >= 0.`);
    }
    if (!isNonNegativeInt(item.expenseOperational)) {
      return fail(`dailyLogs[${i}].expenseOperational harus bilangan bulat >= 0.`);
    }
    if (!isNonNegativeInt(item.expenseFood)) {
      return fail(`dailyLogs[${i}].expenseFood harus bilangan bulat >= 0.`);
    }
    if (typeof item.note !== 'string') return fail(`dailyLogs[${i}].note harus string.`);
    logIds.add(item.id);
    logDates.add(item.date);
    dailyLogs.push({
      id: item.id,
      date: item.date,
      dayStatus: item.dayStatus as DayStatus,
      shopeeIncome: item.shopeeIncome,
      extraIncome: item.extraIncome,
      expenseOperational: item.expenseOperational,
      expenseFood: item.expenseFood,
      note: item.note,
    });
  }
  return { ok: true, data: dailyLogs };
}

function validateUnexpectedExpenses(raw: unknown): ValidationResult<UnexpectedExpense[]> {
  if (!Array.isArray(raw)) {
    return fail('Field unexpectedExpenses harus berupa array.');
  }
  const expenseIds = new Set<string>();
  const unexpectedExpenses: UnexpectedExpense[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!isRecord(item)) return fail(`unexpectedExpenses[${i}] harus berupa objek.`);
    if (!isNonEmptyString(item.id)) {
      return fail(`unexpectedExpenses[${i}].id tidak boleh kosong.`);
    }
    if (expenseIds.has(item.id)) {
      return fail(`unexpectedExpenses[${i}].id duplikat: "${item.id}".`);
    }
    if (!isValidIsoDate(item.date)) {
      return fail(`unexpectedExpenses[${i}].date harus tanggal valid YYYY-MM-DD.`);
    }
    if (typeof item.category !== 'string' || !UNEXPECTED_CATEGORY_SET.has(item.category)) {
      return fail(`unexpectedExpenses[${i}].category tidak valid.`);
    }
    if (!isNonNegativeInt(item.amount)) {
      return fail(`unexpectedExpenses[${i}].amount harus bilangan bulat >= 0.`);
    }
    if (typeof item.note !== 'string') return fail(`unexpectedExpenses[${i}].note harus string.`);
    expenseIds.add(item.id);
    unexpectedExpenses.push({
      id: item.id,
      date: item.date,
      category: item.category as UnexpectedCategory,
      amount: item.amount,
      note: item.note,
    });
  }
  return { ok: true, data: unexpectedExpenses };
}

function validateCategories(raw: unknown): ValidationResult<Category[]> {
  if (!Array.isArray(raw)) {
    return fail('Field categories harus berupa array.');
  }
  const catIds = new Set<string>();
  const categories: Category[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!isRecord(item)) return fail(`categories[${i}] harus berupa objek.`);
    if (!isNonEmptyString(item.id)) return fail(`categories[${i}].id tidak boleh kosong.`);
    if (catIds.has(item.id)) return fail(`categories[${i}].id duplikat: "${item.id}".`);
    if (!isNonEmptyString(item.name)) return fail(`categories[${i}].name tidak boleh kosong.`);
    if (typeof item.type !== 'string' || !CATEGORY_TYPE_SET.has(item.type)) {
      return fail(`categories[${i}].type harus "income" atau "expense".`);
    }
    if (typeof item.icon !== 'string' || !CATEGORY_ICON_SET.has(item.icon)) {
      return fail(`categories[${i}].icon tidak valid.`);
    }
    if (typeof item.color !== 'string' || !CATEGORY_COLOR_SET.has(item.color)) {
      return fail(`categories[${i}].color tidak valid.`);
    }
    catIds.add(item.id);
    categories.push({
      id: item.id,
      name: item.name,
      type: item.type as CategoryType,
      icon: item.icon as CategoryIconKey,
      color: item.color as CategoryColorPreset,
    });
  }
  return { ok: true, data: categories };
}

function validateTransactions(raw: unknown): ValidationResult<Transaction[]> {
  if (!Array.isArray(raw)) {
    return fail('Field transactions harus berupa array.');
  }
  const txIds = new Set<string>();
  const transactions: Transaction[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!isRecord(item)) return fail(`transactions[${i}] harus berupa objek.`);
    if (!isNonEmptyString(item.id)) return fail(`transactions[${i}].id tidak boleh kosong.`);
    if (txIds.has(item.id)) return fail(`transactions[${i}].id duplikat: "${item.id}".`);
    if (typeof item.type !== 'string' || !TRANSACTION_TYPE_SET.has(item.type)) {
      return fail(`transactions[${i}].type harus "income", "expense", atau "transfer".`);
    }
    if (!isNonNegativeInt(item.amount)) {
      return fail(`transactions[${i}].amount harus bilangan bulat >= 0.`);
    }
    if (!isValidIsoDate(item.date)) {
      return fail(`transactions[${i}].date harus tanggal valid YYYY-MM-DD.`);
    }
    if (!isValidTimeHHMM(item.time)) {
      return fail(`transactions[${i}].time harus format HH:mm.`);
    }
    if (!isNonEmptyString(item.walletId)) {
      return fail(`transactions[${i}].walletId tidak boleh kosong.`);
    }
    if (typeof item.note !== 'string') return fail(`transactions[${i}].note harus string.`);

    const txType = item.type as TransactionType;
    if (txType === 'transfer') {
      if (typeof item.categoryId !== 'string') {
        return fail(`transactions[${i}].categoryId harus string.`);
      }
      if (!isNonEmptyString(item.toWalletId)) {
        return fail(`transactions[${i}].toWalletId wajib diisi untuk transfer.`);
      }
      if (item.toWalletId === item.walletId) {
        return fail(`transactions[${i}].toWalletId tidak boleh sama dengan walletId.`);
      }
    } else {
      if (!isNonEmptyString(item.categoryId)) {
        return fail(`transactions[${i}].categoryId tidak boleh kosong.`);
      }
      if (item.toWalletId !== undefined) {
        return fail(`transactions[${i}].toWalletId hanya boleh diisi untuk transfer.`);
      }
    }

    if (
      item.dayStatus !== undefined &&
      (typeof item.dayStatus !== 'string' || !DAY_STATUS_SET.has(item.dayStatus))
    ) {
      return fail(`transactions[${i}].dayStatus tidak valid.`);
    }
    if (item.affectsWallet !== undefined && typeof item.affectsWallet !== 'boolean') {
      return fail(`transactions[${i}].affectsWallet harus boolean.`);
    }
    if (item.targetId !== undefined && !isNonEmptyString(item.targetId)) {
      return fail(`transactions[${i}].targetId tidak boleh kosong.`);
    }

    txIds.add(item.id);
    const tx: Transaction = {
      id: item.id,
      type: txType,
      amount: item.amount,
      date: item.date,
      time: item.time,
      categoryId: item.categoryId,
      walletId: item.walletId,
      note: item.note,
    };
    if (txType === 'transfer') {
      tx.toWalletId = item.toWalletId as string;
    }
    if (item.dayStatus !== undefined) {
      tx.dayStatus = item.dayStatus as DayStatus;
    }
    if (item.affectsWallet !== undefined) {
      tx.affectsWallet = item.affectsWallet;
    }
    if (item.targetId !== undefined) {
      tx.targetId = item.targetId.trim();
    }
    transactions.push(tx);
  }
  return { ok: true, data: transactions };
}

function resolveDefaultWalletIds(wallets: readonly Wallet[]): {
  shopeeWalletId: string;
  cashWalletId: string;
} {
  const fallback = wallets[0]?.id ?? 'cash';
  const shopeeWalletId = wallets.find((w) => w.id === 'shopeepay')?.id ?? fallback;
  const cashWalletId = wallets.find((w) => w.id === 'cash')?.id ?? fallback;
  return { shopeeWalletId, cashWalletId };
}

export function convertLegacyDayToTransactions(
  log: DailyLog | null,
  expensesForDate: readonly UnexpectedExpense[],
  wallets: readonly Wallet[],
): Transaction[] {
  const { shopeeWalletId, cashWalletId } = resolveDefaultWalletIds(wallets);
  const result: Transaction[] = [];

  if (log) {
    if (log.shopeeIncome > 0) {
      result.push({
        id: `tx-log-${log.id}-shopee`,
        type: 'income',
        amount: log.shopeeIncome,
        date: log.date,
        time: '18:00',
        categoryId: 'cat-shopee',
        walletId: shopeeWalletId,
        note: log.note,
        dayStatus: log.dayStatus,
      });
    }
    if (log.extraIncome > 0) {
      result.push({
        id: `tx-log-${log.id}-extra`,
        type: 'income',
        amount: log.extraIncome,
        date: log.date,
        time: '18:00',
        categoryId: 'cat-extra',
        walletId: cashWalletId,
        note: log.note,
        dayStatus: log.dayStatus,
      });
    }
    if (log.expenseOperational > 0) {
      result.push({
        id: `tx-log-${log.id}-ops`,
        type: 'expense',
        amount: log.expenseOperational,
        date: log.date,
        time: '18:00',
        categoryId: 'cat-operational',
        walletId: cashWalletId,
        note: log.note,
      });
    }
    if (log.expenseFood > 0) {
      result.push({
        id: `tx-log-${log.id}-food`,
        type: 'expense',
        amount: log.expenseFood,
        date: log.date,
        time: '18:00',
        categoryId: 'cat-food',
        walletId: cashWalletId,
        note: log.note,
      });
    }
  }

  for (const exp of expensesForDate) {
    if (exp.amount > 0) {
      result.push({
        id: `tx-exp-${exp.id}`,
        type: 'expense',
        amount: exp.amount,
        date: exp.date,
        time: '18:00',
        categoryId: LEGACY_UNEXPECTED_TO_CATEGORY_ID[exp.category] ?? 'cat-other',
        walletId: cashWalletId,
        note: exp.note,
      });
    }
  }

  return result;
}

export function migrateV1ToV2(v1: AppDataV1): AppData {
  // IMPORTANT: Preserve real wallet balances from v1 verbatim (including 'other') — NEVER re-apply migrated transactions.
  const wallets = v1.wallets.map((wallet) => ({ ...wallet }));
  const existingIds = new Set(wallets.map((w) => w.id));
  const existingNames = new Set(wallets.map((w) => w.name.trim().toLowerCase()));
  // Append new default wallets (e.g. GoPay & DANA) with balance 0 if not already present
  for (const def of DEFAULT_WALLETS) {
    const norm = def.name.trim().toLowerCase();
    if (!existingIds.has(def.id) && !existingNames.has(norm)) {
      wallets.push({ ...def });
      existingIds.add(def.id);
      existingNames.add(norm);
    }
  }
  const targets = v1.targets.map((target) => ({ ...target }));

  const expByDate = new Map<string, UnexpectedExpense[]>();
  for (const exp of v1.unexpectedExpenses) {
    const list = expByDate.get(exp.date);
    if (list) list.push(exp);
    else expByDate.set(exp.date, [exp]);
  }

  const transactions: Transaction[] = [];
  const handledDates = new Set<string>();
  const allDates: string[] = [];

  for (const log of v1.dailyLogs) {
    handledDates.add(log.date);
    allDates.push(log.date);
    const dayExps = expByDate.get(log.date) ?? [];
    transactions.push(...convertLegacyDayToTransactions(log, dayExps, wallets));
  }

  for (const [date, dayExps] of expByDate.entries()) {
    if (handledDates.has(date)) continue;
    allDates.push(date);
    transactions.push(...convertLegacyDayToTransactions(null, dayExps, wallets));
  }

  allDates.sort((a, b) => a.localeCompare(b));
  const exportedDateCandidate = v1.exportedAt.slice(0, 10);
  const merintisStartDate =
    allDates[0] ?? (isValidIsoDate(exportedDateCandidate) ? exportedDateCandidate : '');

  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: v1.exportedAt,
    settings: {
      dailyTarget: v1.settings.dailyTarget,
      targetActiveDays: v1.settings.targetActiveDays,
      theme: v1.settings.theme,
      targetLayout: '1-col',
      merintisStartDate,
      merintisTotalDays:
        v1.settings.targetActiveDays > 0
          ? v1.settings.targetActiveDays
          : DEFAULT_SETTINGS.merintisTotalDays,
    },
    wallets,
    targets,
    categories: cloneDefaultCategories(),
    transactions,
    dailyLogs: v1.dailyLogs.map((l) => ({ ...l })),
    unexpectedExpenses: v1.unexpectedExpenses.map((e) => ({ ...e })),
  };
}

function validateV1AppData(raw: Record<string, unknown>): ValidationResult<AppDataV1> {
  if (typeof raw.exportedAt !== 'string') {
    return fail('Field exportedAt harus berupa string.');
  }

  if (!isRecord(raw.settings)) {
    return fail('Field settings harus berupa objek.');
  }
  const { dailyTarget, targetActiveDays, theme } = raw.settings;
  if (!isNonNegativeInt(dailyTarget)) {
    return fail('settings.dailyTarget harus bilangan bulat >= 0.');
  }
  if (!isNonNegativeInt(targetActiveDays)) {
    return fail('settings.targetActiveDays harus bilangan bulat >= 0.');
  }
  if (typeof theme !== 'string' || !THEME_SET.has(theme)) {
    return fail('settings.theme harus "light" atau "dark".');
  }

  const walletsRes = validateWallets(raw.wallets);
  if (!walletsRes.ok) return walletsRes;

  const targetsRes = validateTargets(raw.targets);
  if (!targetsRes.ok) return targetsRes;

  const logsRes = validateDailyLogs(raw.dailyLogs);
  if (!logsRes.ok) return logsRes;

  const expRes = validateUnexpectedExpenses(raw.unexpectedExpenses);
  if (!expRes.ok) return expRes;

  return {
    ok: true,
    data: {
      schemaVersion: LEGACY_SCHEMA_VERSION,
      exportedAt: raw.exportedAt,
      settings: {
        dailyTarget,
        targetActiveDays,
        theme: theme as ThemeMode,
      },
      wallets: walletsRes.data,
      targets: targetsRes.data,
      dailyLogs: logsRes.data,
      unexpectedExpenses: expRes.data,
    },
  };
}

function validateNotificationSettings(raw: unknown): ValidationResult<NotificationSettings> {
  if (!isRecord(raw)) {
    return fail('settings.notifications harus berupa objek.');
  }
  if (typeof raw.dailyReminderEnabled !== 'boolean') {
    return fail('settings.notifications.dailyReminderEnabled harus boolean.');
  }
  if (!isValidTimeHHMM(raw.dailyReminderTime)) {
    return fail('settings.notifications.dailyReminderTime harus format HH:mm.');
  }
  if (raw.skipTuesday !== undefined && typeof raw.skipTuesday !== 'boolean') {
    return fail('settings.notifications.skipTuesday harus boolean.');
  }
  if (typeof raw.weeklyBackupEnabled !== 'boolean') {
    return fail('settings.notifications.weeklyBackupEnabled harus boolean.');
  }

  let dailyReminderDays: number[] | undefined;
  if (raw.dailyReminderDays !== undefined) {
    if (!Array.isArray(raw.dailyReminderDays)) {
      return fail('settings.notifications.dailyReminderDays harus berupa array hari (1-7).');
    }
    const seen = new Set<number>();
    const validatedDays: number[] = [];
    for (let i = 0; i < raw.dailyReminderDays.length; i += 1) {
      const d = raw.dailyReminderDays[i];
      if (!isWeekdayNumber(d)) {
        return fail(`settings.notifications.dailyReminderDays[${i}] harus bilangan bulat 1-7.`);
      }
      if (!seen.has(d)) {
        seen.add(d);
        validatedDays.push(d);
      }
    }
    dailyReminderDays = validatedDays;
  }

  if (raw.dailyReminderTitle !== undefined && typeof raw.dailyReminderTitle !== 'string') {
    return fail('settings.notifications.dailyReminderTitle harus string.');
  }
  if (raw.dailyReminderBody !== undefined && typeof raw.dailyReminderBody !== 'string') {
    return fail('settings.notifications.dailyReminderBody harus string.');
  }
  if (raw.weeklyBackupDay !== undefined && !isWeekdayNumber(raw.weeklyBackupDay)) {
    return fail('settings.notifications.weeklyBackupDay harus bilangan bulat 1-7.');
  }
  if (raw.weeklyBackupTime !== undefined && !isValidTimeHHMM(raw.weeklyBackupTime)) {
    return fail('settings.notifications.weeklyBackupTime harus format HH:mm.');
  }
  if (raw.weeklyBackupTitle !== undefined && typeof raw.weeklyBackupTitle !== 'string') {
    return fail('settings.notifications.weeklyBackupTitle harus string.');
  }
  if (raw.weeklyBackupBody !== undefined && typeof raw.weeklyBackupBody !== 'string') {
    return fail('settings.notifications.weeklyBackupBody harus string.');
  }
  if (
    raw.soundMode !== undefined &&
    (typeof raw.soundMode !== 'string' || !NOTIFICATION_SOUND_MODE_SET.has(raw.soundMode))
  ) {
    return fail('settings.notifications.soundMode harus "default" atau "silent".');
  }

  const data: NotificationSettings = {
    dailyReminderEnabled: raw.dailyReminderEnabled,
    dailyReminderTime: raw.dailyReminderTime,
    weeklyBackupEnabled: raw.weeklyBackupEnabled,
  };
  if (raw.skipTuesday !== undefined) data.skipTuesday = raw.skipTuesday;
  if (dailyReminderDays !== undefined) data.dailyReminderDays = dailyReminderDays;
  if (raw.dailyReminderTitle !== undefined) data.dailyReminderTitle = raw.dailyReminderTitle;
  if (raw.dailyReminderBody !== undefined) data.dailyReminderBody = raw.dailyReminderBody;
  if (raw.weeklyBackupDay !== undefined) data.weeklyBackupDay = raw.weeklyBackupDay;
  if (raw.weeklyBackupTime !== undefined) data.weeklyBackupTime = raw.weeklyBackupTime;
  if (raw.weeklyBackupTitle !== undefined) data.weeklyBackupTitle = raw.weeklyBackupTitle;
  if (raw.weeklyBackupBody !== undefined) data.weeklyBackupBody = raw.weeklyBackupBody;
  if (raw.soundMode !== undefined) data.soundMode = raw.soundMode as NotificationSoundMode;

  return { ok: true, data };
}

function validateDailyTargetPhases(raw: unknown): ValidationResult<DailyTargetPhase[]> {
  if (!Array.isArray(raw)) {
    return fail('settings.dailyTargetPhases harus berupa array.');
  }
  const seenIds = new Set<string>();
  const phases: DailyTargetPhase[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!isRecord(item)) return fail(`settings.dailyTargetPhases[${i}] harus berupa objek.`);
    if (!isNonEmptyString(item.id)) {
      return fail(`settings.dailyTargetPhases[${i}].id tidak boleh kosong.`);
    }
    const cleanId = item.id.trim();
    if (seenIds.has(cleanId)) {
      return fail(`settings.dailyTargetPhases[${i}].id duplikat: "${cleanId}".`);
    }
    if (!isNonEmptyString(item.label)) {
      return fail(`settings.dailyTargetPhases[${i}].label tidak boleh kosong.`);
    }
    if (!isValidIsoDate(item.startDate)) {
      return fail(`settings.dailyTargetPhases[${i}].startDate harus tanggal valid YYYY-MM-DD.`);
    }
    if (!isValidIsoDate(item.endDate)) {
      return fail(`settings.dailyTargetPhases[${i}].endDate harus tanggal valid YYYY-MM-DD.`);
    }
    if (item.endDate < item.startDate) {
      return fail(`settings.dailyTargetPhases[${i}].endDate tidak boleh sebelum startDate.`);
    }
    if (!isNonNegativeInt(item.dailyTarget)) {
      return fail(`settings.dailyTargetPhases[${i}].dailyTarget harus bilangan bulat >= 0.`);
    }
    seenIds.add(cleanId);
    phases.push({
      id: cleanId,
      label: item.label.trim(),
      startDate: item.startDate,
      endDate: item.endDate,
      dailyTarget: item.dailyTarget,
    });
  }
  return { ok: true, data: phases };
}

function validateWeeklyOffDays(raw: unknown): ValidationResult<number[]> {
  if (!Array.isArray(raw)) {
    return fail('settings.weeklyOffDays harus berupa array hari (1-7).');
  }
  const seen = new Set<number>();
  const days: number[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const d = raw[i];
    if (!isWeekdayNumber(d)) {
      return fail(`settings.weeklyOffDays[${i}] harus bilangan bulat 1-7.`);
    }
    if (!seen.has(d)) {
      seen.add(d);
      days.push(d);
    }
  }
  days.sort((a, b) => a - b);
  return { ok: true, data: days };
}

function validateHiatusRanges(raw: unknown): ValidationResult<HiatusRange[]> {
  if (!Array.isArray(raw)) {
    return fail('settings.hiatusRanges harus berupa array.');
  }
  const seenIds = new Set<string>();
  const ranges: HiatusRange[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!isRecord(item)) return fail(`settings.hiatusRanges[${i}] harus berupa objek.`);
    if (!isNonEmptyString(item.id)) {
      return fail(`settings.hiatusRanges[${i}].id tidak boleh kosong.`);
    }
    const cleanId = item.id.trim();
    if (seenIds.has(cleanId)) {
      return fail(`settings.hiatusRanges[${i}].id duplikat: "${cleanId}".`);
    }
    if (!isNonEmptyString(item.label)) {
      return fail(`settings.hiatusRanges[${i}].label tidak boleh kosong.`);
    }
    if (!isValidIsoDate(item.startDate)) {
      return fail(`settings.hiatusRanges[${i}].startDate harus tanggal valid YYYY-MM-DD.`);
    }
    if (!isValidIsoDate(item.endDate)) {
      return fail(`settings.hiatusRanges[${i}].endDate harus tanggal valid YYYY-MM-DD.`);
    }
    if (item.endDate < item.startDate) {
      return fail(`settings.hiatusRanges[${i}].endDate tidak boleh sebelum startDate.`);
    }
    seenIds.add(cleanId);
    ranges.push({
      id: cleanId,
      label: item.label.trim(),
      startDate: item.startDate,
      endDate: item.endDate,
    });
  }
  return { ok: true, data: ranges };
}

function validateV2AppData(raw: Record<string, unknown>): ValidationResult<AppData> {
  if (typeof raw.exportedAt !== 'string') {
    return fail('Field exportedAt harus berupa string.');
  }

  if (!isRecord(raw.settings)) {
    return fail('Field settings harus berupa objek.');
  }
  const {
    dailyTarget,
    targetActiveDays,
    theme,
    targetLayout,
    merintisStartDate,
    merintisTotalDays,
    dailyTargetPhases,
    weeklyOffDays,
    hiatusRanges,
    lastExportedAt,
    notifications,
  } = raw.settings;

  if (!isNonNegativeInt(dailyTarget)) {
    return fail('settings.dailyTarget harus bilangan bulat >= 0.');
  }
  if (!isNonNegativeInt(targetActiveDays)) {
    return fail('settings.targetActiveDays harus bilangan bulat >= 0.');
  }
  if (typeof theme !== 'string' || !THEME_SET.has(theme)) {
    return fail('settings.theme harus "light" atau "dark".');
  }
  if (typeof targetLayout !== 'string' || !TARGET_LAYOUT_SET.has(targetLayout)) {
    return fail('settings.targetLayout harus "1-col" atau "2-col".');
  }
  if (
    typeof merintisStartDate !== 'string' ||
    (merintisStartDate !== '' && !isValidIsoDate(merintisStartDate))
  ) {
    return fail('settings.merintisStartDate harus kosong atau tanggal valid YYYY-MM-DD.');
  }
  if (!isNonNegativeInt(merintisTotalDays)) {
    return fail('settings.merintisTotalDays harus bilangan bulat >= 0.');
  }

  let validatedPhases: DailyTargetPhase[] | undefined;
  if (dailyTargetPhases !== undefined) {
    const phasesRes = validateDailyTargetPhases(dailyTargetPhases);
    if (!phasesRes.ok) return phasesRes;
    validatedPhases = phasesRes.data;
  }

  let validatedWeeklyOffDays: number[] | undefined;
  if (weeklyOffDays !== undefined) {
    const offRes = validateWeeklyOffDays(weeklyOffDays);
    if (!offRes.ok) return offRes;
    validatedWeeklyOffDays = offRes.data;
  }

  let validatedHiatusRanges: HiatusRange[] | undefined;
  if (hiatusRanges !== undefined) {
    const hiatusRes = validateHiatusRanges(hiatusRanges);
    if (!hiatusRes.ok) return hiatusRes;
    validatedHiatusRanges = hiatusRes.data;
  }

  if (lastExportedAt !== undefined && typeof lastExportedAt !== 'string') {
    return fail('settings.lastExportedAt harus string.');
  }

  let validatedNotifications: NotificationSettings | undefined;
  if (notifications !== undefined) {
    const notifRes = validateNotificationSettings(notifications);
    if (!notifRes.ok) return notifRes;
    validatedNotifications = notifRes.data;
  }

  const walletsRes = validateWallets(raw.wallets);
  if (!walletsRes.ok) return walletsRes;

  const targetsRes = validateTargets(raw.targets);
  if (!targetsRes.ok) return targetsRes;

  const categoriesRes = validateCategories(raw.categories);
  if (!categoriesRes.ok) return categoriesRes;

  const txRes = validateTransactions(raw.transactions);
  if (!txRes.ok) return txRes;

  // Guard referential integrity: every transaction walletId/toWalletId must reference an existing wallet
  const validWalletIds = new Set(walletsRes.data.map((w) => w.id));
  for (let i = 0; i < txRes.data.length; i += 1) {
    const tx = txRes.data[i];
    if (!validWalletIds.has(tx.walletId)) {
      return fail(`transactions[${i}].walletId tidak ditemukan di daftar dompet: "${tx.walletId}".`);
    }
    if (tx.toWalletId && !validWalletIds.has(tx.toWalletId)) {
      return fail(`transactions[${i}].toWalletId tidak ditemukan di daftar dompet: "${tx.toWalletId}".`);
    }
  }

  const logsRes =
    raw.dailyLogs === undefined
      ? ({ ok: true, data: [] } as ValidationResult<DailyLog[]>)
      : validateDailyLogs(raw.dailyLogs);
  if (!logsRes.ok) return logsRes;

  const expRes =
    raw.unexpectedExpenses === undefined
      ? ({ ok: true, data: [] } as ValidationResult<UnexpectedExpense[]>)
      : validateUnexpectedExpenses(raw.unexpectedExpenses);
  if (!expRes.ok) return expRes;

  const validatedSettings: AppSettings = {
    dailyTarget,
    targetActiveDays,
    theme: theme as ThemeMode,
    targetLayout: targetLayout as TargetLayout,
    merintisStartDate,
    merintisTotalDays,
  };
  if (validatedPhases !== undefined) {
    validatedSettings.dailyTargetPhases = validatedPhases;
  }
  if (validatedWeeklyOffDays !== undefined) {
    validatedSettings.weeklyOffDays = validatedWeeklyOffDays;
  }
  if (validatedHiatusRanges !== undefined) {
    validatedSettings.hiatusRanges = validatedHiatusRanges;
  }
  if (lastExportedAt !== undefined && lastExportedAt.trim() !== '') {
    validatedSettings.lastExportedAt = lastExportedAt.trim();
  }
  if (validatedNotifications !== undefined) {
    validatedSettings.notifications = validatedNotifications;
  }

  return {
    ok: true,
    data: {
      schemaVersion: SCHEMA_VERSION,
      exportedAt: raw.exportedAt,
      settings: validatedSettings,
      wallets: walletsRes.data,
      targets: targetsRes.data,
      categories: categoriesRes.data,
      transactions: txRes.data,
      dailyLogs: logsRes.data,
      unexpectedExpenses: expRes.data,
    },
  };
}

export function validateAppData(raw: unknown): ValidationResult<AppData> {
  if (!isRecord(raw)) {
    return fail('Format root data harus berupa objek JSON.');
  }

  if (raw.schemaVersion === LEGACY_SCHEMA_VERSION) {
    const v1Res = validateV1AppData(raw);
    if (!v1Res.ok) return v1Res;
    return { ok: true, data: migrateV1ToV2(v1Res.data) };
  }

  if (raw.schemaVersion === SCHEMA_VERSION) {
    return validateV2AppData(raw);
  }

  return fail(`schemaVersion harus ${LEGACY_SCHEMA_VERSION} atau ${SCHEMA_VERSION}.`);
}

function resolveStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
}

export interface LoadAppDataResult {
  data: AppData;
  recoveredFromCorruption: boolean;
  migratedFromV1: boolean;
}

export function loadAppDataWithStatus(storage?: Storage): LoadAppDataResult {
  const store = resolveStorage(storage);
  if (!store) {
    return {
      data: createDefaultAppData(),
      recoveredFromCorruption: false,
      migratedFromV1: false,
    };
  }

  let rawText: string | null = null;
  try {
    rawText = store.getItem(STORAGE_KEY);
  } catch {
    return {
      data: createDefaultAppData(),
      recoveredFromCorruption: false,
      migratedFromV1: false,
    };
  }
  if (!rawText) {
    return {
      data: createDefaultAppData(),
      recoveredFromCorruption: false,
      migratedFromV1: false,
    };
  }

  let rawParsed: unknown;
  try {
    rawParsed = JSON.parse(rawText);
  } catch {
    try {
      store.setItem(CORRUPTED_BACKUP_KEY, rawText);
    } catch {
      // Ignore secondary quota/storage failure
    }
    return {
      data: createDefaultAppData(),
      recoveredFromCorruption: true,
      migratedFromV1: false,
    };
  }

  const wasV1 = isRecord(rawParsed) && rawParsed.schemaVersion === LEGACY_SCHEMA_VERSION;
  const validated = validateAppData(rawParsed);
  if (validated.ok) {
    return {
      data: validated.data,
      recoveredFromCorruption: false,
      migratedFromV1: wasV1,
    };
  }

  // Preserve raw corrupted payload before any future save overwrites STORAGE_KEY
  try {
    store.setItem(CORRUPTED_BACKUP_KEY, rawText);
  } catch {
    // Ignore secondary quota/storage failure
  }
  return {
    data: createDefaultAppData(),
    recoveredFromCorruption: true,
    migratedFromV1: false,
  };
}

export function loadAppData(storage?: Storage): AppData {
  return loadAppDataWithStatus(storage).data;
}

export const STORAGE_QUOTA_SOFT_LIMIT_BYTES = 4_500_000; // ~4.5 MB safe ceiling for 5 MB browser quota

export interface StorageUsageInfo {
  usedBytes: number;
  limitBytes: number;
  percent: number;
  isNearLimit: boolean;
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED') {
    return true;
  }
  const code = (err as { code?: number }).code;
  return code === 22 || code === 1014 || /quota/i.test(err.message);
}

export function getStorageUsageInfo(data: AppData): StorageUsageInfo {
  const serialized = JSON.stringify(data);
  // UTF-16 localStorage stores 2 bytes per code unit in most browsers; report conservative UTF-8/char length
  const usedBytes = serialized.length;
  const percent = Math.min(
    100,
    Math.round((usedBytes / STORAGE_QUOTA_SOFT_LIMIT_BYTES) * 100),
  );
  return {
    usedBytes,
    limitBytes: STORAGE_QUOTA_SOFT_LIMIT_BYTES,
    percent,
    isNearLimit: percent >= 75,
  };
}

export function saveAppData(data: AppData, storage?: Storage): void {
  const checked = validateAppData(data);
  if (!checked.ok) {
    throw new Error(`Gagal menyimpan data: ${checked.error}`);
  }
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(checked.data));
  } catch (err) {
    if (isQuotaExceededError(err)) {
      throw new Error(
        'Penyimpanan browser penuh. Hapus beberapa foto target atau export backup JSON terlebih dahulu. Data lama tetap aman.',
      );
    }
    throw new Error('Gagal mengakses penyimpanan lokal browser. Data lama tetap aman.');
  }
}

export function exportAppDataToJson(data: AppData, exportedAt?: string): string {
  const payload: AppData = {
    ...data,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: exportedAt ?? formatLocalIsoTimestamp(),
  };
  return JSON.stringify(payload, null, 2);
}

export function parseAndValidateImportJson(jsonText: string): ValidationResult<AppData> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return fail('File JSON rusak atau tidak dapat dibaca.');
  }
  return validateAppData(parsed);
}

export function importAppDataFromJson(
  jsonText: string,
  storage?: Storage,
): ValidationResult<AppData> {
  const result = parseAndValidateImportJson(jsonText);
  if (!result.ok) {
    return result;
  }

  const store = resolveStorage(storage);
  if (store) {
    try {
      store.setItem(STORAGE_KEY, JSON.stringify(result.data));
    } catch (err) {
      if (isQuotaExceededError(err)) {
        return fail(
          'Penyimpanan browser penuh untuk memulihkan backup ini (terlalu banyak foto/data). Data lama tetap aman.',
        );
      }
      return fail('Gagal menulis ke penyimpanan lokal browser. Data lama tetap aman.');
    }
  }
  return result;
}

function escapeCsvCell(value: string | number): string {
  let text = String(value);
  // Prevent Excel/Sheets formula execution on user text without altering numeric values
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function exportTransactionsToCsv(
  transactions: readonly Transaction[],
  categories: readonly Category[],
  wallets: readonly Wallet[],
): string {
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const walletName = new Map(wallets.map((w) => [w.id, w.name]));

  const header = [
    'Tanggal',
    'Jam',
    'Tipe',
    'Nominal',
    'Kategori',
    'Dompet',
    'Dompet Tujuan',
    'Status Hari',
    'Catatan',
  ];

  const sorted = [...transactions].sort((a, b) =>
    `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`),
  );

  const rows = sorted.map((tx) =>
    [
      tx.date,
      tx.time,
      tx.type,
      tx.amount,
      tx.type === 'transfer' ? 'Transfer' : (catName.get(tx.categoryId) ?? tx.categoryId),
      walletName.get(tx.walletId) ?? tx.walletId,
      tx.toWalletId ? (walletName.get(tx.toWalletId) ?? tx.toWalletId) : '',
      tx.dayStatus ?? '',
      tx.note,
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  return [header.map(escapeCsvCell).join(','), ...rows].join('\n');
}

export function exportDailyLogsToCsv(
  dailyLogs: readonly DailyLog[],
  dailyTarget = DEFAULT_SETTINGS.dailyTarget,
): string {
  const header = [
    'Tanggal',
    'Status Hari',
    'Narik Shopee',
    'Pendapatan Tambahan',
    'Operasional',
    'Makan & Jajan',
    'Total Pengeluaran Rutin',
    'Bersih Harian',
    'Target Bersih',
    'Status Target',
    'Selisih Target',
    'Catatan',
  ];

  const sorted = [...dailyLogs].sort((a, b) => a.date.localeCompare(b.date));
  const rows = sorted.map((log) => {
    const s = calculateDailyLogSummary(log, dailyTarget);
    return [
      log.date,
      log.dayStatus,
      log.shopeeIncome,
      log.extraIncome,
      log.expenseOperational,
      log.expenseFood,
      s.routineExpense,
      s.netIncome,
      s.targetNet,
      s.targetStatus,
      s.targetDiff,
      log.note,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [header.map(escapeCsvCell).join(','), ...rows].join('\n');
}

export function exportUnexpectedExpensesToCsv(
  expenses: readonly UnexpectedExpense[],
): string {
  const header = ['Tanggal', 'Kategori', 'Nominal', 'Catatan'];
  const sorted = [...expenses].sort((a, b) => a.date.localeCompare(b.date));
  const rows = sorted.map((item) =>
    [item.date, item.category, item.amount, item.note].map(escapeCsvCell).join(','),
  );
  return [header.map(escapeCsvCell).join(','), ...rows].join('\n');
}

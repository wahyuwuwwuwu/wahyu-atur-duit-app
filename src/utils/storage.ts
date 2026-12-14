import { cloneSeedTargets } from '../data/seedTargets';
import {
  DAY_STATUSES,
  SCHEMA_VERSION,
  THEMES,
  UNEXPECTED_CATEGORIES,
  type AppData,
  type AppSettings,
  type DailyLog,
  type DayStatus,
  type FinancialTarget,
  type ThemeMode,
  type UnexpectedCategory,
  type UnexpectedExpense,
  type ValidationResult,
  type Wallet,
} from '../types';
import { calculateDailyLogSummary } from './finance';

export const STORAGE_KEY = 'wahyu-atur-duit:v1';
export const CORRUPTED_BACKUP_KEY = 'wahyu-atur-duit:v1:corrupted-backup';

export const DEFAULT_SETTINGS: AppSettings = {
  dailyTarget: 120000,
  targetActiveDays: 72,
  theme: 'light',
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
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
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
    settings: { ...DEFAULT_SETTINGS },
    wallets: DEFAULT_WALLETS.map((wallet) => ({ ...wallet })),
    targets: cloneSeedTargets(),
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

function fail(error: string): ValidationResult<never> {
  return { ok: false, error };
}

export function validateAppData(raw: unknown): ValidationResult<AppData> {
  if (!isRecord(raw)) {
    return fail('Format root data harus berupa objek JSON.');
  }

  if (raw.schemaVersion !== SCHEMA_VERSION) {
    return fail(`schemaVersion harus ${SCHEMA_VERSION}.`);
  }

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

  if (!Array.isArray(raw.wallets)) {
    return fail('Field wallets harus berupa array.');
  }
  const walletIds = new Set<string>();
  const wallets: Wallet[] = [];
  for (let i = 0; i < raw.wallets.length; i += 1) {
    const item = raw.wallets[i];
    if (!isRecord(item)) return fail(`wallets[${i}] harus berupa objek.`);
    if (!isNonEmptyString(item.id)) return fail(`wallets[${i}].id tidak boleh kosong.`);
    if (walletIds.has(item.id)) return fail(`wallets[${i}].id duplikat: "${item.id}".`);
    if (!isNonEmptyString(item.name)) return fail(`wallets[${i}].name tidak boleh kosong.`);
    if (!isNonEmptyString(item.group)) return fail(`wallets[${i}].group tidak boleh kosong.`);
    if (!isNonNegativeInt(item.balance)) {
      return fail(`wallets[${i}].balance harus bilangan bulat >= 0.`);
    }
    if (typeof item.note !== 'string') return fail(`wallets[${i}].note harus string.`);
    if (typeof item.updatedAt !== 'string') return fail(`wallets[${i}].updatedAt harus string.`);
    walletIds.add(item.id);
    wallets.push({
      id: item.id,
      name: item.name,
      group: item.group,
      balance: item.balance,
      note: item.note,
      updatedAt: item.updatedAt,
    });
  }

  if (!Array.isArray(raw.targets)) {
    return fail('Field targets harus berupa array.');
  }
  const targetIds = new Set<string>();
  const targets: FinancialTarget[] = [];
  for (let i = 0; i < raw.targets.length; i += 1) {
    const item = raw.targets[i];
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
    targetIds.add(item.id);
    targets.push({
      id: item.id,
      order: item.order,
      name: item.name,
      deadline: item.deadline,
      amount: item.amount,
      executed: item.executed,
      executedAt: item.executedAt,
    });
  }

  if (!Array.isArray(raw.dailyLogs)) {
    return fail('Field dailyLogs harus berupa array.');
  }
  const logIds = new Set<string>();
  const logDates = new Set<string>();
  const dailyLogs: DailyLog[] = [];
  for (let i = 0; i < raw.dailyLogs.length; i += 1) {
    const item = raw.dailyLogs[i];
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

  if (!Array.isArray(raw.unexpectedExpenses)) {
    return fail('Field unexpectedExpenses harus berupa array.');
  }
  const expenseIds = new Set<string>();
  const unexpectedExpenses: UnexpectedExpense[] = [];
  for (let i = 0; i < raw.unexpectedExpenses.length; i += 1) {
    const item = raw.unexpectedExpenses[i];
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

  return {
    ok: true,
    data: {
      schemaVersion: SCHEMA_VERSION,
      exportedAt: raw.exportedAt,
      settings: {
        dailyTarget,
        targetActiveDays,
        theme: theme as ThemeMode,
      },
      wallets,
      targets,
      dailyLogs,
      unexpectedExpenses,
    },
  };
}

function resolveStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
}

export interface LoadAppDataResult {
  data: AppData;
  recoveredFromCorruption: boolean;
}

export function loadAppDataWithStatus(storage?: Storage): LoadAppDataResult {
  const store = resolveStorage(storage);
  if (!store) return { data: createDefaultAppData(), recoveredFromCorruption: false };

  let rawText: string | null = null;
  try {
    rawText = store.getItem(STORAGE_KEY);
  } catch {
    return { data: createDefaultAppData(), recoveredFromCorruption: false };
  }
  if (!rawText) return { data: createDefaultAppData(), recoveredFromCorruption: false };

  const parsed = parseAndValidateImportJson(rawText);
  if (parsed.ok) {
    return { data: parsed.data, recoveredFromCorruption: false };
  }

  // Preserve raw corrupted payload before any future save overwrites STORAGE_KEY
  try {
    store.setItem(CORRUPTED_BACKUP_KEY, rawText);
  } catch {
    // Ignore secondary quota/storage failure
  }
  return { data: createDefaultAppData(), recoveredFromCorruption: true };
}

export function loadAppData(storage?: Storage): AppData {
  return loadAppDataWithStatus(storage).data;
}

export function saveAppData(data: AppData, storage?: Storage): void {
  const checked = validateAppData(data);
  if (!checked.ok) {
    throw new Error(`Gagal menyimpan data: ${checked.error}`);
  }
  const store = resolveStorage(storage);
  if (!store) return;
  store.setItem(STORAGE_KEY, JSON.stringify(checked.data));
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
    store.setItem(STORAGE_KEY, JSON.stringify(result.data));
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

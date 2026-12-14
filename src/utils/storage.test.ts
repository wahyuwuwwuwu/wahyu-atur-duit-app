import { describe, expect, it } from 'vitest';
import type { AppData, DailyLog, UnexpectedExpense } from '../types';
import {
  CORRUPTED_BACKUP_KEY,
  createDefaultAppData,
  exportAppDataToJson,
  exportDailyLogsToCsv,
  exportUnexpectedExpensesToCsv,
  getBackupFilename,
  importAppDataFromJson,
  loadAppData,
  loadAppDataWithStatus,
  parseAndValidateImportJson,
  saveAppData,
  STORAGE_KEY,
  validateAppData,
} from './storage';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

const SCHEMA_EXAMPLE_PAYLOAD: AppData = {
  schemaVersion: 1,
  exportedAt: '2026-12-14T15:30:00+07:00',
  settings: {
    dailyTarget: 120000,
    targetActiveDays: 72,
    theme: 'light',
  },
  wallets: [
    { id: 'jago', name: 'Bank Jago', group: 'Brankas Target', balance: 0, note: '', updatedAt: '' },
    { id: 'seabank', name: 'SeaBank', group: 'Operasional & Transit', balance: 0, note: '', updatedAt: '' },
    { id: 'shopeepay', name: 'ShopeePay', group: 'Operasional & Transit', balance: 0, note: '', updatedAt: '' },
    { id: 'cash', name: 'Cash', group: 'Tunai Harian', balance: 0, note: '', updatedAt: '' },
    { id: 'other', name: 'Lainnya (DANA / GoPay)', group: 'Cadangan Lain', balance: 0, note: '', updatedAt: '' },
  ],
  targets: [
    {
      id: 't-1',
      order: 1,
      name: 'Iuran Motor Desember',
      deadline: 'Max 15 Des',
      amount: 800000,
      executed: false,
      executedAt: null,
    },
  ],
  dailyLogs: [
    {
      id: 'log-2026-12-14',
      date: '2026-12-14',
      dayStatus: 'Narik',
      shopeeIncome: 150000,
      extraIncome: 0,
      expenseOperational: 20000,
      expenseFood: 10000,
      note: '',
    },
  ],
  unexpectedExpenses: [
    {
      id: 'exp-1',
      date: '2026-12-14',
      category: 'Servis / Ban Bocor',
      amount: 25000,
      note: 'Tambal ban belakang',
    },
  ],
};

describe('createDefaultAppData & localStorage persistence', () => {
  it('creates valid default data with 5 wallets and 16 seed targets', () => {
    const data = createDefaultAppData(new Date(2026, 11, 14, 15, 30, 0));
    expect(data.schemaVersion).toBe(1);
    expect(data.wallets).toHaveLength(5);
    expect(data.targets).toHaveLength(16);
    expect(data.settings).toEqual({ dailyTarget: 120000, targetActiveDays: 72, theme: 'light' });
    expect(validateAppData(data).ok).toBe(true);
  });

  it('loads default data when storage is empty and persists round-trip saves', () => {
    const storage = createMemoryStorage();
    const initial = loadAppData(storage);
    expect(initial.targets).toHaveLength(16);

    saveAppData(SCHEMA_EXAMPLE_PAYLOAD, storage);
    const loaded = loadAppData(storage);
    expect(loaded).toEqual(SCHEMA_EXAMPLE_PAYLOAD);
  });

  it('falls back to default data if stored value is corrupted and preserves backup copy', () => {
    const storage = createMemoryStorage();
    storage.setItem(STORAGE_KEY, '{corrupted json');

    const loaded = loadAppDataWithStatus(storage);
    expect(loaded.recoveredFromCorruption).toBe(true);
    expect(loaded.data.targets).toHaveLength(16);
    expect(storage.getItem(STORAGE_KEY)).toBe('{corrupted json');
    expect(storage.getItem(CORRUPTED_BACKUP_KEY)).toBe('{corrupted json');
  });

  it('throws on saveAppData if data violates schema rules', () => {
    const storage = createMemoryStorage();
    const invalid = structuredClone(SCHEMA_EXAMPLE_PAYLOAD);
    invalid.dailyLogs[0].shopeeIncome = 150000.5;
    expect(() => saveAppData(invalid, storage)).toThrow(/bilangan bulat/);
    expect(storage.getItem(STORAGE_KEY)).toBeNull();
  });
});

describe('validateAppData & JSON import/export', () => {
  it('accepts the exact SCHEMA.md payload', () => {
    const res = validateAppData(SCHEMA_EXAMPLE_PAYLOAD);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data).toEqual(SCHEMA_EXAMPLE_PAYLOAD);
    }
  });

  it('generates backup filename in wahyu-finansial-YYYY-MM-DD.json format', () => {
    expect(getBackupFilename(new Date(2026, 0, 5))).toBe('wahyu-finansial-2026-01-05.json');
    expect(getBackupFilename(new Date(2026, 11, 14))).toBe('wahyu-finansial-2026-12-14.json');
  });

  it('rejects malformed JSON, wrong schemaVersion, non-integers, invalid enums, invalid dates, and duplicate IDs', () => {
    expect(parseAndValidateImportJson('not json').ok).toBe(false);
    expect(validateAppData(null).ok).toBe(false);
    expect(validateAppData([]).ok).toBe(false);

    const wrongVersion = { ...structuredClone(SCHEMA_EXAMPLE_PAYLOAD), schemaVersion: 2 };
    expect(validateAppData(wrongVersion).ok).toBe(false);

    const floatTarget = structuredClone(SCHEMA_EXAMPLE_PAYLOAD);
    floatTarget.targets[0].amount = 800000.25;
    expect(validateAppData(floatTarget).ok).toBe(false);

    const negativeWallet = structuredClone(SCHEMA_EXAMPLE_PAYLOAD);
    negativeWallet.wallets[0].balance = -100;
    expect(validateAppData(negativeWallet).ok).toBe(false);

    const badTheme = structuredClone(SCHEMA_EXAMPLE_PAYLOAD);
    (badTheme.settings as { theme: string }).theme = 'amoled';
    expect(validateAppData(badTheme).ok).toBe(false);

    const badDayStatus = structuredClone(SCHEMA_EXAMPLE_PAYLOAD);
    (badDayStatus.dailyLogs[0] as { dayStatus: string }).dayStatus = 'Bolos';
    expect(validateAppData(badDayStatus).ok).toBe(false);

    const badCalendarDate = structuredClone(SCHEMA_EXAMPLE_PAYLOAD);
    badCalendarDate.dailyLogs[0].date = '2026-02-30';
    expect(validateAppData(badCalendarDate).ok).toBe(false);

    const badCategory = structuredClone(SCHEMA_EXAMPLE_PAYLOAD);
    (badCategory.unexpectedExpenses[0] as { category: string }).category = 'Judi';
    expect(validateAppData(badCategory).ok).toBe(false);

    const dupTargetId = structuredClone(SCHEMA_EXAMPLE_PAYLOAD);
    dupTargetId.targets.push({ ...dupTargetId.targets[0] });
    expect(validateAppData(dupTargetId).ok).toBe(false);

    const dupLogDate = structuredClone(SCHEMA_EXAMPLE_PAYLOAD);
    dupLogDate.dailyLogs.push({ ...dupLogDate.dailyLogs[0], id: 'log-other-id' });
    expect(validateAppData(dupLogDate).ok).toBe(false);

    const badExecutedAt = structuredClone(SCHEMA_EXAMPLE_PAYLOAD);
    (badExecutedAt.targets[0] as { executedAt: unknown }).executedAt = 12345;
    expect(validateAppData(badExecutedAt).ok).toBe(false);
  });

  it('allows zero amount for inactive targets and unexpected expenses', () => {
    const payload = structuredClone(SCHEMA_EXAMPLE_PAYLOAD);
    payload.targets[0].amount = 0;
    payload.unexpectedExpenses[0].amount = 0;
    expect(validateAppData(payload).ok).toBe(true);
  });

  it('exports and imports JSON cleanly while preserving existing storage on failed import', () => {
    const storage = createMemoryStorage();
    saveAppData(SCHEMA_EXAMPLE_PAYLOAD, storage);
    const beforeRaw = storage.getItem(STORAGE_KEY);

    // Failed import MUST NOT overwrite existing data
    const failed = importAppDataFromJson('{"schemaVersion":99}', storage);
    expect(failed.ok).toBe(false);
    expect(storage.getItem(STORAGE_KEY)).toBe(beforeRaw);

    // Valid export -> import updates storage
    const updated = structuredClone(SCHEMA_EXAMPLE_PAYLOAD);
    updated.wallets[0].balance = 750000;
    const exportedJson = exportAppDataToJson(updated, '2026-12-15T08:00:00+07:00');

    const imported = importAppDataFromJson(exportedJson, storage);
    expect(imported.ok).toBe(true);
    expect(loadAppData(storage).wallets[0].balance).toBe(750000);
    expect(loadAppData(storage).exportedAt).toBe('2026-12-15T08:00:00+07:00');
  });
});

describe('CSV exports', () => {
  it('exports daily logs sorted chronologically with computed metrics and RFC 4180 escaping', () => {
    const logs: DailyLog[] = [
      {
        id: 'log-2',
        date: '2026-12-15',
        dayStatus: 'Libur Minggu',
        shopeeIncome: 0,
        extraIncome: 50000,
        expenseOperational: 0,
        expenseFood: 10000,
        note: 'Bonus "komisi", cair sore',
      },
      {
        id: 'log-1',
        date: '2026-12-14',
        dayStatus: 'Narik',
        shopeeIncome: 150000,
        extraIncome: 0,
        expenseOperational: 20000,
        expenseFood: 10000,
        note: 'Hujan\nmacet',
      },
    ];

    const csv = exportDailyLogsToCsv(logs, 120000);
    const lines = csv.split('\n');

    expect(lines[0]).toBe(
      'Tanggal,Status Hari,Narik Shopee,Pendapatan Tambahan,Operasional,Makan & Jajan,Total Pengeluaran Rutin,Bersih Harian,Target Bersih,Status Target,Selisih Target,Catatan',
    );
    expect(csv).toContain('2026-12-14,Narik,150000,0,20000,10000,30000,120000,120000,TERCAPAI,0,"Hujan\nmacet"');
    expect(csv).toContain(
      '2026-12-15,Libur Minggu,0,50000,0,10000,10000,40000,0,BONUS LIBUR,40000,"Bonus ""komisi"", cair sore"',
    );
  });

  it('exports unexpected expenses sorted chronologically with proper escaping', () => {
    const expenses: UnexpectedExpense[] = [
      {
        id: 'e2',
        date: '2026-12-15',
        category: 'Tagihan / Admin',
        amount: 6500,
        note: 'Admin bank, bulanan',
      },
      {
        id: 'e1',
        date: '2026-12-14',
        category: 'Servis / Ban Bocor',
        amount: 25000,
        note: 'Tambal ban belakang',
      },
    ];

    const csv = exportUnexpectedExpensesToCsv(expenses);
    expect(csv).toBe(
      [
        'Tanggal,Kategori,Nominal,Catatan',
        '2026-12-14,Servis / Ban Bocor,25000,Tambal ban belakang',
        '2026-12-15,Tagihan / Admin,6500,"Admin bank, bulanan"',
      ].join('\n'),
    );
  });

  it('neutralizes CSV formula prefixes in notes while keeping negative numbers intact', () => {
    const logs: DailyLog[] = [
      {
        id: 'log-1',
        date: '2026-12-14',
        dayStatus: 'Narik',
        shopeeIncome: 20000,
        extraIncome: 0,
        expenseOperational: 25000,
        expenseFood: 10000,
        note: '=SUM(A1:A2)',
      },
    ];
    const csv = exportDailyLogsToCsv(logs, 120000);
    // Net = -15000, TargetDiff = -135000 (numeric, NOT quoted with ')
    expect(csv).toContain(",-15000,120000,KURANG TARGET,-135000,'=SUM(A1:A2)");

    const expCsv = exportUnexpectedExpensesToCsv([
      { id: 'e1', date: '2026-12-14', category: 'Lainnya', amount: 10000, note: '+tambahan' },
    ]);
    expect(expCsv).toContain(",10000,'+tambahan");
  });

  it('exports header-only CSV for empty arrays', () => {
    expect(exportDailyLogsToCsv([])).toBe(
      'Tanggal,Status Hari,Narik Shopee,Pendapatan Tambahan,Operasional,Makan & Jajan,Total Pengeluaran Rutin,Bersih Harian,Target Bersih,Status Target,Selisih Target,Catatan',
    );
    expect(exportUnexpectedExpensesToCsv([])).toBe('Tanggal,Kategori,Nominal,Catatan');
  });
});

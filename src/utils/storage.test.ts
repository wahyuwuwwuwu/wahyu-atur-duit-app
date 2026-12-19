import { describe, expect, it } from 'vitest';
import { cloneDefaultCategories } from '../data/seedCategories';
import type { AppData, AppDataV1, DailyLog, UnexpectedExpense } from '../types';
import { calculateFinanceSummary } from './finance';
import { MAX_IMAGE_DATA_URL_LENGTH } from './image';
import {
  CORRUPTED_BACKUP_KEY,
  createDefaultAppData,
  DEFAULT_NOTIFICATION_SETTINGS,
  exportAppDataToJson,
  exportDailyLogsToCsv,
  exportTransactionsToCsv,
  exportUnexpectedExpensesToCsv,
  getBackupFilename,
  getStorageUsageInfo,
  importAppDataFromJson,
  loadAppData,
  loadAppDataWithStatus,
  migrateV1ToV2,
  parseAndValidateImportJson,
  resolveNotificationSettings,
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

const LEGACY_V1_PAYLOAD: AppDataV1 = {
  schemaVersion: 1,
  exportedAt: '2026-12-14T15:30:00+07:00',
  settings: {
    dailyTarget: 120000,
    targetActiveDays: 72,
    theme: 'light',
  },
  wallets: [
    { id: 'jago', name: 'Bank Jago', group: 'Brankas Target', balance: 500000, note: 'Tabungan', updatedAt: '2026-12-14T15:00:00+07:00' },
    { id: 'seabank', name: 'SeaBank', group: 'Operasional & Transit', balance: 100000, note: '', updatedAt: '' },
    { id: 'shopeepay', name: 'ShopeePay', group: 'Operasional & Transit', balance: 150000, note: '', updatedAt: '' },
    { id: 'cash', name: 'Cash', group: 'Tunai Harian', balance: 80000, note: '', updatedAt: '' },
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
      note: 'Order lancar',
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

const SCHEMA_V2_PAYLOAD: AppData = {
  schemaVersion: 2,
  exportedAt: '2026-12-14T19:30:00+07:00',
  settings: {
    dailyTarget: 120000,
    targetActiveDays: 72,
    theme: 'light',
    targetLayout: '1-col',
    merintisStartDate: '2026-12-14',
    merintisTotalDays: 72,
  },
  wallets: [
    { id: 'jago', name: 'Bank Jago', group: 'Brankas Target', balance: 500000, note: '', updatedAt: '' },
    { id: 'seabank', name: 'SeaBank', group: 'Operasional & Transit', balance: 0, note: '', updatedAt: '' },
    { id: 'shopeepay', name: 'ShopeePay', group: 'Operasional & Transit', balance: 150000, note: '', updatedAt: '' },
    { id: 'cash', name: 'Cash', group: 'Tunai Harian', balance: 50000, note: '', updatedAt: '' },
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
      imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    },
  ],
  categories: cloneDefaultCategories(),
  transactions: [
    {
      id: 'tx-1',
      type: 'income',
      amount: 150000,
      date: '2026-12-14',
      time: '18:00',
      categoryId: 'cat-shopee',
      walletId: 'shopeepay',
      note: 'Narik harian',
      dayStatus: 'Narik',
    },
    {
      id: 'tx-2',
      type: 'expense',
      amount: 20000,
      date: '2026-12-14',
      time: '12:15',
      categoryId: 'cat-operational',
      walletId: 'cash',
      note: 'Bensin',
    },
    {
      id: 'tx-3',
      type: 'transfer',
      amount: 100000,
      date: '2026-12-14',
      time: '19:00',
      categoryId: '',
      walletId: 'shopeepay',
      toWalletId: 'jago',
      note: 'Sisihkan ke brankas',
    },
  ],
  dailyLogs: [],
  unexpectedExpenses: [],
};

describe('createDefaultAppData & localStorage persistence', () => {
  it('creates valid v2 default data with 6 default wallets, 9 categories, phased plan, and 13 seed targets', () => {
    const data = createDefaultAppData(new Date(2026, 11, 14, 19, 30, 0));
    expect(data.schemaVersion).toBe(2);
    expect(data.wallets).toHaveLength(6);
    expect(data.wallets.map((w) => w.id)).toEqual([
      'cash',
      'jago',
      'seabank',
      'shopeepay',
      'gopay',
      'dana',
    ]);
    expect(data.categories).toHaveLength(9);
    expect(data.targets).toHaveLength(13);
    expect(data.targets.filter((t) => !t.onHold)).toHaveLength(11);
    expect(data.targets.filter((t) => t.onHold)).toHaveLength(2);
    expect(data.transactions).toEqual([]);
    expect(data.settings).toMatchObject({
      dailyTarget: 120000,
      targetActiveDays: 42,
      theme: 'light',
      targetLayout: '1-col',
      merintisStartDate: '2026-12-14',
      merintisTotalDays: 42,
      weeklyOffDays: [5],
    });
    expect(data.settings.dailyTargetPhases).toHaveLength(3);
    expect(data.settings.hiatusRanges).toHaveLength(1);
    expect(validateAppData(data).ok).toBe(true);
  });

  it('loads default data when storage is empty and persists v2 round-trip saves', () => {
    const storage = createMemoryStorage();
    const initial = loadAppData(storage);
    expect(initial.schemaVersion).toBe(2);
    expect(initial.targets).toHaveLength(13);

    saveAppData(SCHEMA_V2_PAYLOAD, storage);
    const loaded = loadAppData(storage);
    expect(loaded).toEqual(SCHEMA_V2_PAYLOAD);
  });

  it('falls back to default data if stored value is corrupted and preserves backup copy', () => {
    const storage = createMemoryStorage();
    storage.setItem(STORAGE_KEY, '{corrupted json');

    const loaded = loadAppDataWithStatus(storage);
    expect(loaded.recoveredFromCorruption).toBe(true);
    expect(loaded.migratedFromV1).toBe(false);
    expect(loaded.data.targets).toHaveLength(13);
    expect(storage.getItem(STORAGE_KEY)).toBe('{corrupted json');
    expect(storage.getItem(CORRUPTED_BACKUP_KEY)).toBe('{corrupted json');
  });

  it('throws on saveAppData if data violates schema rules', () => {
    const storage = createMemoryStorage();
    const invalid = structuredClone(SCHEMA_V2_PAYLOAD);
    invalid.transactions[0].amount = 150000.5;
    expect(() => saveAppData(invalid, storage)).toThrow(/bilangan bulat/);
    expect(storage.getItem(STORAGE_KEY)).toBeNull();
  });
});

describe('v1 -> v2 automatic migration (lossless & zero wallet double-counting)', () => {
  it('migrates v1 data to v2 preserving real wallet balances verbatim without double-counting', () => {
    const migrated = migrateV1ToV2(LEGACY_V1_PAYLOAD);

    expect(migrated.schemaVersion).toBe(2);
    expect(migrated.categories).toHaveLength(9);
    expect(migrated.settings.targetLayout).toBe('1-col');
    expect(migrated.settings.merintisStartDate).toBe('2026-12-14');
    expect(migrated.settings.merintisTotalDays).toBe(72);

    // All 5 v1 wallets (including 'other') MUST stay intact with verbatim balances,
    // and new defaults (GoPay & DANA) are appended at balance 0 without double-counting!
    for (const oldWallet of LEGACY_V1_PAYLOAD.wallets) {
      expect(migrated.wallets.find((w) => w.id === oldWallet.id)).toEqual(oldWallet);
    }
    expect(migrated.wallets.find((w) => w.id === 'gopay')?.balance).toBe(0);
    expect(migrated.wallets.find((w) => w.id === 'dana')?.balance).toBe(0);
    expect(migrated.wallets).toHaveLength(7);

    const totalWalletsBefore = LEGACY_V1_PAYLOAD.wallets.reduce((s, w) => s + w.balance, 0);
    const totalWalletsAfter = migrated.wallets.reduce((s, w) => s + w.balance, 0);
    expect(totalWalletsAfter).toBe(totalWalletsBefore);
    expect(totalWalletsAfter).toBe(830000);

    // 1 shopee income + 1 operational + 1 food + 1 unexpected = 4 migrated transactions
    expect(migrated.transactions).toHaveLength(4);
    expect(validateAppData(migrated).ok).toBe(true);

    // Cashflow metrics match v1 totals identically, while availableBalance now tracks Bank Jago vault (500k)
    const v1Summary = calculateFinanceSummary({
      settings: LEGACY_V1_PAYLOAD.settings,
      targets: LEGACY_V1_PAYLOAD.targets,
      dailyLogs: LEGACY_V1_PAYLOAD.dailyLogs,
      unexpectedExpenses: LEGACY_V1_PAYLOAD.unexpectedExpenses,
    });
    const v2Summary = calculateFinanceSummary(migrated);
    expect(v2Summary).toEqual({
      ...v1Summary,
      availableBalance: 500000,
      overallProgressPercent: 63,
    });
  });

  it('auto-migrates v1 stored in localStorage via loadAppDataWithStatus', () => {
    const storage = createMemoryStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify(LEGACY_V1_PAYLOAD));

    const loaded = loadAppDataWithStatus(storage);
    expect(loaded.recoveredFromCorruption).toBe(false);
    expect(loaded.migratedFromV1).toBe(true);
    expect(loaded.data.schemaVersion).toBe(2);
    expect(loaded.data.wallets.find((w) => w.id === 'jago')?.balance).toBe(500000);
    expect(loaded.data.wallets.find((w) => w.id === 'shopeepay')?.balance).toBe(150000);
    expect(loaded.data.transactions).toHaveLength(4);
  });

  it('imports a v1 JSON backup file, migrates to v2, and saves v2 without touching wallet balances', () => {
    const storage = createMemoryStorage();
    const res = importAppDataFromJson(JSON.stringify(LEGACY_V1_PAYLOAD), storage);

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.schemaVersion).toBe(2);
      expect(res.data.wallets.find((w) => w.id === 'shopeepay')?.balance).toBe(150000);
      expect(res.data.wallets.find((w) => w.id === 'cash')?.balance).toBe(80000);
    }

    const storedAfter = loadAppDataWithStatus(storage);
    expect(storedAfter.migratedFromV1).toBe(false);
    expect(storedAfter.data.schemaVersion).toBe(2);
  });
});

describe('validateAppData v2 & JSON import/export', () => {
  it('accepts valid v2 payload including optional imageDataUrl and omitted legacy arrays', () => {
    const res = validateAppData(SCHEMA_V2_PAYLOAD);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data).toEqual(SCHEMA_V2_PAYLOAD);
    }

    const { dailyLogs: _d, unexpectedExpenses: _u, ...pureV2 } = SCHEMA_V2_PAYLOAD;
    const pureRes = validateAppData(pureV2);
    expect(pureRes.ok).toBe(true);
    if (pureRes.ok) {
      expect(pureRes.data.dailyLogs).toEqual([]);
      expect(pureRes.data.unexpectedExpenses).toEqual([]);
    }
  });

  it('generates backup filename in wahyu-finansial-YYYY-MM-DD.json format', () => {
    expect(getBackupFilename(new Date(2026, 0, 5))).toBe('wahyu-finansial-2026-01-05.json');
    expect(getBackupFilename(new Date(2026, 11, 14))).toBe('wahyu-finansial-2026-12-14.json');
  });

  it('rejects malformed JSON, unsupported schemaVersion, non-integers, invalid enums/times/dates, and bad transfers', () => {
    expect(parseAndValidateImportJson('not json').ok).toBe(false);
    expect(validateAppData(null).ok).toBe(false);
    expect(validateAppData([]).ok).toBe(false);

    const wrongVersion = { ...structuredClone(SCHEMA_V2_PAYLOAD), schemaVersion: 3 };
    expect(validateAppData(wrongVersion).ok).toBe(false);

    const floatTarget = structuredClone(SCHEMA_V2_PAYLOAD);
    floatTarget.targets[0].amount = 800000.25;
    expect(validateAppData(floatTarget).ok).toBe(false);

    const badTargetImage = structuredClone(SCHEMA_V2_PAYLOAD);
    (badTargetImage.targets[0] as { imageDataUrl: unknown }).imageDataUrl = 123;
    expect(validateAppData(badTargetImage).ok).toBe(false);

    const svgTargetImage = structuredClone(SCHEMA_V2_PAYLOAD);
    svgTargetImage.targets[0].imageDataUrl = 'data:image/svg+xml;base64,PHN2Zz4=';
    expect(validateAppData(svgTargetImage).ok).toBe(false);

    const externalTargetImage = structuredClone(SCHEMA_V2_PAYLOAD);
    externalTargetImage.targets[0].imageDataUrl = 'https://example.com/x.jpg';
    expect(validateAppData(externalTargetImage).ok).toBe(false);

    const hugeTargetImage = structuredClone(SCHEMA_V2_PAYLOAD);
    hugeTargetImage.targets[0].imageDataUrl = `data:image/jpeg;base64,${'A'.repeat(MAX_IMAGE_DATA_URL_LENGTH)}`;
    expect(validateAppData(hugeTargetImage).ok).toBe(false);

    const negativeWallet = structuredClone(SCHEMA_V2_PAYLOAD);
    negativeWallet.wallets[0].balance = -100;
    expect(validateAppData(negativeWallet).ok).toBe(false);

    const emptyWallets = structuredClone(SCHEMA_V2_PAYLOAD);
    emptyWallets.wallets = [];
    expect(validateAppData(emptyWallets).ok).toBe(false);

    const dupWalletName = structuredClone(SCHEMA_V2_PAYLOAD);
    dupWalletName.wallets.push({
      id: 'cash-2',
      name: '  cash ',
      group: 'Tunai',
      balance: 0,
      note: '',
      updatedAt: '',
    });
    expect(validateAppData(dupWalletName).ok).toBe(false);

    const badLayout = structuredClone(SCHEMA_V2_PAYLOAD);
    (badLayout.settings as { targetLayout: string }).targetLayout = '3-col';
    expect(validateAppData(badLayout).ok).toBe(false);

    const badMerintisDate = structuredClone(SCHEMA_V2_PAYLOAD);
    badMerintisDate.settings.merintisStartDate = '2026-02-30';
    expect(validateAppData(badMerintisDate).ok).toBe(false);

    const badCategoryIcon = structuredClone(SCHEMA_V2_PAYLOAD);
    (badCategoryIcon.categories[0] as { icon: string }).icon = 'unicorn';
    expect(validateAppData(badCategoryIcon).ok).toBe(false);

    const badTxTime = structuredClone(SCHEMA_V2_PAYLOAD);
    badTxTime.transactions[0].time = '25:99';
    expect(validateAppData(badTxTime).ok).toBe(false);

    const selfTransfer = structuredClone(SCHEMA_V2_PAYLOAD);
    selfTransfer.transactions[2].toWalletId = selfTransfer.transactions[2].walletId;
    expect(validateAppData(selfTransfer).ok).toBe(false);

    const transferNoDest = structuredClone(SCHEMA_V2_PAYLOAD);
    delete transferNoDest.transactions[2].toWalletId;
    expect(validateAppData(transferNoDest).ok).toBe(false);

    const incomeWithToWallet = structuredClone(SCHEMA_V2_PAYLOAD);
    incomeWithToWallet.transactions[0].toWalletId = 'jago';
    expect(validateAppData(incomeWithToWallet).ok).toBe(false);

    const dupTxId = structuredClone(SCHEMA_V2_PAYLOAD);
    dupTxId.transactions.push({ ...dupTxId.transactions[0] });
    expect(validateAppData(dupTxId).ok).toBe(false);

    const dupLogDate = structuredClone(LEGACY_V1_PAYLOAD);
    dupLogDate.dailyLogs.push({ ...dupLogDate.dailyLogs[0], id: 'log-other-id' });
    expect(validateAppData(dupLogDate).ok).toBe(false);

    // Reject orphan walletId / toWalletId on v2 JSON import
    const orphanWalletTx = structuredClone(SCHEMA_V2_PAYLOAD);
    orphanWalletTx.transactions[0].walletId = 'deleted-wallet';
    expect(validateAppData(orphanWalletTx).ok).toBe(false);

    const orphanToWalletTx = structuredClone(SCHEMA_V2_PAYLOAD);
    orphanToWalletTx.transactions[2].toWalletId = 'ghost-wallet';
    expect(validateAppData(orphanToWalletTx).ok).toBe(false);

    // Reject whitespace-padded duplicate wallet ID
    const paddedDupId = structuredClone(SCHEMA_V2_PAYLOAD);
    paddedDupId.wallets.push({
      id: ' cash ',
      name: 'Cash Cadangan',
      group: 'Tunai',
      balance: 0,
      note: '',
      updatedAt: '',
    });
    expect(validateAppData(paddedDupId).ok).toBe(false);
  });

  it('exports and imports v2 JSON cleanly while preserving existing storage on failed import', () => {
    const storage = createMemoryStorage();
    saveAppData(SCHEMA_V2_PAYLOAD, storage);
    const beforeRaw = storage.getItem(STORAGE_KEY);

    const failed = importAppDataFromJson('{"schemaVersion":99}', storage);
    expect(failed.ok).toBe(false);
    expect(storage.getItem(STORAGE_KEY)).toBe(beforeRaw);

    const updated = structuredClone(SCHEMA_V2_PAYLOAD);
    updated.wallets[0].balance = 750000;
    updated.wallets.push({
      id: 'bca',
      name: 'BCA',
      group: 'Rekening Bank',
      balance: 250000,
      note: 'Rekening custom',
      updatedAt: '2026-12-15T07:50:00+07:00',
    });
    updated.settings.targetLayout = '2-col';
    updated.settings.merintisStartDate = '2026-12-01';
    updated.settings.merintisTotalDays = 90;
    updated.categories.push({
      id: 'cat-custom-parkir',
      name: 'Parkir Mall',
      type: 'expense',
      icon: 'car',
      color: 'amber',
    });
    const exportedJson = exportAppDataToJson(updated, '2026-12-15T08:00:00+07:00');

    const imported = importAppDataFromJson(exportedJson, storage);
    expect(imported.ok).toBe(true);
    const reloaded = loadAppData(storage);
    expect(reloaded.wallets[0].balance).toBe(750000);
    expect(reloaded.wallets.find((w) => w.id === 'bca')).toMatchObject({
      name: 'BCA',
      group: 'Rekening Bank',
      balance: 250000,
    });
    expect(reloaded.settings.targetLayout).toBe('2-col');
    expect(reloaded.settings.merintisStartDate).toBe('2026-12-01');
    expect(reloaded.settings.merintisTotalDays).toBe(90);
    expect(reloaded.categories.find((c) => c.id === 'cat-custom-parkir')?.name).toBe('Parkir Mall');
    expect(reloaded.targets[0].imageDataUrl).toBe(SCHEMA_V2_PAYLOAD.targets[0].imageDataUrl);
    expect(reloaded.transactions).toHaveLength(3);
    expect(reloaded.exportedAt).toBe('2026-12-15T08:00:00+07:00');
  });

  it('handles QuotaExceededError gracefully without crashing or corrupting existing localStorage data', () => {
    const base = createMemoryStorage();
    saveAppData(SCHEMA_V2_PAYLOAD, base);
    const originalRaw = base.getItem(STORAGE_KEY);

    const fullStorage: Storage = {
      ...base,
      get length() {
        return base.length;
      },
      getItem: (key) => base.getItem(key),
      setItem: () => {
        const err = new Error('Quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      },
    };

    // saveAppData throws friendly message & preserves original data
    expect(() => saveAppData(SCHEMA_V2_PAYLOAD, fullStorage)).toThrow(/Penyimpanan browser penuh/);
    expect(base.getItem(STORAGE_KEY)).toBe(originalRaw);

    // importAppDataFromJson returns { ok: false } instead of crashing & preserves original data
    const importRes = importAppDataFromJson(exportAppDataToJson(SCHEMA_V2_PAYLOAD), fullStorage);
    expect(importRes.ok).toBe(false);
    if (!importRes.ok) {
      expect(importRes.error).toMatch(/Penyimpanan browser penuh/);
    }
    expect(base.getItem(STORAGE_KEY)).toBe(originalRaw);

    // Storage usage meter reports bytes & percentage
    const usage = getStorageUsageInfo(SCHEMA_V2_PAYLOAD);
    expect(usage.usedBytes).toBeGreaterThan(0);
    expect(usage.isNearLimit).toBe(false);
  });

  it('keeps settings.notifications optional and backward-compatible across v2/v2.2/v2.3 while strictly validating when present', () => {
    // Legacy v2 payload without settings.notifications remains 100% valid
    const legacyV2 = structuredClone(SCHEMA_V2_PAYLOAD);
    delete legacyV2.settings.notifications;
    const legacyRes = validateAppData(legacyV2);
    expect(legacyRes.ok).toBe(true);
    if (legacyRes.ok) {
      expect(legacyRes.data.settings.notifications).toBeUndefined();
      expect(resolveNotificationSettings(legacyRes.data.settings.notifications)).toEqual(
        DEFAULT_NOTIFICATION_SETTINGS,
      );
    }

    // Legacy v2.2 payload with skipTuesday only (no v2.3 fields) stays 100% valid & maps days cleanly
    const legacyV22AllDays = structuredClone(SCHEMA_V2_PAYLOAD);
    legacyV22AllDays.settings.notifications = {
      dailyReminderEnabled: true,
      dailyReminderTime: '20:00',
      skipTuesday: false,
      weeklyBackupEnabled: false,
    };
    const v22Res = validateAppData(legacyV22AllDays);
    expect(v22Res.ok).toBe(true);
    if (v22Res.ok) {
      const resolved = resolveNotificationSettings(v22Res.data.settings.notifications);
      expect(resolved.dailyReminderDays).toEqual([1, 2, 3, 4, 5, 6, 7]);
      expect(resolved.skipTuesday).toBe(false);
      expect(resolved.soundMode).toBe('default');
      expect(resolved.weeklyBackupDay).toBe(1);
      expect(resolved.weeklyBackupTime).toBe('20:30');
    }

    // Full v2.3 notifications round-trips cleanly through export & import
    const storage = createMemoryStorage();
    const withNotif = structuredClone(SCHEMA_V2_PAYLOAD);
    withNotif.settings.notifications = {
      dailyReminderEnabled: true,
      dailyReminderTime: '19:30',
      dailyReminderDays: [1, 2, 4, 5, 6, 7],
      skipTuesday: true,
      dailyReminderTitle: 'Catat Narik Hari Ini',
      dailyReminderBody: 'Jangan lupa rekap pemasukan dan bensin.',
      weeklyBackupEnabled: true,
      weeklyBackupDay: 7,
      weeklyBackupTime: '21:00',
      weeklyBackupTitle: 'Backup Sabtu Malam',
      weeklyBackupBody: 'Export file JSON ke Google Drive.',
      soundMode: 'silent',
    };
    const exported = exportAppDataToJson(withNotif);
    const imported = importAppDataFromJson(exported, storage);
    expect(imported.ok).toBe(true);
    expect(loadAppData(storage).settings.notifications).toEqual(withNotif.settings.notifications);

    // Rejects malformed notifications object / invalid time / invalid weekday / invalid soundMode
    const badTime = structuredClone(withNotif);
    badTime.settings.notifications!.dailyReminderTime = '25:99';
    expect(validateAppData(badTime).ok).toBe(false);

    const badWeeklyTime = structuredClone(withNotif);
    badWeeklyTime.settings.notifications!.weeklyBackupTime = '99:00';
    expect(validateAppData(badWeeklyTime).ok).toBe(false);

    const badDays = structuredClone(withNotif);
    badDays.settings.notifications!.dailyReminderDays = [1, 8];
    expect(validateAppData(badDays).ok).toBe(false);

    const badWeeklyDay = structuredClone(withNotif);
    badWeeklyDay.settings.notifications!.weeklyBackupDay = 0;
    expect(validateAppData(badWeeklyDay).ok).toBe(false);

    const badSoundMode = structuredClone(withNotif);
    (badSoundMode.settings.notifications as unknown as Record<string, unknown>).soundMode = 'loud';
    expect(validateAppData(badSoundMode).ok).toBe(false);

    const badBool = structuredClone(withNotif);
    (badBool.settings.notifications as unknown as Record<string, unknown>).skipTuesday = 'yes';
    expect(validateAppData(badBool).ok).toBe(false);

    const badShape = structuredClone(withNotif);
    (badShape.settings as unknown as Record<string, unknown>).notifications = 'invalid';
    expect(validateAppData(badShape).ok).toBe(false);
  });

  it('accepts optional target vault fields and transaction affectsWallet/targetId cleanly', () => {
    const payload = structuredClone(SCHEMA_V2_PAYLOAD);
    payload.targets[0].note = 'Bayar VA';
    payload.targets[0].paidFromVault = true;
    payload.targets[0].actualPaidAmount = 790000;
    payload.transactions[1].affectsWallet = false;
    payload.transactions[1].targetId = 't-1';

    const res = validateAppData(payload);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.targets[0]).toMatchObject({
        note: 'Bayar VA',
        paidFromVault: true,
        actualPaidAmount: 790000,
      });
      expect(res.data.transactions[1]).toMatchObject({
        affectsWallet: false,
        targetId: 't-1',
      });
    }

    const badAffects = structuredClone(payload);
    (badAffects.transactions[1] as unknown as Record<string, unknown>).affectsWallet = 'no';
    expect(validateAppData(badAffects).ok).toBe(false);

    const badPaidAmount = structuredClone(payload);
    badPaidAmount.targets[0].actualPaidAmount = -100;
    expect(validateAppData(badPaidAmount).ok).toBe(false);
  });
});

describe('CSV exports', () => {
  it('exports v2 transactions sorted chronologically with resolved names and formula protection', () => {
    const txs = [
      ...SCHEMA_V2_PAYLOAD.transactions,
      {
        id: 'tx-4',
        type: 'expense' as const,
        amount: 15000,
        date: '2026-12-14',
        time: '09:00',
        categoryId: 'cat-food',
        walletId: 'cash',
        note: '=SUM(A1:A2)',
      },
    ];
    const csv = exportTransactionsToCsv(txs, SCHEMA_V2_PAYLOAD.categories, SCHEMA_V2_PAYLOAD.wallets);
    const lines = csv.split('\n');
    expect(lines[0]).toBe('Tanggal,Jam,Tipe,Nominal,Kategori,Dompet,Dompet Tujuan,Status Hari,Catatan');
    expect(lines[1]).toBe("2026-12-14,09:00,expense,15000,Makan & Jajan,Cash,,,'=SUM(A1:A2)");
    expect(lines[4]).toBe('2026-12-14,19:00,transfer,100000,Transfer,ShopeePay,Bank Jago,,Sisihkan ke brankas');
  });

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
    expect(csv).toContain(",-15000,120000,KURANG TARGET,-135000,'=SUM(A1:A2)");

    const expCsv = exportUnexpectedExpensesToCsv([
      { id: 'e1', date: '2026-12-14', category: 'Lainnya', amount: 10000, note: '+tambahan' },
    ]);
    expect(expCsv).toContain(",10000,'+tambahan");
  });
});

describe('schema v2 backward compatibility & validation for phased targets, off-days, hiatus, and onHold', () => {
  it('accepts legacy v2 JSON without phased targets, weeklyOffDays, hiatusRanges, or target.onHold', () => {
    const res = validateAppData(SCHEMA_V2_PAYLOAD);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.settings.dailyTargetPhases).toBeUndefined();
      expect(res.data.settings.weeklyOffDays).toBeUndefined();
      expect(res.data.settings.hiatusRanges).toBeUndefined();
      expect(res.data.targets[0].onHold).toBeUndefined();
    }
  });

  it('validates and preserves valid phased targets, weeklyOffDays, hiatusRanges, and onHold targets', () => {
    const payload = structuredClone(SCHEMA_V2_PAYLOAD);
    payload.settings.dailyTargetPhases = [
      { id: 'p1', label: 'Fase 1', startDate: '2026-12-20', endDate: '2026-12-25', dailyTarget: 200000 },
    ];
    payload.settings.weeklyOffDays = [5, 5, 1];
    payload.settings.hiatusRanges = [
      { id: 'h1', label: 'GrowClie', startDate: '2027-02-07', endDate: '2027-03-14' },
    ];
    payload.targets[0].onHold = true;

    const res = validateAppData(payload);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.settings.weeklyOffDays).toEqual([1, 5]);
      expect(res.data.settings.dailyTargetPhases).toHaveLength(1);
      expect(res.data.settings.hiatusRanges).toHaveLength(1);
      expect(res.data.targets[0].onHold).toBe(true);
    }
  });

  it('rejects malformed dailyTargetPhases, weeklyOffDays, hiatusRanges, and target.onHold', () => {
    const badPhase = structuredClone(SCHEMA_V2_PAYLOAD);
    badPhase.settings.dailyTargetPhases = [
      { id: 'p1', label: 'Terbalik', startDate: '2026-12-25', endDate: '2026-12-20', dailyTarget: 200000 },
    ];
    expect(validateAppData(badPhase).ok).toBe(false);

    const badOffDay = structuredClone(SCHEMA_V2_PAYLOAD);
    badOffDay.settings.weeklyOffDays = [8];
    expect(validateAppData(badOffDay).ok).toBe(false);

    const badHiatus = structuredClone(SCHEMA_V2_PAYLOAD);
    badHiatus.settings.hiatusRanges = [
      { id: 'h1', label: 'Salah', startDate: '2027-03-14', endDate: '2027-02-07' },
    ];
    expect(validateAppData(badHiatus).ok).toBe(false);

    const badHold = structuredClone(SCHEMA_V2_PAYLOAD) as unknown as Record<string, unknown>;
    (badHold.targets as Record<string, unknown>[])[0].onHold = 'yes';
    expect(validateAppData(badHold).ok).toBe(false);
  });
});

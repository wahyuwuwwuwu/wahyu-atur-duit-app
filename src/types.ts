export const SCHEMA_VERSION = 1 as const;

export const DAY_STATUSES = [
  'Narik',
  'Libur Minggu',
  'Libur Cadangan',
  'Bonus Narik Minggu',
  'Spare / Cadangan',
] as const;

export type DayStatus = (typeof DAY_STATUSES)[number];

export const UNEXPECTED_CATEGORIES = [
  'Servis / Ban Bocor',
  'Kebutuhan Pribadi',
  'Makan / Jajan Ekstra',
  'Keluarga / Darurat',
  'Tagihan / Admin',
  'Lainnya',
] as const;

export type UnexpectedCategory = (typeof UNEXPECTED_CATEGORIES)[number];

export const THEMES = ['light', 'dark'] as const;

export type ThemeMode = (typeof THEMES)[number];

export interface AppSettings {
  dailyTarget: number;
  targetActiveDays: number;
  theme: ThemeMode;
}

export interface Wallet {
  id: string;
  name: string;
  group: string;
  balance: number;
  note: string;
  updatedAt: string;
}

export interface FinancialTarget {
  id: string;
  order: number;
  name: string;
  deadline: string;
  amount: number;
  executed: boolean;
  executedAt: string | null;
}

export interface DailyLog {
  id: string;
  date: string;
  dayStatus: DayStatus;
  shopeeIncome: number;
  extraIncome: number;
  expenseOperational: number;
  expenseFood: number;
  note: string;
}

export interface UnexpectedExpense {
  id: string;
  date: string;
  category: UnexpectedCategory;
  amount: number;
  note: string;
}

export interface AppData {
  schemaVersion: typeof SCHEMA_VERSION;
  exportedAt: string;
  settings: AppSettings;
  wallets: Wallet[];
  targets: FinancialTarget[];
  dailyLogs: DailyLog[];
  unexpectedExpenses: UnexpectedExpense[];
}

export type DailyTargetStatus = 'TERCAPAI' | 'KURANG TARGET' | 'BONUS LIBUR' | 'LIBUR';

export interface DailyLogSummary {
  grossIncome: number;
  routineExpense: number;
  netIncome: number;
  targetNet: number;
  targetDiff: number;
  targetStatus: DailyTargetStatus;
}

export type TargetAllocationStatus = 'SELESAI' | 'NONAKTIF' | 'SIAP BAYAR' | 'PROSES' | 'ANTRI';

export interface TargetWaterfallItem {
  target: FinancialTarget;
  allocated: number;
  remaining: number;
  progressPercent: number;
  status: TargetAllocationStatus;
}

export type ReconciliationStatus = 'KLOP' | 'LEBIH' | 'BOCOR';

export interface WalletWithShare {
  wallet: Wallet;
  sharePercent: number;
}

export interface WalletGroupSummary {
  group: string;
  balance: number;
  sharePercent: number;
  wallets: Wallet[];
}

export interface WalletReconciliation {
  totalRealMoney: number;
  availableBalance: number;
  diff: number;
  status: ReconciliationStatus;
  message: string;
  wallets: WalletWithShare[];
  groups: WalletGroupSummary[];
}

export interface FinanceSummary {
  totalDailyNet: number;
  totalRoutineExpense: number;
  totalUnexpectedExpense: number;
  totalExpense: number;
  totalNetCollected: number;
  totalExecutedTargets: number;
  availableBalance: number;
  totalTargetsAmount: number;
  overallProgressPercent: number;
  activeWorkDays: number;
}

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

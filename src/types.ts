export const LEGACY_SCHEMA_VERSION = 1 as const;
export const SCHEMA_VERSION = 2 as const;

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

export const TARGET_LAYOUTS = ['1-col', '2-col'] as const;

export type TargetLayout = (typeof TARGET_LAYOUTS)[number];

export const TRANSACTION_TYPES = ['income', 'expense', 'transfer'] as const;

export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const CATEGORY_TYPES = ['income', 'expense'] as const;

export type CategoryType = (typeof CATEGORY_TYPES)[number];

export const CATEGORY_ICON_KEYS = [
  'bike',
  'coins',
  'wallet',
  'briefcase',
  'gift',
  'trending-up',
  'fuel',
  'utensils',
  'coffee',
  'wrench',
  'shopping-bag',
  'home',
  'heart',
  'receipt',
  'phone',
  'shield',
  'car',
  'bus',
  'zap',
  'book',
  'shirt',
  'pill',
  'users',
  'sparkles',
  'tag',
  'credit-card',
] as const;

export type CategoryIconKey = (typeof CATEGORY_ICON_KEYS)[number];

export const CATEGORY_COLOR_PRESETS = [
  'orange',
  'emerald',
  'amber',
  'rose',
  'sky',
  'violet',
  'teal',
  'stone',
] as const;

export type CategoryColorPreset = (typeof CATEGORY_COLOR_PRESETS)[number];

export const NOTIFICATION_SOUND_MODES = ['default', 'silent'] as const;

export type NotificationSoundMode = (typeof NOTIFICATION_SOUND_MODES)[number];

export interface NotificationSettings {
  dailyReminderEnabled: boolean;
  dailyReminderTime: string;
  dailyReminderDays?: number[];
  skipTuesday?: boolean;
  dailyReminderTitle?: string;
  dailyReminderBody?: string;
  weeklyBackupEnabled: boolean;
  weeklyBackupDay?: number;
  weeklyBackupTime?: string;
  weeklyBackupTitle?: string;
  weeklyBackupBody?: string;
  soundMode?: NotificationSoundMode;
}

export interface ResolvedNotificationSettings {
  dailyReminderEnabled: boolean;
  dailyReminderTime: string;
  dailyReminderDays: number[];
  skipTuesday: boolean;
  dailyReminderTitle: string;
  dailyReminderBody: string;
  weeklyBackupEnabled: boolean;
  weeklyBackupDay: number;
  weeklyBackupTime: string;
  weeklyBackupTitle: string;
  weeklyBackupBody: string;
  soundMode: NotificationSoundMode;
}

export interface DailyTargetPhase {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  dailyTarget: number;
}

export interface HiatusRange {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
}

export interface AppSettings {
  dailyTarget: number;
  targetActiveDays: number;
  theme: ThemeMode;
  targetLayout: TargetLayout;
  merintisStartDate: string;
  merintisTotalDays: number;
  dailyTargetPhases?: DailyTargetPhase[];
  weeklyOffDays?: number[];
  hiatusRanges?: HiatusRange[];
  lastExportedAt?: string;
  notifications?: NotificationSettings;
}

export interface LegacyAppSettingsV1 {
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
  imageDataUrl?: string;
  note?: string;
  paidFromVault?: boolean;
  actualPaidAmount?: number;
  onHold?: boolean;
}

export interface Category {
  id: string;
  name: string;
  type: CategoryType;
  icon: CategoryIconKey;
  color: CategoryColorPreset;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  date: string;
  time: string;
  categoryId: string;
  walletId: string;
  toWalletId?: string;
  note: string;
  dayStatus?: DayStatus;
  affectsWallet?: boolean;
  targetId?: string;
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

export interface AppDataV1 {
  schemaVersion: typeof LEGACY_SCHEMA_VERSION;
  exportedAt: string;
  settings: LegacyAppSettingsV1;
  wallets: Wallet[];
  targets: FinancialTarget[];
  dailyLogs: DailyLog[];
  unexpectedExpenses: UnexpectedExpense[];
}

export interface AppData {
  schemaVersion: typeof SCHEMA_VERSION;
  exportedAt: string;
  settings: AppSettings;
  wallets: Wallet[];
  targets: FinancialTarget[];
  categories: Category[];
  transactions: Transaction[];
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

export type TargetAllocationStatus =
  | 'SELESAI'
  | 'HOLD'
  | 'NONAKTIF'
  | 'SIAP BAYAR'
  | 'PROSES'
  | 'ANTRI';

export interface ResolvedDailyTarget {
  date: string;
  targetAmount: number;
  isOffDay: boolean;
  isHiatus: boolean;
  isWeeklyOffDay: boolean;
  phaseLabel: string | null;
  hiatusLabel: string | null;
}

export interface PhasedProjectionPhaseBreakdown {
  phase: DailyTargetPhase;
  workDays: number;
  offDays: number;
  projectedIncome: number;
}

export interface PhasedProjectionSummary {
  hasPhases: boolean;
  planStartDate: string;
  planEndDate: string;
  totalWorkDays: number;
  totalOffDays: number;
  totalProjectedIncome: number;
  remainingWorkDays: number;
  remainingProjectedIncome: number;
  projectedTotalFunds: number;
  phases: PhasedProjectionPhaseBreakdown[];
}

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

export interface TransactionSummary {
  totalIncome: number;
  totalExpense: number;
  totalTransfer: number;
  netFlow: number;
  routineExpense: number;
  unexpectedExpense: number;
  byCategory: Record<string, number>;
}

export interface MerintisProgress {
  startDate: string;
  totalDays: number;
  elapsedDays: number;
  activeWorkDays: number;
  remainingDays: number;
  calendarRemainingDays: number;
  progressPercent: number;
  calendarProgressPercent: number;
  isCompleted: boolean;
}

export interface TargetPhaseEstimate {
  workDaysNeeded: number;
  estimatedDate: string | null;
  phaseLabel: string | null;
}

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

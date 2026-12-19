import { ROUTINE_EXPENSE_CATEGORY_IDS } from '../data/seedCategories';
import type {
  AppSettings,
  DailyLog,
  DailyLogSummary,
  DailyTargetStatus,
  FinancialTarget,
  FinanceSummary,
  MerintisProgress,
  PhasedProjectionPhaseBreakdown,
  PhasedProjectionSummary,
  ReconciliationStatus,
  ResolvedDailyTarget,
  TargetAllocationStatus,
  TargetPhaseEstimate,
  TargetWaterfallItem,
  Transaction,
  TransactionSummary,
  UnexpectedExpense,
  Wallet,
  WalletGroupSummary,
  WalletReconciliation,
} from '../types';

export const PRIMARY_VAULT_WALLET_ID = 'jago' as const;

export function isPrimaryVaultWallet(walletId: string): boolean {
  return walletId === PRIMARY_VAULT_WALLET_ID;
}

export interface VaultBalancesSummary {
  vaultWallet: Wallet | null;
  vaultBalance: number;
  outsideBalance: number;
  totalNetWorth: number;
  vaultSharePercent: number;
  outsideSharePercent: number;
}

export function getVaultBalances(wallets: readonly Wallet[]): VaultBalancesSummary {
  const vaultWallet = wallets.find((w) => w.id === PRIMARY_VAULT_WALLET_ID) ?? null;
  const vaultBalance = vaultWallet?.balance ?? 0;
  let outsideBalance = 0;
  for (const w of wallets) {
    if (w.id !== PRIMARY_VAULT_WALLET_ID) {
      outsideBalance += w.balance;
    }
  }
  const totalNetWorth = vaultBalance + outsideBalance;
  return {
    vaultWallet,
    vaultBalance,
    outsideBalance,
    totalNetWorth,
    vaultSharePercent: sharePercent(vaultBalance, totalNetWorth),
    outsideSharePercent: sharePercent(outsideBalance, totalNetWorth),
  };
}

export function formatRupiah(amount: number): string {
  const value = Math.trunc(amount);
  const sign = value < 0 ? '-' : '';
  const digits = Math.abs(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}Rp${digits}`;
}

export function calculateDailyLogSummary(
  log: DailyLog,
  dailyTarget = 120000,
): DailyLogSummary {
  const targetNet = log.dayStatus === 'Narik' ? dailyTarget : 0;
  const grossIncome = log.shopeeIncome + log.extraIncome;
  const routineExpense = log.expenseOperational + log.expenseFood;
  const netIncome = grossIncome - routineExpense;
  const targetDiff = netIncome - targetNet;

  let targetStatus: DailyTargetStatus;
  if (targetNet > 0) {
    targetStatus = netIncome >= targetNet ? 'TERCAPAI' : 'KURANG TARGET';
  } else {
    targetStatus = netIncome > 0 ? 'BONUS LIBUR' : 'LIBUR';
  }

  return {
    grossIncome,
    routineExpense,
    netIncome,
    targetNet,
    targetDiff,
    targetStatus,
  };
}

export function calculateTransactionSummary(
  transactions: readonly Transaction[],
): TransactionSummary {
  let totalIncome = 0;
  let totalExpense = 0;
  let totalTransfer = 0;
  let routineExpense = 0;
  const byCategory: Record<string, number> = {};

  for (const tx of transactions) {
    if (tx.type === 'income') {
      totalIncome += tx.amount;
      if (tx.categoryId) {
        byCategory[tx.categoryId] = (byCategory[tx.categoryId] ?? 0) + tx.amount;
      }
    } else if (tx.type === 'expense') {
      // Exclude target-execution expenses so paying a financial target doesn't inflate operational spend radar
      if (tx.targetId) continue;
      totalExpense += tx.amount;
      if (ROUTINE_EXPENSE_CATEGORY_IDS.has(tx.categoryId)) {
        routineExpense += tx.amount;
      }
      if (tx.categoryId) {
        byCategory[tx.categoryId] = (byCategory[tx.categoryId] ?? 0) + tx.amount;
      }
    } else if (tx.type === 'transfer') {
      totalTransfer += tx.amount;
    }
  }

  return {
    totalIncome,
    totalExpense,
    totalTransfer,
    netFlow: totalIncome - totalExpense,
    routineExpense,
    unexpectedExpense: totalExpense - routineExpense,
    byCategory,
  };
}

export interface FinanceSummaryInput {
  settings: Pick<AppSettings, 'dailyTarget'> & Partial<AppSettings>;
  targets: readonly FinancialTarget[];
  wallets?: readonly Wallet[];
  transactions?: readonly Transaction[];
  dailyLogs?: readonly DailyLog[];
  unexpectedExpenses?: readonly UnexpectedExpense[];
}

export function calculateFinanceSummary(data: FinanceSummaryInput): FinanceSummary {
  const hasTransactions = data.transactions !== undefined && data.transactions.length > 0;
  const hasLegacy =
    (data.dailyLogs !== undefined && data.dailyLogs.length > 0) ||
    (data.unexpectedExpenses !== undefined && data.unexpectedExpenses.length > 0);

  let totalDailyNet = 0;
  let totalRoutineExpense = 0;
  let totalUnexpectedExpense = 0;
  let totalExpense = 0;
  let totalNetCollected = 0;
  let activeWorkDays = 0;

  if (hasTransactions || !hasLegacy) {
    const txs = data.transactions ?? [];
    const txSummary = calculateTransactionSummary(txs);
    totalRoutineExpense = txSummary.routineExpense;
    totalUnexpectedExpense = txSummary.unexpectedExpense;
    totalExpense = txSummary.totalExpense;
    totalDailyNet = txSummary.totalIncome - txSummary.routineExpense;
    totalNetCollected = txSummary.netFlow;

    // Count distinct work dates where Narik / Bonus Narik Minggu or cat-shopee income yielded positive daily net
    const dayMap = new Map<string, { income: number; routine: number; isWorkDay: boolean }>();
    for (const tx of txs) {
      if (tx.type === 'transfer') continue;
      if (tx.type === 'expense' && tx.targetId) continue;
      let entry = dayMap.get(tx.date);
      if (!entry) {
        entry = { income: 0, routine: 0, isWorkDay: false };
        dayMap.set(tx.date, entry);
      }
      if (tx.type === 'income') {
        entry.income += tx.amount;
        if (tx.categoryId === 'cat-shopee') {
          entry.isWorkDay = true;
        }
      } else if (tx.type === 'expense' && ROUTINE_EXPENSE_CATEGORY_IDS.has(tx.categoryId)) {
        entry.routine += tx.amount;
      }
      if (tx.dayStatus === 'Narik' || tx.dayStatus === 'Bonus Narik Minggu') {
        entry.isWorkDay = true;
      }
    }
    for (const entry of dayMap.values()) {
      if (entry.isWorkDay && entry.income - entry.routine > 0) {
        activeWorkDays += 1;
      }
    }
  } else {
    const logs = data.dailyLogs ?? [];
    const unexpected = data.unexpectedExpenses ?? [];

    for (const log of logs) {
      const summary = calculateDailyLogSummary(log, data.settings.dailyTarget);
      totalDailyNet += summary.netIncome;
      totalRoutineExpense += summary.routineExpense;
      if (
        (log.dayStatus === 'Narik' || log.dayStatus === 'Bonus Narik Minggu') &&
        summary.netIncome > 0
      ) {
        activeWorkDays += 1;
      }
    }

    totalUnexpectedExpense = unexpected.reduce((sum, item) => sum + item.amount, 0);
    totalExpense = totalRoutineExpense + totalUnexpectedExpense;
    totalNetCollected = totalDailyNet - totalUnexpectedExpense;
  }

  let totalExecutedTargets = 0;
  let totalTargetsAmount = 0;
  for (const target of data.targets) {
    if (target.onHold && !target.executed) continue;
    totalTargetsAmount += target.amount;
    if (target.executed) {
      totalExecutedTargets += target.actualPaidAmount ?? target.amount;
    }
  }

  const hasWallets = data.wallets !== undefined;
  const vaultBalance = hasWallets ? getVaultBalances(data.wallets!).vaultBalance : 0;
  const availableBalance = hasWallets
    ? vaultBalance
    : totalNetCollected - totalExecutedTargets;
  const overallProgressPercent =
    totalTargetsAmount > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(
              ((hasWallets ? totalExecutedTargets + vaultBalance : totalNetCollected) /
                totalTargetsAmount) *
                100,
            ),
          ),
        )
      : 0;

  return {
    totalDailyNet,
    totalRoutineExpense,
    totalUnexpectedExpense,
    totalExpense,
    totalNetCollected,
    totalExecutedTargets,
    availableBalance,
    totalTargetsAmount,
    overallProgressPercent,
    activeWorkDays,
  };
}

export function applyTransactionToWallets(
  wallets: readonly Wallet[],
  tx: Transaction,
  updatedAt: string,
): Wallet[] {
  if (tx.affectsWallet === false) return wallets.map((w) => ({ ...w }));
  const amount = Math.max(0, Math.trunc(tx.amount));
  if (amount === 0) return wallets.map((w) => ({ ...w }));

  if (tx.type === 'income') {
    return wallets.map((wallet) =>
      wallet.id === tx.walletId
        ? { ...wallet, balance: wallet.balance + amount, updatedAt }
        : { ...wallet },
    );
  }

  if (tx.type === 'expense') {
    return wallets.map((wallet) =>
      wallet.id === tx.walletId
        ? { ...wallet, balance: Math.max(0, wallet.balance - amount), updatedAt }
        : { ...wallet },
    );
  }

  // transfer
  if (!tx.toWalletId || tx.toWalletId === tx.walletId) {
    return wallets.map((w) => ({ ...w }));
  }

  return wallets.map((wallet) => {
    if (wallet.id === tx.walletId) {
      return { ...wallet, balance: Math.max(0, wallet.balance - amount), updatedAt };
    }
    if (wallet.id === tx.toWalletId) {
      return { ...wallet, balance: wallet.balance + amount, updatedAt };
    }
    return { ...wallet };
  });
}

export function revertTransactionFromWallets(
  wallets: readonly Wallet[],
  tx: Transaction,
  updatedAt: string,
): Wallet[] {
  if (tx.affectsWallet === false) return wallets.map((w) => ({ ...w }));
  const amount = Math.max(0, Math.trunc(tx.amount));
  if (amount === 0) return wallets.map((w) => ({ ...w }));

  if (tx.type === 'income') {
    return wallets.map((wallet) =>
      wallet.id === tx.walletId
        ? { ...wallet, balance: Math.max(0, wallet.balance - amount), updatedAt }
        : { ...wallet },
    );
  }

  if (tx.type === 'expense') {
    return wallets.map((wallet) =>
      wallet.id === tx.walletId
        ? { ...wallet, balance: wallet.balance + amount, updatedAt }
        : { ...wallet },
    );
  }

  // transfer reverse
  if (!tx.toWalletId || tx.toWalletId === tx.walletId) {
    return wallets.map((w) => ({ ...w }));
  }

  return wallets.map((wallet) => {
    if (wallet.id === tx.walletId) {
      return { ...wallet, balance: wallet.balance + amount, updatedAt };
    }
    if (wallet.id === tx.toWalletId) {
      return { ...wallet, balance: Math.max(0, wallet.balance - amount), updatedAt };
    }
    return { ...wallet };
  });
}

export function addTransactionWithWalletSync(
  state: { transactions: readonly Transaction[]; wallets: readonly Wallet[] },
  tx: Transaction,
  updatedAt: string,
): { transactions: Transaction[]; wallets: Wallet[] } {
  return {
    transactions: [...state.transactions, { ...tx }],
    wallets: applyTransactionToWallets(state.wallets, tx, updatedAt),
  };
}

export function addBatchTransactionsWithWalletSync(
  state: { transactions: readonly Transaction[]; wallets: readonly Wallet[] },
  newTransactions: readonly Transaction[],
  updatedAt: string,
): { transactions: Transaction[]; wallets: Wallet[] } {
  let wallets = state.wallets.map((w) => ({ ...w }));
  for (const tx of newTransactions) {
    wallets = applyTransactionToWallets(wallets, tx, updatedAt);
  }
  return {
    transactions: [...state.transactions, ...newTransactions.map((tx) => ({ ...tx }))],
    wallets,
  };
}

export interface GrossRecapCommitInput {
  baseWalletBalances: Record<string, number>;
  newTransactions: readonly Transaction[];
}

export function applyGrossRecapToState(
  state: { transactions: readonly Transaction[]; wallets: readonly Wallet[] },
  input: GrossRecapCommitInput,
  updatedAt: string,
): { transactions: Transaction[]; wallets: Wallet[] } {
  const baseWallets = state.wallets.map((wallet) => {
    const edited = input.baseWalletBalances[wallet.id];
    if (edited !== undefined && Number.isSafeInteger(edited) && edited >= 0 && edited !== wallet.balance) {
      return { ...wallet, balance: edited, updatedAt };
    }
    return { ...wallet };
  });

  return addBatchTransactionsWithWalletSync(
    { transactions: state.transactions, wallets: baseWallets },
    input.newTransactions,
    updatedAt,
  );
}

export function updateTransactionWithWalletSync(
  state: { transactions: readonly Transaction[]; wallets: readonly Wallet[] },
  oldTxId: string,
  nextTx: Transaction,
  updatedAt: string,
): { transactions: Transaction[]; wallets: Wallet[] } {
  const oldTx = state.transactions.find((t) => t.id === oldTxId);
  if (!oldTx) {
    return {
      transactions: state.transactions.map((t) => ({ ...t })),
      wallets: state.wallets.map((w) => ({ ...w })),
    };
  }

  const reverted = revertTransactionFromWallets(state.wallets, oldTx, updatedAt);
  const syncedWallets = applyTransactionToWallets(reverted, nextTx, updatedAt);
  return {
    transactions: state.transactions.map((t) => (t.id === oldTxId ? { ...nextTx } : { ...t })),
    wallets: syncedWallets,
  };
}

export function deleteTransactionWithWalletSync(
  state: { transactions: readonly Transaction[]; wallets: readonly Wallet[] },
  txId: string,
  updatedAt: string,
): { transactions: Transaction[]; wallets: Wallet[] } {
  const oldTx = state.transactions.find((t) => t.id === txId);
  if (!oldTx) {
    return {
      transactions: state.transactions.map((t) => ({ ...t })),
      wallets: state.wallets.map((w) => ({ ...w })),
    };
  }

  return {
    transactions: state.transactions.filter((t) => t.id !== txId),
    wallets: revertTransactionFromWallets(state.wallets, oldTx, updatedAt),
  };
}

export function adjustWalletBalance(
  wallets: readonly Wallet[],
  walletId: string,
  actualBalance: number,
  updatedAt: string,
  note?: string,
): { wallets: Wallet[]; diff: number } {
  const nextBalance = Math.max(0, Math.trunc(actualBalance));
  let diff = 0;

  const updated = wallets.map((wallet) => {
    if (wallet.id !== walletId) return { ...wallet };
    diff = nextBalance - wallet.balance;
    return {
      ...wallet,
      balance: nextBalance,
      note: note !== undefined ? note : wallet.note,
      updatedAt,
    };
  });

  return { wallets: updated, diff };
}

function parseUtcDayMs(isoDate: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt.getTime();
}

function formatUtcIsoDate(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getIsoWeekdayNumber(isoDate: string): number | null {
  const ms = parseUtcDayMs(isoDate);
  if (ms === null) return null;
  // 1 = Minggu .. 7 = Sabtu (aligned with Capacitor LocalNotifications Weekday)
  return new Date(ms).getUTCDay() + 1;
}

export type DailyTargetSettingsSlice = Pick<AppSettings, 'dailyTarget'> &
  Partial<Pick<AppSettings, 'dailyTargetPhases' | 'weeklyOffDays' | 'hiatusRanges'>>;

export function resolveDailyTargetForDate(
  dateIso: string,
  settings: DailyTargetSettingsSlice,
): ResolvedDailyTarget {
  const hiatusRanges = settings.hiatusRanges ?? [];
  for (const range of hiatusRanges) {
    if (range.startDate <= dateIso && dateIso <= range.endDate) {
      return {
        date: dateIso,
        targetAmount: 0,
        isOffDay: true,
        isHiatus: true,
        isWeeklyOffDay: false,
        phaseLabel: null,
        hiatusLabel: range.label,
      };
    }
  }

  const weekday = getIsoWeekdayNumber(dateIso);
  const weeklyOffDays = settings.weeklyOffDays ?? [];
  if (weekday !== null && weeklyOffDays.includes(weekday)) {
    return {
      date: dateIso,
      targetAmount: 0,
      isOffDay: true,
      isHiatus: false,
      isWeeklyOffDay: true,
      phaseLabel: null,
      hiatusLabel: null,
    };
  }

  const phases = settings.dailyTargetPhases ?? [];
  for (const phase of phases) {
    if (phase.startDate <= dateIso && dateIso <= phase.endDate) {
      return {
        date: dateIso,
        targetAmount: Math.max(0, Math.trunc(phase.dailyTarget)),
        isOffDay: false,
        isHiatus: false,
        isWeeklyOffDay: false,
        phaseLabel: phase.label,
        hiatusLabel: null,
      };
    }
  }

  return {
    date: dateIso,
    targetAmount: Math.max(0, Math.trunc(settings.dailyTarget)),
    isOffDay: false,
    isHiatus: false,
    isWeeklyOffDay: false,
    phaseLabel: null,
    hiatusLabel: null,
  };
}

// Guard upper bound so extreme date spans in imported JSON cannot freeze the main thread
const MAX_PROJECTION_DAYS = 1095;

export function calculatePhasedProjection(params: {
  settings: DailyTargetSettingsSlice;
  currentFunds: number;
  today?: string;
  todayLoggedNet?: number;
}): PhasedProjectionSummary {
  const phases = [...(params.settings.dailyTargetPhases ?? [])].sort((a, b) =>
    a.startDate.localeCompare(b.startDate),
  );
  const currentFunds = Math.trunc(params.currentFunds);

  if (phases.length === 0) {
    return {
      hasPhases: false,
      planStartDate: '',
      planEndDate: '',
      totalWorkDays: 0,
      totalOffDays: 0,
      totalProjectedIncome: 0,
      remainingWorkDays: 0,
      remainingProjectedIncome: 0,
      projectedTotalFunds: currentFunds,
      phases: [],
    };
  }

  const breakdowns: PhasedProjectionPhaseBreakdown[] = [];
  let planStartDate = phases[0].startDate;
  let planEndDate = phases[0].endDate;

  for (const phase of phases) {
    if (phase.startDate < planStartDate) planStartDate = phase.startDate;
    if (phase.endDate > planEndDate) planEndDate = phase.endDate;

    const startMs = parseUtcDayMs(phase.startDate);
    const endMs = parseUtcDayMs(phase.endDate);
    let workDays = 0;
    let offDays = 0;
    let projectedIncome = 0;

    if (startMs !== null && endMs !== null && endMs >= startMs) {
      const spanDays = Math.min(
        MAX_PROJECTION_DAYS,
        Math.floor((endMs - startMs) / 86_400_000) + 1,
      );
      for (let i = 0; i < spanDays; i += 1) {
        const iso = formatUtcIsoDate(startMs + i * 86_400_000);
        const resolved = resolveDailyTargetForDate(iso, params.settings);
        if (resolved.isOffDay) {
          offDays += 1;
        } else {
          workDays += 1;
          projectedIncome += resolved.targetAmount;
        }
      }
    }

    breakdowns.push({ phase, workDays, offDays, projectedIncome });
  }

  // Deduplicate calendar dates across phases for accurate overall & remaining totals
  const planStartMs = parseUtcDayMs(planStartDate);
  const planEndMs = parseUtcDayMs(planEndDate);
  let totalWorkDays = 0;
  let totalOffDays = 0;
  let totalProjectedIncome = 0;
  let remainingWorkDays = 0;
  let remainingProjectedIncome = 0;

  const todayIso = params.today && parseUtcDayMs(params.today) !== null ? params.today : null;
  const todayLoggedNet = Math.max(0, Math.trunc(params.todayLoggedNet ?? 0));

  if (planStartMs !== null && planEndMs !== null && planEndMs >= planStartMs) {
    const spanDays = Math.min(
      MAX_PROJECTION_DAYS,
      Math.floor((planEndMs - planStartMs) / 86_400_000) + 1,
    );
    for (let i = 0; i < spanDays; i += 1) {
      const iso = formatUtcIsoDate(planStartMs + i * 86_400_000);
      const inAnyPhase = phases.some((p) => p.startDate <= iso && iso <= p.endDate);
      if (!inAnyPhase) continue;

      const resolved = resolveDailyTargetForDate(iso, params.settings);
      if (resolved.isOffDay) {
        totalOffDays += 1;
        continue;
      }

      totalWorkDays += 1;
      totalProjectedIncome += resolved.targetAmount;

      if (!todayIso || iso > todayIso) {
        remainingWorkDays += 1;
        remainingProjectedIncome += resolved.targetAmount;
      } else if (iso === todayIso) {
        const remainingToday = Math.max(0, resolved.targetAmount - todayLoggedNet);
        if (remainingToday > 0) {
          remainingWorkDays += 1;
          remainingProjectedIncome += remainingToday;
        }
      }
    }
  }

  return {
    hasPhases: true,
    planStartDate,
    planEndDate,
    totalWorkDays,
    totalOffDays,
    totalProjectedIncome,
    remainingWorkDays,
    remainingProjectedIncome,
    projectedTotalFunds: currentFunds + remainingProjectedIncome,
    phases: breakdowns,
  };
}

export function estimateTargetCompletionByPhases(params: {
  remainingAmount: number;
  today: string;
  settings: DailyTargetSettingsSlice;
  todayLoggedNet?: number;
}): TargetPhaseEstimate {
  const needed = Math.max(0, Math.trunc(params.remainingAmount));
  if (needed === 0) {
    return { workDaysNeeded: 0, estimatedDate: params.today, phaseLabel: null };
  }

  const startMs = parseUtcDayMs(params.today);
  if (startMs === null) {
    const fallbackDaily = Math.max(0, Math.trunc(params.settings.dailyTarget));
    return {
      workDaysNeeded: fallbackDaily > 0 ? Math.ceil(needed / fallbackDaily) : 0,
      estimatedDate: null,
      phaseLabel: null,
    };
  }

  const phases = [...(params.settings.dailyTargetPhases ?? [])].sort((a, b) =>
    a.startDate.localeCompare(b.startDate),
  );
  // If today is before the first scheduled phase start, start simulation from the phase start date
  const firstPhaseStartMs =
    phases.length > 0 ? parseUtcDayMs(phases[0].startDate) : null;
  const simStartMs =
    firstPhaseStartMs !== null && firstPhaseStartMs > startMs ? firstPhaseStartMs : startMs;

  const todayLoggedNet = Math.max(0, Math.trunc(params.todayLoggedNet ?? 0));
  let accumulated = 0;
  let workDaysNeeded = 0;
  let lastPhaseLabel: string | null = null;
  const maxDays = 730;

  for (let i = 0; i < maxDays; i += 1) {
    const iso = formatUtcIsoDate(simStartMs + i * 86_400_000);
    const resolved = resolveDailyTargetForDate(iso, params.settings);
    if (resolved.isOffDay || resolved.targetAmount <= 0) continue;

    const dayGain =
      iso === params.today
        ? Math.max(0, resolved.targetAmount - todayLoggedNet)
        : resolved.targetAmount;
    if (dayGain <= 0) continue;

    workDaysNeeded += 1;
    accumulated += dayGain;
    lastPhaseLabel = resolved.phaseLabel;

    if (accumulated >= needed) {
      return {
        workDaysNeeded,
        estimatedDate: iso,
        phaseLabel: lastPhaseLabel,
      };
    }
  }

  return { workDaysNeeded: 0, estimatedDate: null, phaseLabel: lastPhaseLabel };
}

export function daysBetweenIsoDates(fromIso: string, toIso: string): number | null {
  const fromMs = parseUtcDayMs(fromIso.slice(0, 10));
  const toMs = parseUtcDayMs(toIso.slice(0, 10));
  if (fromMs === null || toMs === null) return null;
  return Math.floor((toMs - fromMs) / 86_400_000);
}

export function calculateMerintisProgress(params: {
  startDate: string;
  totalDays: number;
  today: string;
  activeWorkDays: number;
}): MerintisProgress {
  const totalDays = Math.max(0, Math.trunc(params.totalDays));
  const activeWorkDays = Math.max(0, Math.trunc(params.activeWorkDays));
  const startMs = parseUtcDayMs(params.startDate);
  const todayMs = parseUtcDayMs(params.today);

  let elapsedDays = 0;
  if (startMs !== null && todayMs !== null && todayMs >= startMs) {
    elapsedDays = Math.floor((todayMs - startMs) / 86_400_000) + 1;
  }

  const remainingDays = Math.max(0, totalDays - activeWorkDays);
  const calendarRemainingDays = Math.max(0, totalDays - elapsedDays);
  const progressPercent =
    totalDays > 0
      ? Math.min(100, Math.max(0, Math.round((activeWorkDays / totalDays) * 100)))
      : 0;
  const calendarProgressPercent =
    totalDays > 0
      ? Math.min(100, Math.max(0, Math.round((elapsedDays / totalDays) * 100)))
      : 0;

  return {
    startDate: params.startDate,
    totalDays,
    elapsedDays,
    activeWorkDays,
    remainingDays,
    calendarRemainingDays,
    progressPercent,
    calendarProgressPercent,
    isCompleted: totalDays > 0 && activeWorkDays >= totalDays,
  };
}

export function calculateTargetWaterfall(
  targets: readonly FinancialTarget[],
  availableBalance: number,
): TargetWaterfallItem[] {
  const ordered = [...targets].sort((a, b) => a.order - b.order);
  let previousUnexecutedSum = 0;

  return ordered.map((target) => {
    if (target.executed) {
      return {
        target,
        allocated: target.amount,
        remaining: 0,
        progressPercent: 100,
        status: 'SELESAI' as TargetAllocationStatus,
      };
    }

    if (target.onHold) {
      return {
        target,
        allocated: 0,
        remaining: target.amount,
        progressPercent: 0,
        status: 'HOLD' as TargetAllocationStatus,
      };
    }

    if (target.amount <= 0) {
      return {
        target,
        allocated: 0,
        remaining: 0,
        progressPercent: 0,
        status: 'NONAKTIF' as TargetAllocationStatus,
      };
    }

    const allocated = Math.max(
      0,
      Math.min(target.amount, availableBalance - previousUnexecutedSum),
    );
    previousUnexecutedSum += target.amount;

    const remaining = target.amount - allocated;
    const progressPercent = Math.min(100, Math.round((allocated / target.amount) * 100));

    let status: TargetAllocationStatus;
    if (allocated >= target.amount) {
      status = 'SIAP BAYAR';
    } else if (allocated > 0) {
      status = 'PROSES';
    } else {
      status = 'ANTRI';
    }

    return {
      target,
      allocated,
      remaining,
      progressPercent,
      status,
    };
  });
}

function sharePercent(part: number, total: number): number {
  if (total <= 0 || part <= 0) return 0;
  return Math.round((part / total) * 1000) / 10;
}

export function calculateWalletReconciliation(
  wallets: readonly Wallet[],
  availableBalance: number,
): WalletReconciliation {
  const totalRealMoney = wallets.reduce((sum, wallet) => sum + wallet.balance, 0);
  const diff = totalRealMoney - availableBalance;

  let status: ReconciliationStatus;
  let message: string;
  if (diff === 0) {
    status = 'KLOP';
    message = 'KLOP 100% (Rp0)';
  } else if (diff > 0) {
    status = 'LEBIH';
    message = `LEBIH ${formatRupiah(diff)} — Sisa uang sebelumnya / tambahan belum dicatat`;
  } else {
    status = 'BOCOR';
    message = `BOCOR / KURANG ${formatRupiah(Math.abs(diff))} — Ada pengeluaran yang belum dicatat`;
  }

  const walletsWithShare = wallets.map((wallet) => ({
    wallet,
    sharePercent: sharePercent(wallet.balance, totalRealMoney),
  }));

  const groupMap = new Map<string, Wallet[]>();
  for (const wallet of wallets) {
    const list = groupMap.get(wallet.group);
    if (list) {
      list.push(wallet);
    } else {
      groupMap.set(wallet.group, [wallet]);
    }
  }

  const groups: WalletGroupSummary[] = Array.from(groupMap.entries()).map(
    ([group, members]) => {
      const balance = members.reduce((sum, wallet) => sum + wallet.balance, 0);
      return {
        group,
        balance,
        sharePercent: sharePercent(balance, totalRealMoney),
        wallets: members,
      };
    },
  );

  return {
    totalRealMoney,
    availableBalance,
    diff,
    status,
    message,
    wallets: walletsWithShare,
    groups,
  };
}

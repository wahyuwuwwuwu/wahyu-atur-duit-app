import type {
  AppData,
  DailyLog,
  DailyLogSummary,
  DailyTargetStatus,
  FinancialTarget,
  FinanceSummary,
  ReconciliationStatus,
  TargetAllocationStatus,
  TargetWaterfallItem,
  Wallet,
  WalletGroupSummary,
  WalletReconciliation,
} from '../types';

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

export function calculateFinanceSummary(
  data: Pick<AppData, 'dailyLogs' | 'unexpectedExpenses' | 'targets' | 'settings'>,
): FinanceSummary {
  let totalDailyNet = 0;
  let totalRoutineExpense = 0;
  let activeWorkDays = 0;

  for (const log of data.dailyLogs) {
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

  const totalUnexpectedExpense = data.unexpectedExpenses.reduce(
    (sum, item) => sum + item.amount,
    0,
  );
  const totalExpense = totalRoutineExpense + totalUnexpectedExpense;
  const totalNetCollected = totalDailyNet - totalUnexpectedExpense;

  let totalExecutedTargets = 0;
  let totalTargetsAmount = 0;
  for (const target of data.targets) {
    totalTargetsAmount += target.amount;
    if (target.executed) {
      totalExecutedTargets += target.amount;
    }
  }

  const availableBalance = totalNetCollected - totalExecutedTargets;
  const overallProgressPercent =
    totalTargetsAmount > 0
      ? Math.min(100, Math.max(0, Math.round((totalNetCollected / totalTargetsAmount) * 100)))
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

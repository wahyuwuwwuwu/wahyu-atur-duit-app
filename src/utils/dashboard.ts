import type {
  DailyLog,
  TargetWaterfallItem,
  Transaction,
  UnexpectedExpense,
} from '../types';

export interface DailyTrendPoint {
  date: string;
  shortLabel: string;
  income: number;
  expense: number;
  net: number;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function buildDailyTrendSeries(
  dailyLogs: readonly DailyLog[],
  unexpectedExpenses: readonly UnexpectedExpense[],
  days: number,
  endDateIso: string,
  transactions?: readonly Transaction[],
): DailyTrendPoint[] {
  const count = Math.max(1, Math.trunc(days));
  const incomeByDate = new Map<string, number>();
  const expenseByDate = new Map<string, number>();

  if (transactions && transactions.length > 0) {
    for (const tx of transactions) {
      if (tx.type === 'income') {
        incomeByDate.set(tx.date, (incomeByDate.get(tx.date) ?? 0) + tx.amount);
      } else if (tx.type === 'expense' && !tx.targetId) {
        expenseByDate.set(tx.date, (expenseByDate.get(tx.date) ?? 0) + tx.amount);
      }
    }
  } else {
    for (const log of dailyLogs) {
      const gross = log.shopeeIncome + log.extraIncome;
      const routine = log.expenseOperational + log.expenseFood;
      incomeByDate.set(log.date, (incomeByDate.get(log.date) ?? 0) + gross);
      expenseByDate.set(log.date, (expenseByDate.get(log.date) ?? 0) + routine);
    }

    for (const exp of unexpectedExpenses) {
      expenseByDate.set(exp.date, (expenseByDate.get(exp.date) ?? 0) + exp.amount);
    }
  }

  const points: DailyTrendPoint[] = [];
  for (let offset = -(count - 1); offset <= 0; offset += 1) {
    const date = shiftIsoDate(endDateIso, offset);
    const income = incomeByDate.get(date) ?? 0;
    const expense = expenseByDate.get(date) ?? 0;
    const [, m, d] = date.split('-');
    points.push({
      date,
      shortLabel: `${Number(d)}/${Number(m)}`,
      income,
      expense,
      net: income - expense,
    });
  }

  return points;
}

export function getNearestActiveTargets(
  waterfall: readonly TargetWaterfallItem[],
  limit = 3,
): { items: TargetWaterfallItem[]; isFallbackQueue: boolean } {
  const active = waterfall.filter(
    (item) => item.status === 'SIAP BAYAR' || item.status === 'PROSES',
  );
  if (active.length > 0) {
    return { items: active.slice(0, limit), isFallbackQueue: false };
  }
  const queued = waterfall.filter((item) => item.status === 'ANTRI');
  return { items: queued.slice(0, limit), isFallbackQueue: true };
}

import type {
  Category,
  CategoryColorPreset,
  CategoryIconKey,
  Transaction,
} from '../types';
import { formatIndonesianDate, formatMonthLabel } from './journal';

export const ANALYTICS_PERIODS = ['daily', 'weekly', 'monthly', 'yearly'] as const;

export type AnalyticsPeriod = (typeof ANALYTICS_PERIODS)[number];

export interface AnalyticsBucket {
  key: string;
  label: string;
  fullLabel: string;
  income: number;
  expense: number;
  net: number;
}

export interface CategoryBreakdownItem {
  categoryId: string;
  name: string;
  icon: CategoryIconKey;
  color: CategoryColorPreset;
  amount: number;
  percent: number;
  count: number;
}

export interface AnalyticsReport {
  period: AnalyticsPeriod;
  label: string;
  dateFrom: string;
  dateTo: string;
  totalIncome: number;
  totalExpense: number;
  net: number;
  expenseRatio: number;
  transactionCount: number;
  buckets: AnalyticsBucket[];
  expenseBreakdown: CategoryBreakdownItem[];
  incomeBreakdown: CategoryBreakdownItem[];
}

export const DONUT_PALETTE = [
  '#F97316', // soft orange
  '#D97706', // warm amber
  '#C2573A', // terracotta
  '#5F8D76', // sage
  '#5B82A6', // muted blue
  '#64748B', // slate
  '#B86B77', // dusty clay rose
  '#9A7B4F', // warm bronze
] as const;

export interface DonutSegment {
  id: string;
  name: string;
  amount: number;
  count: number;
  percent: number;
  fraction: number;
  startFraction: number;
  colorHex: string;
}

export interface DonutChartData {
  total: number;
  segments: DonutSegment[];
}

const WEEKDAY_SHORT = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;
const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseIsoParts(isoDate: string): { y: number; m: number; d: number } {
  const [y, m, d] = isoDate.split('-').map(Number);
  return { y, m, d };
}

function toIsoDate(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

function daysInMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

function shiftDays(isoDate: string, deltaDays: number): string {
  const { y, m, d } = parseIsoParts(isoDate);
  return toIsoDate(new Date(Date.UTC(y, m - 1, d + deltaDays)));
}

function shiftMonths(isoDate: string, deltaMonths: number): string {
  const { y, m, d } = parseIsoParts(isoDate);
  const firstTarget = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  const ty = firstTarget.getUTCFullYear();
  const tm = firstTarget.getUTCMonth() + 1;
  const clampedDay = Math.min(d, daysInMonth(ty, tm));
  return `${ty}-${pad2(tm)}-${pad2(clampedDay)}`;
}

function shiftYears(isoDate: string, deltaYears: number): string {
  const { y, m, d } = parseIsoParts(isoDate);
  const ty = y + deltaYears;
  const clampedDay = Math.min(d, daysInMonth(ty, m));
  return `${ty}-${pad2(m)}-${pad2(clampedDay)}`;
}

function getMondayOfWeek(isoDate: string): string {
  const { y, m, d } = parseIsoParts(isoDate);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const mondayOffset = (dt.getUTCDay() + 6) % 7;
  return shiftDays(isoDate, -mondayOffset);
}

function formatShortDayMonth(isoDate: string): string {
  const { m, d } = parseIsoParts(isoDate);
  return `${d} ${MONTH_SHORT[m - 1]}`;
}

export function formatCompactRupiah(amount: number): string {
  const abs = Math.abs(Math.trunc(amount));
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    const jt = Math.round((abs / 1_000_000) * 10) / 10;
    return `${sign}Rp${String(jt).replace('.', ',')}jt`;
  }
  if (abs >= 1_000) {
    const rb = Math.round(abs / 1_000);
    return `${sign}Rp${rb}rb`;
  }
  return `${sign}Rp${abs}`;
}

export function shiftAnalyticsAnchor(
  period: AnalyticsPeriod,
  anchorDate: string,
  delta: number,
): string {
  switch (period) {
    case 'daily':
      return shiftDays(anchorDate, delta);
    case 'weekly':
      return shiftDays(anchorDate, delta * 7);
    case 'monthly':
      return shiftMonths(anchorDate, delta);
    case 'yearly':
      return shiftYears(anchorDate, delta);
  }
}

function getTimeSlotIndex(timeHHMM: string): number {
  const hour = Number.parseInt(timeHHMM.slice(0, 2), 10);
  if (Number.isNaN(hour) || hour < 12) return 0; // Pagi
  if (hour < 16) return 1; // Siang
  if (hour < 19) return 2; // Sore
  return 3; // Malam
}

export function buildAnalyticsReport(
  transactions: readonly Transaction[],
  categories: readonly Category[],
  period: AnalyticsPeriod,
  anchorDate: string,
): AnalyticsReport {
  const { y, m } = parseIsoParts(anchorDate);
  let dateFrom: string;
  let dateTo: string;
  let label: string;
  let buckets: AnalyticsBucket[];

  if (period === 'daily') {
    dateFrom = anchorDate;
    dateTo = anchorDate;
    label = formatIndonesianDate(anchorDate);
    buckets = [
      { key: 'pagi', label: 'Pagi', fullLabel: 'Pagi (00:00–11:59)', income: 0, expense: 0, net: 0 },
      { key: 'siang', label: 'Siang', fullLabel: 'Siang (12:00–15:59)', income: 0, expense: 0, net: 0 },
      { key: 'sore', label: 'Sore', fullLabel: 'Sore (16:00–18:59)', income: 0, expense: 0, net: 0 },
      { key: 'malam', label: 'Malam', fullLabel: 'Malam (19:00–23:59)', income: 0, expense: 0, net: 0 },
    ];
  } else if (period === 'weekly') {
    dateFrom = getMondayOfWeek(anchorDate);
    dateTo = shiftDays(dateFrom, 6);
    const endYear = parseIsoParts(dateTo).y;
    label = `${formatShortDayMonth(dateFrom)} – ${formatShortDayMonth(dateTo)} ${endYear}`;
    buckets = WEEKDAY_SHORT.map((dayLabel, idx) => {
      const iso = shiftDays(dateFrom, idx);
      return {
        key: iso,
        label: dayLabel,
        fullLabel: formatIndonesianDate(iso),
        income: 0,
        expense: 0,
        net: 0,
      };
    });
  } else if (period === 'monthly') {
    const lastDay = daysInMonth(y, m);
    const ym = `${y}-${pad2(m)}`;
    dateFrom = `${ym}-01`;
    dateTo = `${ym}-${pad2(lastDay)}`;
    label = formatMonthLabel(ym);
    const monthName = MONTH_SHORT[m - 1];
    const ranges: [number, number][] = [
      [1, 7],
      [8, 14],
      [15, 21],
      [22, 28],
    ];
    if (lastDay > 28) {
      ranges.push([29, lastDay]);
    }
    buckets = ranges.map(([startD, endD], idx) => ({
      key: `${ym}-w${idx + 1}`,
      label: `M${idx + 1}`,
      fullLabel: `Minggu ${idx + 1} (${startD}–${endD} ${monthName})`,
      income: 0,
      expense: 0,
      net: 0,
    }));
  } else {
    dateFrom = `${y}-01-01`;
    dateTo = `${y}-12-31`;
    label = `Tahun ${y}`;
    buckets = MONTH_SHORT.map((mon, idx) => ({
      key: `${y}-${pad2(idx + 1)}`,
      label: mon,
      fullLabel: `${formatMonthLabel(`${y}-${pad2(idx + 1)}`)}`,
      income: 0,
      expense: 0,
      net: 0,
    }));
  }

  let totalIncome = 0;
  let totalExpense = 0;
  let transactionCount = 0;
  const expenseByCat = new Map<string, { amount: number; count: number }>();
  const incomeByCat = new Map<string, { amount: number; count: number }>();

  for (const tx of transactions) {
    if (tx.date < dateFrom || tx.date > dateTo) continue;
    // Transfers and target-payoff expenses do not inflate operational spending analytics
    if (tx.type === 'transfer') continue;
    if (tx.type === 'expense' && tx.targetId) continue;

    transactionCount += 1;

    let bucketIndex = 0;
    if (period === 'daily') {
      bucketIndex = getTimeSlotIndex(tx.time);
    } else if (period === 'weekly') {
      bucketIndex = buckets.findIndex((b) => b.key === tx.date);
    } else if (period === 'monthly') {
      const dayNum = parseIsoParts(tx.date).d;
      bucketIndex = Math.min(buckets.length - 1, Math.floor((dayNum - 1) / 7));
    } else {
      const monthNum = parseIsoParts(tx.date).m;
      bucketIndex = monthNum - 1;
    }

    const bucket = buckets[bucketIndex];

    if (tx.type === 'income') {
      totalIncome += tx.amount;
      if (bucket) {
        bucket.income += tx.amount;
        bucket.net = bucket.income - bucket.expense;
      }
      const existing = incomeByCat.get(tx.categoryId);
      if (existing) {
        existing.amount += tx.amount;
        existing.count += 1;
      } else {
        incomeByCat.set(tx.categoryId, { amount: tx.amount, count: 1 });
      }
    } else if (tx.type === 'expense') {
      totalExpense += tx.amount;
      if (bucket) {
        bucket.expense += tx.amount;
        bucket.net = bucket.income - bucket.expense;
      }
      const existing = expenseByCat.get(tx.categoryId);
      if (existing) {
        existing.amount += tx.amount;
        existing.count += 1;
      } else {
        expenseByCat.set(tx.categoryId, { amount: tx.amount, count: 1 });
      }
    }
  }

  const catMap = new Map(categories.map((c) => [c.id, c]));

  function toBreakdown(
    source: Map<string, { amount: number; count: number }>,
    total: number,
  ): CategoryBreakdownItem[] {
    return Array.from(source.entries())
      .map(([categoryId, stats]) => {
        const cat = catMap.get(categoryId);
        const percent =
          total > 0 ? Math.round((stats.amount / total) * 1000) / 10 : 0;
        return {
          categoryId,
          name: cat?.name ?? categoryId,
          icon: cat?.icon ?? 'tag',
          color: cat?.color ?? 'stone',
          amount: stats.amount,
          percent,
          count: stats.count,
        };
      })
      .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
  }

  const expenseBreakdown = toBreakdown(expenseByCat, totalExpense);
  const incomeBreakdown = toBreakdown(incomeByCat, totalIncome);

  const net = totalIncome - totalExpense;
  const expenseRatio =
    totalIncome > 0 ? Math.round((totalExpense / totalIncome) * 100) : 0;

  return {
    period,
    label,
    dateFrom,
    dateTo,
    totalIncome,
    totalExpense,
    net,
    expenseRatio,
    transactionCount,
    buckets,
    expenseBreakdown,
    incomeBreakdown,
  };
}

export function buildDonutChartData(
  items: readonly CategoryBreakdownItem[],
  palette: readonly string[] = DONUT_PALETTE,
): DonutChartData {
  const safePalette = palette.length > 0 ? palette : DONUT_PALETTE;
  const positive = items
    .filter((item) => Number.isFinite(item.amount) && item.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));

  const total = positive.reduce((sum, item) => sum + item.amount, 0);
  if (!Number.isFinite(total) || total <= 0 || positive.length === 0) {
    return { total: 0, segments: [] };
  }

  // Largest-remainder rounding to 0.1% (1000 tenths) so displayed percentages sum cleanly to 100%
  const exactTenths = positive.map((item) => (item.amount / total) * 1000);
  const floored = exactTenths.map((v) => Math.floor(v));
  const remainder = 1000 - floored.reduce((sum, v) => sum + v, 0);

  const orderByFrac = exactTenths
    .map((v, idx) => ({ idx, frac: v - floored[idx] }))
    .sort((a, b) => b.frac - a.frac || a.idx - b.idx);

  for (let i = 0; i < remainder && i < orderByFrac.length; i += 1) {
    floored[orderByFrac[i].idx] += 1;
  }

  let cumulative = 0;
  const segments: DonutSegment[] = positive.map((item, idx) => {
    const fraction = item.amount / total;
    const startFraction = cumulative;
    cumulative += fraction;
    return {
      id: item.categoryId,
      name: item.name,
      amount: item.amount,
      count: item.count,
      percent: floored[idx] / 10,
      fraction,
      startFraction,
      colorHex: safePalette[idx % safePalette.length],
    };
  });

  return { total, segments };
}

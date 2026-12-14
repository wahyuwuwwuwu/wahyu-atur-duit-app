import type { DailyLog, UnexpectedExpense } from '../types';

const DAY_NAMES = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
] as const;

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

const MONTH_LONG = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function getTodayIsoDate(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

function parseIsoDateParts(isoDate: string): { year: number; month: number; day: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [year, month, day] = isoDate.split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function getIndonesianDayName(isoDate: string): string {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) return '';
  const dayIndex = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
  return DAY_NAMES[dayIndex];
}

export function formatIndonesianDate(isoDate: string): string {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) return isoDate;
  const dayName = getIndonesianDayName(isoDate);
  return `${dayName}, ${parts.day} ${MONTH_SHORT[parts.month - 1]} ${parts.year}`;
}

export function formatMonthLabel(yyyyMm: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yyyyMm);
  if (!match) return yyyyMm;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  if (monthIdx < 0 || monthIdx > 11) return yyyyMm;
  return `${MONTH_LONG[monthIdx]} ${year}`;
}

export function parseRupiahInput(raw: string): number {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return 0;
  const parsed = Number.parseInt(digits, 10);
  if (!Number.isSafeInteger(parsed)) return Number.MAX_SAFE_INTEGER;
  return parsed;
}

export function formatInputRupiah(value: number): string {
  if (!value || value <= 0) return '';
  return Math.trunc(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function getAvailableMonths(
  dailyLogs: readonly DailyLog[],
  unexpectedExpenses: readonly UnexpectedExpense[],
  fallbackDate?: string,
): string[] {
  const months = new Set<string>();
  if (fallbackDate && /^\d{4}-\d{2}/.test(fallbackDate)) {
    months.add(fallbackDate.slice(0, 7));
  }
  for (const log of dailyLogs) {
    months.add(log.date.slice(0, 7));
  }
  for (const exp of unexpectedExpenses) {
    months.add(exp.date.slice(0, 7));
  }
  return Array.from(months).sort((a, b) => b.localeCompare(a));
}

export interface JournalDayEntry {
  date: string;
  log: DailyLog | null;
  unexpectedExpenses: UnexpectedExpense[];
  totalUnexpected: number;
}

export function buildJournalEntries(
  dailyLogs: readonly DailyLog[],
  unexpectedExpenses: readonly UnexpectedExpense[],
  monthFilter: string,
  searchQuery: string,
): JournalDayEntry[] {
  const logByDate = new Map<string, DailyLog>();
  for (const log of dailyLogs) {
    logByDate.set(log.date, log);
  }

  const expByDate = new Map<string, UnexpectedExpense[]>();
  for (const exp of unexpectedExpenses) {
    const list = expByDate.get(exp.date);
    if (list) {
      list.push(exp);
    } else {
      expByDate.set(exp.date, [exp]);
    }
  }

  const allDates = new Set<string>([...logByDate.keys(), ...expByDate.keys()]);
  const query = searchQuery.trim().toLowerCase();

  const entries: JournalDayEntry[] = [];
  for (const date of allDates) {
    if (monthFilter !== 'ALL' && !date.startsWith(monthFilter)) {
      continue;
    }

    const log = logByDate.get(date) ?? null;
    const dayExps = expByDate.get(date) ?? [];

    if (query) {
      const logMatch =
        log !== null &&
        (log.note.toLowerCase().includes(query) || log.dayStatus.toLowerCase().includes(query));
      const expMatch = dayExps.some(
        (e) =>
          e.note.toLowerCase().includes(query) || e.category.toLowerCase().includes(query),
      );
      if (!logMatch && !expMatch) {
        continue;
      }
    }

    const totalUnexpected = dayExps.reduce((sum, e) => sum + e.amount, 0);
    entries.push({
      date,
      log,
      unexpectedExpenses: dayExps,
      totalUnexpected,
    });
  }

  return entries.sort((a, b) => b.date.localeCompare(a.date));
}

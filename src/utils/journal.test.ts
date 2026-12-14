import { describe, expect, it } from 'vitest';
import type { DailyLog, UnexpectedExpense } from '../types';
import {
  buildJournalEntries,
  formatIndonesianDate,
  formatInputRupiah,
  formatMonthLabel,
  getAvailableMonths,
  getIndonesianDayName,
  getTodayIsoDate,
  parseRupiahInput,
} from './journal';

describe('journal date & money helpers', () => {
  it('formats local today ISO date and Indonesian day/date/month labels', () => {
    expect(getTodayIsoDate(new Date(2026, 11, 14))).toBe('2026-12-14');
    expect(getIndonesianDayName('2026-12-14')).toBe('Senin');
    expect(getIndonesianDayName('2026-12-13')).toBe('Minggu');
    expect(getIndonesianDayName('2026-02-30')).toBe('');
    expect(formatIndonesianDate('2026-12-14')).toBe('Senin, 14 Des 2026');
    expect(formatMonthLabel('2026-12')).toBe('Desember 2026');
    expect(formatMonthLabel('2027-01')).toBe('Januari 2027');
  });

  it('parses and formats integer Rupiah input safely without decimals', () => {
    expect(parseRupiahInput('')).toBe(0);
    expect(parseRupiahInput('abc')).toBe(0);
    expect(parseRupiahInput('150.000')).toBe(150000);
    expect(parseRupiahInput('Rp 25,000')).toBe(25000);
    expect(formatInputRupiah(0)).toBe('');
    expect(formatInputRupiah(150000)).toBe('150.000');
  });
});

describe('getAvailableMonths & buildJournalEntries', () => {
  const logs: DailyLog[] = [
    {
      id: 'log-2026-11-30',
      date: '2026-11-30',
      dayStatus: 'Narik',
      shopeeIncome: 160000,
      extraIncome: 0,
      expenseOperational: 20000,
      expenseFood: 15000,
      note: 'Orderan ramai sore',
    },
    {
      id: 'log-2026-12-14',
      date: '2026-12-14',
      dayStatus: 'Narik',
      shopeeIncome: 150000,
      extraIncome: 20000,
      expenseOperational: 20000,
      expenseFood: 10000,
      note: 'Hujan deras',
    },
  ];

  const expenses: UnexpectedExpense[] = [
    {
      id: 'exp-1',
      date: '2026-12-14',
      category: 'Servis / Ban Bocor',
      amount: 25000,
      note: 'Tambal ban belakang',
    },
    {
      id: 'exp-2',
      date: '2026-12-14',
      category: 'Makan / Jajan Ekstra',
      amount: 15000,
      note: 'Kopi malam',
    },
    {
      id: 'exp-3',
      date: '2026-12-15',
      category: 'Tagihan / Admin',
      amount: 6500,
      note: 'Biaya admin transfer',
    },
  ];

  it('collects unique months sorted newest-first including fallback date', () => {
    expect(getAvailableMonths(logs, expenses, '2027-01-02')).toEqual([
      '2027-01',
      '2026-12',
      '2026-11',
    ]);
  });

  it('groups daily logs and multiple unexpected expenses per date sorted newest-first', () => {
    const all = buildJournalEntries(logs, expenses, 'ALL', '');
    expect(all.map((e) => e.date)).toEqual(['2026-12-15', '2026-12-14', '2026-11-30']);

    const dec14 = all.find((e) => e.date === '2026-12-14');
    expect(dec14?.unexpectedExpenses).toHaveLength(2);
    expect(dec14?.totalUnexpected).toBe(40000);

    const dec15 = all.find((e) => e.date === '2026-12-15');
    expect(dec15?.log).toBeNull();
    expect(dec15?.totalUnexpected).toBe(6500);
  });

  it('filters by month and searches across daily notes and unexpected expenses', () => {
    const novOnly = buildJournalEntries(logs, expenses, '2026-11', '');
    expect(novOnly.map((e) => e.date)).toEqual(['2026-11-30']);

    const byExpenseNote = buildJournalEntries(logs, expenses, '2026-12', 'tambal ban');
    expect(byExpenseNote.map((e) => e.date)).toEqual(['2026-12-14']);

    const byLogNote = buildJournalEntries(logs, expenses, 'ALL', 'ramai');
    expect(byLogNote.map((e) => e.date)).toEqual(['2026-11-30']);
  });
});

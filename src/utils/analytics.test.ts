import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../data/seedCategories';
import type { Transaction } from '../types';
import {
  buildAnalyticsReport,
  buildDonutChartData,
  DONUT_PALETTE,
  formatCompactRupiah,
  shiftAnalyticsAnchor,
  type CategoryBreakdownItem,
} from './analytics';

const SAMPLE_TXS: Transaction[] = [
  // Daily (2026-12-14, Monday) across time slots + transfer
  {
    id: 't1',
    type: 'expense',
    amount: 20000,
    date: '2026-12-14',
    time: '08:30',
    categoryId: 'cat-operational',
    walletId: 'cash',
    note: 'Bensin pagi',
  },
  {
    id: 't2',
    type: 'expense',
    amount: 15000,
    date: '2026-12-14',
    time: '12:30',
    categoryId: 'cat-food',
    walletId: 'cash',
    note: 'Makan siang',
  },
  {
    id: 't3',
    type: 'income',
    amount: 150000,
    date: '2026-12-14',
    time: '17:30',
    categoryId: 'cat-shopee',
    walletId: 'shopeepay',
    note: 'Narik sore',
    dayStatus: 'Narik',
  },
  {
    id: 't4',
    type: 'expense',
    amount: 50000,
    date: '2026-12-14',
    time: '20:00',
    categoryId: 'cat-service',
    walletId: 'cash',
    note: 'Ganti oli',
  },
  {
    id: 't5',
    type: 'transfer',
    amount: 100000,
    date: '2026-12-14',
    time: '21:00',
    categoryId: '',
    walletId: 'shopeepay',
    toWalletId: 'jago',
    note: 'Pindah ke brankas',
  },
  // Same week, Wednesday 2026-12-16
  {
    id: 't6',
    type: 'income',
    amount: 180000,
    date: '2026-12-16',
    time: '18:00',
    categoryId: 'cat-shopee',
    walletId: 'shopeepay',
    note: '',
    dayStatus: 'Narik',
  },
  {
    id: 't7',
    type: 'expense',
    amount: 25000,
    date: '2026-12-16',
    time: '13:00',
    categoryId: 'cat-food',
    walletId: 'cash',
    note: 'Makan',
  },
  // Same month, M4 (2026-12-25)
  {
    id: 't8',
    type: 'income',
    amount: 200000,
    date: '2026-12-25',
    time: '19:00',
    categoryId: 'cat-extra',
    walletId: 'seabank',
    note: 'Bonus akhir tahun',
  },
  // Same year, different month (2026-03-10)
    {
      id: 't9',
      type: 'expense',
      amount: 75000,
      date: '2026-03-10',
      time: '10:00',
      categoryId: 'cat-bills',
      walletId: 'seabank',
      note: 'Kuota internet',
    },
    // Target execution expense MUST NOT inflate operational analytics
    {
      id: 't-target-payoff',
      type: 'expense',
      amount: 850000,
      date: '2026-12-14',
      time: '21:30',
      categoryId: 'cat-bills',
      walletId: 'jago',
      note: 'Selesai target: Iuran Motor',
      targetId: 't-1',
    },
];

describe('analytics period shifting & formatting', () => {
  it('shifts daily, weekly, monthly (clamping month-end), and yearly anchors accurately', () => {
    expect(shiftAnalyticsAnchor('daily', '2026-12-14', -1)).toBe('2026-12-13');
    expect(shiftAnalyticsAnchor('weekly', '2026-12-14', 1)).toBe('2026-12-21');
    expect(shiftAnalyticsAnchor('monthly', '2026-01-31', 1)).toBe('2026-02-28');
    expect(shiftAnalyticsAnchor('yearly', '2024-02-29', 1)).toBe('2025-02-28');
  });

  it('formats compact Rupiah axis labels cleanly', () => {
    expect(formatCompactRupiah(0)).toBe('Rp0');
    expect(formatCompactRupiah(500)).toBe('Rp500');
    expect(formatCompactRupiah(150000)).toBe('Rp150rb');
    expect(formatCompactRupiah(1250000)).toBe('Rp1,3jt');
  });
});

describe('buildAnalyticsReport (Harian, Mingguan, Bulanan, Tahunan)', () => {
  it('aggregates daily report into 4 time slots, excludes transfers, and sorts category breakdown descending', () => {
    const report = buildAnalyticsReport(SAMPLE_TXS, DEFAULT_CATEGORIES, 'daily', '2026-12-14');

    expect(report.dateFrom).toBe('2026-12-14');
    expect(report.dateTo).toBe('2026-12-14');
    // Transfer t5 (100k) MUST NOT be counted
    expect(report.totalIncome).toBe(150000);
    expect(report.totalExpense).toBe(85000);
    expect(report.net).toBe(65000);
    expect(report.expenseRatio).toBe(57);
    expect(report.transactionCount).toBe(4);

    expect(report.buckets.map((b) => [b.key, b.income, b.expense])).toEqual([
      ['pagi', 0, 20000],
      ['siang', 0, 15000],
      ['sore', 150000, 0],
      ['malam', 0, 50000],
    ]);

    // Sorted largest spend first: Servis (50k) > Bensin (20k) > Makan (15k)
    expect(report.expenseBreakdown.map((c) => [c.categoryId, c.amount, c.count])).toEqual([
      ['cat-service', 50000, 1],
      ['cat-operational', 20000, 1],
      ['cat-food', 15000, 1],
    ]);
    expect(report.expenseBreakdown[0].percent).toBe(58.8);
  });

  it('aggregates weekly report Monday to Sunday across 7 weekday buckets', () => {
    const report = buildAnalyticsReport(SAMPLE_TXS, DEFAULT_CATEGORIES, 'weekly', '2026-12-16');

    expect(report.dateFrom).toBe('2026-12-14');
    expect(report.dateTo).toBe('2026-12-20');
    expect(report.buckets).toHaveLength(7);
    expect(report.totalIncome).toBe(330000);
    expect(report.totalExpense).toBe(110000);
    expect(report.net).toBe(220000);
    expect(report.expenseRatio).toBe(33);

    // Monday (idx 0) & Wednesday (idx 2)
    expect(report.buckets[0]).toMatchObject({ label: 'Sen', income: 150000, expense: 85000 });
    expect(report.buckets[2]).toMatchObject({ label: 'Rab', income: 180000, expense: 25000 });

    // Food combined across Mon (15k) + Wed (25k) = 40k (2x)
    expect(report.expenseBreakdown.map((c) => [c.categoryId, c.amount, c.count])).toEqual([
      ['cat-service', 50000, 1],
      ['cat-food', 40000, 2],
      ['cat-operational', 20000, 1],
    ]);
  });

  it('aggregates monthly report into weekly buckets M1..M5', () => {
    const decReport = buildAnalyticsReport(SAMPLE_TXS, DEFAULT_CATEGORIES, 'monthly', '2026-12-14');
    expect(decReport.dateFrom).toBe('2026-12-01');
    expect(decReport.dateTo).toBe('2026-12-31');
    expect(decReport.buckets).toHaveLength(5);
    expect(decReport.totalIncome).toBe(530000);
    expect(decReport.totalExpense).toBe(110000);
    // Dec 14 -> M2 (idx 1), Dec 16 -> M3 (idx 2), Dec 25 -> M4 (idx 3)
    expect(decReport.buckets[1].income).toBe(150000);
    expect(decReport.buckets[2].income).toBe(180000);
    expect(decReport.buckets[3].income).toBe(200000);

    // Non-leap Feb has 28 days -> 4 buckets M1..M4
    const febReport = buildAnalyticsReport([], DEFAULT_CATEGORIES, 'monthly', '2026-02-10');
    expect(febReport.buckets).toHaveLength(4);
    expect(febReport.dateTo).toBe('2026-02-28');
  });

  it('aggregates yearly report across all 12 months', () => {
    const yearReport = buildAnalyticsReport(SAMPLE_TXS, DEFAULT_CATEGORIES, 'yearly', '2026-12-14');
    expect(yearReport.dateFrom).toBe('2026-01-01');
    expect(yearReport.dateTo).toBe('2026-12-31');
    expect(yearReport.buckets).toHaveLength(12);
    expect(yearReport.totalIncome).toBe(530000);
    expect(yearReport.totalExpense).toBe(185000);
    expect(yearReport.net).toBe(345000);

    // March (idx 2) = 75k expense, Dec (idx 11) = 530k income / 110k expense
    expect(yearReport.buckets[2]).toMatchObject({ label: 'Mar', income: 0, expense: 75000 });
    expect(yearReport.buckets[11]).toMatchObject({ label: 'Des', income: 530000, expense: 110000 });

    // Top expense across 2026: Tagihan (75k) > Servis (50k) > Makan (40k) > Bensin (20k)
    expect(yearReport.expenseBreakdown[0]).toMatchObject({
      categoryId: 'cat-bills',
      amount: 75000,
    });

    // Income breakdown excludes transfers and sorts descending: Shopee (330k) > Tambahan (200k)
    expect(yearReport.incomeBreakdown.map((c) => [c.categoryId, c.amount, c.count])).toEqual([
      ['cat-shopee', 330000, 2],
      ['cat-extra', 200000, 1],
    ]);
  });
});

describe('buildDonutChartData', () => {
  const makeItem = (
    categoryId: string,
    name: string,
    amount: number,
  ): CategoryBreakdownItem => ({
    categoryId,
    name,
    icon: 'tag',
    color: 'orange',
    amount,
    percent: 0,
    count: 1,
  });

  it('returns empty state (total 0, no segments) for empty or zero-amount input', () => {
    expect(buildDonutChartData([])).toEqual({ total: 0, segments: [] });
    expect(buildDonutChartData([makeItem('a', 'Kosong', 0)])).toEqual({
      total: 0,
      segments: [],
    });
  });

  it('handles single category as exact 100% full ring with startFraction 0 and fraction 1', () => {
    const res = buildDonutChartData([makeItem('cat-shopee', 'Narik Shopee', 150000)]);
    expect(res.total).toBe(150000);
    expect(res.segments).toHaveLength(1);
    expect(res.segments[0]).toMatchObject({
      id: 'cat-shopee',
      name: 'Narik Shopee',
      amount: 150000,
      percent: 100,
      fraction: 1,
      startFraction: 0,
      colorHex: DONUT_PALETTE[0],
    });
  });

  it('rounds percentages with largest-remainder method so segments always sum cleanly to 100%', () => {
    // 3 equal parts (33.333% each) -> 33.4 + 33.3 + 33.3 = 100.0
    const equal3 = buildDonutChartData([
      makeItem('a', 'A', 100000),
      makeItem('b', 'B', 100000),
      makeItem('c', 'C', 100000),
    ]);
    expect(equal3.total).toBe(300000);
    const sumPercent = Math.round(
      equal3.segments.reduce((s, seg) => s + seg.percent, 0) * 10,
    ) / 10;
    expect(sumPercent).toBe(100);
    expect(equal3.segments.map((s) => s.percent)).toEqual([33.4, 33.3, 33.3]);
    expect(equal3.segments[0].startFraction).toBe(0);
    expect(equal3.segments[1].startFraction).toBeCloseTo(1 / 3, 6);
    expect(equal3.segments[2].startFraction).toBeCloseTo(2 / 3, 6);

    // 7 parts with irregular amounts also sum to exactly 100.0%
    const irregular = buildDonutChartData([
      makeItem('c1', 'Satu', 70000),
      makeItem('c2', 'Dua', 33000),
      makeItem('c3', 'Tiga', 19000),
      makeItem('c4', 'Empat', 11000),
      makeItem('c5', 'Lima', 7000),
      makeItem('c6', 'Enam', 3000),
      makeItem('c7', 'Tujuh', 1000),
    ]);
    const irregularSum =
      Math.round(irregular.segments.reduce((s, seg) => s + seg.percent, 0) * 10) / 10;
    expect(irregularSum).toBe(100);
    expect(irregular.segments[0].id).toBe('c1');
    expect(irregular.segments[6].id).toBe('c7');
  });

  it('guards against dominant+tiny slices, non-finite amounts, and empty palette fallback', () => {
    const dominant = buildDonutChartData(
      [
        makeItem('big', 'Dominan', 999000),
        makeItem('tiny', 'Kecil', 1000),
        makeItem('bad-nan', 'NaN', Number.NaN),
        makeItem('bad-neg', 'Negatif', -5000),
      ],
      [],
    );
    expect(dominant.total).toBe(1000000);
    expect(dominant.segments).toHaveLength(2);
    expect(dominant.segments.map((s) => s.percent)).toEqual([99.9, 0.1]);
    expect(dominant.segments[0].colorHex).toBe(DONUT_PALETTE[0]);
    expect(dominant.segments[1].colorHex).toBe(DONUT_PALETTE[1]);
  });
});

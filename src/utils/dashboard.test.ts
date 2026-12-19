import { describe, expect, it } from 'vitest';
import type { DailyLog, FinancialTarget, UnexpectedExpense } from '../types';
import { buildDailyTrendSeries, getNearestActiveTargets } from './dashboard';
import { calculateTargetWaterfall } from './finance';

describe('buildDailyTrendSeries', () => {
  it('builds contiguous 7-day trend across month boundary combining routine and unexpected expenses', () => {
    const logs: DailyLog[] = [
      {
        id: 'log-1',
        date: '2026-11-30',
        dayStatus: 'Narik',
        shopeeIncome: 150000,
        extraIncome: 20000,
        expenseOperational: 20000,
        expenseFood: 10000,
        note: '',
      },
      {
        id: 'log-2',
        date: '2026-12-02',
        dayStatus: 'Bonus Narik Minggu',
        shopeeIncome: 100000,
        extraIncome: 0,
        expenseOperational: 15000,
        expenseFood: 10000,
        note: '',
      },
    ];

    const expenses: UnexpectedExpense[] = [
      { id: 'e1', date: '2026-11-30', category: 'Servis / Ban Bocor', amount: 25000, note: '' },
      { id: 'e2', date: '2026-12-01', category: 'Tagihan / Admin', amount: 6500, note: '' },
    ];

    const series = buildDailyTrendSeries(logs, expenses, 7, '2026-12-03');
    expect(series).toHaveLength(7);
    expect(series[0].date).toBe('2026-11-27');
    expect(series[6].date).toBe('2026-12-03');

    const nov30 = series.find((p) => p.date === '2026-11-30');
    expect(nov30).toEqual({
      date: '2026-11-30',
      shortLabel: '30/11',
      income: 170000,
      expense: 55000,
      net: 115000,
    });

    const dec01 = series.find((p) => p.date === '2026-12-01');
    expect(dec01).toEqual({
      date: '2026-12-01',
      shortLabel: '1/12',
      income: 0,
      expense: 6500,
      net: -6500,
    });
  });

  it('supports 14-day window across year boundary and excludes targetId payoff expenses', () => {
    const series = buildDailyTrendSeries([], [], 14, '2027-01-05', [
      {
        id: 'tx-inc',
        type: 'income',
        amount: 200000,
        date: '2027-01-05',
        time: '18:00',
        categoryId: 'cat-shopee',
        walletId: 'jago',
        note: '',
      },
      {
        id: 'tx-pay-target',
        type: 'expense',
        amount: 850000,
        date: '2027-01-05',
        time: '19:00',
        categoryId: 'cat-bills',
        walletId: 'jago',
        note: 'Selesai target',
        targetId: 't-1',
      },
    ]);
    expect(series).toHaveLength(14);
    expect(series[0].date).toBe('2026-12-23');
    expect(series[13]).toMatchObject({ date: '2027-01-05', income: 200000, expense: 0, net: 200000 });
  });
});

describe('getNearestActiveTargets', () => {
  const targets: FinancialTarget[] = [
    { id: 't1', order: 1, name: 'Target 1', deadline: 'Des', amount: 100000, executed: true, executedAt: '2026-12-10' },
    { id: 't2', order: 2, name: 'Target 2', deadline: 'Des', amount: 100000, executed: false, executedAt: null },
    { id: 't3', order: 3, name: 'Target 3', deadline: 'Des', amount: 100000, executed: false, executedAt: null },
    { id: 't4', order: 4, name: 'Target 4', deadline: 'Des', amount: 100000, executed: false, executedAt: null },
    { id: 't5', order: 5, name: 'Target 5', deadline: 'Des', amount: 100000, executed: false, executedAt: null },
  ];

  it('returns up to 3 SIAP BAYAR / PROSES targets excluding SELESAI and ANTRI', () => {
    const waterfall = calculateTargetWaterfall(targets, 250000);
    const { items, isFallbackQueue } = getNearestActiveTargets(waterfall, 3);
    expect(isFallbackQueue).toBe(false);
    expect(items.map((i) => [i.target.id, i.status])).toEqual([
      ['t2', 'SIAP BAYAR'],
      ['t3', 'SIAP BAYAR'],
      ['t4', 'PROSES'],
    ]);
  });

  it('falls back to top 3 ANTRI targets when balance is 0 and no target is active yet', () => {
    const waterfall = calculateTargetWaterfall(targets, 0);
    const { items, isFallbackQueue } = getNearestActiveTargets(waterfall, 3);
    expect(isFallbackQueue).toBe(true);
    expect(items.map((i) => i.target.id)).toEqual(['t2', 't3', 't4']);
  });
});

import { describe, expect, it } from 'vitest';
import { cloneSeedTargets, SEED_TARGETS } from '../data/seedTargets';
import type { DailyLog, FinancialTarget, UnexpectedExpense, Wallet } from '../types';
import {
  calculateDailyLogSummary,
  calculateFinanceSummary,
  calculateTargetWaterfall,
  calculateWalletReconciliation,
  formatRupiah,
} from './finance';

function makeLog(overrides: Partial<DailyLog> = {}): DailyLog {
  return {
    id: 'log-1',
    date: '2026-12-14',
    dayStatus: 'Narik',
    shopeeIncome: 150000,
    extraIncome: 0,
    expenseOperational: 20000,
    expenseFood: 10000,
    note: '',
    ...overrides,
  };
}

function makeTarget(overrides: Partial<FinancialTarget> = {}): FinancialTarget {
  return {
    id: 't-1',
    order: 1,
    name: 'Target Test',
    deadline: 'Des',
    amount: 500000,
    executed: false,
    executedAt: null,
    ...overrides,
  };
}

describe('SEED_TARGETS', () => {
  it('contains 16 targets totaling Rp8.631.000 with unique sequential orders', () => {
    expect(SEED_TARGETS).toHaveLength(16);

    const total = SEED_TARGETS.reduce((sum, t) => sum + t.amount, 0);
    expect(total).toBe(8631000);

    const ids = new Set(SEED_TARGETS.map((t) => t.id));
    expect(ids.size).toBe(16);

    SEED_TARGETS.forEach((target, idx) => {
      expect(target.order).toBe(idx + 1);
      expect(Number.isSafeInteger(target.amount)).toBe(true);
      expect(target.amount).toBeGreaterThan(0);
      expect(target.executed).toBe(false);
      expect(target.executedAt).toBeNull();
    });
  });

  it('clones targets without mutating the seed array', () => {
    const cloned = cloneSeedTargets();
    cloned[0].executed = true;
    expect(SEED_TARGETS[0].executed).toBe(false);
  });
});

describe('formatRupiah', () => {
  it('formats zero, positive, and negative integer Rupiah values', () => {
    expect(formatRupiah(0)).toBe('Rp0');
    expect(formatRupiah(96000)).toBe('Rp96.000');
    expect(formatRupiah(120000)).toBe('Rp120.000');
    expect(formatRupiah(8631000)).toBe('Rp8.631.000');
    expect(formatRupiah(-25000)).toBe('-Rp25.000');
  });
});

describe('calculateDailyLogSummary', () => {
  it('marks Narik meeting exact daily target as TERCAPAI', () => {
    const summary = calculateDailyLogSummary(makeLog(), 120000);
    expect(summary).toEqual({
      grossIncome: 150000,
      routineExpense: 30000,
      netIncome: 120000,
      targetNet: 120000,
      targetDiff: 0,
      targetStatus: 'TERCAPAI',
    });
  });

  it('marks Narik exceeding target with extra income as TERCAPAI', () => {
    const summary = calculateDailyLogSummary(
      makeLog({ shopeeIncome: 140000, extraIncome: 50000, expenseOperational: 15000, expenseFood: 15000 }),
      120000,
    );
    expect(summary.netIncome).toBe(160000);
    expect(summary.targetDiff).toBe(40000);
    expect(summary.targetStatus).toBe('TERCAPAI');
  });

  it('marks Narik below target (including negative net) as KURANG TARGET', () => {
    const summary = calculateDailyLogSummary(
      makeLog({ shopeeIncome: 20000, expenseOperational: 25000, expenseFood: 10000 }),
      120000,
    );
    expect(summary.netIncome).toBe(-15000);
    expect(summary.targetDiff).toBe(-135000);
    expect(summary.targetStatus).toBe('KURANG TARGET');
  });

  it('marks non-Narik days with positive net as BONUS LIBUR with targetNet = 0', () => {
    const sundayExtra = calculateDailyLogSummary(
      makeLog({
        dayStatus: 'Libur Minggu',
        shopeeIncome: 0,
        extraIncome: 45000,
        expenseOperational: 0,
        expenseFood: 15000,
      }),
      120000,
    );
    expect(sundayExtra.targetNet).toBe(0);
    expect(sundayExtra.netIncome).toBe(30000);
    expect(sundayExtra.targetDiff).toBe(30000);
    expect(sundayExtra.targetStatus).toBe('BONUS LIBUR');

    const bonusSunday = calculateDailyLogSummary(
      makeLog({ dayStatus: 'Bonus Narik Minggu', shopeeIncome: 100000, expenseOperational: 15000, expenseFood: 10000 }),
      120000,
    );
    expect(bonusSunday.targetNet).toBe(0);
    expect(bonusSunday.targetStatus).toBe('BONUS LIBUR');
  });

  it('marks non-Narik days with zero or negative net as LIBUR', () => {
    const zeroDay = calculateDailyLogSummary(
      makeLog({ dayStatus: 'Libur Cadangan', shopeeIncome: 0, extraIncome: 0, expenseOperational: 0, expenseFood: 0 }),
    );
    expect(zeroDay.targetStatus).toBe('LIBUR');
    expect(zeroDay.targetDiff).toBe(0);

    const negativeDay = calculateDailyLogSummary(
      makeLog({ dayStatus: 'Spare / Cadangan', shopeeIncome: 0, extraIncome: 0, expenseOperational: 0, expenseFood: 20000 }),
    );
    expect(negativeDay.targetStatus).toBe('LIBUR');
    expect(negativeDay.netIncome).toBe(-20000);
    expect(negativeDay.targetDiff).toBe(-20000);
  });
});

describe('calculateFinanceSummary', () => {
  it('returns zeroed metrics for empty data', () => {
    const summary = calculateFinanceSummary({
      settings: { dailyTarget: 120000, targetActiveDays: 72, theme: 'light' },
      dailyLogs: [],
      unexpectedExpenses: [],
      targets: [],
    });
    expect(summary).toEqual({
      totalDailyNet: 0,
      totalRoutineExpense: 0,
      totalUnexpectedExpense: 0,
      totalExpense: 0,
      totalNetCollected: 0,
      totalExecutedTargets: 0,
      availableBalance: 0,
      totalTargetsAmount: 0,
      overallProgressPercent: 0,
      activeWorkDays: 0,
    });
  });

  it('computes net collected, available balance, expenses, and active work days accurately', () => {
    const dailyLogs: DailyLog[] = [
      // Narik net 120k -> counts as active
      makeLog({ id: 'l1', date: '2026-12-10', dayStatus: 'Narik', shopeeIncome: 150000, expenseOperational: 20000, expenseFood: 10000 }),
      // Bonus Narik Minggu net 80k -> counts as active
      makeLog({ id: 'l2', date: '2026-12-11', dayStatus: 'Bonus Narik Minggu', shopeeIncome: 100000, expenseOperational: 10000, expenseFood: 10000 }),
      // Libur Minggu with extra income net 50k -> does NOT count as active work day
      makeLog({ id: 'l3', date: '2026-12-12', dayStatus: 'Libur Minggu', shopeeIncome: 0, extraIncome: 50000, expenseOperational: 0, expenseFood: 0 }),
      // Narik with net 0 -> does NOT count as active work day
      makeLog({ id: 'l4', date: '2026-12-13', dayStatus: 'Narik', shopeeIncome: 20000, expenseOperational: 10000, expenseFood: 10000 }),
    ];

    const unexpectedExpenses: UnexpectedExpense[] = [
      { id: 'e1', date: '2026-12-10', category: 'Servis / Ban Bocor', amount: 25000, note: 'Tambal ban' },
      { id: 'e2', date: '2026-12-12', category: 'Tagihan / Admin', amount: 5000, note: 'Admin transfer' },
    ];

    const targets: FinancialTarget[] = [
      makeTarget({ id: 't1', order: 1, amount: 100000, executed: true, executedAt: '2026-12-11' }),
      makeTarget({ id: 't2', order: 2, amount: 300000, executed: false }),
    ];

    const summary = calculateFinanceSummary({
      settings: { dailyTarget: 120000, targetActiveDays: 72, theme: 'light' },
      dailyLogs,
      unexpectedExpenses,
      targets,
    });

    // totalDailyNet = 120k + 80k + 50k + 0 = 250k
    // totalRoutineExpense = 30k + 20k + 0 + 20k = 70k
    // totalUnexpectedExpense = 30k
    // totalNetCollected = 250k - 30k = 220k
    // availableBalance = 220k - 100k = 120k
    expect(summary.totalDailyNet).toBe(250000);
    expect(summary.totalRoutineExpense).toBe(70000);
    expect(summary.totalUnexpectedExpense).toBe(30000);
    expect(summary.totalExpense).toBe(100000);
    expect(summary.totalNetCollected).toBe(220000);
    expect(summary.totalExecutedTargets).toBe(100000);
    expect(summary.availableBalance).toBe(120000);
    expect(summary.totalTargetsAmount).toBe(400000);
    expect(summary.overallProgressPercent).toBe(55);
    expect(summary.activeWorkDays).toBe(2);
  });

  it('clamps overallProgressPercent between 0 and 100', () => {
    const over = calculateFinanceSummary({
      settings: { dailyTarget: 120000, targetActiveDays: 72, theme: 'light' },
      dailyLogs: [makeLog({ shopeeIncome: 500000, expenseOperational: 0, expenseFood: 0 })],
      unexpectedExpenses: [],
      targets: [makeTarget({ amount: 200000 })],
    });
    expect(over.overallProgressPercent).toBe(100);

    const under = calculateFinanceSummary({
      settings: { dailyTarget: 120000, targetActiveDays: 72, theme: 'light' },
      dailyLogs: [makeLog({ shopeeIncome: 0, expenseOperational: 50000, expenseFood: 0 })],
      unexpectedExpenses: [],
      targets: [makeTarget({ amount: 200000 })],
    });
    expect(under.overallProgressPercent).toBe(0);
  });
});

describe('calculateTargetWaterfall', () => {
  it('sorts targets by order without mutating input and flows balance in waterfall order', () => {
    const targets: FinancialTarget[] = [
      makeTarget({ id: 't3', order: 3, name: 'Third', amount: 193000 }),
      makeTarget({ id: 't1', order: 1, name: 'First', amount: 800000 }),
      makeTarget({ id: 't4', order: 4, name: 'Fourth', amount: 500000 }),
      makeTarget({ id: 't2', order: 2, name: 'Second', amount: 96000 }),
    ];

    const result = calculateTargetWaterfall(targets, 950000);

    // Original array order untouched
    expect(targets[0].id).toBe('t3');

    expect(result.map((r) => [r.target.id, r.allocated, r.remaining, r.status])).toEqual([
      ['t1', 800000, 0, 'SIAP BAYAR'],
      ['t2', 96000, 0, 'SIAP BAYAR'],
      ['t3', 54000, 139000, 'PROSES'],
      ['t4', 0, 500000, 'ANTRI'],
    ]);
  });

  it('handles executed targets (in-order and out-of-order) correctly', () => {
    const targets: FinancialTarget[] = [
      makeTarget({ id: 't1', order: 1, amount: 800000, executed: true, executedAt: '2026-12-14' }),
      makeTarget({ id: 't2', order: 2, amount: 96000, executed: false }),
      makeTarget({ id: 't3', order: 3, amount: 193000, executed: false }),
    ];

    // After executing t1 (800k) out of 950k collected, availableBalance is 150k
    const result = calculateTargetWaterfall(targets, 150000);
    expect(result.map((r) => [r.target.id, r.allocated, r.status, r.progressPercent])).toEqual([
      ['t1', 800000, 'SELESAI', 100],
      ['t2', 96000, 'SIAP BAYAR', 100],
      ['t3', 54000, 'PROSES', 28],
    ]);
  });

  it('marks zero-amount unexecuted targets as NONAKTIF without consuming balance', () => {
    const targets: FinancialTarget[] = [
      makeTarget({ id: 't1', order: 1, amount: 0, executed: false }),
      makeTarget({ id: 't2', order: 2, amount: 100000, executed: false }),
    ];

    const result = calculateTargetWaterfall(targets, 100000);
    expect(result[0]).toMatchObject({ allocated: 0, remaining: 0, progressPercent: 0, status: 'NONAKTIF' });
    expect(result[1]).toMatchObject({ allocated: 100000, remaining: 0, progressPercent: 100, status: 'SIAP BAYAR' });
  });

  it('never allocates negative amounts when availableBalance is negative or zero', () => {
    const result = calculateTargetWaterfall(SEED_TARGETS, -50000);
    expect(result).toHaveLength(16);
    for (const item of result) {
      expect(item.allocated).toBe(0);
      expect(item.status).toBe('ANTRI');
    }
  });

  it('caps all allocations at target.amount when balance exceeds total targets', () => {
    const result = calculateTargetWaterfall(SEED_TARGETS, 10000000);
    for (const item of result) {
      expect(item.allocated).toBe(item.target.amount);
      expect(item.remaining).toBe(0);
      expect(item.status).toBe('SIAP BAYAR');
    }
  });
});

describe('calculateWalletReconciliation', () => {
  const baseWallets: Wallet[] = [
    { id: 'jago', name: 'Bank Jago', group: 'Brankas Target', balance: 500000, note: '', updatedAt: '' },
    { id: 'seabank', name: 'SeaBank', group: 'Operasional & Transit', balance: 150000, note: '', updatedAt: '' },
    { id: 'shopeepay', name: 'ShopeePay', group: 'Operasional & Transit', balance: 100000, note: '', updatedAt: '' },
    { id: 'cash', name: 'Cash', group: 'Tunai Harian', balance: 250000, note: '', updatedAt: '' },
    { id: 'other', name: 'Lainnya (DANA / GoPay)', group: 'Cadangan Lain', balance: 0, note: '', updatedAt: '' },
  ];

  it('reports KLOP when total real money equals availableBalance and aggregates groups', () => {
    const rec = calculateWalletReconciliation(baseWallets, 1000000);
    expect(rec.totalRealMoney).toBe(1000000);
    expect(rec.diff).toBe(0);
    expect(rec.status).toBe('KLOP');
    expect(rec.message).toBe('KLOP 100% (Rp0)');

    expect(rec.wallets.find((w) => w.wallet.id === 'jago')?.sharePercent).toBe(50);
    expect(rec.wallets.find((w) => w.wallet.id === 'other')?.sharePercent).toBe(0);

    const opsGroup = rec.groups.find((g) => g.group === 'Operasional & Transit');
    expect(opsGroup).toBeDefined();
    expect(opsGroup?.balance).toBe(250000);
    expect(opsGroup?.sharePercent).toBe(25);
    expect(opsGroup?.wallets).toHaveLength(2);
  });

  it('reports LEBIH when real money exceeds availableBalance', () => {
    const rec = calculateWalletReconciliation(baseWallets, 925000);
    expect(rec.diff).toBe(75000);
    expect(rec.status).toBe('LEBIH');
    expect(rec.message).toContain('LEBIH Rp75.000');
  });

  it('reports BOCOR when real money is less than availableBalance', () => {
    const rec = calculateWalletReconciliation(baseWallets, 1045000);
    expect(rec.diff).toBe(-45000);
    expect(rec.status).toBe('BOCOR');
    expect(rec.message).toContain('BOCOR / KURANG Rp45.000');
  });

  it('handles zero total real money without NaN percentages', () => {
    const emptyWallets = baseWallets.map((w) => ({ ...w, balance: 0 }));
    const rec = calculateWalletReconciliation(emptyWallets, 0);
    expect(rec.status).toBe('KLOP');
    for (const w of rec.wallets) {
      expect(w.sharePercent).toBe(0);
    }
    for (const g of rec.groups) {
      expect(g.sharePercent).toBe(0);
    }
  });
});

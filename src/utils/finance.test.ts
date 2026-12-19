import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../data/seedCategories';
import { cloneSeedTargets, SEED_TARGETS } from '../data/seedTargets';
import {
  CATEGORY_ICON_KEYS,
  type DailyLog,
  type FinancialTarget,
  type Transaction,
  type UnexpectedExpense,
  type Wallet,
} from '../types';
import {
  addBatchTransactionsWithWalletSync,
  addTransactionWithWalletSync,
  adjustWalletBalance,
  applyGrossRecapToState,
  applyTransactionToWallets,
  calculateDailyLogSummary,
  calculateFinanceSummary,
  calculateMerintisProgress,
  calculatePhasedProjection,
  calculateTargetWaterfall,
  calculateTransactionSummary,
  calculateWalletReconciliation,
  daysBetweenIsoDates,
  deleteTransactionWithWalletSync,
  estimateTargetCompletionByPhases,
  formatRupiah,
  getIsoWeekdayNumber,
  getVaultBalances,
  resolveDailyTargetForDate,
  revertTransactionFromWallets,
  updateTransactionWithWalletSync,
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
  it('contains 11 active targets totaling Rp5.856.000 and 2 hold targets with unique sequential orders', () => {
    expect(SEED_TARGETS).toHaveLength(13);

    const activeTargets = SEED_TARGETS.filter((t) => !t.onHold);
    const holdTargets = SEED_TARGETS.filter((t) => t.onHold);
    expect(activeTargets).toHaveLength(11);
    expect(holdTargets).toHaveLength(2);

    const activeTotal = activeTargets.reduce((sum, t) => sum + t.amount, 0);
    expect(activeTotal).toBe(5856000);

    const ids = new Set(SEED_TARGETS.map((t) => t.id));
    expect(ids.size).toBe(13);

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
    expect(result).toHaveLength(13);
    for (const item of result) {
      expect(item.allocated).toBe(0);
      expect(item.status).toBe(item.target.onHold ? 'HOLD' : 'ANTRI');
    }
  });

  it('caps all active allocations at target.amount while keeping onHold targets at HOLD without consuming balance', () => {
    const result = calculateTargetWaterfall(SEED_TARGETS, 10000000);
    for (const item of result) {
      if (item.target.onHold) {
        expect(item.allocated).toBe(0);
        expect(item.remaining).toBe(item.target.amount);
        expect(item.status).toBe('HOLD');
      } else {
        expect(item.allocated).toBe(item.target.amount);
        expect(item.remaining).toBe(0);
        expect(item.status).toBe('SIAP BAYAR');
      }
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

describe('v2 categories, transactions, wallet sync & merintis progress', () => {
  it('provides 24+ built-in SVG icon keys and 9 unique default categories', () => {
    expect(CATEGORY_ICON_KEYS.length).toBeGreaterThanOrEqual(24);
    expect(DEFAULT_CATEGORIES).toHaveLength(9);
    expect(new Set(DEFAULT_CATEGORIES.map((c) => c.id)).size).toBe(9);
  });

  it('summarizes transactions and excludes transfers from income/expense/net', () => {
    const txs: Transaction[] = [
      { id: 'tx1', type: 'income', amount: 150000, date: '2026-12-14', time: '18:00', categoryId: 'cat-shopee', walletId: 'shopeepay', note: '', dayStatus: 'Narik' },
      { id: 'tx2', type: 'income', amount: 30000, date: '2026-12-14', time: '19:00', categoryId: 'cat-extra', walletId: 'cash', note: '', dayStatus: 'Narik' },
      { id: 'tx3', type: 'expense', amount: 20000, date: '2026-12-14', time: '12:00', categoryId: 'cat-operational', walletId: 'cash', note: '' },
      { id: 'tx4', type: 'expense', amount: 25000, date: '2026-12-14', time: '15:00', categoryId: 'cat-service', walletId: 'cash', note: 'Tambal ban' },
      { id: 'tx5', type: 'transfer', amount: 100000, date: '2026-12-14', time: '20:00', categoryId: '', walletId: 'shopeepay', toWalletId: 'jago', note: 'Sisihkan' },
    ];

    const txSummary = calculateTransactionSummary(txs);
    expect(txSummary.totalIncome).toBe(180000);
    expect(txSummary.totalExpense).toBe(45000);
    expect(txSummary.totalTransfer).toBe(100000);
    expect(txSummary.netFlow).toBe(135000);
    expect(txSummary.routineExpense).toBe(20000);
    expect(txSummary.unexpectedExpense).toBe(25000);
    expect(txSummary.byCategory['cat-shopee']).toBe(150000);

    const fin = calculateFinanceSummary({
      settings: { dailyTarget: 120000 },
      targets: [makeTarget({ amount: 50000, executed: true, executedAt: '2026-12-14' })],
      transactions: txs,
      // Legacy logs present alongside migrated transactions MUST NOT double-count
      dailyLogs: [makeLog({ shopeeIncome: 150000, expenseOperational: 20000, expenseFood: 0 })],
      unexpectedExpenses: [{ id: 'e1', date: '2026-12-14', category: 'Servis / Ban Bocor', amount: 25000, note: '' }],
    });

    expect(fin.totalNetCollected).toBe(135000);
    expect(fin.availableBalance).toBe(85000);
    expect(fin.activeWorkDays).toBe(1);
  });

  it('applies, updates, reverts, and deletes transactions on wallet balances accurately', () => {
    const wallets: Wallet[] = [
      { id: 'jago', name: 'Bank Jago', group: 'Brankas Target', balance: 500000, note: '', updatedAt: '' },
      { id: 'shopeepay', name: 'ShopeePay', group: 'Operasional & Transit', balance: 100000, note: '', updatedAt: '' },
      { id: 'cash', name: 'Cash', group: 'Tunai Harian', balance: 50000, note: '', updatedAt: '' },
    ];
    const ts = '2026-12-14T19:30:00+07:00';

    const incomeTx: Transaction = {
      id: 'tx-inc',
      type: 'income',
      amount: 150000,
      date: '2026-12-14',
      time: '18:00',
      categoryId: 'cat-shopee',
      walletId: 'shopeepay',
      note: '',
    };
    const afterInc = addTransactionWithWalletSync({ transactions: [], wallets }, incomeTx, ts);
    expect(afterInc.wallets.find((w) => w.id === 'shopeepay')?.balance).toBe(250000);

    const transferTx: Transaction = {
      id: 'tx-trf',
      type: 'transfer',
      amount: 200000,
      date: '2026-12-14',
      time: '19:00',
      categoryId: '',
      walletId: 'shopeepay',
      toWalletId: 'jago',
      note: '',
    };
    const afterTrf = addTransactionWithWalletSync(afterInc, transferTx, ts);
    expect(afterTrf.wallets.find((w) => w.id === 'shopeepay')?.balance).toBe(50000);
    expect(afterTrf.wallets.find((w) => w.id === 'jago')?.balance).toBe(700000);

    // Update transfer amount from 200k to 150k
    const afterEdit = updateTransactionWithWalletSync(
      afterTrf,
      'tx-trf',
      { ...transferTx, amount: 150000 },
      ts,
    );
    expect(afterEdit.wallets.find((w) => w.id === 'shopeepay')?.balance).toBe(100000);
    expect(afterEdit.wallets.find((w) => w.id === 'jago')?.balance).toBe(650000);

    // Delete income transaction reverts shopeepay (100k - 150k clamps to 0, never negative)
    const afterDel = deleteTransactionWithWalletSync(afterEdit, 'tx-inc', ts);
    expect(afterDel.wallets.find((w) => w.id === 'shopeepay')?.balance).toBe(0);
    expect(afterDel.transactions).toHaveLength(1);

    // Direct apply/revert expense
    const expTx: Transaction = {
      id: 'tx-exp',
      type: 'expense',
      amount: 20000,
      date: '2026-12-14',
      time: '12:00',
      categoryId: 'cat-food',
      walletId: 'cash',
      note: '',
    };
    const wAfterExp = applyTransactionToWallets(wallets, expTx, ts);
    expect(wAfterExp.find((w) => w.id === 'cash')?.balance).toBe(30000);
    const wReverted = revertTransactionFromWallets(wAfterExp, expTx, ts);
    expect(wReverted.find((w) => w.id === 'cash')?.balance).toBe(50000);
  });

  it('adjusts real wallet balance manually and computes signed diff', () => {
    const wallets: Wallet[] = [
      { id: 'cash', name: 'Cash', group: 'Tunai Harian', balance: 100000, note: '', updatedAt: '' },
    ];
    const shortage = adjustWalletBalance(wallets, 'cash', 85000, '2026-12-14T20:00:00+07:00', 'Cek fisik');
    expect(shortage.diff).toBe(-15000);
    expect(shortage.wallets[0].balance).toBe(85000);
    expect(shortage.wallets[0].note).toBe('Cek fisik');

    const surplus = adjustWalletBalance(shortage.wallets, 'cash', 120000, '2026-12-14T21:00:00+07:00');
    expect(surplus.diff).toBe(35000);
    expect(surplus.wallets[0].balance).toBe(120000);
  });

  it('calculates merintis phase progress accurately across dates and edge cases', () => {
    const day1 = calculateMerintisProgress({
      startDate: '2026-12-14',
      totalDays: 72,
      today: '2026-12-14',
      activeWorkDays: 1,
    });
    expect(day1.elapsedDays).toBe(1);
    expect(day1.remainingDays).toBe(71);
    expect(day1.calendarRemainingDays).toBe(71);
    expect(day1.progressPercent).toBe(1);
    expect(day1.isCompleted).toBe(false);

    const mid = calculateMerintisProgress({
      startDate: '2026-12-14',
      totalDays: 72,
      today: '2027-01-18', // 36 days inclusive
      activeWorkDays: 36,
    });
    expect(mid.elapsedDays).toBe(36);
    expect(mid.progressPercent).toBe(50);
    expect(mid.calendarProgressPercent).toBe(50);

    const future = calculateMerintisProgress({
      startDate: '2027-01-01',
      totalDays: 72,
      today: '2026-12-14',
      activeWorkDays: 0,
    });
    expect(future.elapsedDays).toBe(0);

    const done = calculateMerintisProgress({
      startDate: '2026-12-14',
      totalDays: 72,
      today: '2027-03-10',
      activeWorkDays: 72,
    });
    expect(done.isCompleted).toBe(true);
    expect(done.remainingDays).toBe(0);
    expect(done.progressPercent).toBe(100);
  });

  it('splits Bank Jago vault vs outside wallets and drives target summary from Bank Jago', () => {
    const wallets: Wallet[] = [
      { id: 'cash', name: 'Cash', group: 'Tunai Harian', balance: 216000, note: '', updatedAt: '' },
      { id: 'jago', name: 'Bank Jago', group: 'Brankas Target', balance: 5000, note: '', updatedAt: '' },
      { id: 'seabank', name: 'SeaBank', group: 'Operasional & Transit', balance: 113000, note: '', updatedAt: '' },
      { id: 'dana', name: 'DANA', group: 'E-Wallet Lain', balance: 9000, note: '', updatedAt: '' },
    ];
    const vault = getVaultBalances(wallets);
    expect(vault.vaultBalance).toBe(5000);
    expect(vault.outsideBalance).toBe(338000);
    expect(vault.totalNetWorth).toBe(343000);

    const summary = calculateFinanceSummary({
      settings: { dailyTarget: 100000 },
      wallets,
      targets: [
        makeTarget({ id: 't1', order: 1, amount: 96000, executed: true, executedAt: '2026-12-16' }),
        makeTarget({ id: 't2', order: 2, amount: 800000, executed: false }),
      ],
      transactions: [],
    });
    expect(summary.availableBalance).toBe(5000);
    expect(summary.totalExecutedTargets).toBe(96000);
    expect(summary.overallProgressPercent).toBe(11);
  });

  it('respects affectsWallet=false in net recap batch and excludes targetId expenses from operational spend', () => {
    const wallets: Wallet[] = [
      { id: 'jago', name: 'Bank Jago', group: 'Brankas Target', balance: 5000, note: '', updatedAt: '' },
      { id: 'cash', name: 'Cash', group: 'Tunai Harian', balance: 200000, note: '', updatedAt: '' },
    ];
    const batch: Transaction[] = [
      {
        id: 'tx-net',
        type: 'income',
        amount: 120000,
        date: '2026-12-17',
        time: '20:00',
        categoryId: 'cat-shopee',
        walletId: 'jago',
        note: 'Rekap bersih',
        dayStatus: 'Narik',
        affectsWallet: true,
      },
      {
        id: 'tx-ops-record-only',
        type: 'expense',
        amount: 25000,
        date: '2026-12-17',
        time: '20:00',
        categoryId: 'cat-operational',
        walletId: 'cash',
        note: 'Bensin',
        affectsWallet: false,
      },
      {
        id: 'tx-target-payoff',
        type: 'expense',
        amount: 96000,
        date: '2026-12-17',
        time: '20:05',
        categoryId: 'cat-bills',
        walletId: 'jago',
        note: 'Selesai target',
        affectsWallet: true,
        targetId: 't-1',
      },
    ];

    const synced = addBatchTransactionsWithWalletSync(
      { transactions: [], wallets },
      batch,
      '2026-12-17T20:05:00+07:00',
    );
    // Jago: 5k + 120k - 96k = 29k; Cash untouched (200k) because affectsWallet=false
    expect(synced.wallets.find((w) => w.id === 'jago')?.balance).toBe(29000);
    expect(synced.wallets.find((w) => w.id === 'cash')?.balance).toBe(200000);

    // Operational expense summary counts Bensin (25k), excludes target payoff (96k)
    const txSummary = calculateTransactionSummary(synced.transactions);
    expect(txSummary.totalExpense).toBe(25000);
    expect(txSummary.routineExpense).toBe(25000);
  });

  it('commits 2-step gross recap with base wallet edits, multi-wallet income, and per-wallet expenses atomically', () => {
    const wallets: Wallet[] = [
      { id: 'jago', name: 'Bank Jago', group: 'Brankas Target', balance: 5000, note: '', updatedAt: '' },
      { id: 'cash', name: 'Cash', group: 'Tunai Harian', balance: 216000, note: '', updatedAt: '' },
      { id: 'shopeepay', name: 'ShopeePay', group: 'Operasional & Transit', balance: 0, note: '', updatedAt: '' },
    ];

    const res = applyGrossRecapToState(
      { transactions: [], wallets },
      {
        // Step 1 real base edit on Cash (216k -> 220k) + multi-wallet income (Jago +100k, ShopeePay +50k)
        // Step 2 expense: Bensin 20k taken from Cash, Makan 15k taken from ShopeePay
        baseWalletBalances: { cash: 220000 },
        newTransactions: [
          {
            id: 'tx-g1',
            type: 'income',
            amount: 100000,
            date: '2026-12-19',
            time: '20:00',
            categoryId: 'cat-shopee',
            walletId: 'jago',
            note: 'Rekap kotor',
            dayStatus: 'Narik',
            affectsWallet: true,
          },
          {
            id: 'tx-g2',
            type: 'income',
            amount: 50000,
            date: '2026-12-19',
            time: '20:00',
            categoryId: 'cat-shopee',
            walletId: 'shopeepay',
            note: 'Rekap kotor',
            dayStatus: 'Narik',
            affectsWallet: true,
          },
          {
            id: 'tx-g3',
            type: 'expense',
            amount: 20000,
            date: '2026-12-19',
            time: '20:00',
            categoryId: 'cat-operational',
            walletId: 'cash',
            note: 'Bensin',
            affectsWallet: true,
          },
          {
            id: 'tx-g4',
            type: 'expense',
            amount: 15000,
            date: '2026-12-19',
            time: '20:00',
            categoryId: 'cat-food',
            walletId: 'shopeepay',
            note: 'Makan',
            affectsWallet: true,
          },
        ],
      },
      '2026-12-19T20:00:00+07:00',
    );

    expect(res.transactions).toHaveLength(4);
    expect(res.wallets.find((w) => w.id === 'jago')?.balance).toBe(105000);
    expect(res.wallets.find((w) => w.id === 'cash')?.balance).toBe(200000);
    expect(res.wallets.find((w) => w.id === 'shopeepay')?.balance).toBe(35000);
  });
});

describe('phased daily target, weekly off-days, hiatus ranges & hold exclusion', () => {
  const phasedSettings = {
    dailyTarget: 120000,
    dailyTargetPhases: [
      { id: 'phase-1', label: 'Fase 1 (Ngebut)', startDate: '2026-12-20', endDate: '2026-12-25', dailyTarget: 200000 },
      { id: 'phase-2', label: 'Fase 2 (Transisi)', startDate: '2026-12-26', endDate: '2026-12-31', dailyTarget: 150000 },
      { id: 'phase-3', label: 'Fase 3 (Standar)', startDate: '2027-01-01', endDate: '2027-02-06', dailyTarget: 120000 },
    ],
    weeklyOffDays: [5], // Kamis
    hiatusRanges: [
      { id: 'hiatus-growclie', label: 'Hiatus Narik (Fokus GrowClie)', startDate: '2027-02-07', endDate: '2027-03-14' },
    ],
  };

  it('resolves active phase target, Thursday off-days, hiatus block, and stable fallback accurately', () => {
    expect(getIsoWeekdayNumber('2026-12-24')).toBe(5); // Thursday
    expect(getIsoWeekdayNumber('2026-12-20')).toBe(1); // Sunday

    // Fase 1 active day
    expect(resolveDailyTargetForDate('2026-12-20', phasedSettings)).toMatchObject({
      targetAmount: 200000,
      isOffDay: false,
      phaseLabel: 'Fase 1 (Ngebut)',
    });

    // Fase 1 Thursday off-day (24 Dec)
    expect(resolveDailyTargetForDate('2026-12-24', phasedSettings)).toMatchObject({
      targetAmount: 0,
      isOffDay: true,
      isWeeklyOffDay: true,
      isHiatus: false,
    });

    // Fase 2 active day & Thursday off-day (31 Dec)
    expect(resolveDailyTargetForDate('2026-12-26', phasedSettings)).toMatchObject({
      targetAmount: 150000,
      isOffDay: false,
      phaseLabel: 'Fase 2 (Transisi)',
    });
    expect(resolveDailyTargetForDate('2026-12-31', phasedSettings)).toMatchObject({
      targetAmount: 0,
      isOffDay: true,
      isWeeklyOffDay: true,
    });

    // Fase 3 active day
    expect(resolveDailyTargetForDate('2027-01-01', phasedSettings)).toMatchObject({
      targetAmount: 120000,
      isOffDay: false,
      phaseLabel: 'Fase 3 (Standar)',
    });

    // GrowClie Hiatus (7 Feb - 14 Mar 2027)
    expect(resolveDailyTargetForDate('2027-02-07', phasedSettings)).toMatchObject({
      targetAmount: 0,
      isOffDay: true,
      isHiatus: true,
      hiatusLabel: 'Hiatus Narik (Fokus GrowClie)',
    });
    expect(resolveDailyTargetForDate('2027-03-14', phasedSettings)).toMatchObject({
      targetAmount: 0,
      isOffDay: true,
      isHiatus: true,
    });

    // After hiatus falls back to default stable dailyTarget (120k)
    expect(resolveDailyTargetForDate('2027-03-15', phasedSettings)).toMatchObject({
      targetAmount: 120000,
      isOffDay: false,
      phaseLabel: null,
    });
  });

  it('computes exact 42-day phased projection totaling Rp5.834.500 from Rp244.500 starting funds', () => {
    const proj = calculatePhasedProjection({
      settings: phasedSettings,
      currentFunds: 244500,
      today: '2026-12-19',
      todayLoggedNet: 0,
    });

    expect(proj.hasPhases).toBe(true);
    expect(proj.totalWorkDays).toBe(42);
    expect(proj.totalOffDays).toBe(7); // 24 Dec, 31 Dec, 7/14/21/28 Jan, 4 Feb
    expect(proj.totalProjectedIncome).toBe(5590000);
    expect(proj.remainingWorkDays).toBe(42);
    expect(proj.remainingProjectedIncome).toBe(5590000);
    expect(proj.projectedTotalFunds).toBe(5834500);

    expect(proj.phases.map((p) => [p.phase.id, p.workDays, p.projectedIncome])).toEqual([
      ['phase-1', 5, 1000000],
      ['phase-2', 5, 750000],
      ['phase-3', 32, 3840000],
    ]);

    // Mid-plan: after earning 250k on 20 Dec (50k above 200k target), currentFunds grows to 494.5k
    // Remaining 41 days = 5.39M -> projectedTotalFunds rises to 5.8845M without double-counting today!
    const afterDay1Bonus = calculatePhasedProjection({
      settings: phasedSettings,
      currentFunds: 494500,
      today: '2026-12-20',
      todayLoggedNet: 250000,
    });
    expect(afterDay1Bonus.remainingWorkDays).toBe(41);
    expect(afterDay1Bonus.remainingProjectedIncome).toBe(5390000);
    expect(afterDay1Bonus.projectedTotalFunds).toBe(5884500);
  });

  it('excludes onHold targets from calculateFinanceSummary totals and progress percent', () => {
    const summary = calculateFinanceSummary({
      settings: { dailyTarget: 120000 },
      wallets: [
        { id: 'jago', name: 'Bank Jago', group: 'Brankas Target', balance: 500000, note: '', updatedAt: '' },
      ],
      targets: [
        makeTarget({ id: 't1', order: 1, amount: 1000000, executed: false }),
        makeTarget({ id: 't-hold', order: 2, amount: 2000000, executed: false, onHold: true }),
      ],
      transactions: [],
    });

    // Only t1 (1M) counts in active targets; 500k Jago = 50% progress (not 500k/3M = 17%)
    expect(summary.totalTargetsAmount).toBe(1000000);
    expect(summary.overallProgressPercent).toBe(50);
  });

  it('estimates exact target completion dates following phased targets and skipping Thursday off-days', () => {
    // Iuran Motor Des needs 845k (850k - 5k Jago): Dec 20,21,22,23 (800k) -> skip Thu 24 -> Fri 25 (1M >= 845k)
    const estMotorDes = estimateTargetCompletionByPhases({
      remainingAmount: 845000,
      today: '2026-12-19',
      settings: phasedSettings,
    });
    expect(estMotorDes).toEqual({
      workDaysNeeded: 5,
      estimatedDate: '2026-12-25',
      phaseLabel: 'Fase 1 (Ngebut)',
    });

    // Cumulative for #1 (850k) + #2 Tagihan Shopee (356k) - 5k Jago = 1,201,000
    // Dec 20..25 = 5d (1M), Dec 26 (150k -> 1.15M), Dec 27 (150k -> 1.3M >= 1.201M) => 7 workdays, Sun 27 Dec!
    const estShopee = estimateTargetCompletionByPhases({
      remainingAmount: 1201000,
      today: '2026-12-19',
      settings: phasedSettings,
    });
    expect(estShopee).toEqual({
      workDaysNeeded: 7,
      estimatedDate: '2026-12-27',
      phaseLabel: 'Fase 2 (Transisi)',
    });

    expect(daysBetweenIsoDates('2026-12-12', '2026-12-19')).toBe(7);
  });

  it('counts manual cat-shopee income days as activeWorkDays even without explicit dayStatus', () => {
    const fin = calculateFinanceSummary({
      settings: { dailyTarget: 120000 },
      targets: [],
      transactions: [
        {
          id: 'tx-manual-shopee',
          type: 'income',
          amount: 150000,
          date: '2026-12-20',
          time: '19:00',
          categoryId: 'cat-shopee',
          walletId: 'jago',
          note: 'Manual narik',
        },
      ],
    });
    expect(fin.activeWorkDays).toBe(1);
  });

  it('computes upgraded Push Opsi A (220k/160k/120k) surplus accurately (+Rp128.500 vs Rp5.856.000)', () => {
    const opsiASettings = {
      ...phasedSettings,
      dailyTargetPhases: [
        { id: 'phase-1', label: 'Fase 1 (Ngebut)', startDate: '2026-12-20', endDate: '2026-12-25', dailyTarget: 220000 },
        { id: 'phase-2', label: 'Fase 2 (Transisi)', startDate: '2026-12-26', endDate: '2026-12-31', dailyTarget: 160000 },
        { id: 'phase-3', label: 'Fase 3 (Standar)', startDate: '2027-01-01', endDate: '2027-02-06', dailyTarget: 120000 },
      ],
    };
    const proj = calculatePhasedProjection({
      settings: opsiASettings,
      currentFunds: 244500,
      today: '2026-12-19',
    });
    expect(proj.totalWorkDays).toBe(42);
    expect(proj.totalProjectedIncome).toBe(5740000);
    expect(proj.projectedTotalFunds).toBe(5984500);
    expect(proj.projectedTotalFunds - 5856000).toBe(128500);

    // Iuran Motor Des (needs 845k): 4 days x 220k = 880k -> Wed 23 Dec (2 days ahead of Max 25 Dec!)
    expect(
      estimateTargetCompletionByPhases({
        remainingAmount: 845000,
        today: '2026-12-19',
        settings: opsiASettings,
      }),
    ).toEqual({
      workDaysNeeded: 4,
      estimatedDate: '2026-12-23',
      phaseLabel: 'Fase 1 (Ngebut)',
    });
  });
});

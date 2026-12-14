import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../data/seedCategories';
import type { Transaction, Wallet } from '../types';
import {
  DEFAULT_TRANSACTION_FILTER,
  filterTransactions,
  getCurrentTimeHHMM,
  getTransactionAvailableMonths,
  groupTransactionsByDate,
  summarizeFilteredTransactions,
  upsertCategory,
  willClampWalletBalance,
} from './transactions';

const WALLETS: Wallet[] = [
  { id: 'jago', name: 'Bank Jago', group: 'Brankas Target', balance: 500000, note: '', updatedAt: '' },
  { id: 'shopeepay', name: 'ShopeePay', group: 'Operasional & Transit', balance: 150000, note: '', updatedAt: '' },
  { id: 'cash', name: 'Cash', group: 'Tunai Harian', balance: 30000, note: '', updatedAt: '' },
];

const SAMPLE_TXS: Transaction[] = [
  {
    id: 'tx-1',
    type: 'income',
    amount: 160000,
    date: '2026-11-30',
    time: '19:30',
    categoryId: 'cat-shopee',
    walletId: 'shopeepay',
    note: 'Orderan ramai sore',
    dayStatus: 'Narik',
  },
  {
    id: 'tx-2',
    type: 'expense',
    amount: 20000,
    date: '2026-12-14',
    time: '08:15',
    categoryId: 'cat-operational',
    walletId: 'cash',
    note: 'Isi bensin Pertalite',
  },
  {
    id: 'tx-3',
    type: 'expense',
    amount: 25000,
    date: '2026-12-14',
    time: '14:40',
    categoryId: 'cat-service',
    walletId: 'cash',
    note: 'Tambal ban belakang',
  },
  {
    id: 'tx-4',
    type: 'transfer',
    amount: 100000,
    date: '2026-12-14',
    time: '20:00',
    categoryId: '',
    walletId: 'shopeepay',
    toWalletId: 'jago',
    note: 'Sisihkan target motor',
  },
];

describe('transaction filtering, sorting, and date grouping', () => {
  it('formats local HH:mm time and extracts sorted unique months', () => {
    expect(getCurrentTimeHHMM(new Date(2026, 11, 14, 7, 5))).toBe('07:05');
    expect(getTransactionAvailableMonths(SAMPLE_TXS, '2027-01-01')).toEqual([
      '2027-01',
      '2026-12',
      '2026-11',
    ]);
  });

  it('sorts transactions newest-first by date then time and groups by date with totals', () => {
    const all = filterTransactions(SAMPLE_TXS, DEFAULT_TRANSACTION_FILTER, DEFAULT_CATEGORIES, WALLETS);
    expect(all.map((t) => t.id)).toEqual(['tx-4', 'tx-3', 'tx-2', 'tx-1']);

    const groups = groupTransactionsByDate(all);
    expect(groups.map((g) => g.date)).toEqual(['2026-12-14', '2026-11-30']);
    expect(groups[0]).toMatchObject({
      date: '2026-12-14',
      totalIncome: 0,
      totalExpense: 45000,
      totalTransfer: 100000,
      net: -45000,
    });
    expect(groups[1]).toMatchObject({
      date: '2026-11-30',
      totalIncome: 160000,
      totalExpense: 0,
      totalTransfer: 0,
      net: 160000,
    });

    expect(summarizeFilteredTransactions(all)).toEqual({
      count: 4,
      totalIncome: 160000,
      totalExpense: 45000,
      totalTransfer: 100000,
      net: 115000,
    });
  });

  it('filters by type, category, wallet (including transfer destination), month, date range, and text query', () => {
    const onlyExpense = filterTransactions(
      SAMPLE_TXS,
      { ...DEFAULT_TRANSACTION_FILTER, type: 'expense' },
      DEFAULT_CATEGORIES,
      WALLETS,
    );
    expect(onlyExpense.map((t) => t.id)).toEqual(['tx-3', 'tx-2']);

    const onlyService = filterTransactions(
      SAMPLE_TXS,
      { ...DEFAULT_TRANSACTION_FILTER, categoryId: 'cat-service' },
      DEFAULT_CATEGORIES,
      WALLETS,
    );
    expect(onlyService.map((t) => t.id)).toEqual(['tx-3']);

    // Filtering by Bank Jago matches tx-4 where toWalletId === 'jago'
    const jagoTxs = filterTransactions(
      SAMPLE_TXS,
      { ...DEFAULT_TRANSACTION_FILTER, walletId: 'jago' },
      DEFAULT_CATEGORIES,
      WALLETS,
    );
    expect(jagoTxs.map((t) => t.id)).toEqual(['tx-4']);

    const novOnly = filterTransactions(
      SAMPLE_TXS,
      { ...DEFAULT_TRANSACTION_FILTER, month: '2026-11' },
      DEFAULT_CATEGORIES,
      WALLETS,
    );
    expect(novOnly.map((t) => t.id)).toEqual(['tx-1']);

    const dateRange = filterTransactions(
      SAMPLE_TXS,
      { ...DEFAULT_TRANSACTION_FILTER, dateFrom: '2026-12-01', dateTo: '2026-12-14' },
      DEFAULT_CATEGORIES,
      WALLETS,
    );
    expect(dateRange.map((t) => t.id)).toEqual(['tx-4', 'tx-3', 'tx-2']);

    const searchByCategory = filterTransactions(
      SAMPLE_TXS,
      { ...DEFAULT_TRANSACTION_FILTER, query: 'servis' },
      DEFAULT_CATEGORIES,
      WALLETS,
    );
    expect(searchByCategory.map((t) => t.id)).toEqual(['tx-3']);

    const searchByDestWallet = filterTransactions(
      SAMPLE_TXS,
      { ...DEFAULT_TRANSACTION_FILTER, query: 'bank jago' },
      DEFAULT_CATEGORIES,
      WALLETS,
    );
    expect(searchByDestWallet.map((t) => t.id)).toEqual(['tx-4']);
  });

  it('detects when an expense or transfer will clamp source wallet balance to 0 (including edit mode)', () => {
    const clamped = willClampWalletBalance(WALLETS, {
      type: 'expense',
      amount: 45000,
      walletId: 'cash',
    });
    expect(clamped).toEqual({
      clamped: true,
      walletName: 'Cash',
      available: 30000,
      shortage: 15000,
    });

    // Editing an existing 25k cash expense to 45k -> effective cash before edit is 30k + 25k = 55k -> NOT clamped!
    const editingOk = willClampWalletBalance(
      WALLETS,
      { type: 'expense', amount: 45000, walletId: 'cash' },
      SAMPLE_TXS[2],
    );
    expect(editingOk.clamped).toBe(false);
    expect(editingOk.available).toBe(55000);

    const incomeNeverClamps = willClampWalletBalance(WALLETS, {
      type: 'income',
      amount: 9999999,
      walletId: 'cash',
    });
    expect(incomeNeverClamps.clamped).toBe(false);
  });

  it('adds and edits custom categories cleanly', () => {
    const added = upsertCategory(DEFAULT_CATEGORIES, {
      id: 'cat-parking',
      name: '  Parkir  ',
      type: 'expense',
      icon: 'car',
      color: 'amber',
    });
    expect(added).toHaveLength(DEFAULT_CATEGORIES.length + 1);
    expect(added[added.length - 1]).toEqual({
      id: 'cat-parking',
      name: 'Parkir',
      type: 'expense',
      icon: 'car',
      color: 'amber',
    });

    const edited = upsertCategory(added, {
      id: 'cat-parking',
      name: 'Parkir & Tol',
      type: 'expense',
      icon: 'bus',
      color: 'sky',
    });
    expect(edited).toHaveLength(added.length);
    expect(edited.find((c) => c.id === 'cat-parking')?.name).toBe('Parkir & Tol');
    expect(edited.find((c) => c.id === 'cat-parking')?.icon).toBe('bus');
  });
});

import type {
  Category,
  CategoryColorPreset,
  CategoryIconKey,
  CategoryType,
  Transaction,
  TransactionType,
  Wallet,
} from '../types';
import { revertTransactionFromWallets } from './finance';

export interface TransactionFilter {
  type: 'all' | TransactionType;
  categoryId: string;
  walletId: string;
  month: string;
  dateFrom: string;
  dateTo: string;
  query: string;
}

export const DEFAULT_TRANSACTION_FILTER: TransactionFilter = {
  type: 'all',
  categoryId: 'ALL',
  walletId: 'ALL',
  month: 'ALL',
  dateFrom: '',
  dateTo: '',
  query: '',
};

export interface TransactionDateGroup {
  date: string;
  transactions: Transaction[];
  totalIncome: number;
  totalExpense: number;
  totalTransfer: number;
  net: number;
}

export interface FilteredTransactionTotals {
  count: number;
  totalIncome: number;
  totalExpense: number;
  totalTransfer: number;
  net: number;
}

export interface CategoryInput {
  id?: string;
  name: string;
  type: CategoryType;
  icon: CategoryIconKey;
  color: CategoryColorPreset;
}

export interface ClampCheckResult {
  clamped: boolean;
  walletName: string;
  available: number;
  shortage: number;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function getCurrentTimeHHMM(now: Date = new Date()): string {
  return `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
}

export function getTransactionAvailableMonths(
  transactions: readonly Transaction[],
  fallbackDate?: string,
): string[] {
  const months = new Set<string>();
  if (fallbackDate && /^\d{4}-\d{2}/.test(fallbackDate)) {
    months.add(fallbackDate.slice(0, 7));
  }
  for (const tx of transactions) {
    months.add(tx.date.slice(0, 7));
  }
  return Array.from(months).sort((a, b) => b.localeCompare(a));
}

export function filterTransactions(
  transactions: readonly Transaction[],
  filter: TransactionFilter,
  categories: readonly Category[],
  wallets: readonly Wallet[],
): Transaction[] {
  const catName = new Map(categories.map((c) => [c.id, c.name.toLowerCase()]));
  const walletName = new Map(wallets.map((w) => [w.id, w.name.toLowerCase()]));
  const q = filter.query.trim().toLowerCase();

  const filtered = transactions.filter((tx) => {
    if (filter.type !== 'all' && tx.type !== filter.type) return false;

    if (filter.categoryId !== 'ALL') {
      if (tx.type === 'transfer' || tx.categoryId !== filter.categoryId) return false;
    }

    if (filter.walletId !== 'ALL') {
      if (tx.walletId !== filter.walletId && tx.toWalletId !== filter.walletId) {
        return false;
      }
    }

    if (filter.month !== 'ALL' && !tx.date.startsWith(filter.month)) return false;
    if (filter.dateFrom && tx.date < filter.dateFrom) return false;
    if (filter.dateTo && tx.date > filter.dateTo) return false;

    if (q) {
      const noteMatch = tx.note.toLowerCase().includes(q);
      const catMatch = (catName.get(tx.categoryId) ?? '').includes(q);
      const fromWalletMatch = (walletName.get(tx.walletId) ?? '').includes(q);
      const toWalletMatch = tx.toWalletId
        ? (walletName.get(tx.toWalletId) ?? '').includes(q)
        : false;
      const statusMatch = (tx.dayStatus ?? '').toLowerCase().includes(q);
      const transferLabelMatch = tx.type === 'transfer' && 'transfer pindah saldo'.includes(q);
      if (
        !noteMatch &&
        !catMatch &&
        !fromWalletMatch &&
        !toWalletMatch &&
        !statusMatch &&
        !transferLabelMatch
      ) {
        return false;
      }
    }

    return true;
  });

  return filtered.sort((a, b) => {
    const dateCmp = b.date.localeCompare(a.date);
    if (dateCmp !== 0) return dateCmp;
    const timeCmp = b.time.localeCompare(a.time);
    if (timeCmp !== 0) return timeCmp;
    return b.id.localeCompare(a.id);
  });
}

export function groupTransactionsByDate(
  sortedTransactions: readonly Transaction[],
): TransactionDateGroup[] {
  const map = new Map<string, TransactionDateGroup>();

  for (const tx of sortedTransactions) {
    let group = map.get(tx.date);
    if (!group) {
      group = {
        date: tx.date,
        transactions: [],
        totalIncome: 0,
        totalExpense: 0,
        totalTransfer: 0,
        net: 0,
      };
      map.set(tx.date, group);
    }

    group.transactions.push(tx);
    if (tx.type === 'income') {
      group.totalIncome += tx.amount;
    } else if (tx.type === 'expense') {
      group.totalExpense += tx.amount;
    } else {
      group.totalTransfer += tx.amount;
    }
    group.net = group.totalIncome - group.totalExpense;
  }

  return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
}

export function summarizeFilteredTransactions(
  transactions: readonly Transaction[],
): FilteredTransactionTotals {
  let totalIncome = 0;
  let totalExpense = 0;
  let totalTransfer = 0;

  for (const tx of transactions) {
    if (tx.type === 'income') totalIncome += tx.amount;
    else if (tx.type === 'expense') totalExpense += tx.amount;
    else totalTransfer += tx.amount;
  }

  return {
    count: transactions.length,
    totalIncome,
    totalExpense,
    totalTransfer,
    net: totalIncome - totalExpense,
  };
}

export function willClampWalletBalance(
  wallets: readonly Wallet[],
  draft: Pick<Transaction, 'type' | 'amount' | 'walletId' | 'affectsWallet'>,
  editingOldTx?: Transaction | null,
): ClampCheckResult {
  if (draft.affectsWallet === false || draft.type === 'income' || draft.amount <= 0) {
    return { clamped: false, walletName: '', available: 0, shortage: 0 };
  }

  const effectiveWallets = editingOldTx
    ? revertTransactionFromWallets(wallets, editingOldTx, '')
    : wallets;

  const source = effectiveWallets.find((w) => w.id === draft.walletId);
  if (!source) {
    return { clamped: false, walletName: '', available: 0, shortage: 0 };
  }

  if (draft.amount > source.balance) {
    return {
      clamped: true,
      walletName: source.name,
      available: source.balance,
      shortage: draft.amount - source.balance,
    };
  }

  return {
    clamped: false,
    walletName: source.name,
    available: source.balance,
    shortage: 0,
  };
}

function makeCategoryId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `cat-${crypto.randomUUID()}`;
  }
  return `cat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function upsertCategory(
  categories: readonly Category[],
  input: CategoryInput,
): Category[] {
  const cleanName = input.name.trim();
  if (input.id && categories.some((c) => c.id === input.id)) {
    return categories.map((cat) =>
      cat.id === input.id
        ? {
            ...cat,
            name: cleanName,
            type: input.type,
            icon: input.icon,
            color: input.color,
          }
        : { ...cat },
    );
  }

  return [
    ...categories.map((c) => ({ ...c })),
    {
      id: input.id ?? makeCategoryId(),
      name: cleanName,
      type: input.type,
      icon: input.icon,
      color: input.color,
    },
  ];
}

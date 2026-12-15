import { describe, expect, it } from 'vitest';
import type { Transaction, Wallet } from '../types';
import {
  addWallet,
  countWalletTransactions,
  deleteWallet,
  updateWallet,
} from './wallets';

const BASE_WALLETS: Wallet[] = [
  { id: 'cash', name: 'Cash', group: 'Tunai Harian', balance: 50000, note: '', updatedAt: '' },
  { id: 'jago', name: 'Bank Jago', group: 'Brankas Target', balance: 500000, note: '', updatedAt: '' },
  { id: 'dana', name: 'DANA', group: 'E-Wallet Lain', balance: 25000, note: '', updatedAt: '' },
];

const SAMPLE_TXS: Transaction[] = [
  {
    id: 'tx-1',
    type: 'expense',
    amount: 15000,
    date: '2026-12-14',
    time: '12:00',
    categoryId: 'cat-food',
    walletId: 'dana',
    note: 'Makan siang',
  },
  {
    id: 'tx-2',
    type: 'transfer',
    amount: 50000,
    date: '2026-12-14',
    time: '18:00',
    categoryId: '',
    walletId: 'jago',
    toWalletId: 'dana',
    note: 'Top up DANA',
  },
  {
    id: 'tx-3',
    type: 'income',
    amount: 100000,
    date: '2026-12-14',
    time: '19:00',
    categoryId: 'cat-extra',
    walletId: 'cash',
    note: 'Bonus tunai',
  },
];

describe('wallet CRUD utilities', () => {
  it('adds a custom wallet and rejects empty, duplicate, or invalid-balance inputs', () => {
    const added = addWallet(
      BASE_WALLETS,
      { name: '  BCA  ', group: 'Rekening Bank', balance: 300000, note: 'Rekening utama' },
      '2026-12-15T09:00:00+07:00',
    );
    expect(added.ok).toBe(true);
    if (added.ok) {
      expect(added.data.wallets).toHaveLength(4);
      expect(added.data.created).toMatchObject({
        id: 'bca',
        name: 'BCA',
        group: 'Rekening Bank',
        balance: 300000,
        note: 'Rekening utama',
      });
    }

    expect(addWallet(BASE_WALLETS, { name: '  ', group: 'Bank', balance: 0 }, '').ok).toBe(false);
    expect(addWallet(BASE_WALLETS, { name: 'OVO', group: '  ', balance: 0 }, '').ok).toBe(false);
    expect(addWallet(BASE_WALLETS, { name: 'dana', group: 'E-Wallet', balance: 0 }, '').ok).toBe(false);
    expect(addWallet(BASE_WALLETS, { name: 'OVO', group: 'E-Wallet', balance: -10 }, '').ok).toBe(false);
    expect(addWallet(BASE_WALLETS, { name: 'OVO', group: 'E-Wallet', balance: 12.5 }, '').ok).toBe(false);
  });

  it('updates wallet name, group, balance, and note while blocking duplicate names', () => {
    const updated = updateWallet(
      BASE_WALLETS,
      'dana',
      { name: 'DANA Bisnis', group: 'Operasional & Transit', balance: 40000, note: 'Aktif' },
      '2026-12-15T09:30:00+07:00',
    );
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.data.find((w) => w.id === 'dana')).toMatchObject({
        name: 'DANA Bisnis',
        group: 'Operasional & Transit',
        balance: 40000,
        note: 'Aktif',
      });
    }

    // Duplicate name with another wallet rejected
    expect(updateWallet(BASE_WALLETS, 'dana', { name: 'bank jago' }, '').ok).toBe(false);
    // Keeping its own name with different casing is allowed
    expect(updateWallet(BASE_WALLETS, 'dana', { name: 'Dana' }, '').ok).toBe(true);
    // Missing wallet rejected
    expect(updateWallet(BASE_WALLETS, 'missing', { name: 'X' }, '').ok).toBe(false);
  });

  it('blocks deleting the last wallet or any wallet still referenced without reassignment', () => {
    expect(countWalletTransactions(SAMPLE_TXS, 'dana')).toBe(2);

    // Block last wallet
    const lastRes = deleteWallet({ wallets: [BASE_WALLETS[0]], transactions: [] }, 'cash');
    expect(lastRes.ok).toBe(false);
    if (!lastRes.ok) expect(lastRes.error).toMatch(/dompet terakhir/i);

    // Block in-use wallet without reassignToWalletId
    const inUseRes = deleteWallet({ wallets: BASE_WALLETS, transactions: SAMPLE_TXS }, 'dana');
    expect(inUseRes.ok).toBe(false);
    if (!inUseRes.ok) expect(inUseRes.error).toMatch(/2 transaksi/);

    // Deleting unused wallet succeeds immediately
    const unusedWallet: Wallet = {
      id: 'ovo',
      name: 'OVO',
      group: 'E-Wallet Lain',
      balance: 0,
      note: '',
      updatedAt: '',
    };
    const delUnused = deleteWallet(
      { wallets: [...BASE_WALLETS, unusedWallet], transactions: SAMPLE_TXS },
      'ovo',
    );
    expect(delUnused.ok).toBe(true);
    if (delUnused.ok) {
      expect(delUnused.data.wallets).toHaveLength(3);
      expect(delUnused.data.movedCount).toBe(0);
    }
  });

  it('reassigns linked transactions on delete and drops collapsed self-transfers cleanly', () => {
    // Moving DANA -> Bank Jago:
    // tx-1 (expense from dana) -> moves to jago
    // tx-2 (transfer jago -> dana) -> becomes jago -> jago -> dropped cleanly!
    const movedToJago = deleteWallet(
      { wallets: BASE_WALLETS, transactions: SAMPLE_TXS },
      'dana',
      { reassignToWalletId: 'jago' },
    );
    expect(movedToJago.ok).toBe(true);
    if (movedToJago.ok) {
      expect(movedToJago.data.wallets.map((w) => w.id)).toEqual(['cash', 'jago']);
      expect(movedToJago.data.movedCount).toBe(1);
      expect(movedToJago.data.droppedSelfTransfers).toBe(1);
      expect(movedToJago.data.transactions.find((t) => t.id === 'tx-1')?.walletId).toBe('jago');
      expect(movedToJago.data.transactions.find((t) => t.id === 'tx-2')).toBeUndefined();
    }

    // Moving DANA -> Cash keeps tx-2 as transfer jago -> cash!
    const movedToCash = deleteWallet(
      { wallets: BASE_WALLETS, transactions: SAMPLE_TXS },
      'dana',
      { reassignToWalletId: 'cash' },
    );
    expect(movedToCash.ok).toBe(true);
    if (movedToCash.ok) {
      expect(movedToCash.data.movedCount).toBe(2);
      expect(movedToCash.data.droppedSelfTransfers).toBe(0);
      expect(movedToCash.data.transferredBalance).toBe(0);
      expect(movedToCash.data.transactions.find((t) => t.id === 'tx-2')).toMatchObject({
        walletId: 'jago',
        toWalletId: 'cash',
      });
    }
  });

  it('preserves total net worth when transferBalance is enabled on wallet deletion', () => {
    const totalBefore = BASE_WALLETS.reduce((sum, w) => sum + w.balance, 0);

    // Requires a valid destination wallet when transferring non-zero balance
    const missingDest = deleteWallet(
      { wallets: BASE_WALLETS, transactions: [] },
      'dana',
      { transferBalance: true },
    );
    expect(missingDest.ok).toBe(false);

    const merged = deleteWallet(
      { wallets: BASE_WALLETS, transactions: SAMPLE_TXS },
      'dana',
      {
        reassignToWalletId: 'jago',
        transferBalance: true,
        updatedAt: '2026-12-15T10:00:00+07:00',
      },
    );
    expect(merged.ok).toBe(true);
    if (merged.ok) {
      const totalAfter = merged.data.wallets.reduce((sum, w) => sum + w.balance, 0);
      expect(merged.data.transferredBalance).toBe(25000);
      expect(totalAfter).toBe(totalBefore);
      expect(merged.data.wallets.find((w) => w.id === 'jago')).toMatchObject({
        balance: 525000,
        updatedAt: '2026-12-15T10:00:00+07:00',
      });
    }
  });
});

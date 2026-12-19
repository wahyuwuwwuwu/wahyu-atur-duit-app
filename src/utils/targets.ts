import type { FinancialTarget, Transaction, Wallet } from '../types';
import {
  applyTransactionToWallets,
  PRIMARY_VAULT_WALLET_ID,
  revertTransactionFromWallets,
} from './finance';

export interface TargetInput {
  id?: string;
  name: string;
  deadline: string;
  amount: number;
  order: number;
  imageDataUrl?: string;
  note?: string;
  executedAt?: string | null;
  onHold?: boolean;
}

export interface CompleteTargetOptions {
  targetId: string;
  executedDate: string;
  executedTime: string;
  actualAmount?: number;
  deductFromVault: boolean;
  updatedAt: string;
}

export interface UndoTargetOptions {
  targetId: string;
  refundToVault: boolean;
  updatedAt: string;
}

function makeTargetId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `t-${crypto.randomUUID()}`;
  }
  return `t-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function normalizeTargetOrders(
  targets: readonly FinancialTarget[],
): FinancialTarget[] {
  return [...targets]
    .sort((a, b) => a.order - b.order)
    .map((target, index) => ({ ...target, order: index + 1 }));
}

export function moveTargetOrder(
  targets: readonly FinancialTarget[],
  targetId: string,
  direction: 'up' | 'down',
): FinancialTarget[] {
  const ordered = normalizeTargetOrders(targets);
  const idx = ordered.findIndex((t) => t.id === targetId);
  if (idx === -1) return ordered;

  const target = ordered[idx];
  const isActiveTarget = !target.executed && !target.onHold;
  const step = direction === 'up' ? -1 : 1;

  let swapIdx = idx + step;
  if (isActiveTarget) {
    // Active queue arrows skip executed/held targets so movement is always visible in active list
    while (
      swapIdx >= 0 &&
      swapIdx < ordered.length &&
      (ordered[swapIdx].executed || ordered[swapIdx].onHold)
    ) {
      swapIdx += step;
    }
  }
  if (swapIdx < 0 || swapIdx >= ordered.length) return ordered;

  const next = [...ordered];
  [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
  return next.map((item, index) => ({ ...item, order: index + 1 }));
}

export function upsertTarget(
  targets: readonly FinancialTarget[],
  input: TargetInput,
): FinancialTarget[] {
  const ordered = normalizeTargetOrders(targets);
  const existing = input.id ? ordered.find((t) => t.id === input.id) : undefined;
  const withoutExisting = existing
    ? ordered.filter((t) => t.id !== existing.id)
    : ordered;

  const resolvedOrder =
    input.order > 0 ? Math.trunc(input.order) : existing ? existing.order : ordered.length + 1;

  const targetItem: FinancialTarget = existing
    ? {
        id: existing.id,
        order: resolvedOrder,
        name: input.name.trim(),
        deadline: input.deadline.trim(),
        amount: input.amount,
        executed: existing.executed,
        executedAt: input.executedAt !== undefined ? input.executedAt : existing.executedAt,
      }
    : {
        id: input.id ?? makeTargetId(),
        order: resolvedOrder,
        name: input.name.trim(),
        deadline: input.deadline.trim(),
        amount: input.amount,
        executed: false,
        executedAt: null,
      };

  if (existing?.paidFromVault !== undefined) {
    targetItem.paidFromVault = existing.paidFromVault;
  }
  if (existing?.actualPaidAmount !== undefined) {
    targetItem.actualPaidAmount = existing.actualPaidAmount;
  }
  if (input.imageDataUrl) {
    targetItem.imageDataUrl = input.imageDataUrl;
  }
  const cleanNote = input.note?.trim();
  if (cleanNote) {
    targetItem.note = cleanNote;
  }
  const resolvedOnHold =
    input.onHold !== undefined ? input.onHold : Boolean(existing?.onHold);
  if (resolvedOnHold && !targetItem.executed) {
    targetItem.onHold = true;
  }

  const insertIndex = Math.max(0, Math.min(withoutExisting.length, resolvedOrder - 1));
  const next = [...withoutExisting];
  next.splice(insertIndex, 0, targetItem);
  return next.map((target, index) => ({ ...target, order: index + 1 }));
}

function makeTargetTxId(targetId: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `tx-target-${crypto.randomUUID()}`;
  }
  return `tx-target-${targetId}-${Date.now()}`;
}

export function completeTargetWithVaultSync(
  state: {
    targets: readonly FinancialTarget[];
    wallets: readonly Wallet[];
    transactions: readonly Transaction[];
  },
  options: CompleteTargetOptions,
): {
  targets: FinancialTarget[];
  wallets: Wallet[];
  transactions: Transaction[];
  deductedAmount: number;
} {
  const target = state.targets.find((t) => t.id === options.targetId);
  if (!target || target.executed) {
    return {
      targets: state.targets.map((t) => ({ ...t })),
      wallets: state.wallets.map((w) => ({ ...w })),
      transactions: state.transactions.map((tx) => ({ ...tx })),
      deductedAmount: 0,
    };
  }

  const paidAmount =
    options.actualAmount !== undefined &&
    Number.isSafeInteger(options.actualAmount) &&
    options.actualAmount >= 0
      ? options.actualAmount
      : target.amount;

  const vaultExists = state.wallets.some((w) => w.id === PRIMARY_VAULT_WALLET_ID);
  const shouldDeduct = options.deductFromVault && vaultExists && paidAmount > 0;
  const executedAtIso = `${options.executedDate}T${options.executedTime}:00+07:00`;

  const nextTargets = state.targets.map((t) => {
    if (t.id !== target.id) return { ...t };
    const updated: FinancialTarget = {
      ...t,
      executed: true,
      executedAt: executedAtIso,
      paidFromVault: shouldDeduct,
    };
    delete updated.onHold;
    if (paidAmount !== t.amount) {
      updated.actualPaidAmount = paidAmount;
    } else {
      delete updated.actualPaidAmount;
    }
    return updated;
  });

  if (!shouldDeduct) {
    return {
      targets: nextTargets,
      wallets: state.wallets.map((w) => ({ ...w })),
      transactions: state.transactions.map((tx) => ({ ...tx })),
      deductedAmount: 0,
    };
  }

  const tx: Transaction = {
    id: makeTargetTxId(target.id),
    type: 'expense',
    amount: paidAmount,
    date: options.executedDate,
    time: options.executedTime,
    categoryId: 'cat-bills',
    walletId: PRIMARY_VAULT_WALLET_ID,
    note: `Selesai target: ${target.name}`,
    affectsWallet: true,
    targetId: target.id,
  };

  return {
    targets: nextTargets,
    wallets: applyTransactionToWallets(state.wallets, tx, options.updatedAt),
    transactions: [...state.transactions.map((item) => ({ ...item })), tx],
    deductedAmount: paidAmount,
  };
}

export function undoTargetWithVaultSync(
  state: {
    targets: readonly FinancialTarget[];
    wallets: readonly Wallet[];
    transactions: readonly Transaction[];
  },
  options: UndoTargetOptions,
): {
  targets: FinancialTarget[];
  wallets: Wallet[];
  transactions: Transaction[];
  refundedAmount: number;
} {
  const target = state.targets.find((t) => t.id === options.targetId);
  if (!target || !target.executed) {
    return {
      targets: state.targets.map((t) => ({ ...t })),
      wallets: state.wallets.map((w) => ({ ...w })),
      transactions: state.transactions.map((tx) => ({ ...tx })),
      refundedAmount: 0,
    };
  }

  const nextTargets = state.targets.map((t) => {
    if (t.id !== target.id) return { ...t };
    const reverted: FinancialTarget = {
      ...t,
      executed: false,
      executedAt: null,
    };
    delete reverted.paidFromVault;
    delete reverted.actualPaidAmount;
    return reverted;
  });

  const linkedTxs = state.transactions.filter((tx) => tx.targetId === target.id);
  const remainingTxs = state.transactions
    .filter((tx) => tx.targetId !== target.id)
    .map((tx) => ({ ...tx }));

  let nextWallets = state.wallets.map((w) => ({ ...w }));
  let refundedAmount = 0;

  if (options.refundToVault) {
    if (linkedTxs.length > 0) {
      for (const linked of linkedTxs) {
        nextWallets = revertTransactionFromWallets(nextWallets, linked, options.updatedAt);
        if (linked.affectsWallet !== false) {
          refundedAmount += linked.amount;
        }
      }
    } else if (target.paidFromVault) {
      const amount = target.actualPaidAmount ?? target.amount;
      nextWallets = nextWallets.map((w) =>
        w.id === PRIMARY_VAULT_WALLET_ID
          ? { ...w, balance: w.balance + amount, updatedAt: options.updatedAt }
          : w,
      );
      refundedAmount = amount;
    }
  }

  return {
    targets: nextTargets,
    wallets: nextWallets,
    transactions: remainingTxs,
    refundedAmount,
  };
}

export function toggleTargetExecuted(
  targets: readonly FinancialTarget[],
  targetId: string,
  executedAtIso: string,
): FinancialTarget[] {
  return targets.map((target) => {
    if (target.id !== targetId) return target;
    const nextExecuted = !target.executed;
    return {
      ...target,
      executed: nextExecuted,
      executedAt: nextExecuted ? executedAtIso : null,
    };
  });
}

export function toggleTargetOnHold(
  targets: readonly FinancialTarget[],
  targetId: string,
): FinancialTarget[] {
  return targets.map((target) => {
    if (target.id !== targetId || target.executed) return target;
    const next: FinancialTarget = { ...target };
    if (target.onHold) {
      delete next.onHold;
    } else {
      next.onHold = true;
    }
    return next;
  });
}

export function deleteTarget(
  targets: readonly FinancialTarget[],
  targetId: string,
): FinancialTarget[] {
  return normalizeTargetOrders(targets.filter((target) => target.id !== targetId));
}

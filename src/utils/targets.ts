import type { FinancialTarget } from '../types';

export interface TargetInput {
  id?: string;
  name: string;
  deadline: string;
  amount: number;
  order: number;
  imageDataUrl?: string;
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

  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= ordered.length) return ordered;

  const next = [...ordered];
  [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
  return next.map((target, index) => ({ ...target, order: index + 1 }));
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

  const targetItem: FinancialTarget = existing
    ? {
        id: existing.id,
        order: existing.order,
        name: input.name.trim(),
        deadline: input.deadline.trim(),
        amount: input.amount,
        executed: existing.executed,
        executedAt: existing.executedAt,
      }
    : {
        id: input.id ?? makeTargetId(),
        order: input.order,
        name: input.name.trim(),
        deadline: input.deadline.trim(),
        amount: input.amount,
        executed: false,
        executedAt: null,
      };

  if (input.imageDataUrl) {
    targetItem.imageDataUrl = input.imageDataUrl;
  }

  const insertIndex = Math.max(
    0,
    Math.min(withoutExisting.length, Math.trunc(input.order) - 1),
  );
  const next = [...withoutExisting];
  next.splice(insertIndex, 0, targetItem);
  return next.map((target, index) => ({ ...target, order: index + 1 }));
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

export function deleteTarget(
  targets: readonly FinancialTarget[],
  targetId: string,
): FinancialTarget[] {
  return normalizeTargetOrders(targets.filter((target) => target.id !== targetId));
}

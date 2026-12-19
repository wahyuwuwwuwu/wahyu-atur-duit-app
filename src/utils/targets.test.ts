import { describe, expect, it } from 'vitest';
import type { FinancialTarget, Wallet } from '../types';
import {
  completeTargetWithVaultSync,
  deleteTarget,
  moveTargetOrder,
  normalizeTargetOrders,
  toggleTargetExecuted,
  toggleTargetOnHold,
  undoTargetWithVaultSync,
  upsertTarget,
} from './targets';

const SAMPLE_TARGETS: FinancialTarget[] = [
  { id: 't-1', order: 1, name: 'Motor Des', deadline: '15 Des', amount: 800000, executed: false, executedAt: null },
  { id: 't-2', order: 2, name: 'SPinjam 19', deadline: '19 Des', amount: 96000, executed: false, executedAt: null },
  { id: 't-3', order: 3, name: 'SPinjam 28', deadline: '28 Des', amount: 193000, executed: true, executedAt: '2026-12-14T10:00:00+07:00' },
];

describe('target management helpers', () => {
  it('normalizes unsorted or gapped orders into 1..N without mutating input', () => {
    const messy: FinancialTarget[] = [
      { ...SAMPLE_TARGETS[2], order: 10 },
      { ...SAMPLE_TARGETS[0], order: 2 },
    ];
    const normalized = normalizeTargetOrders(messy);
    expect(normalized.map((t) => [t.id, t.order])).toEqual([
      ['t-1', 1],
      ['t-3', 2],
    ]);
    expect(messy[0].order).toBe(10);
  });

  it('moves targets up and down safely and ignores boundary moves', () => {
    const movedUp = moveTargetOrder(SAMPLE_TARGETS, 't-3', 'up');
    expect(movedUp.map((t) => [t.id, t.order])).toEqual([
      ['t-1', 1],
      ['t-3', 2],
      ['t-2', 3],
    ]);

    const movedDown = moveTargetOrder(SAMPLE_TARGETS, 't-1', 'down');
    expect(movedDown.map((t) => [t.id, t.order])).toEqual([
      ['t-2', 1],
      ['t-1', 2],
      ['t-3', 3],
    ]);

    // Active target at bottom of active queue does NOT swap into executed/held target
    expect(moveTargetOrder(SAMPLE_TARGETS, 't-2', 'down').map((t) => t.id)).toEqual([
      't-1',
      't-2',
      't-3',
    ]);

    expect(moveTargetOrder(SAMPLE_TARGETS, 't-1', 'up').map((t) => t.id)).toEqual([
      't-1',
      't-2',
      't-3',
    ]);
    expect(moveTargetOrder(SAMPLE_TARGETS, 't-3', 'down').map((t) => t.id)).toEqual([
      't-1',
      't-2',
      't-3',
    ]);
  });

  it('adds a new target at requested priority position and renumbers orders', () => {
    const added = upsertTarget(SAMPLE_TARGETS, {
      id: 't-new',
      name: '  Darurat  ',
      deadline: '  Des  ',
      amount: 150000,
      order: 2,
    });
    expect(added.map((t) => [t.id, t.order, t.name])).toEqual([
      ['t-1', 1, 'Motor Des'],
      ['t-new', 2, 'Darurat'],
      ['t-2', 3, 'SPinjam 19'],
      ['t-3', 4, 'SPinjam 28'],
    ]);
  });

  it('edits an existing target, preserves executed state, and repositions order cleanly', () => {
    const edited = upsertTarget(SAMPLE_TARGETS, {
      id: 't-3',
      name: 'SPinjam 28 Revised',
      deadline: '30 Des',
      amount: 200000,
      order: 1,
    });
    expect(edited.map((t) => [t.id, t.order, t.amount, t.executed])).toEqual([
      ['t-3', 1, 200000, true],
      ['t-1', 2, 800000, false],
      ['t-2', 3, 96000, false],
    ]);
    expect(edited[0].executedAt).toBe('2026-12-14T10:00:00+07:00');
  });

  it('toggles executed state with timestamp and clears timestamp on revert', () => {
    const done = toggleTargetExecuted(SAMPLE_TARGETS, 't-1', '2026-12-14T17:00:00+07:00');
    expect(done[0].executed).toBe(true);
    expect(done[0].executedAt).toBe('2026-12-14T17:00:00+07:00');

    const undone = toggleTargetExecuted(done, 't-1', '2026-12-14T18:00:00+07:00');
    expect(undone[0].executed).toBe(false);
    expect(undone[0].executedAt).toBeNull();
  });

  it('deletes a target and compacts remaining orders to 1..N', () => {
    const remaining = deleteTarget(SAMPLE_TARGETS, 't-2');
    expect(remaining.map((t) => [t.id, t.order])).toEqual([
      ['t-1', 1],
      ['t-3', 2],
    ]);
  });

  it('attaches and removes optional imageDataUrl cleanly on upsert', () => {
    const sampleUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
    const withImg = upsertTarget(SAMPLE_TARGETS, {
      id: 't-1',
      name: 'Motor Des',
      deadline: '15 Des',
      amount: 800000,
      order: 1,
      imageDataUrl: sampleUrl,
    });
    expect(withImg[0].imageDataUrl).toBe(sampleUrl);

    const removed = upsertTarget(withImg, {
      id: 't-1',
      name: 'Motor Des',
      deadline: '15 Des',
      amount: 800000,
      order: 1,
      imageDataUrl: undefined,
    });
    expect('imageDataUrl' in removed[0]).toBe(false);
  });

  it('keeps existing priority when editing with order 0 and saves optional note', () => {
    const edited = upsertTarget(SAMPLE_TARGETS, {
      id: 't-2',
      name: 'SPinjam 19 Edited',
      deadline: '19 Des',
      amount: 96000,
      order: 0,
      note: 'Bayar lewat VA',
    });
    expect(edited.map((t) => [t.id, t.order])).toEqual([
      ['t-1', 1],
      ['t-2', 2],
      ['t-3', 3],
    ]);
    expect(edited[1].note).toBe('Bayar lewat VA');
  });

  it('completes and undoes a target with Bank Jago vault deduction & rollback', () => {
    const wallets: Wallet[] = [
      { id: 'jago', name: 'Bank Jago', group: 'Brankas Target', balance: 500000, note: '', updatedAt: '' },
      { id: 'cash', name: 'Cash', group: 'Tunai Harian', balance: 100000, note: '', updatedAt: '' },
    ];

    const completed = completeTargetWithVaultSync(
      { targets: SAMPLE_TARGETS, wallets, transactions: [] },
      {
        targetId: 't-2',
        executedDate: '2026-12-17',
        executedTime: '19:30',
        actualAmount: 95000,
        deductFromVault: true,
        updatedAt: '2026-12-17T19:30:00+07:00',
      },
    );
    expect(completed.deductedAmount).toBe(95000);
    expect(completed.wallets.find((w) => w.id === 'jago')?.balance).toBe(405000);
    expect(completed.transactions).toHaveLength(1);
    expect(completed.transactions[0].targetId).toBe('t-2');
    const doneTarget = completed.targets.find((t) => t.id === 't-2');
    expect(doneTarget?.executed).toBe(true);
    expect(doneTarget?.paidFromVault).toBe(true);
    expect(doneTarget?.actualPaidAmount).toBe(95000);

    // Undo refunds Bank Jago and cleans up linked transaction
    const undone = undoTargetWithVaultSync(
      {
        targets: completed.targets,
        wallets: completed.wallets,
        transactions: completed.transactions,
      },
      {
        targetId: 't-2',
        refundToVault: true,
        updatedAt: '2026-12-17T19:35:00+07:00',
      },
    );
    expect(undone.refundedAmount).toBe(95000);
    expect(undone.wallets.find((w) => w.id === 'jago')?.balance).toBe(500000);
    expect(undone.transactions).toHaveLength(0);
    expect(undone.targets.find((t) => t.id === 't-2')?.executed).toBe(false);

    // Complete without deducting from Bank Jago leaves vault untouched
    const markOnly = completeTargetWithVaultSync(
      { targets: SAMPLE_TARGETS, wallets, transactions: [] },
      {
        targetId: 't-2',
        executedDate: '2026-12-17',
        executedTime: '19:40',
        deductFromVault: false,
        updatedAt: '2026-12-17T19:40:00+07:00',
      },
    );
    expect(markOnly.deductedAmount).toBe(0);
    expect(markOnly.wallets.find((w) => w.id === 'jago')?.balance).toBe(500000);
    expect(markOnly.transactions).toHaveLength(0);
    expect(markOnly.targets.find((t) => t.id === 't-2')?.executed).toBe(true);
    expect(markOnly.targets.find((t) => t.id === 't-2')?.paidFromVault).toBe(false);
  });

  it('toggles onHold status cleanly for active targets without affecting executed targets', () => {
    const held = toggleTargetOnHold(SAMPLE_TARGETS, 't-1');
    expect(held.find((t) => t.id === 't-1')?.onHold).toBe(true);

    // Executed target cannot be put on hold
    const triedOnExecuted = toggleTargetOnHold(held, 't-3');
    expect(triedOnExecuted.find((t) => t.id === 't-3')?.onHold).toBeUndefined();

    // Reactivate removes onHold property cleanly
    const reactivated = toggleTargetOnHold(held, 't-1');
    expect('onHold' in (reactivated.find((t) => t.id === 't-1') ?? {})).toBe(false);
  });
});

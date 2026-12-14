import { describe, expect, it } from 'vitest';
import type { FinancialTarget } from '../types';
import {
  deleteTarget,
  moveTargetOrder,
  normalizeTargetOrders,
  toggleTargetExecuted,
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
});

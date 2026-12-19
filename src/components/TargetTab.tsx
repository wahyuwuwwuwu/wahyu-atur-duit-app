import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import type {
  AppSettings,
  FinancialTarget,
  FinanceSummary,
  TargetAllocationStatus,
  TargetLayout,
} from '../types';
import {
  calculateTargetWaterfall,
  estimateTargetCompletionByPhases,
  formatRupiah,
} from '../utils/finance';
import { compressTargetImage, estimateDataUrlBytes } from '../utils/image';
import {
  formatIndonesianDate,
  formatInputRupiah,
  parseRupiahInput,
} from '../utils/journal';
import type { TargetInput } from '../utils/targets';
import { getCurrentTimeHHMM } from '../utils/transactions';
import {
  ChevronDownIcon,
  ChevronUpIcon,
  ImageIcon,
  LayoutGridIcon,
  LayoutListIcon,
  PlusIcon,
  TargetIcon,
  TrashIcon,
} from './Icons';
import { ModalSheet } from './ModalSheet';

interface TargetTabProps {
  today: string;
  settings: AppSettings;
  vaultBalance: number;
  outsideBalance: number;
  todayLoggedNet: number;
  targets: readonly FinancialTarget[];
  summary: FinanceSummary;
  targetLayout: TargetLayout;
  onChangeTargetLayout: (layout: TargetLayout) => void;
  onNavigateDompet: () => void;
  onUpsertTarget: (input: TargetInput) => void;
  onCompleteTarget: (options: {
    targetId: string;
    executedDate: string;
    executedTime: string;
    actualAmount: number;
    deductFromVault: boolean;
  }) => void;
  onUndoTarget: (options: { targetId: string; refundToVault: boolean }) => void;
  onToggleOnHold: (targetId: string) => void;
  onMoveOrder: (targetId: string, direction: 'up' | 'down') => void;
  onDeleteTarget: (targetId: string) => void;
}

function statusMeta(status: TargetAllocationStatus): {
  label: string;
  badgeClass: string;
  barClass: string;
} {
  switch (status) {
    case 'SELESAI':
      return {
        label: 'Selesai',
        badgeClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
        barClass: 'bg-emerald-500',
      };
    case 'SIAP BAYAR':
      return {
        label: 'Siap Bayar',
        badgeClass: 'bg-emerald-700 text-white shadow-xs',
        barClass: 'bg-emerald-500',
      };
    case 'PROSES':
      return {
        label: 'Proses',
        badgeClass: 'bg-[#FFF7ED] text-[#C2410C] dark:bg-orange-950/60 dark:text-[#FB923C]',
        barClass: 'bg-[#F97316] dark:bg-[#FB923C]',
      };
    case 'ANTRI':
      return {
        label: 'Antri',
        badgeClass: 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300',
        barClass: 'bg-stone-300 dark:bg-stone-600',
      };
    case 'NONAKTIF':
      return {
        label: 'Nonaktif',
        badgeClass: 'bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400',
        barClass: 'bg-stone-200 dark:bg-stone-700',
      };
    case 'HOLD':
      return {
        label: 'Hold',
        badgeClass: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
        barClass: 'bg-stone-300 dark:bg-stone-700',
      };
  }
}

export function TargetTab({
  today,
  settings,
  vaultBalance,
  outsideBalance,
  todayLoggedNet,
  targets,
  summary,
  targetLayout,
  onChangeTargetLayout,
  onNavigateDompet,
  onUpsertTarget,
  onCompleteTarget,
  onUndoTarget,
  onToggleOnHold,
  onMoveOrder,
  onDeleteTarget,
}: TargetTabProps) {
  const imageInputRef = useRef<HTMLInputElement>(null);

  const [viewTab, setViewTab] = useState<'active' | 'completed' | 'hold'>('active');
  const [selectedDotId, setSelectedDotId] = useState<string | null>(null);

  // Add / Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState<FinancialTarget | null>(null);
  const [name, setName] = useState('');
  const [deadline, setDeadline] = useState('');
  const [amount, setAmount] = useState(0);
  const [order, setOrder] = useState(1);
  const [note, setNote] = useState('');
  const [onHoldEdit, setOnHoldEdit] = useState(false);
  const [executedDateEdit, setExecutedDateEdit] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | undefined>(undefined);
  const [imageProcessing, setImageProcessing] = useState(false);
  const [imageError, setImageError] = useState('');
  const [formError, setFormError] = useState('');

  // Complete target modal state
  const [completingTarget, setCompletingTarget] = useState<FinancialTarget | null>(null);
  const [completeAmount, setCompleteAmount] = useState(0);
  const [completeDate, setCompleteDate] = useState(today);
  const [deductFromVault, setDeductFromVault] = useState(true);

  // Undo & delete confirmations
  const [confirmUndoId, setConfirmUndoId] = useState<string | null>(null);
  const [refundOnUndo, setRefundOnUndo] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');

  const waterfall = useMemo(
    () => calculateTargetWaterfall(targets, vaultBalance),
    [targets, vaultBalance],
  );

  const nonHeldWaterfall = useMemo(
    () => waterfall.filter((w) => !w.target.onHold || w.target.executed),
    [waterfall],
  );

  const activeItems = useMemo(
    () => nonHeldWaterfall.filter((w) => !w.target.executed),
    [nonHeldWaterfall],
  );

  const completedItems = useMemo(
    () =>
      nonHeldWaterfall
        .filter((w) => w.target.executed)
        .sort((a, b) => (b.target.executedAt ?? '').localeCompare(a.target.executedAt ?? '')),
    [nonHeldWaterfall],
  );

  const heldItems = useMemo(
    () => waterfall.filter((w) => !w.target.executed && Boolean(w.target.onHold)),
    [waterfall],
  );

  const focusItem = activeItems[0] ?? null;
  const queuedActiveItems = useMemo(() => activeItems.slice(1), [activeItems]);

  const readyCount = useMemo(
    () => activeItems.filter((w) => w.status === 'SIAP BAYAR').length,
    [activeItems],
  );

  const isGrid = targetLayout === '2-col';

  function openAddForm() {
    setEditingTarget(null);
    setName('');
    setDeadline('');
    setAmount(0);
    setOrder(targets.length + 1);
    setNote('');
    setOnHoldEdit(viewTab === 'hold');
    setExecutedDateEdit('');
    setImageDataUrl(undefined);
    setImageError('');
    setFormError('');
    setFormOpen(true);
    setConfirmDeleteId(null);
    setConfirmUndoId(null);
  }

  function openEditForm(target: FinancialTarget) {
    setEditingTarget(target);
    setName(target.name);
    setDeadline(target.deadline);
    setAmount(target.amount);
    setOrder(target.order);
    setNote(target.note ?? '');
    setOnHoldEdit(Boolean(target.onHold));
    setExecutedDateEdit(target.executedAt?.slice(0, 10) ?? '');
    setImageDataUrl(target.imageDataUrl);
    setImageError('');
    setFormError('');
    setFormOpen(true);
    setConfirmDeleteId(null);
    setConfirmUndoId(null);
  }

  function closeForm() {
    setFormOpen(false);
    setEditingTarget(null);
    setImageDataUrl(undefined);
    setImageError('');
    setFormError('');
  }

  function openCompleteModal(target: FinancialTarget) {
    setCompletingTarget(target);
    setCompleteAmount(target.amount);
    setCompleteDate(today);
    setDeductFromVault(vaultBalance >= target.amount && target.amount > 0);
    setConfirmDeleteId(null);
    setConfirmUndoId(null);
  }

  async function handleImagePick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImageError('');
    setImageProcessing(true);
    const result = await compressTargetImage(file);
    setImageProcessing(false);

    if (!result.ok) {
      setImageError(result.error);
      return;
    }
    setImageDataUrl(result.dataUrl);
  }

  function handleSubmitForm(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Nama target wajib diisi.');
      return;
    }
    const resolvedOrder =
      order > 0 ? order : editingTarget ? editingTarget.order : targets.length + 1;
    const nextExecutedAt = editingTarget?.executed
      ? executedDateEdit
        ? `${executedDateEdit}T${editingTarget.executedAt?.slice(11, 16) || '12:00'}:00+07:00`
        : editingTarget.executedAt
      : undefined;

    onUpsertTarget({
      id: editingTarget?.id,
      name: name.trim(),
      deadline: deadline.trim(),
      amount,
      order: resolvedOrder,
      note: note.trim(),
      imageDataUrl,
      executedAt: nextExecutedAt,
      onHold: editingTarget?.executed ? false : onHoldEdit,
    });
    setFeedback(
      editingTarget ? `Target "${name.trim()}" diperbarui.` : `Target "${name.trim()}" ditambahkan.`,
    );
    closeForm();
  }

  function handleConfirmComplete(e: FormEvent) {
    e.preventDefault();
    if (!completingTarget) return;
    onCompleteTarget({
      targetId: completingTarget.id,
      executedDate: completeDate || today,
      executedTime: getCurrentTimeHHMM(),
      actualAmount: completeAmount,
      deductFromVault,
    });
    setFeedback(
      deductFromVault
        ? `"${completingTarget.name}" selesai & saldo Bank Jago dipotong ${formatRupiah(completeAmount)}.`
        : `"${completingTarget.name}" ditandai selesai (pindah ke Riwayat Tercapai).`,
    );
    setCompletingTarget(null);
  }

  const previewKb = imageDataUrl
    ? Math.max(1, Math.round(estimateDataUrlBytes(imageDataUrl) / 1024))
    : 0;

  const focusEstimate = useMemo(() => {
    if (!focusItem || focusItem.remaining <= 0) return null;
    return estimateTargetCompletionByPhases({
      remainingAmount: focusItem.remaining,
      today,
      settings,
      todayLoggedNet,
    });
  }, [focusItem, today, settings, todayLoggedNet]);

  const inspectedDotItem = useMemo(
    () =>
      nonHeldWaterfall.find((w) => w.target.id === selectedDotId) ??
      focusItem ??
      completedItems[0] ??
      null,
    [nonHeldWaterfall, selectedDotId, focusItem, completedItems],
  );

  const inspectedEstimate = useMemo(() => {
    if (!inspectedDotItem || inspectedDotItem.target.executed || inspectedDotItem.remaining <= 0) {
      return null;
    }
    let cumulativeRemaining = 0;
    for (const active of activeItems) {
      cumulativeRemaining += active.remaining;
      if (active.target.id === inspectedDotItem.target.id) break;
    }
    return estimateTargetCompletionByPhases({
      remainingAmount: cumulativeRemaining,
      today,
      settings,
      todayLoggedNet,
    });
  }, [inspectedDotItem, activeItems, today, settings, todayLoggedNet]);

  const potentialFocusPctIfDeposited = useMemo(() => {
    if (!focusItem || focusItem.target.amount <= 0 || outsideBalance <= 0) return 0;
    return Math.min(
      100,
      Math.round(((focusItem.allocated + outsideBalance) / focusItem.target.amount) * 100),
    );
  }, [focusItem, outsideBalance]);

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-lg font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
          Target Finansial
        </h1>
        <button
          type="button"
          onClick={openAddForm}
          className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#C2410C] px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#9A3412] active:scale-[0.98]"
        >
          <PlusIcon className="h-3.5 w-3.5" />
          Target
        </button>
      </div>

      {/* Brankas Bank Jago Summary + Symmetrical Milestone Dots Board */}
      <section className="overflow-hidden rounded-2xl border border-[#F97316]/30 bg-white shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]">
        {/* Warm Classic Header */}
        <div className="bg-gradient-to-br from-[#FFF7ED] via-white to-white p-4 pb-3.5 dark:from-orange-950/35 dark:via-[#1F1B18] dark:to-[#1F1B18]">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-stone-500 dark:text-stone-400">
                Brankas Target (Bank Jago)
              </p>
              <p className="tabular-nums mt-0.5 text-2xl font-bold tracking-tight text-[#C2410C] dark:text-[#FB923C]">
                {formatRupiah(vaultBalance)}
              </p>
            </div>
            <div className="text-right">
              <span className="tabular-nums inline-block rounded-lg bg-[#C2410C] px-2.5 py-1 text-xs font-semibold text-white shadow-xs">
                {completedItems.length}/{nonHeldWaterfall.length} Tercapai
              </span>
              <p className="tabular-nums mt-1 text-[11px] font-semibold text-[#C2410C] dark:text-[#FB923C]">
                Progres {summary.overallProgressPercent}%
                {heldItems.length > 0 ? ` · ${heldItems.length} Hold` : ''}
              </p>
            </div>
          </div>

          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-orange-100 dark:bg-stone-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#FB923C] to-[#C2410C] transition-[width] duration-500 ease-out"
              style={{ width: `${summary.overallProgressPercent}%` }}
            />
          </div>

          {outsideBalance > 0 && focusItem && focusItem.remaining > 0 && (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#F97316]/25 bg-white/90 px-3 py-2 text-[11px] dark:border-stone-800 dark:bg-[#161311]">
              <p className="min-w-0 leading-snug text-stone-600 dark:text-stone-300">
                Ada <strong className="tabular-nums font-semibold text-[#C2410C] dark:text-[#FB923C]">{formatRupiah(outsideBalance)}</strong> di dompet lain — jika disetor ke Jago,{' '}
                <strong className="font-semibold text-[#1C1917] dark:text-stone-100">{focusItem.target.name}</strong>{' '}
                langsung <strong className="tabular-nums font-semibold text-[#C2410C] dark:text-[#FB923C]">{potentialFocusPctIfDeposited}%</strong>.
              </p>
              <button
                type="button"
                onClick={onNavigateDompet}
                className="shrink-0 rounded-lg bg-[#FFF7ED] px-2.5 py-1 text-[11px] font-semibold text-[#C2410C] transition hover:bg-[#FFEDD5] active:scale-[0.98] dark:bg-orange-950/50 dark:text-[#FB923C]"
              >
                Setor →
              </button>
            </div>
          )}
        </div>

        {/* Symmetrical Milestone Dots Grid */}
        {nonHeldWaterfall.length > 0 && (
          <div className="border-t border-stone-200/70 bg-stone-50/70 p-4 dark:border-stone-800 dark:bg-[#161311]">
            <div className="flex items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-stone-400">
              <span className="font-semibold text-[#1C1917] dark:text-stone-200">
                Peta Misi Target
              </span>
              <span>Ketuk nomor untuk lihat detail</span>
            </div>

            <div
              className={`mt-3 grid gap-y-2.5 gap-x-1.5 ${
                nonHeldWaterfall.length <= 12 ? 'grid-cols-6' : 'grid-cols-8'
              }`}
              role="list"
              aria-label="Titik progres target"
            >
              {nonHeldWaterfall.map((item) => {
                const isDone = item.target.executed;
                const isFocus = focusItem?.target.id === item.target.id;
                const isReady = item.status === 'SIAP BAYAR';
                const isSelected = inspectedDotItem?.target.id === item.target.id;

                return (
                  <button
                    key={item.target.id}
                    type="button"
                    role="listitem"
                    onClick={() => setSelectedDotId(item.target.id)}
                    title={`#${item.target.order} ${item.target.name}`}
                    aria-label={`Target #${item.target.order} ${item.target.name}: ${isDone ? 'Selesai' : isFocus ? 'Fokus saat ini' : 'Antri'}`}
                    aria-pressed={isSelected}
                    className={`tabular-nums mx-auto flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold transition active:scale-95 ${
                      isDone
                        ? 'bg-[#C2410C] text-white shadow-xs'
                        : isFocus
                          ? 'bg-[#F97316] text-white ring-4 ring-[#F97316]/25 shadow-sm dark:bg-[#FB923C] dark:ring-[#FB923C]/25'
                          : isReady
                            ? 'border-2 border-[#F97316] bg-[#FFF7ED] text-[#C2410C] dark:border-[#FB923C] dark:bg-orange-950/50 dark:text-[#FB923C]'
                            : 'border border-stone-200 bg-white text-stone-500 hover:border-[#F97316]/50 dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-400'
                    } ${
                      isSelected && !isFocus
                        ? 'ring-2 ring-[#C2410C]/60 ring-offset-2 ring-offset-stone-50 dark:ring-offset-[#161311]'
                        : ''
                    }`}
                  >
                    {isDone ? '✓' : item.target.order}
                  </button>
                );
              })}
            </div>

            {/* Interactive Reminder Strip */}
            {inspectedDotItem && (
              <div className="mt-3.5 flex items-center justify-between gap-2.5 rounded-xl border border-[#F97316]/25 bg-white px-3 py-2.5 shadow-2xs dark:border-stone-800 dark:bg-[#1F1B18]">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="tabular-nums rounded bg-[#FFF7ED] px-1.5 py-0.5 text-[10px] font-bold text-[#C2410C] dark:bg-orange-950/60 dark:text-[#FB923C]">
                      {inspectedDotItem.target.executed
                        ? `✓ #${inspectedDotItem.target.order} Selesai`
                        : focusItem?.target.id === inspectedDotItem.target.id
                          ? `Fokus #${inspectedDotItem.target.order}`
                          : `#${inspectedDotItem.target.order} ${statusMeta(inspectedDotItem.status).label}`}
                    </span>
                    <span className="truncate text-xs font-semibold text-[#1C1917] dark:text-stone-100">
                      {inspectedDotItem.target.name}
                    </span>
                  </div>
                  <p className="tabular-nums mt-0.5 truncate text-[11px] text-stone-500 dark:text-stone-400">
                    {inspectedDotItem.target.executed
                      ? `${formatRupiah(inspectedDotItem.target.actualPaidAmount ?? inspectedDotItem.target.amount)}${
                          inspectedDotItem.target.executedAt
                            ? ` · Lunas ${formatIndonesianDate(inspectedDotItem.target.executedAt.slice(0, 10))}`
                            : ''
                        }`
                      : `${formatRupiah(inspectedDotItem.allocated)} / ${formatRupiah(inspectedDotItem.target.amount)}${
                          inspectedEstimate && inspectedEstimate.workDaysNeeded > 0
                            ? inspectedEstimate.estimatedDate
                              ? ` · Est. ${formatIndonesianDate(inspectedEstimate.estimatedDate)} (${inspectedEstimate.workDaysNeeded} hr)`
                              : ` · ~${inspectedEstimate.workDaysNeeded} hr narik`
                            : ' · Siap diselesaikan!'
                        }`}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (inspectedDotItem.target.executed) {
                      setViewTab('completed');
                    } else {
                      openCompleteModal(inspectedDotItem.target);
                    }
                  }}
                  className="shrink-0 rounded-lg bg-[#FFF7ED] px-2.5 py-1.5 text-[11px] font-semibold text-[#C2410C] transition hover:bg-[#FFEDD5] active:scale-[0.98] dark:bg-orange-950/50 dark:text-[#FB923C]"
                >
                  {inspectedDotItem.target.executed ? 'Lihat' : 'Selesaikan'}
                </button>
              </div>
            )}

            {/* Symmetrical Compact Legend */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-stone-400">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#C2410C]" />
                  Selesai ({completedItems.length})
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#F97316]" />
                  Fokus
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full border border-stone-300 bg-white dark:border-stone-600 dark:bg-stone-800" />
                  Antri ({Math.max(0, activeItems.length - 1)})
                </span>
              </div>
              {readyCount > 0 && (
                <span className="font-semibold text-[#C2410C] dark:text-[#FB923C]">
                  {readyCount} siap bayar
                </span>
              )}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-stone-200/70 px-4 py-2.5 text-xs text-stone-500 dark:border-stone-800 dark:text-stone-400">
          <span>
            Tercapai{' '}
            <strong className="tabular-nums font-semibold text-[#1C1917] dark:text-stone-200">
              {formatRupiah(summary.totalExecutedTargets)}
            </strong>
          </span>
          <span>
            Total{' '}
            <strong className="tabular-nums font-semibold text-[#1C1917] dark:text-stone-200">
              {formatRupiah(summary.totalTargetsAmount)}
            </strong>
          </span>
        </div>
      </section>

      {feedback && (
        <p
          role="status"
          className="rounded-xl border border-emerald-200/80 bg-emerald-50/80 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
        >
          ✓ {feedback}
        </p>
      )}

      {/* 1 Highlight Card: Target Fokus Saat Ini */}
      {focusItem && (
        <section
          aria-label="Target Sedang Dikejar"
          className="overflow-hidden rounded-2xl border-2 border-[#F97316]/70 bg-white shadow-sm dark:border-[#FB923C]/60 dark:bg-[#1F1B18]"
        >
          <div className="flex items-center justify-between gap-2 bg-gradient-to-r from-[#FFF7ED] to-white px-4 py-2 dark:from-orange-950/50 dark:to-[#1F1B18]">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-[#C2410C] uppercase dark:text-[#FB923C]">
              <span className="h-2 w-2 rounded-full bg-[#F97316]" />
              Target Sedang Dikejar · #{focusItem.target.order}
            </span>
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${statusMeta(focusItem.status).badgeClass}`}
            >
              {statusMeta(focusItem.status).label}
            </span>
          </div>

          {focusItem.target.imageDataUrl && (
            <div className="aspect-video w-full overflow-hidden bg-stone-100 dark:bg-[#161311]">
              <img
                src={focusItem.target.imageDataUrl}
                alt={focusItem.target.name}
                className="h-full w-full object-cover"
              />
            </div>
          )}

          <div className="p-4">
            <h2 className="text-base font-bold tracking-tight text-[#1C1917] dark:text-stone-100">
              {focusItem.target.name}
            </h2>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
              {focusItem.target.deadline || 'Deadline fleksibel'}
              {focusEstimate && focusEstimate.workDaysNeeded > 0
                ? focusEstimate.estimatedDate
                  ? ` · Est. lunas ${formatIndonesianDate(focusEstimate.estimatedDate)} (${focusEstimate.workDaysNeeded} hr narik)`
                  : ` · Est. ~${focusEstimate.workDaysNeeded} hr narik lagi`
                : ''}
            </p>
            {focusItem.target.note && (
              <p className="mt-1.5 text-xs text-stone-600 dark:text-stone-300">
                {focusItem.target.note}
              </p>
            )}

            <div className="mt-3">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="tabular-nums font-bold text-[#1C1917] dark:text-stone-100">
                  {formatRupiah(focusItem.allocated)}{' '}
                  <span className="font-normal text-stone-500 dark:text-stone-400">
                    / {formatRupiah(focusItem.target.amount)}
                  </span>
                </span>
                <span className="tabular-nums font-semibold text-[#C2410C] dark:text-[#FB923C]">
                  {focusItem.remaining > 0
                    ? `Kurang ${formatRupiah(focusItem.remaining)}`
                    : '100% Siap!'}
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800">
                <div
                  className={`h-full rounded-full transition-[width] duration-500 ease-out ${statusMeta(focusItem.status).barClass}`}
                  style={{ width: `${focusItem.progressPercent}%` }}
                />
              </div>
            </div>

            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200/70 pt-3 dark:border-stone-800">
              <button
                type="button"
                onClick={() => openCompleteModal(focusItem.target)}
                className="rounded-xl bg-[#C2410C] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#9A3412] active:scale-[0.98]"
              >
                Selesaikan Target
              </button>

              <div className="flex items-center gap-1">
                {activeItems.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onMoveOrder(focusItem.target.id, 'down')}
                    aria-label={`Turunkan urutan ${focusItem.target.name}`}
                    className="rounded-lg border border-stone-200/70 p-1.5 text-stone-500 transition hover:bg-stone-100 dark:border-stone-800 dark:text-stone-400 dark:hover:bg-stone-800"
                  >
                    <ChevronDownIcon className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onToggleOnHold(focusItem.target.id);
                    setFeedback(`"${focusItem.target.name}" dipindahkan ke Hold / Pengingat.`);
                  }}
                  className="rounded-lg px-2 py-1.5 text-xs font-medium text-amber-800 transition hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-950/40"
                >
                  Hold
                </button>
                <button
                  type="button"
                  onClick={() => openEditForm(focusItem.target)}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-stone-600 transition hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
                >
                  Edit
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Switcher: Target Aktif vs Tercapai vs Hold (+ Layout Toggle on Aktif) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Filter status target"
          className="inline-flex rounded-xl border border-stone-200/70 bg-white p-0.5 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === 'active'}
            onClick={() => setViewTab('active')}
            className={`tabular-nums rounded-lg px-2.5 py-1.5 text-xs font-semibold transition active:scale-[0.98] ${
              viewTab === 'active'
                ? 'bg-[#C2410C] text-white'
                : 'text-stone-500 hover:text-[#1C1917] dark:text-stone-400 dark:hover:text-stone-200'
            }`}
          >
            Aktif ({queuedActiveItems.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === 'completed'}
            onClick={() => setViewTab('completed')}
            className={`tabular-nums rounded-lg px-2.5 py-1.5 text-xs font-semibold transition active:scale-[0.98] ${
              viewTab === 'completed'
                ? 'bg-[#C2410C] text-white'
                : 'text-stone-500 hover:text-[#1C1917] dark:text-stone-400 dark:hover:text-stone-200'
            }`}
          >
            Tercapai ({completedItems.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewTab === 'hold'}
            onClick={() => setViewTab('hold')}
            className={`tabular-nums rounded-lg px-2.5 py-1.5 text-xs font-semibold transition active:scale-[0.98] ${
              viewTab === 'hold'
                ? 'bg-[#C2410C] text-white'
                : 'text-stone-500 hover:text-[#1C1917] dark:text-stone-400 dark:hover:text-stone-200'
            }`}
          >
            Hold ({heldItems.length})
          </button>
        </div>

        {viewTab === 'active' && queuedActiveItems.length > 0 && (
          <div
            role="group"
            aria-label="Tampilan kartu target"
            className="inline-flex rounded-xl border border-stone-200/70 bg-white p-0.5 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]"
          >
            <button
              type="button"
              onClick={() => onChangeTargetLayout('1-col')}
              aria-pressed={!isGrid}
              aria-label="Tampilan 1 kolom"
              className={`rounded-lg p-1.5 transition ${
                !isGrid
                  ? 'bg-[#C2410C] text-white'
                  : 'text-stone-500 hover:text-[#1C1917] dark:text-stone-400'
              }`}
            >
              <LayoutListIcon className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeTargetLayout('2-col')}
              aria-pressed={isGrid}
              aria-label="Tampilan 2 kolom"
              className={`rounded-lg p-1.5 transition ${
                isGrid
                  ? 'bg-[#C2410C] text-white'
                  : 'text-stone-500 hover:text-[#1C1917] dark:text-stone-400'
              }`}
            >
              <LayoutGridIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* View 1: Active Queue List / Grid */}
      {viewTab === 'active' && (
        <section
          aria-label="Daftar Target Aktif"
          className={isGrid ? 'grid grid-cols-2 items-stretch gap-3' : 'space-y-3'}
        >
          {queuedActiveItems.length === 0 ? (
            <div className="col-span-2 rounded-2xl border border-dashed border-stone-300/80 bg-white/70 p-6 text-center dark:border-stone-800 dark:bg-[#1F1B18]/60">
              <p className="text-sm font-semibold text-[#1C1917] dark:text-stone-300">
                {focusItem ? 'Tidak ada antrian target lain' : 'Semua target sudah tercapai!'}
              </p>
              {!focusItem && completedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setViewTab('completed')}
                  className="mt-2 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  Lihat Riwayat Tercapai ({completedItems.length}) →
                </button>
              )}
            </div>
          ) : (
            queuedActiveItems.map((item) => {
              const { target, allocated, remaining, progressPercent, status } = item;
              const meta = statusMeta(status);
              const isConfirmDelete = confirmDeleteId === target.id;
              const activeIdx = activeItems.findIndex((a) => a.target.id === target.id);

              return (
                <article
                  key={target.id}
                  className={`flex h-full flex-col overflow-hidden rounded-2xl border shadow-xs transition ${
                    status === 'SIAP BAYAR'
                      ? 'border-emerald-300/80 bg-white dark:border-emerald-800/80 dark:bg-[#1F1B18]'
                      : 'border-stone-200/70 bg-white dark:border-stone-800 dark:bg-[#1F1B18]'
                  }`}
                >
                  {target.imageDataUrl ? (
                    <div className="relative aspect-video w-full overflow-hidden bg-stone-100 dark:bg-[#161311]">
                      <img
                        src={target.imageDataUrl}
                        alt={target.name}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                      <span className="tabular-nums absolute top-2 left-2 rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-stone-700 backdrop-blur dark:bg-[#141210]/85 dark:text-stone-200">
                        #{target.order}
                      </span>
                      <span
                        className={`absolute top-2 right-2 rounded-md px-2 py-0.5 text-[10px] font-semibold backdrop-blur ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 border-b border-stone-100 px-3.5 pt-3 pb-2 dark:border-stone-800/80">
                      <span className="tabular-nums inline-flex items-center gap-1 text-[11px] font-semibold text-stone-500 dark:text-stone-400">
                        <TargetIcon className="h-3.5 w-3.5 text-[#F97316]" />#{target.order}
                      </span>
                      <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}>
                        {meta.label}
                      </span>
                    </div>
                  )}

                  <div className={`flex flex-1 flex-col justify-between ${isGrid ? 'p-3' : 'p-3.5'}`}>
                    <div>
                      <h3
                        className={`font-semibold leading-snug text-[#1C1917] dark:text-stone-100 ${
                          isGrid ? 'line-clamp-2 min-h-[2.25rem] text-xs' : 'text-sm'
                        }`}
                      >
                        {target.name}
                      </h3>
                      <p className="mt-0.5 truncate text-[11px] text-stone-500 dark:text-stone-400">
                        {target.deadline || 'Fleksibel'}
                      </p>

                      <div className="mt-2.5">
                        <div className="flex items-baseline justify-between gap-1 text-xs">
                          <span className="tabular-nums font-semibold text-[#1C1917] dark:text-stone-100">
                            {formatRupiah(allocated)}
                            {!isGrid && (
                              <span className="font-normal text-stone-500 dark:text-stone-400">
                                {' '}
                                / {formatRupiah(target.amount)}
                              </span>
                            )}
                          </span>
                          <span className="tabular-nums text-[11px] text-stone-500 dark:text-stone-400">
                            {isGrid
                              ? `${progressPercent}%`
                              : remaining > 0
                                ? `-${formatRupiah(remaining)}`
                                : '100%'}
                          </span>
                        </div>
                        {isGrid && (
                          <p className="tabular-nums text-[11px] text-stone-500 dark:text-stone-400">
                            Target {formatRupiah(target.amount)}
                          </p>
                        )}
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800">
                          <div
                            className={`h-full rounded-full transition-[width] duration-500 ease-out ${meta.barClass}`}
                            style={{ width: `${progressPercent}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 space-y-2 border-t border-stone-200/70 pt-2.5 dark:border-stone-800">
                      {/* Row 1: Primary Selesai button + compact order arrows */}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openCompleteModal(target)}
                          className={`min-w-0 flex-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition active:scale-[0.98] ${
                            status === 'SIAP BAYAR'
                              ? 'bg-[#C2410C] text-white shadow-xs hover:bg-[#9A3412]'
                              : 'bg-[#FFF7ED] text-[#C2410C] hover:bg-[#FFEDD5] dark:bg-orange-950/40 dark:text-[#FB923C]'
                          }`}
                        >
                          Selesai
                        </button>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            disabled={activeIdx <= 0}
                            onClick={() => onMoveOrder(target.id, 'up')}
                            aria-label={`Naikkan urutan ${target.name}`}
                            className="rounded-lg border border-stone-200/70 p-1 text-stone-500 hover:bg-stone-100 disabled:opacity-30 dark:border-stone-800 dark:text-stone-400 dark:hover:bg-stone-800"
                          >
                            <ChevronUpIcon className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={activeIdx === activeItems.length - 1}
                            onClick={() => onMoveOrder(target.id, 'down')}
                            aria-label={`Turunkan urutan ${target.name}`}
                            className="rounded-lg border border-stone-200/70 p-1 text-stone-500 hover:bg-stone-100 disabled:opacity-30 dark:border-stone-800 dark:text-stone-400 dark:hover:bg-stone-800"
                          >
                            <ChevronDownIcon className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Row 2: Symmetrical 3-column utility bar (never overflows 2-col cards) */}
                      <div className="grid grid-cols-3 gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onToggleOnHold(target.id);
                            setFeedback(`"${target.name}" dipindahkan ke Hold / Pengingat.`);
                          }}
                          className="rounded-lg border border-stone-200/60 bg-stone-50/70 py-1 text-center text-[11px] font-medium text-amber-800 transition hover:bg-amber-50 dark:border-stone-800 dark:bg-[#161311] dark:text-amber-300 dark:hover:bg-amber-950/40"
                        >
                          Hold
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditForm(target)}
                          className="rounded-lg border border-stone-200/60 bg-stone-50/70 py-1 text-center text-[11px] font-medium text-stone-600 transition hover:bg-stone-100 dark:border-stone-800 dark:bg-[#161311] dark:text-stone-300 dark:hover:bg-stone-800"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(isConfirmDelete ? null : target.id)}
                          aria-label={`Hapus ${target.name}`}
                          className="flex items-center justify-center rounded-lg border border-stone-200/60 bg-stone-50/70 py-1 text-red-500 transition hover:bg-red-50 dark:border-stone-800 dark:bg-[#161311] dark:hover:bg-red-950/40"
                        >
                          <TrashIcon className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {isConfirmDelete && (
                        <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg bg-red-50 px-2 py-1.5 text-xs dark:bg-red-950/40">
                          <span className="font-medium text-red-700 dark:text-red-300">Hapus?</span>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteTarget(target.id);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded bg-red-600 px-2 py-0.5 text-[11px] font-semibold text-white"
                            >
                              Ya
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded px-1.5 py-0.5 text-[11px] text-stone-600 dark:text-stone-300"
                            >
                              Batal
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </section>
      )}

      {/* View 2: Completed Target History */}
      {viewTab === 'completed' && (
        <section aria-label="Riwayat Target Tercapai" className="space-y-3">
          {completedItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300/80 bg-white/70 p-6 text-center dark:border-stone-800 dark:bg-[#1F1B18]/60">
              <p className="text-sm font-semibold text-[#1C1917] dark:text-stone-300">
                Belum ada target yang selesai
              </p>
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                Target yang kamu selesaikan akan tersimpan rapi di sini sebagai riwayat pencapaian.
              </p>
            </div>
          ) : (
            completedItems.map(({ target }) => {
              const executedDateOnly = target.executedAt?.slice(0, 10) ?? '';
              const paidDisplay = target.actualPaidAmount ?? target.amount;
              const isConfirmUndo = confirmUndoId === target.id;
              const isConfirmDelete = confirmDeleteId === target.id;

              return (
                <article
                  key={target.id}
                  className="rounded-2xl border border-emerald-200/70 bg-white p-4 shadow-xs dark:border-emerald-900/50 dark:bg-[#1F1B18]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                          ✓ Tercapai
                        </span>
                        {target.paidFromVault && (
                          <span className="rounded-md bg-[#FFF7ED] px-2 py-0.5 text-[10px] font-semibold text-[#C2410C] dark:bg-orange-950/50 dark:text-[#FB923C]">
                            Dari Bank Jago
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1.5 text-sm font-semibold text-[#1C1917] dark:text-stone-100">
                        {target.name}
                      </h3>
                      <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                        {executedDateOnly
                          ? `Selesai ${formatIndonesianDate(executedDateOnly)}`
                          : 'Sudah selesai'}
                        {target.deadline ? ` · ${target.deadline}` : ''}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="tabular-nums text-sm font-bold text-emerald-700 dark:text-emerald-400">
                        {formatRupiah(paidDisplay)}
                      </p>
                      {target.actualPaidAmount !== undefined &&
                        target.actualPaidAmount !== target.amount && (
                          <p className="tabular-nums text-[11px] text-stone-500 dark:text-stone-400">
                            Rencana {formatRupiah(target.amount)}
                          </p>
                        )}
                    </div>
                  </div>

                  {target.note && (
                    <p className="mt-2 text-xs text-stone-600 dark:text-stone-300">{target.note}</p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200/70 pt-2.5 dark:border-stone-800">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmUndoId(isConfirmUndo ? null : target.id);
                        setRefundOnUndo(Boolean(target.paidFromVault));
                        setConfirmDeleteId(null);
                      }}
                      className="rounded-lg bg-stone-100 px-2.5 py-1 text-xs font-medium text-amber-800 transition hover:bg-amber-50 dark:bg-stone-800 dark:text-amber-300"
                    >
                      Batalkan Selesai
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditForm(target)}
                        className="rounded-lg px-2 py-1 text-xs font-medium text-stone-500 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(isConfirmDelete ? null : target.id);
                          setConfirmUndoId(null);
                        }}
                        aria-label={`Hapus ${target.name}`}
                        className="rounded-lg p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {isConfirmUndo && (
                    <div
                      role="alert"
                      className="mt-2.5 space-y-2 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs dark:border-amber-900/60 dark:bg-amber-950/40"
                    >
                      <p className="font-semibold text-amber-900 dark:text-amber-200">
                        Kembalikan &ldquo;{target.name}&rdquo; ke daftar target aktif?
                      </p>
                      {target.paidFromVault && (
                        <label className="flex items-start gap-2 text-amber-900 dark:text-amber-200">
                          <input
                            type="checkbox"
                            checked={refundOnUndo}
                            onChange={(e) => setRefundOnUndo(e.target.checked)}
                            className="mt-0.5 accent-[#C2410C]"
                          />
                          <span>
                            Kembalikan dana{' '}
                            <strong className="tabular-nums">{formatRupiah(paidDisplay)}</strong> ke
                            saldo Bank Jago &amp; hapus transaksi terkait
                          </span>
                        </label>
                      )}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onUndoTarget({
                              targetId: target.id,
                              refundToVault: Boolean(target.paidFromVault && refundOnUndo),
                            });
                            setConfirmUndoId(null);
                            setFeedback(`"${target.name}" dikembalikan ke Target Aktif.`);
                          }}
                          className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          Ya, Batalkan
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmUndoId(null)}
                          className="rounded-lg px-2.5 py-1.5 text-xs text-stone-600 dark:text-stone-300"
                        >
                          Tutup
                        </button>
                      </div>
                    </div>
                  )}

                  {isConfirmDelete && (
                    <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-red-50 px-3 py-2 text-xs dark:bg-red-950/40">
                      <span className="font-medium text-red-700 dark:text-red-300">
                        Hapus dari riwayat?
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteTarget(target.id);
                            setConfirmDeleteId(null);
                          }}
                          className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white"
                        >
                          Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg px-2 py-1 text-xs text-stone-600 dark:text-stone-300"
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </section>
      )}

      {/* View 3: Hold / Pengingat (Excluded from Active Totals) */}
      {viewTab === 'hold' && (
        <section aria-label="Target Hold dan Pengingat" className="space-y-3">
          <p className="rounded-xl border border-stone-200/70 bg-stone-50/90 px-3 py-2 text-[11px] leading-relaxed text-stone-600 dark:border-stone-800 dark:bg-[#161311] dark:text-stone-400">
            Target di bagian <strong className="font-semibold text-[#1C1917] dark:text-stone-200">Hold / Pengingat</strong> tidak ikut dihitung dalam total target aktif maupun progress bar utama. Aktifkan kembali kapan saja saat siap dikejar.
          </p>

          {heldItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300/80 bg-white/70 p-6 text-center dark:border-stone-800 dark:bg-[#1F1B18]/60">
              <p className="text-sm font-semibold text-[#1C1917] dark:text-stone-300">
                Belum ada target di daftar Hold / Pengingat
              </p>
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                Ketuk tombol Hold pada target aktif atau tambah target baru dengan status Hold.
              </p>
            </div>
          ) : (
            heldItems.map(({ target }) => {
              const isConfirmDelete = confirmDeleteId === target.id;
              return (
                <article
                  key={target.id}
                  className="rounded-2xl border border-amber-200/80 bg-white p-4 shadow-xs dark:border-amber-900/50 dark:bg-[#1F1B18]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="inline-block rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                        Hold / Pengingat
                      </span>
                      <h3 className="mt-1.5 text-sm font-semibold text-[#1C1917] dark:text-stone-100">
                        {target.name}
                      </h3>
                      <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                        {target.deadline || 'Fleksibel'}
                      </p>
                    </div>
                    <p className="tabular-nums shrink-0 text-sm font-bold text-[#1C1917] dark:text-stone-100">
                      {formatRupiah(target.amount)}
                    </p>
                  </div>

                  {target.note && (
                    <p className="mt-2 text-xs text-stone-600 dark:text-stone-300">{target.note}</p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200/70 pt-2.5 dark:border-stone-800">
                    <button
                      type="button"
                      onClick={() => {
                        onToggleOnHold(target.id);
                        setFeedback(`"${target.name}" diaktifkan kembali ke Target Aktif.`);
                      }}
                      className="rounded-xl bg-[#C2410C] px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#9A3412] active:scale-[0.98]"
                    >
                      Aktifkan Kembali
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditForm(target)}
                        className="rounded-lg px-2 py-1 text-xs font-medium text-stone-500 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(isConfirmDelete ? null : target.id)}
                        aria-label={`Hapus ${target.name}`}
                        className="rounded-lg p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {isConfirmDelete && (
                    <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-red-50 px-3 py-2 text-xs dark:bg-red-950/40">
                      <span className="font-medium text-red-700 dark:text-red-300">
                        Hapus pengingat ini?
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteTarget(target.id);
                            setConfirmDeleteId(null);
                          }}
                          className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white"
                        >
                          Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg px-2 py-1 text-xs text-stone-600 dark:text-stone-300"
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </section>
      )}

      {/* Modal Tambah / Edit Target (Portal Bottom Sheet — langsung pas layar) */}
      {formOpen && (
        <ModalSheet
          title={editingTarget ? 'Edit Target' : 'Tambah Target'}
          subtitle={editingTarget ? `Urutan #${editingTarget.order}` : 'Tambahkan ke antrian prioritas'}
          titleId="target-modal-title"
          closeLabel="Tutup modal target"
          onClose={closeForm}
          footer={
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={closeForm}
                className="rounded-xl px-4 py-2.5 text-xs font-medium text-stone-600 transition hover:bg-stone-100 active:scale-[0.98] dark:text-stone-300 dark:hover:bg-stone-800"
              >
                Batal
              </button>
              <button
                type="submit"
                form="target-upsert-form"
                disabled={imageProcessing}
                className="rounded-xl bg-[#C2410C] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#9A3412] active:scale-[0.98] disabled:opacity-50"
              >
                {editingTarget ? 'Simpan Perubahan' : 'Tambah Target'}
              </button>
            </div>
          }
        >
          <form id="target-upsert-form" onSubmit={handleSubmitForm} className="space-y-3.5">
              {/* Optional 16:9 Photo */}
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
                    Foto Target (Opsional)
                  </span>
                  {imageDataUrl && (
                    <span className="tabular-nums text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      ~{previewKb} KB
                    </span>
                  )}
                </div>

                {imageDataUrl ? (
                  <div className="mt-1.5 space-y-2">
                    <div className="aspect-video w-full overflow-hidden rounded-xl border border-stone-200/70 bg-stone-50 dark:border-stone-800 dark:bg-[#161311]">
                      <img
                        src={imageDataUrl}
                        alt="Pratinjau foto target"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={imageProcessing}
                        onClick={() => imageInputRef.current?.click()}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-200/70 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-[#1C1917] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-200"
                      >
                        <ImageIcon className="h-3.5 w-3.5" />
                        Ganti
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setImageDataUrl(undefined);
                          setImageError('');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                        Hapus
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={imageProcessing}
                    onClick={() => imageInputRef.current?.click()}
                    className="mt-1.5 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-stone-300 bg-stone-50/70 px-3 py-2.5 text-xs font-medium text-stone-500 transition hover:border-[#F97316] hover:text-[#C2410C] dark:border-stone-700 dark:bg-[#161311] dark:text-stone-400"
                  >
                    <ImageIcon className="h-4 w-4" />
                    <span>{imageProcessing ? 'Mengompres foto...' : 'Pilih Foto 16:9'}</span>
                  </button>
                )}

                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleImagePick}
                  className="hidden"
                  aria-label="Upload foto target"
                />

                {imageError && (
                  <p role="alert" className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                    {imageError}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="target-name" className="block text-xs font-medium text-stone-500 dark:text-stone-400">
                  Nama Target
                </label>
                <input
                  id="target-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setFormError('');
                  }}
                  placeholder="Mis. Iuran Motor April"
                  className="mt-1 w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-3 py-2 text-sm font-medium text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label htmlFor="target-amount" className="block text-xs font-medium text-stone-500 dark:text-stone-400">
                    Nominal
                  </label>
                  <div className="relative mt-1">
                    <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-medium text-stone-400">
                      Rp
                    </span>
                    <input
                      id="target-amount"
                      type="text"
                      inputMode="numeric"
                      value={formatInputRupiah(amount)}
                      onChange={(e) => setAmount(parseRupiahInput(e.target.value))}
                      placeholder="0"
                      className="tabular-nums w-full min-w-0 rounded-xl border border-stone-200/70 bg-stone-50/80 py-2 pr-3 pl-9 text-sm font-semibold text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
                    />
                  </div>
                </div>

                <div className="min-w-0">
                  <label htmlFor="target-order" className="block text-xs font-medium text-stone-500 dark:text-stone-400">
                    Urutan Prioritas
                  </label>
                  <input
                    id="target-order"
                    type="text"
                    inputMode="numeric"
                    value={order === 0 ? '' : String(order)}
                    onChange={(e) => setOrder(parseRupiahInput(e.target.value))}
                    placeholder={String(editingTarget?.order ?? targets.length + 1)}
                    className="tabular-nums mt-1 w-full min-w-0 rounded-xl border border-stone-200/70 bg-stone-50/80 px-3 py-2 text-sm font-semibold text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
                  />
                </div>
              </div>

              <div className={editingTarget?.executed ? 'grid grid-cols-2 gap-3' : ''}>
                <div className="min-w-0">
                  <label htmlFor="target-deadline" className="block text-xs font-medium text-stone-500 dark:text-stone-400">
                    Deadline
                  </label>
                  <input
                    id="target-deadline"
                    type="text"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    placeholder="Mis. Max 15 Apr"
                    className="mt-1 w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-3 py-2 text-sm text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
                  />
                </div>

                {editingTarget?.executed && (
                  <div className="min-w-0">
                    <label htmlFor="target-executed-date" className="block text-xs font-medium text-stone-500 dark:text-stone-400">
                      Tanggal Selesai
                    </label>
                    <input
                      id="target-executed-date"
                      type="date"
                      value={executedDateEdit}
                      onChange={(e) => setExecutedDateEdit(e.target.value)}
                      className="tabular-nums mt-1 w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-2.5 py-2 text-xs font-medium text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
                    />
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="target-note" className="block text-xs font-medium text-stone-500 dark:text-stone-400">
                  Catatan (Opsional)
                </label>
                <input
                  id="target-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Mis. Bayar via VA Bank Jago"
                  className="mt-1 w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-3 py-2 text-sm text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
                />
              </div>

              {!editingTarget?.executed && (
                <label className="flex items-start gap-2.5 rounded-xl border border-stone-200/70 bg-stone-50/80 p-3 text-xs dark:border-stone-800 dark:bg-[#161311]">
                  <input
                    type="checkbox"
                    checked={onHoldEdit}
                    onChange={(e) => setOnHoldEdit(e.target.checked)}
                    className="mt-0.5 accent-[#C2410C]"
                  />
                  <span>
                    <span className="block font-semibold text-[#1C1917] dark:text-stone-100">
                      Simpan sebagai Hold / Pengingat
                    </span>
                    <span className="block text-[11px] text-stone-500 dark:text-stone-400">
                      Tidak masuk total target aktif dan progress bar utama
                    </span>
                  </span>
                </label>
              )}

              {formError && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400">{formError}</p>
              )}
          </form>
        </ModalSheet>
      )}

      {/* Modal Penyelesaian Target (Portal Bottom Sheet — langsung fit layar) */}
      {completingTarget && (
        <ModalSheet
          title="Selesaikan Target"
          subtitle={`#${completingTarget.order} ${completingTarget.name}`}
          titleId="complete-target-title"
          closeLabel="Tutup konfirmasi target"
          onClose={() => setCompletingTarget(null)}
          footer={
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCompletingTarget(null)}
                className="rounded-xl px-4 py-2.5 text-xs font-medium text-stone-600 transition hover:bg-stone-100 active:scale-[0.98] dark:text-stone-300 dark:hover:bg-stone-800"
              >
                Batal
              </button>
              <button
                type="submit"
                form="target-complete-form"
                className="rounded-xl bg-[#C2410C] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#9A3412] active:scale-[0.98]"
              >
                Konfirmasi Selesai ✓
              </button>
            </div>
          }
        >
          <form id="target-complete-form" onSubmit={handleConfirmComplete} className="space-y-4">
            <div className="flex items-center justify-between rounded-xl bg-stone-50/90 px-3.5 py-2.5 text-xs dark:bg-[#161311]">
              <div>
                <span className="block text-[11px] text-stone-500 dark:text-stone-400">
                  Target Rencana
                </span>
                <span className="tabular-nums font-bold text-[#1C1917] dark:text-stone-100">
                  {formatRupiah(completingTarget.amount)}
                </span>
              </div>
              <div className="text-right">
                <span className="block text-[11px] text-stone-500 dark:text-stone-400">
                  Saldo Bank Jago
                </span>
                <span className="tabular-nums font-bold text-[#C2410C] dark:text-[#FB923C]">
                  {formatRupiah(vaultBalance)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <label htmlFor="complete-amount" className="block text-xs font-medium text-stone-500 dark:text-stone-400">
                  Nominal Bayar Riil
                </label>
                <div className="relative mt-1">
                  <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-medium text-stone-400">
                    Rp
                  </span>
                  <input
                    id="complete-amount"
                    type="text"
                    inputMode="numeric"
                    value={formatInputRupiah(completeAmount)}
                    onChange={(e) => setCompleteAmount(parseRupiahInput(e.target.value))}
                    className="tabular-nums w-full rounded-xl border border-stone-200/70 bg-stone-50/80 py-2 pr-3 pl-9 text-sm font-semibold text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
                  />
                </div>
              </div>

              <div className="min-w-0">
                <label htmlFor="complete-date" className="block text-xs font-medium text-stone-500 dark:text-stone-400">
                  Tanggal Selesai
                </label>
                <input
                  id="complete-date"
                  type="date"
                  value={completeDate}
                  onChange={(e) => setCompleteDate(e.target.value)}
                  className="tabular-nums mt-1 w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-2.5 py-2 text-xs font-medium text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
                />
              </div>
            </div>

            <div className="rounded-xl border border-stone-200/70 bg-stone-50/80 p-3 dark:border-stone-800 dark:bg-[#161311]">
              <label className="flex items-start gap-2.5 text-xs">
                <input
                  type="checkbox"
                  checked={deductFromVault}
                  onChange={(e) => setDeductFromVault(e.target.checked)}
                  className="mt-0.5 accent-[#C2410C]"
                />
                <span className="space-y-0.5">
                  <span className="block font-semibold text-[#1C1917] dark:text-stone-100">
                    Potong saldo Bank Jago ({formatRupiah(completeAmount)})
                  </span>
                  <span className="block text-[11px] text-stone-500 dark:text-stone-400">
                    {deductFromVault
                      ? `Sisa Bank Jago setelah bayar: ${formatRupiah(Math.max(0, vaultBalance - completeAmount))}`
                      : 'Hanya tandai selesai (mis. sudah dibayar dari uang di luar Bank Jago)'}
                  </span>
                </span>
              </label>

              {deductFromVault && vaultBalance < completeAmount && (
                <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                  Saldo Bank Jago ({formatRupiah(vaultBalance)}) kurang dari nominal bayar — sisa
                  Bank Jago akan menjadi Rp0. Lepas centang jika dibayar dari dompet lain.
                </p>
              )}
            </div>
          </form>
        </ModalSheet>
      )}
    </div>
  );
}

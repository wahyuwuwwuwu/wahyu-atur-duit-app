import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import type {
  FinancialTarget,
  FinanceSummary,
  TargetAllocationStatus,
  TargetLayout,
} from '../types';
import { calculateTargetWaterfall, formatRupiah } from '../utils/finance';
import { compressTargetImage, estimateDataUrlBytes } from '../utils/image';
import { formatIndonesianDate, formatInputRupiah, parseRupiahInput } from '../utils/journal';
import type { TargetInput } from '../utils/targets';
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

interface TargetTabProps {
  targets: readonly FinancialTarget[];
  summary: FinanceSummary;
  targetLayout: TargetLayout;
  onChangeTargetLayout: (layout: TargetLayout) => void;
  onUpsertTarget: (input: TargetInput) => void;
  onToggleExecuted: (targetId: string) => void;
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
        badgeClass: 'bg-white/95 text-emerald-700 dark:bg-[#1F1B18]/90 dark:text-emerald-400',
        barClass: 'bg-emerald-500',
      };
    case 'SIAP BAYAR':
      return {
        label: 'Siap Bayar',
        badgeClass: 'bg-emerald-600 text-white shadow-xs',
        barClass: 'bg-emerald-500',
      };
    case 'PROSES':
      return {
        label: 'Proses',
        badgeClass: 'bg-white/95 text-[#C2410C] dark:bg-[#1F1B18]/90 dark:text-[#FB923C]',
        barClass: 'bg-[#F97316] dark:bg-[#FB923C]',
      };
    case 'ANTRI':
      return {
        label: 'Antri',
        badgeClass: 'bg-white/90 text-stone-600 dark:bg-[#1F1B18]/90 dark:text-stone-300',
        barClass: 'bg-stone-300 dark:bg-stone-600',
      };
    case 'NONAKTIF':
      return {
        label: 'Nonaktif',
        badgeClass: 'bg-white/85 text-stone-500 dark:bg-[#1F1B18]/85 dark:text-stone-400',
        barClass: 'bg-stone-200 dark:bg-stone-700',
      };
  }
}

export function TargetTab({
  targets,
  summary,
  targetLayout,
  onChangeTargetLayout,
  onUpsertTarget,
  onToggleExecuted,
  onMoveOrder,
  onDeleteTarget,
}: TargetTabProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [deadline, setDeadline] = useState('');
  const [amount, setAmount] = useState(0);
  const [order, setOrder] = useState(1);
  const [imageDataUrl, setImageDataUrl] = useState<string | undefined>(undefined);
  const [imageProcessing, setImageProcessing] = useState(false);
  const [imageError, setImageError] = useState('');
  const [formError, setFormError] = useState('');

  const [confirmToggleId, setConfirmToggleId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const waterfall = useMemo(
    () => calculateTargetWaterfall(targets, summary.availableBalance),
    [targets, summary.availableBalance],
  );

  const completedCount = useMemo(
    () => targets.filter((t) => t.executed).length,
    [targets],
  );

  const readyCount = useMemo(
    () => waterfall.filter((w) => w.status === 'SIAP BAYAR').length,
    [waterfall],
  );

  const isGrid = targetLayout === '2-col';

  function openAddForm() {
    setEditingId(undefined);
    setName('');
    setDeadline('');
    setAmount(0);
    setOrder(targets.length + 1);
    setImageDataUrl(undefined);
    setImageError('');
    setFormError('');
    setFormOpen(true);
    setConfirmToggleId(null);
    setConfirmDeleteId(null);
  }

  function openEditForm(target: FinancialTarget) {
    setEditingId(target.id);
    setName(target.name);
    setDeadline(target.deadline);
    setAmount(target.amount);
    setOrder(target.order);
    setImageDataUrl(target.imageDataUrl);
    setImageError('');
    setFormError('');
    setFormOpen(true);
    setConfirmToggleId(null);
    setConfirmDeleteId(null);
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function closeForm() {
    setFormOpen(false);
    setEditingId(undefined);
    setImageDataUrl(undefined);
    setImageError('');
    setFormError('');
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

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Nama target wajib diisi.');
      return;
    }
    onUpsertTarget({
      id: editingId,
      name: name.trim(),
      deadline: deadline.trim(),
      amount,
      order: order > 0 ? order : targets.length + 1,
      imageDataUrl,
    });
    closeForm();
  }

  const previewKb = imageDataUrl
    ? Math.max(1, Math.round(estimateDataUrlBytes(imageDataUrl) / 1024))
    : 0;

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
          className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#C2410C] px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#9A3412] active:scale-[0.98] dark:bg-[#EA580C] dark:hover:bg-[#C2410C]"
        >
          <PlusIcon className="h-3.5 w-3.5" />
          Target
        </button>
      </div>

      {/* Pool & Overall Progress Summary */}
      <section className="rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]">
        <p className="text-xs text-stone-500 dark:text-stone-400">
          Saldo Tersedia
        </p>
        <p
          className={`tabular-nums mt-0.5 text-2xl font-bold tracking-tight ${
            summary.availableBalance < 0
              ? 'text-red-600 dark:text-red-400'
              : 'text-[#C2410C] dark:text-[#FB923C]'
          }`}
        >
          {formatRupiah(summary.availableBalance)}
        </p>

        <div className="mt-3.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-stone-500 dark:text-stone-400">
              {completedCount}/{targets.length} selesai
              {readyCount > 0 ? ` · ${readyCount} siap bayar` : ''}
            </span>
            <span className="tabular-nums font-semibold text-[#C2410C] dark:text-[#FB923C]">
              {summary.overallProgressPercent}%
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800">
            <div
              className="h-full rounded-full bg-[#F97316] transition-[width] duration-500 ease-out dark:bg-[#FB923C]"
              style={{ width: `${summary.overallProgressPercent}%` }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
            <span>
              Dieksekusi{' '}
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
        </div>
      </section>

      {/* Add / Edit Target Form */}
      {formOpen && (
        <form
          ref={formRef}
          onSubmit={handleSubmit}
          className="animate-tab-enter rounded-2xl border border-stone-200/70 bg-white p-4 shadow-sm dark:border-stone-800 dark:bg-[#1F1B18]"
        >
          <h2 className="text-sm font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
            {editingId ? 'Edit Target' : 'Tambah Target'}
          </h2>

          <div className="mt-3 space-y-3.5">
            {/* Optional 16:9 Photo Upload */}
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
                  Foto Target (16:9)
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
                      className="inline-flex items-center gap-1 rounded-lg border border-stone-200/70 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-[#1C1917] transition hover:bg-stone-100 active:scale-[0.98] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-200"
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
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-50 active:scale-[0.98] dark:text-red-400 dark:hover:bg-red-950/40"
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
                  className="mt-1.5 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-stone-300 bg-stone-50/70 px-3 py-3 text-xs font-medium text-stone-500 transition hover:border-[#F97316] hover:text-[#C2410C] active:scale-[0.98] dark:border-stone-700 dark:bg-[#161311] dark:text-stone-400 dark:hover:border-[#FB923C]"
                >
                  <ImageIcon className="h-4 w-4" />
                  <span>{imageProcessing ? 'Mengompres foto...' : 'Pilih Foto (Opsional)'}</span>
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
                className="mt-1 w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-3 py-2 text-sm font-medium text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100 dark:focus:border-[#FB923C]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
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
                    className="tabular-nums w-full rounded-xl border border-stone-200/70 bg-stone-50/80 py-2 pr-3 pl-9 text-sm font-semibold text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100 dark:focus:border-[#FB923C]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="target-order" className="block text-xs font-medium text-stone-500 dark:text-stone-400">
                  Prioritas
                </label>
                <input
                  id="target-order"
                  type="text"
                  inputMode="numeric"
                  value={order === 0 ? '' : String(order)}
                  onChange={(e) => setOrder(parseRupiahInput(e.target.value))}
                  placeholder={String(targets.length + 1)}
                  className="tabular-nums mt-1 w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-3 py-2 text-sm font-semibold text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100 dark:focus:border-[#FB923C]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="target-deadline" className="block text-xs font-medium text-stone-500 dark:text-stone-400">
                Deadline
              </label>
              <input
                id="target-deadline"
                type="text"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                placeholder="Mis. Max 15 Apr"
                className="mt-1 w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-3 py-2 text-sm text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100 dark:focus:border-[#FB923C]"
              />
            </div>

            {formError && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">{formError}</p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeForm}
                className="rounded-xl px-3.5 py-2 text-xs font-medium text-stone-500 transition hover:bg-stone-100 active:scale-[0.98] dark:text-stone-300 dark:hover:bg-stone-800"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={imageProcessing}
                className="rounded-xl bg-[#C2410C] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#9A3412] active:scale-[0.98] disabled:opacity-50 dark:bg-[#EA580C] dark:hover:bg-[#C2410C]"
              >
                {editingId ? 'Simpan' : 'Tambah Target'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* List Header + 1 Kotak / 2 Kotak Layout Toggle */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
          Daftar Target <span className="tabular-nums font-normal text-stone-500 dark:text-stone-400">({targets.length})</span>
        </h2>

        <div
          role="group"
          aria-label="Tampilan kartu target"
          className="inline-flex rounded-xl border border-stone-200/70 bg-white p-0.5 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]"
        >
          <button
            type="button"
            onClick={() => onChangeTargetLayout('1-col')}
            aria-pressed={!isGrid}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition active:scale-[0.98] ${
              !isGrid
                ? 'bg-[#C2410C] text-white dark:bg-[#EA580C]'
                : 'text-stone-500 hover:text-[#1C1917] dark:text-stone-400 dark:hover:text-stone-200'
            }`}
          >
            <LayoutListIcon className="h-3.5 w-3.5" />
            <span>1 Kotak</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTargetLayout('2-col')}
            aria-pressed={isGrid}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition active:scale-[0.98] ${
              isGrid
                ? 'bg-[#C2410C] text-white dark:bg-[#EA580C]'
                : 'text-stone-500 hover:text-[#1C1917] dark:text-stone-400 dark:hover:text-stone-200'
            }`}
          >
            <LayoutGridIcon className="h-3.5 w-3.5" />
            <span>2 Kotak</span>
          </button>
        </div>
      </div>

      {/* Waterfall List / Grid */}
      <section
        aria-label="Daftar Target Finansial"
        className={isGrid ? 'grid grid-cols-2 items-stretch gap-3' : 'space-y-3'}
      >
        {waterfall.length === 0 ? (
          <div className="col-span-2 rounded-2xl border border-dashed border-stone-300/80 bg-white/70 p-6 text-center dark:border-stone-800 dark:bg-[#1F1B18]/60">
            <p className="text-sm font-semibold text-[#1C1917] dark:text-stone-300">
              Belum ada target
            </p>
          </div>
        ) : (
          waterfall.map((item, idx) => {
            const { target, allocated, remaining, progressPercent, status } = item;
            const meta = statusMeta(status);
            const isConfirmToggle = confirmToggleId === target.id;
            const isConfirmDelete = confirmDeleteId === target.id;
            const executedDateOnly = target.executedAt?.slice(0, 10) ?? '';

            return (
              <article
                key={target.id}
                className={`flex h-full flex-col overflow-hidden rounded-2xl border shadow-xs transition ${
                  status === 'SIAP BAYAR'
                    ? 'border-emerald-300/80 bg-white dark:border-emerald-800/80 dark:bg-[#1F1B18]'
                    : target.executed
                      ? 'border-stone-200/70 bg-stone-50/70 dark:border-stone-800 dark:bg-[#1A1614]'
                      : 'border-stone-200/70 bg-white dark:border-stone-800 dark:bg-[#1F1B18]'
                }`}
              >
                {/* Top 16:9 Photo or Warm Soft-Orange Minimalist Placeholder */}
                <div className="relative aspect-video w-full overflow-hidden bg-gradient-to-br from-[#FFF7ED] via-[#FFEDD5]/60 to-stone-100 dark:from-[#2C2119] dark:via-[#231B16] dark:to-[#1A1614]">
                  {target.imageDataUrl ? (
                    <>
                      <img
                        src={target.imageDataUrl}
                        alt={target.name}
                        loading="lazy"
                        className={`h-full w-full object-cover ${target.executed ? 'opacity-70 grayscale-[30%]' : ''}`}
                      />
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-black/10" />
                    </>
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[#F97316]/30 dark:text-[#FB923C]/20">
                      <TargetIcon className={isGrid ? 'h-8 w-8' : 'h-10 w-10'} />
                    </div>
                  )}

                  {/* Order Pill Top-Left */}
                  <span className="tabular-nums absolute top-2 left-2 rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-stone-700 backdrop-blur dark:bg-[#141210]/85 dark:text-stone-200">
                    #{target.order}
                  </span>

                  {/* Status Badge Top-Right */}
                  <span
                    className={`absolute top-2 right-2 rounded-md px-2 py-0.5 font-semibold backdrop-blur ${
                      isGrid ? 'text-[10px]' : 'text-[11px]'
                    } ${meta.badgeClass}`}
                  >
                    {meta.label}
                  </span>
                </div>

                {/* Card Body */}
                <div className={`flex flex-1 flex-col justify-between ${isGrid ? 'p-3' : 'p-4'}`}>
                  <div>
                    <h3
                      className={`font-semibold leading-snug ${
                        isGrid ? 'line-clamp-2 min-h-[2.25rem] text-xs' : 'text-sm'
                      } ${
                        target.executed
                          ? 'text-stone-500 line-through dark:text-stone-400'
                          : 'text-[#1C1917] dark:text-stone-100'
                      }`}
                    >
                      {target.name}
                    </h3>
                    <p
                      className={`mt-0.5 truncate text-stone-500 dark:text-stone-400 ${
                        isGrid ? 'text-[11px]' : 'text-xs'
                      }`}
                    >
                      {target.deadline || 'Fleksibel'}
                      {!isGrid && target.executed && executedDateOnly
                        ? ` · ${formatIndonesianDate(executedDateOnly)}`
                        : ''}
                    </p>

                    {/* Amounts & Waterfall Progress Bar */}
                    <div className={isGrid ? 'mt-2.5' : 'mt-3'}>
                      {isGrid ? (
                        <>
                          <p className="tabular-nums text-xs font-bold text-[#1C1917] dark:text-stone-100">
                            {formatRupiah(target.amount)}
                          </p>
                          <div className="mt-0.5 flex items-center justify-between gap-1 text-[11px] text-stone-500 dark:text-stone-400">
                            <span className="tabular-nums truncate">
                              {formatRupiah(allocated)}
                            </span>
                            <span className="tabular-nums shrink-0 font-semibold">
                              {progressPercent}%
                            </span>
                          </div>
                        </>
                      ) : (
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="tabular-nums font-semibold text-[#1C1917] dark:text-stone-100">
                            {formatRupiah(allocated)}{' '}
                            <span className="font-normal text-stone-500 dark:text-stone-400">
                              / {formatRupiah(target.amount)}
                            </span>
                          </span>
                          <span className="tabular-nums text-stone-500 dark:text-stone-400">
                            {remaining > 0 ? `-${formatRupiah(remaining)}` : `${progressPercent}%`}
                          </span>
                        </div>
                      )}

                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800">
                        <div
                          className={`h-full rounded-full transition-[width] duration-500 ease-out ${meta.barClass}`}
                          style={{ width: `${progressPercent}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Controls */}
                  {isGrid ? (
                    <div className="mt-3 space-y-1.5 border-t border-stone-200/70 pt-2.5 dark:border-stone-800">
                      {isConfirmToggle ? (
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onToggleExecuted(target.id);
                              setConfirmToggleId(null);
                            }}
                            className={`flex-1 rounded-lg py-1 text-[11px] font-semibold text-white transition active:scale-[0.98] ${
                              target.executed ? 'bg-amber-600' : 'bg-emerald-600'
                            }`}
                          >
                            {target.executed ? 'Belum?' : 'Sudah?'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmToggleId(null)}
                            className="rounded-lg px-2 py-1 text-[11px] font-medium text-stone-500 hover:bg-stone-100 dark:text-stone-400"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmToggleId(target.id);
                            setConfirmDeleteId(null);
                          }}
                          className={`w-full rounded-lg py-1.5 text-[11px] font-semibold transition active:scale-[0.98] ${
                            target.executed
                              ? 'bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-200'
                              : status === 'SIAP BAYAR'
                                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                : 'bg-stone-100 text-[#C2410C] hover:bg-[#FFF7ED] dark:bg-stone-800 dark:text-[#FB923C]'
                          }`}
                        >
                          {target.executed ? 'Sudah ✓' : 'Tandai Sudah'}
                        </button>
                      )}

                      {isConfirmDelete ? (
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteTarget(target.id);
                              setConfirmDeleteId(null);
                              if (editingId === target.id) closeForm();
                            }}
                            className="flex-1 rounded-lg bg-red-600 py-1 text-[11px] font-semibold text-white"
                          >
                            Hapus?
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg px-2 py-1 text-[11px] font-medium text-stone-500"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => onMoveOrder(target.id, 'up')}
                              aria-label={`Naikkan urutan ${target.name}`}
                              className="rounded p-1 text-stone-500 hover:bg-stone-100 disabled:opacity-30 dark:text-stone-400 dark:hover:bg-stone-800"
                            >
                              <ChevronUpIcon className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === waterfall.length - 1}
                              onClick={() => onMoveOrder(target.id, 'down')}
                              aria-label={`Turunkan urutan ${target.name}`}
                              className="rounded p-1 text-stone-500 hover:bg-stone-100 disabled:opacity-30 dark:text-stone-400 dark:hover:bg-stone-800"
                            >
                              <ChevronDownIcon className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditForm(target)}
                              className="rounded px-1.5 py-0.5 text-[11px] font-medium text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(target.id);
                                setConfirmToggleId(null);
                              }}
                              aria-label={`Hapus ${target.name}`}
                              className="rounded p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40"
                            >
                              <TrashIcon className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200/70 pt-3 dark:border-stone-800">
                      <div className="flex items-center gap-1.5">
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onMoveOrder(target.id, 'up')}
                            aria-label={`Naikkan urutan ${target.name}`}
                            className="rounded-lg border border-stone-200/70 p-1 text-stone-500 transition hover:bg-stone-100 hover:text-[#1C1917] active:scale-[0.98] disabled:opacity-30 dark:border-stone-800 dark:text-stone-400 dark:hover:bg-stone-800"
                          >
                            <ChevronUpIcon className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === waterfall.length - 1}
                            onClick={() => onMoveOrder(target.id, 'down')}
                            aria-label={`Turunkan urutan ${target.name}`}
                            className="rounded-lg border border-stone-200/70 p-1 text-stone-500 transition hover:bg-stone-100 hover:text-[#1C1917] active:scale-[0.98] disabled:opacity-30 dark:border-stone-800 dark:text-stone-400 dark:hover:bg-stone-800"
                          >
                            <ChevronDownIcon className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {isConfirmToggle ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                onToggleExecuted(target.id);
                                setConfirmToggleId(null);
                              }}
                              className={`rounded-lg px-2.5 py-1 text-xs font-semibold text-white transition active:scale-[0.98] ${
                                target.executed
                                  ? 'bg-amber-600 hover:bg-amber-700'
                                  : 'bg-emerald-600 hover:bg-emerald-700'
                              }`}
                            >
                              {target.executed ? 'Belum?' : 'Sudah?'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmToggleId(null)}
                              className="rounded-lg px-2 py-1 text-xs font-medium text-stone-500 transition hover:bg-stone-100 active:scale-[0.98] dark:text-stone-400 dark:hover:bg-stone-800"
                            >
                              Batal
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmToggleId(target.id);
                              setConfirmDeleteId(null);
                            }}
                            className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition active:scale-[0.98] ${
                              target.executed
                                ? 'bg-stone-100 text-stone-700 hover:bg-stone-200/70 dark:bg-stone-800 dark:text-stone-200'
                                : status === 'SIAP BAYAR'
                                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                  : 'bg-[#FFF7ED] text-[#C2410C] hover:bg-[#FFEDD5] dark:bg-orange-950/40 dark:text-[#FB923C]'
                            }`}
                          >
                            {target.executed ? 'Sudah ✓' : 'Tandai Sudah'}
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditForm(target)}
                          className="rounded-lg px-2 py-1 text-xs font-medium text-stone-500 transition hover:bg-stone-100 hover:text-[#1C1917] active:scale-[0.98] dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-200"
                        >
                          Edit
                        </button>
                        {isConfirmDelete ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteTarget(target.id);
                                setConfirmDeleteId(null);
                                if (editingId === target.id) closeForm();
                              }}
                              className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-red-700 active:scale-[0.98]"
                            >
                              Hapus?
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg px-2 py-1 text-xs font-medium text-stone-500 transition hover:bg-stone-100 active:scale-[0.98] dark:text-stone-400 dark:hover:bg-stone-800"
                            >
                              Batal
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(target.id);
                              setConfirmToggleId(null);
                            }}
                            className="rounded-lg px-2 py-1 text-xs font-medium text-red-600 transition hover:bg-red-50 active:scale-[0.98] dark:text-red-400 dark:hover:bg-red-950/40"
                          >
                            Hapus
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}

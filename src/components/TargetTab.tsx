import { useMemo, useRef, useState, type FormEvent } from 'react';
import type {
  FinancialTarget,
  FinanceSummary,
  TargetAllocationStatus,
} from '../types';
import { calculateTargetWaterfall, formatRupiah } from '../utils/finance';
import { formatIndonesianDate, formatInputRupiah, parseRupiahInput } from '../utils/journal';
import type { TargetInput } from '../utils/targets';
import { ChevronDownIcon, ChevronUpIcon, PlusIcon } from './Icons';

interface TargetTabProps {
  targets: readonly FinancialTarget[];
  summary: FinanceSummary;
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
        label: 'SELESAI ✓',
        badgeClass: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
        barClass: 'bg-emerald-500',
      };
    case 'SIAP BAYAR':
      return {
        label: 'SIAP BAYAR',
        badgeClass: 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-stone-950',
        barClass: 'bg-emerald-500',
      };
    case 'PROSES':
      return {
        label: 'PROSES',
        badgeClass: 'bg-[#FFEDD5] text-[#C2410C] dark:bg-orange-950/60 dark:text-[#FB923C]',
        barClass: 'bg-[#F97316] dark:bg-[#FB923C]',
      };
    case 'ANTRI':
      return {
        label: 'ANTRI',
        badgeClass: 'bg-[#FFF7ED] text-[#78716C] dark:bg-[#2A2420] dark:text-stone-300',
        barClass: 'bg-[#E7D7C9] dark:bg-stone-600',
      };
    case 'NONAKTIF':
      return {
        label: 'NONAKTIF',
        badgeClass: 'bg-[#FFF7ED] text-[#78716C]/70 dark:bg-[#221D1A] dark:text-stone-400',
        barClass: 'bg-[#E7D7C9] dark:bg-stone-700',
      };
  }
}

export function TargetTab({
  targets,
  summary,
  onUpsertTarget,
  onToggleExecuted,
  onMoveOrder,
  onDeleteTarget,
}: TargetTabProps) {
  const formRef = useRef<HTMLFormElement>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [deadline, setDeadline] = useState('');
  const [amount, setAmount] = useState(0);
  const [order, setOrder] = useState(1);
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

  function openAddForm() {
    setEditingId(undefined);
    setName('');
    setDeadline('');
    setAmount(0);
    setOrder(targets.length + 1);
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
    setFormError('');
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
    });
    closeForm();
  }

  return (
    <div className="space-y-4">
      {/* Pool & Overall Progress Summary */}
      <section className="rounded-2xl border border-[#F3E8DE] bg-white p-4 shadow-xs dark:border-[#332B26] dark:bg-[#1F1B18]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[#78716C] dark:text-stone-400">
              Saldo Tersedia Mengalir (Waterfall)
            </p>
            <p
              className={`tabular-nums mt-0.5 text-2xl font-extrabold tracking-tight ${
                summary.availableBalance < 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-[#F97316] dark:text-[#FB923C]'
              }`}
            >
              {formatRupiah(summary.availableBalance)}
            </p>
          </div>
          <button
            type="button"
            onClick={openAddForm}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#F97316] px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#EA580C] active:scale-[0.98]"
          >
            <PlusIcon className="h-3.5 w-3.5" />
            Target Baru
          </button>
        </div>

        <div className="mt-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#78716C] dark:text-stone-300">
              Progres Keseluruhan ({completedCount}/{targets.length} selesai
              {readyCount > 0 ? ` · ${readyCount} siap bayar` : ''})
            </span>
            <span className="tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
              {summary.overallProgressPercent}%
            </span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#F3E8DE] dark:bg-[#2C2520]">
            <div
              className="h-full rounded-full bg-emerald-500 transition-[width] duration-500 ease-out"
              style={{ width: `${summary.overallProgressPercent}%` }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-[#78716C] dark:text-stone-400">
            <span>
              Sudah dieksekusi:{' '}
              <strong className="tabular-nums text-[#1C1917] dark:text-stone-200">
                {formatRupiah(summary.totalExecutedTargets)}
              </strong>
            </span>
            <span>
              Total:{' '}
              <strong className="tabular-nums text-[#1C1917] dark:text-stone-200">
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
          className="animate-tab-enter rounded-2xl border border-[#F97316]/40 bg-white p-4 shadow-xs dark:border-[#FB923C]/40 dark:bg-[#1F1B18]"
        >
          <h2 className="text-sm font-bold text-[#1C1917] dark:text-stone-100">
            {editingId ? 'Edit Target Finansial' : 'Tambah Target Finansial'}
          </h2>

          <div className="mt-3 space-y-3">
            <div>
              <label htmlFor="target-name" className="block text-xs font-medium text-[#78716C] dark:text-stone-300">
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
                className="mt-1 w-full rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] px-3 py-2 text-sm font-medium text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-100 dark:focus:border-[#FB923C]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="target-amount" className="block text-xs font-medium text-[#78716C] dark:text-stone-300">
                  Nominal (Rp)
                </label>
                <div className="relative mt-1">
                  <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-[#78716C]">
                    Rp
                  </span>
                  <input
                    id="target-amount"
                    type="text"
                    inputMode="numeric"
                    value={formatInputRupiah(amount)}
                    onChange={(e) => setAmount(parseRupiahInput(e.target.value))}
                    placeholder="0"
                    className="tabular-nums w-full rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] py-2 pr-3 pl-9 text-sm font-semibold text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-100 dark:focus:border-[#FB923C]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="target-order" className="block text-xs font-medium text-[#78716C] dark:text-stone-300">
                  Urutan Prioritas
                </label>
                <input
                  id="target-order"
                  type="text"
                  inputMode="numeric"
                  value={order === 0 ? '' : String(order)}
                  onChange={(e) => setOrder(parseRupiahInput(e.target.value))}
                  placeholder={String(targets.length + 1)}
                  className="tabular-nums mt-1 w-full rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] px-3 py-2 text-sm font-semibold text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-100 dark:focus:border-[#FB923C]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="target-deadline" className="block text-xs font-medium text-[#78716C] dark:text-stone-300">
                Deadline / Keterangan Waktu
              </label>
              <input
                id="target-deadline"
                type="text"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                placeholder="Mis. Max 15 Apr / Fleksibel"
                className="mt-1 w-full rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] px-3 py-2 text-sm text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-100 dark:focus:border-[#FB923C]"
              />
            </div>

            {formError && (
              <p className="text-xs font-semibold text-red-600 dark:text-red-400">{formError}</p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeForm}
                className="rounded-xl px-3.5 py-2 text-xs font-semibold text-[#78716C] transition hover:bg-[#FFF7ED] active:scale-[0.98] dark:text-stone-300 dark:hover:bg-[#29231F]"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#F97316] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#EA580C] active:scale-[0.98]"
              >
                {editingId ? 'Simpan Perubahan' : 'Tambah Target'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Waterfall List */}
      <section aria-label="Daftar Target Finansial" className="space-y-2.5">
        {waterfall.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E7D7C9] bg-white/70 p-6 text-center dark:border-[#332B26] dark:bg-[#1F1B18]/60">
            <p className="text-sm font-semibold text-[#1C1917] dark:text-stone-300">
              Belum ada target finansial
            </p>
            <p className="mt-1 text-xs text-[#78716C] dark:text-stone-400">
              Klik &ldquo;Target Baru&rdquo; untuk mulai menyusun daftar prioritas waterfall.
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
                className={`rounded-2xl border p-3.5 shadow-xs transition ${
                  status === 'SIAP BAYAR'
                    ? 'border-emerald-300 bg-emerald-50/40 dark:border-emerald-800 dark:bg-emerald-950/20'
                    : target.executed
                      ? 'border-[#F3E8DE] bg-[#FFFBF7] dark:border-[#332B26] dark:bg-[#1A1614]'
                      : 'border-[#F3E8DE] bg-white dark:border-[#332B26] dark:bg-[#1F1B18]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    {/* Priority + Up/Down controls */}
                    <div className="flex flex-col items-center">
                      <span className="tabular-nums rounded-lg bg-[#FFF7ED] px-1.5 py-0.5 text-[11px] font-bold text-[#C2410C] dark:bg-[#2A2420] dark:text-[#FB923C]">
                        #{target.order}
                      </span>
                      <div className="mt-1 flex gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onMoveOrder(target.id, 'up')}
                          aria-label={`Naikkan urutan ${target.name}`}
                          className="rounded p-0.5 text-[#78716C] transition hover:bg-[#FFF7ED] hover:text-[#1C1917] active:scale-[0.98] disabled:opacity-30 dark:text-stone-400 dark:hover:bg-[#29231F] dark:hover:text-stone-200"
                        >
                          <ChevronUpIcon className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === waterfall.length - 1}
                          onClick={() => onMoveOrder(target.id, 'down')}
                          aria-label={`Turunkan urutan ${target.name}`}
                          className="rounded p-0.5 text-[#78716C] transition hover:bg-[#FFF7ED] hover:text-[#1C1917] active:scale-[0.98] disabled:opacity-30 dark:text-stone-400 dark:hover:bg-[#29231F] dark:hover:text-stone-200"
                        >
                          <ChevronDownIcon className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div>
                      <h3
                        className={`text-sm font-bold leading-snug ${
                          target.executed
                            ? 'text-[#78716C] line-through dark:text-stone-400'
                            : 'text-[#1C1917] dark:text-stone-100'
                        }`}
                      >
                        {target.name}
                      </h3>
                      <p className="mt-0.5 text-xs text-[#78716C] dark:text-stone-400">
                        {target.deadline || 'Tanpa deadline'}
                        {target.executed && executedDateOnly
                          ? ` · Selesai ${formatIndonesianDate(executedDateOnly)}`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}>
                    {meta.label}
                  </span>
                </div>

                {/* Progress & Amounts */}
                <div className="mt-3">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="tabular-nums font-bold text-[#1C1917] dark:text-stone-100">
                      {formatRupiah(allocated)}{' '}
                      <span className="font-normal text-[#78716C] dark:text-stone-400">
                        / {formatRupiah(target.amount)}
                      </span>
                    </span>
                    <span className="tabular-nums font-semibold text-[#78716C] dark:text-stone-300">
                      {remaining > 0 ? `Kurang ${formatRupiah(remaining)}` : `${progressPercent}%`}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#F3E8DE] dark:bg-[#2C2520]">
                    <div
                      className={`h-full rounded-full transition-[width] duration-500 ease-out ${meta.barClass}`}
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div>

                {/* Actions: 1-click confirmed toggle + Edit/Delete */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F3E8DE] pt-2.5 dark:border-[#332B26]">
                  <div className="flex items-center gap-1.5">
                    {isConfirmToggle ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onToggleExecuted(target.id);
                            setConfirmToggleId(null);
                          }}
                          className={`rounded-lg px-2.5 py-1 text-xs font-bold text-white transition active:scale-[0.98] ${
                            target.executed
                              ? 'bg-amber-600 hover:bg-amber-700'
                              : 'bg-emerald-600 hover:bg-emerald-700'
                          }`}
                        >
                          {target.executed ? 'Yakin Ubah ke Belum?' : 'Yakin Tandai Sudah?'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmToggleId(null)}
                          className="rounded-lg px-2 py-1 text-xs font-semibold text-[#78716C] transition hover:bg-[#FFF7ED] active:scale-[0.98] dark:text-stone-400 dark:hover:bg-[#29231F]"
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
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold transition active:scale-[0.98] ${
                          target.executed
                            ? 'bg-[#F3E8DE] text-[#1C1917] hover:bg-[#E7D7C9] dark:bg-[#2C2520] dark:text-stone-200'
                            : status === 'SIAP BAYAR'
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                              : 'bg-[#FFF7ED] text-[#EA580C] hover:bg-[#FFEDD5] dark:bg-orange-950/40 dark:text-[#FB923C]'
                        }`}
                      >
                        {target.executed ? 'Sudah ✓ (Ubah)' : 'Tandai Sudah'}
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditForm(target)}
                      className="rounded-lg px-2 py-1 text-xs font-semibold text-[#F97316] transition hover:bg-[#FFF7ED] active:scale-[0.98] dark:text-[#FB923C] dark:hover:bg-orange-950/40"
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
                          className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-bold text-white transition hover:bg-red-700 active:scale-[0.98]"
                        >
                          Yakin Hapus?
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg px-2 py-1 text-xs font-semibold text-[#78716C] transition hover:bg-[#FFF7ED] active:scale-[0.98] dark:text-stone-400 dark:hover:bg-[#29231F]"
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
                        className="rounded-lg px-2 py-1 text-xs font-semibold text-red-600 transition hover:bg-red-50 active:scale-[0.98] dark:text-red-400 dark:hover:bg-red-950/40"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}

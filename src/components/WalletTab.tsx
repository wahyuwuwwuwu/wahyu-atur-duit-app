import { useMemo, useState, type FormEvent } from 'react';
import type { ReconciliationStatus, Transaction, ValidationResult, Wallet } from '../types';
import { calculateWalletReconciliation, formatRupiah } from '../utils/finance';
import {
  formatIndonesianDate,
  formatInputRupiah,
  parseRupiahInput,
} from '../utils/journal';
import {
  countWalletTransactions,
  type AddWalletInput,
  type DeleteWalletResult,
  type UpdateWalletPatch,
} from '../utils/wallets';
import { PlusIcon } from './Icons';
import { WalletModal } from './WalletModal';

interface WalletTabProps {
  wallets: readonly Wallet[];
  transactions: readonly Transaction[];
  availableBalance: number;
  onAddWallet: (input: AddWalletInput) => ValidationResult<unknown>;
  onUpdateWallet: (walletId: string, patch: UpdateWalletPatch) => ValidationResult<unknown>;
  onDeleteWallet: (
    walletId: string,
    reassignToWalletId?: string,
    transferBalance?: boolean,
  ) => ValidationResult<DeleteWalletResult>;
  onAdjustWallet: (walletId: string, actualBalance: number, note?: string) => number;
}

const GROUP_BAR_COLORS = [
  'bg-[#F97316]',
  'bg-[#5F8D76]',
  'bg-[#D97706]',
  'bg-[#5B82A6]',
  'bg-[#64748B]',
  'bg-[#C2573A]',
] as const;

function reconciliationStyles(status: ReconciliationStatus): {
  badge: string;
  label: string;
  diffClass: string;
} {
  switch (status) {
    case 'KLOP':
      return {
        badge: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
        label: 'Klop 100%',
        diffClass: 'text-emerald-600 dark:text-emerald-400',
      };
    case 'LEBIH':
      return {
        badge: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
        label: 'Lebih Saldo',
        diffClass: 'text-amber-700 dark:text-amber-400',
      };
    case 'BOCOR':
      return {
        badge: 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300',
        label: 'Uang Bocor',
        diffClass: 'text-red-600 dark:text-red-400',
      };
  }
}

function formatUpdatedAt(iso: string): string {
  if (!iso) return 'Belum diperbarui';
  const datePart = iso.slice(0, 10);
  const timeMatch = /T(\d{2}:\d{2})/.exec(iso);
  const formattedDate = formatIndonesianDate(datePart);
  return timeMatch ? `${formattedDate}, ${timeMatch[1]}` : formattedDate;
}

export function WalletTab({
  wallets,
  transactions,
  availableBalance,
  onAddWallet,
  onUpdateWallet,
  onDeleteWallet,
  onAdjustWallet,
}: WalletTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingWallet, setEditingWallet] = useState<Wallet | null>(null);

  const [adjustingWalletId, setAdjustingWalletId] = useState<string | null>(null);
  const [actualInput, setActualInput] = useState(0);
  const [adjustNote, setAdjustNote] = useState('');

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [reassignWalletId, setReassignWalletId] = useState('');
  const [transferBalanceOnDelete, setTransferBalanceOnDelete] = useState(true);

  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  const reconciliation = useMemo(
    () => calculateWalletReconciliation(wallets, availableBalance),
    [wallets, availableBalance],
  );

  const shareById = useMemo(
    () => new Map(reconciliation.wallets.map((w) => [w.wallet.id, w.sharePercent])),
    [reconciliation.wallets],
  );

  function openAddModal() {
    setEditingWallet(null);
    setModalOpen(true);
    setConfirmDeleteId(null);
    setAdjustingWalletId(null);
  }

  function openEditModal(wallet: Wallet) {
    setEditingWallet(wallet);
    setModalOpen(true);
    setConfirmDeleteId(null);
    setAdjustingWalletId(null);
  }

  function openAdjustPanel(wallet: Wallet) {
    setAdjustingWalletId(wallet.id);
    setActualInput(wallet.balance);
    setAdjustNote(wallet.note);
    setConfirmDeleteId(null);
    setFeedback(null);
  }

  function openDeleteConfirm(wallet: Wallet) {
    setConfirmDeleteId(wallet.id);
    setAdjustingWalletId(null);
    const other = wallets.find((w) => w.id !== wallet.id)?.id ?? '';
    setReassignWalletId(other);
    setTransferBalanceOnDelete(wallet.balance > 0);
    setFeedback(null);
  }

  function handleApplyAdjust(e: FormEvent, wallet: Wallet) {
    e.preventDefault();
    const diff = onAdjustWallet(wallet.id, actualInput, adjustNote.trim());
    setAdjustingWalletId(null);
    const diffText =
      diff === 0
        ? 'klop (selisih Rp0)'
        : diff > 0
          ? `selisih +${formatRupiah(diff)}`
          : `selisih ${formatRupiah(diff)}`;
    setFeedback({
      kind: 'success',
      message: `${wallet.name} disesuaikan ke ${formatRupiah(actualInput)} (${diffText}).`,
    });
  }

  function handleConfirmDelete(wallet: Wallet, usedCount: number) {
    const moveBalance = wallet.balance > 0 && transferBalanceOnDelete;
    const needsTarget = usedCount > 0 || moveBalance;
    const res = onDeleteWallet(
      wallet.id,
      needsTarget ? reassignWalletId : undefined,
      moveBalance,
    );
    if (!res.ok) {
      setFeedback({ kind: 'error', message: res.error });
      return;
    }

    setConfirmDeleteId(null);
    const notes: string[] = [];
    if (res.data.movedCount > 0) {
      notes.push(`${res.data.movedCount} transaksi dipindahkan`);
    }
    if (res.data.transferredBalance > 0) {
      notes.push(`saldo ${formatRupiah(res.data.transferredBalance)} dipindahkan`);
    }
    const extra = notes.length > 0 ? ` (${notes.join(', ')})` : '';
    setFeedback({
      kind: 'success',
      message: `Dompet "${wallet.name}" dihapus${extra}.`,
    });
  }

  const recStyle = reconciliationStyles(reconciliation.status);
  const canDeleteAny = wallets.length > 1;

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-lg font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
          Dompet
        </h1>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#C2410C] px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#9A3412] active:scale-[0.98]"
        >
          <PlusIcon className="h-3.5 w-3.5" />
          Dompet
        </button>
      </div>

      {/* Total Net Worth Card */}
      <section className="rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]">
        <p className="text-xs text-stone-500 dark:text-stone-400">
          Total Net Worth
        </p>
        <p className="tabular-nums mt-0.5 text-2xl font-bold tracking-tight text-[#1C1917] dark:text-stone-100">
          {formatRupiah(reconciliation.totalRealMoney)}
        </p>

        {/* Stacked Distribution Bar */}
        <div className="mt-3.5 flex h-2 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800">
          {reconciliation.groups.map((group, idx) =>
            group.sharePercent > 0 ? (
              <div
                key={group.group}
                className={`${GROUP_BAR_COLORS[idx % GROUP_BAR_COLORS.length]} h-full transition-[width] duration-500 ease-out`}
                style={{ width: `${group.sharePercent}%` }}
                title={`${group.group}: ${group.sharePercent}%`}
              />
            ) : null,
          )}
        </div>

        {/* Group Proportion Legend */}
        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
          {reconciliation.groups.map((group, idx) => (
            <div key={group.group} className="flex min-w-0 items-center justify-between gap-1.5">
              <span className="flex min-w-0 items-center gap-1.5 text-stone-500 dark:text-stone-400">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${GROUP_BAR_COLORS[idx % GROUP_BAR_COLORS.length]}`}
                />
                <span className="truncate">{group.group}</span>
              </span>
              <span className="tabular-nums shrink-0 font-semibold text-[#1C1917] dark:text-stone-200">
                {group.sharePercent}%
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Indikator Cek Kecocokan Saldo */}
      <section
        aria-label="Cek Kecocokan Saldo"
        className="rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
            Kecocokan Saldo
          </h2>
          <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${recStyle.badge}`}>
            {recStyle.label}
          </span>
        </div>

        <p className="mt-1.5 text-xs leading-relaxed text-stone-500 dark:text-stone-400">
          {reconciliation.message}
        </p>

        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-stone-200/70 pt-3 text-xs dark:border-stone-800">
          <div className="min-w-0">
            <span className="block text-stone-500 dark:text-stone-400">Uang Riil</span>
            <span className="tabular-nums mt-0.5 block truncate font-semibold text-[#1C1917] dark:text-stone-100">
              {formatRupiah(reconciliation.totalRealMoney)}
            </span>
          </div>
          <div className="min-w-0">
            <span className="block text-stone-500 dark:text-stone-400">Tersedia</span>
            <span className="tabular-nums mt-0.5 block truncate font-semibold text-[#1C1917] dark:text-stone-100">
              {formatRupiah(reconciliation.availableBalance)}
            </span>
          </div>
          <div className="min-w-0 text-right">
            <span className="block text-stone-500 dark:text-stone-400">Selisih</span>
            <span className={`tabular-nums mt-0.5 block truncate font-semibold ${recStyle.diffClass}`}>
              {reconciliation.diff > 0 ? '+' : ''}
              {formatRupiah(reconciliation.diff)}
            </span>
          </div>
        </div>
      </section>

      {/* Daftar Dompet Dinamis */}
      <section aria-label="Daftar Dompet" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
            Daftar Dompet{' '}
            <span className="tabular-nums font-normal text-stone-500 dark:text-stone-400">
              ({wallets.length})
            </span>
          </h2>
          <span className="tabular-nums text-xs text-stone-500 dark:text-stone-400">
            {reconciliation.groups.length} kelompok
          </span>
        </div>

        {feedback && (
          <p
            role="status"
            className={`rounded-xl border px-3 py-2 text-xs font-medium ${
              feedback.kind === 'success'
                ? 'border-emerald-200/80 bg-emerald-50/80 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'border-red-200/80 bg-red-50/80 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300'
            }`}
          >
            {feedback.kind === 'success' ? '✓ ' : ''}
            {feedback.message}
          </p>
        )}

        {reconciliation.groups.map((group, idx) => {
          const isMulti = group.wallets.length > 1;
          const dotColor = GROUP_BAR_COLORS[idx % GROUP_BAR_COLORS.length];

          return (
            <article
              key={group.group}
              className="rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]"
            >
              {/* Group Header */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} />
                    <h3 className="truncate text-sm font-semibold text-[#1C1917] dark:text-stone-100">
                      {isMulti ? group.group : group.wallets[0].name}
                    </h3>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-stone-500 dark:text-stone-400">
                    {isMulti
                      ? group.wallets.map((w) => w.name).join(' · ')
                      : group.group}
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  <p className="tabular-nums text-sm font-bold text-[#1C1917] dark:text-stone-100">
                    {formatRupiah(group.balance)}
                  </p>
                  <p className="tabular-nums text-xs text-stone-500 dark:text-stone-400">
                    {group.sharePercent}%
                  </p>
                </div>
              </div>

              {/* Group Progress Bar */}
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800">
                <div
                  className={`h-full rounded-full transition-[width] duration-500 ease-out ${dotColor}`}
                  style={{ width: `${group.sharePercent}%` }}
                />
              </div>

              {/* Wallet Items */}
              <div className={`mt-3.5 ${isMulti ? 'space-y-3' : ''}`}>
                {group.wallets.map((wallet) => {
                  const pct = shareById.get(wallet.id) ?? 0;
                  const usedCount = countWalletTransactions(transactions, wallet.id);
                  const isDeleting = confirmDeleteId === wallet.id;

                  return (
                    <div
                      key={wallet.id}
                      className={
                        isMulti
                          ? 'rounded-xl border border-stone-200/70 bg-stone-50/70 p-3 dark:border-stone-800 dark:bg-[#161311]'
                          : ''
                      }
                    >
                      {isMulti && (
                        <div className="mb-1.5 flex items-center justify-between text-xs">
                          <label
                            htmlFor={`wallet-balance-${wallet.id}`}
                            className="font-semibold text-[#1C1917] dark:text-stone-200"
                          >
                            {wallet.name}
                          </label>
                          <span className="tabular-nums text-stone-500 dark:text-stone-400">
                            {pct}%
                          </span>
                        </div>
                      )}

                      <div className="relative">
                        {!isMulti && (
                          <label htmlFor={`wallet-balance-${wallet.id}`} className="sr-only">
                            Saldo {wallet.name}
                          </label>
                        )}
                        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-medium text-stone-400">
                          Rp
                        </span>
                        <input
                          id={`wallet-balance-${wallet.id}`}
                          type="text"
                          inputMode="numeric"
                          value={formatInputRupiah(wallet.balance)}
                          onChange={(e) =>
                            onUpdateWallet(wallet.id, {
                              balance: parseRupiahInput(e.target.value),
                            })
                          }
                          placeholder="0"
                          className="tabular-nums w-full rounded-xl border border-stone-200/70 bg-white py-2 pr-3 pl-9 text-sm font-semibold text-[#1C1917] placeholder:text-stone-400 focus:border-[#F97316] focus:outline-none dark:border-stone-800 dark:bg-[#141210] dark:text-stone-100 dark:focus:border-[#FB923C]"
                        />
                      </div>

                      <input
                        type="text"
                        aria-label={`Catatan ${wallet.name}`}
                        value={wallet.note}
                        onChange={(e) =>
                          onUpdateWallet(wallet.id, { note: e.target.value })
                        }
                        placeholder="Catatan (opsional)"
                        className="mt-2 w-full rounded-lg border border-stone-200/70 bg-white px-2.5 py-1.5 text-xs text-[#1C1917] placeholder:text-stone-400 focus:border-[#F97316] focus:outline-none dark:border-stone-800 dark:bg-[#141210] dark:text-stone-200 dark:focus:border-[#FB923C]"
                      />

                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-stone-500 dark:text-stone-400">
                          {formatUpdatedAt(wallet.updatedAt)}
                        </p>

                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              adjustingWalletId === wallet.id
                                ? setAdjustingWalletId(null)
                                : openAdjustPanel(wallet)
                            }
                            className="rounded-lg bg-stone-100 px-2 py-1 text-xs font-medium text-[#C2410C] transition hover:bg-[#FFF7ED] active:scale-[0.98] dark:bg-stone-800 dark:text-[#FB923C]"
                          >
                            {adjustingWalletId === wallet.id ? 'Tutup' : 'Sesuaikan'}
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditModal(wallet)}
                            className="rounded-lg px-2 py-1 text-xs font-medium text-stone-500 transition hover:bg-stone-100 hover:text-[#1C1917] active:scale-[0.98] dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-200"
                          >
                            Edit
                          </button>

                          <button
                            type="button"
                            disabled={!canDeleteAny}
                            title={
                              canDeleteAny
                                ? `Hapus dompet ${wallet.name}`
                                : 'Minimal 1 dompet harus tersisa'
                            }
                            onClick={() =>
                              isDeleting ? setConfirmDeleteId(null) : openDeleteConfirm(wallet)
                            }
                            className="rounded-lg px-2 py-1 text-xs font-medium text-red-600 transition hover:bg-red-50 active:scale-[0.98] disabled:opacity-35 dark:text-red-400 dark:hover:bg-red-950/40"
                          >
                            Hapus
                          </button>
                        </div>
                      </div>

                      {/* Inline 1-Click Delete Confirmation (+ Reassign transactions / transfer balance) */}
                      {isDeleting && (
                        <div
                          role="alert"
                          className="animate-tab-enter mt-3 space-y-2 rounded-xl border border-red-200/80 bg-red-50/70 p-3 dark:border-red-900/60 dark:bg-red-950/30"
                        >
                          {usedCount > 0 ? (
                            <p className="text-xs font-semibold text-red-800 dark:text-red-300">
                              Dipakai di {usedCount} transaksi. Pindahkan ke:
                            </p>
                          ) : (
                            <p className="text-xs font-medium text-red-800 dark:text-red-300">
                              Hapus dompet &ldquo;{wallet.name}&rdquo;?
                            </p>
                          )}

                          {wallet.balance > 0 && (
                            <label className="flex items-start gap-2 text-xs text-red-800 dark:text-red-200">
                              <input
                                type="checkbox"
                                checked={transferBalanceOnDelete}
                                onChange={(e) => setTransferBalanceOnDelete(e.target.checked)}
                                className="mt-0.5 accent-[#C2410C]"
                              />
                              <span>
                                Pindahkan sisa saldo{' '}
                                <strong className="tabular-nums">{formatRupiah(wallet.balance)}</strong>{' '}
                                agar Total Net Worth tetap utuh
                              </span>
                            </label>
                          )}

                          {(usedCount > 0 || (wallet.balance > 0 && transferBalanceOnDelete)) && (
                            <select
                              aria-label={`Dompet tujuan pengganti untuk ${wallet.name}`}
                              value={reassignWalletId}
                              onChange={(e) => setReassignWalletId(e.target.value)}
                              className="w-full rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1917] focus:border-red-500 focus:outline-none dark:border-red-900/60 dark:bg-[#1F1B18] dark:text-stone-100"
                            >
                              {wallets
                                .filter((w) => w.id !== wallet.id)
                                .map((w) => (
                                  <option key={w.id} value={w.id}>
                                    {w.name} ({w.group})
                                  </option>
                                ))}
                            </select>
                          )}

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleConfirmDelete(wallet, usedCount)}
                              className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-700 active:scale-[0.98]"
                            >
                              {usedCount > 0 || (wallet.balance > 0 && transferBalanceOnDelete)
                                ? 'Pindahkan & Hapus'
                                : 'Hapus'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-white/70 dark:text-stone-300 dark:hover:bg-[#1F1B18]"
                            >
                              Batal
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Inline Real-Balance Adjust Panel */}
                      {adjustingWalletId === wallet.id && (
                        <form
                          onSubmit={(e) => handleApplyAdjust(e, wallet)}
                          className="animate-tab-enter mt-3 space-y-2 rounded-xl border border-stone-200/80 bg-stone-50/90 p-3 dark:border-stone-800 dark:bg-[#161311]"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-[#1C1917] dark:text-stone-200">
                              Saldo Riil {wallet.name}
                            </span>
                            <span className="tabular-nums text-stone-500 dark:text-stone-400">
                              Saat ini {formatRupiah(wallet.balance)}
                            </span>
                          </div>
                          <div className="relative">
                            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-medium text-stone-400">
                              Rp
                            </span>
                            <input
                              type="text"
                              inputMode="numeric"
                              aria-label={`Saldo riil baru ${wallet.name}`}
                              value={formatInputRupiah(actualInput)}
                              onChange={(e) => setActualInput(parseRupiahInput(e.target.value))}
                              placeholder="0"
                              className="tabular-nums w-full rounded-lg border border-stone-200/70 bg-white py-2 pr-3 pl-9 text-xs font-semibold text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-800 dark:bg-[#1F1B18] dark:text-stone-100"
                            />
                          </div>
                          <input
                            type="text"
                            aria-label={`Catatan penyesuaian ${wallet.name}`}
                            value={adjustNote}
                            onChange={(e) => setAdjustNote(e.target.value)}
                            placeholder="Catatan penyesuaian"
                            className="w-full rounded-lg border border-stone-200/70 bg-white px-2.5 py-1.5 text-xs text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-800 dark:bg-[#1F1B18] dark:text-stone-200"
                          />
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="tabular-nums text-stone-500 dark:text-stone-400">
                              Selisih{' '}
                              <strong
                                className={
                                  actualInput - wallet.balance === 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : actualInput - wallet.balance > 0
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-red-600 dark:text-red-400'
                                }
                              >
                                {actualInput - wallet.balance > 0 ? '+' : ''}
                                {formatRupiah(actualInput - wallet.balance)}
                              </strong>
                            </span>
                            <button
                              type="submit"
                              className="rounded-lg bg-[#C2410C] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#9A3412] active:scale-[0.98]"
                            >
                              Terapkan
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>
            </article>
          );
        })}
      </section>

      {modalOpen && (
        <WalletModal
          editingWallet={editingWallet}
          onAdd={(input) => {
            const res = onAddWallet(input);
            if (res.ok) {
              setFeedback({
                kind: 'success',
                message: `Dompet "${input.name}" ditambahkan.`,
              });
            }
            return res;
          }}
          onEdit={(walletId, patch) => {
            const res = onUpdateWallet(walletId, patch);
            if (res.ok) {
              setFeedback({
                kind: 'success',
                message: `Dompet "${patch.name ?? ''}" diperbarui.`,
              });
            }
            return res;
          }}
          onClose={() => {
            setModalOpen(false);
            setEditingWallet(null);
          }}
        />
      )}
    </div>
  );
}

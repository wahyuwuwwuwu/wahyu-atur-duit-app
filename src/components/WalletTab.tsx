import { useMemo, useState, type FormEvent } from 'react';
import type { Category, Transaction, ValidationResult, Wallet } from '../types';
import {
  formatRupiah,
  getVaultBalances,
  isPrimaryVaultWallet,
  PRIMARY_VAULT_WALLET_ID,
} from '../utils/finance';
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

export type RealBalanceReason =
  | 'record-income'
  | 'record-expense'
  | 'transfer-to-jago'
  | 'transfer-from-other'
  | 'adjust-only';

export interface RealBalanceUpdateInput {
  walletId: string;
  actualBalance: number;
  note: string;
  reason: RealBalanceReason;
  categoryId?: string;
  counterpartyWalletId?: string;
  syncCounterpartyBalance?: boolean;
  reasonNote?: string;
}

export interface QuickTransferInput {
  fromWalletId: string;
  toWalletId: string;
  amount: number;
  note: string;
}

interface WalletTabProps {
  wallets: readonly Wallet[];
  categories: readonly Category[];
  transactions: readonly Transaction[];
  onAddWallet: (input: AddWalletInput) => ValidationResult<unknown>;
  onUpdateWallet: (walletId: string, patch: UpdateWalletPatch) => ValidationResult<unknown>;
  onDeleteWallet: (
    walletId: string,
    reassignToWalletId?: string,
    transferBalance?: boolean,
  ) => ValidationResult<DeleteWalletResult>;
  onReconcileRealBalance: (input: RealBalanceUpdateInput) => { diff: number; recordedTx: boolean };
  onQuickTransfer: (input: QuickTransferInput) => ValidationResult<unknown>;
}

const GROUP_BAR_COLORS = [
  'bg-[#5F8D76]',
  'bg-[#D97706]',
  'bg-[#5B82A6]',
  'bg-[#64748B]',
  'bg-[#C2573A]',
] as const;

function formatUpdatedAt(iso: string): string {
  if (!iso) return 'Belum diperbarui';
  const datePart = iso.slice(0, 10);
  const timeMatch = /T(\d{2}:\d{2})/.exec(iso);
  const formattedDate = formatIndonesianDate(datePart);
  return timeMatch ? `${formattedDate}, ${timeMatch[1]}` : formattedDate;
}

export function WalletTab({
  wallets,
  categories,
  transactions,
  onAddWallet,
  onUpdateWallet,
  onDeleteWallet,
  onReconcileRealBalance,
  onQuickTransfer,
}: WalletTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingWallet, setEditingWallet] = useState<Wallet | null>(null);

  // Smart real-balance update panel state
  const [adjustingWalletId, setAdjustingWalletId] = useState<string | null>(null);
  const [actualInput, setActualInput] = useState(0);
  const [adjustNote, setAdjustNote] = useState('');
  const [adjustReason, setAdjustReason] = useState<RealBalanceReason>('adjust-only');
  const [reasonCategoryId, setReasonCategoryId] = useState('');
  const [counterpartyWalletId, setCounterpartyWalletId] = useState('');
  const [syncCounterparty, setSyncCounterparty] = useState(true);
  const [reasonNote, setReasonNote] = useState('');

  // Quick transfer panel state (Setor ke Jago / Darurat dari Jago)
  const [transferMode, setTransferMode] = useState<'deposit-to-jago' | 'emergency-from-jago' | null>(
    null,
  );
  const [transferWalletId, setTransferWalletId] = useState('');
  const [transferAmount, setTransferAmount] = useState(0);
  const [transferNote, setTransferNote] = useState('');

  // Delete confirmation state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [reassignWalletId, setReassignWalletId] = useState('');
  const [transferBalanceOnDelete, setTransferBalanceOnDelete] = useState(true);

  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  const vault = useMemo(() => getVaultBalances(wallets), [wallets]);
  const otherWallets = useMemo(
    () => wallets.filter((w) => !isPrimaryVaultWallet(w.id)),
    [wallets],
  );

  const incomeCategories = useMemo(
    () => categories.filter((c) => c.type === 'income'),
    [categories],
  );
  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories],
  );

  const groupedOtherWallets = useMemo(() => {
    const map = new Map<string, Wallet[]>();
    for (const w of otherWallets) {
      const list = map.get(w.group);
      if (list) list.push(w);
      else map.set(w.group, [w]);
    }
    return Array.from(map.entries()).map(([group, members]) => {
      const balance = members.reduce((sum, w) => sum + w.balance, 0);
      const sharePercent =
        vault.totalNetWorth > 0 && balance > 0
          ? Math.round((balance / vault.totalNetWorth) * 1000) / 10
          : 0;
      return { group, members, balance, sharePercent };
    });
  }, [otherWallets, vault.totalNetWorth]);

  function openAddModal() {
    setEditingWallet(null);
    setModalOpen(true);
    setConfirmDeleteId(null);
    setAdjustingWalletId(null);
    setTransferMode(null);
  }

  function openEditModal(wallet: Wallet) {
    setEditingWallet(wallet);
    setModalOpen(true);
    setConfirmDeleteId(null);
    setAdjustingWalletId(null);
    setTransferMode(null);
  }

  function openAdjustPanel(wallet: Wallet) {
    setAdjustingWalletId(wallet.id);
    setActualInput(wallet.balance);
    setAdjustNote(wallet.note);
    setAdjustReason('adjust-only');
    setReasonCategoryId(incomeCategories[0]?.id ?? 'cat-shopee');
    setCounterpartyWalletId(
      wallets.find((w) => w.id !== wallet.id && w.balance > 0)?.id ??
        wallets.find((w) => w.id !== wallet.id)?.id ??
        '',
    );
    setSyncCounterparty(true);
    setReasonNote('');
    setConfirmDeleteId(null);
    setTransferMode(null);
    setFeedback(null);
  }

  function handleActualInputChange(wallet: Wallet, nextAmount: number) {
    setActualInput(nextAmount);
    const diff = nextAmount - wallet.balance;
    if (diff > 0) {
      setAdjustReason('record-income');
      setReasonCategoryId(incomeCategories[0]?.id ?? 'cat-shopee');
    } else if (diff < 0) {
      setAdjustReason(
        isPrimaryVaultWallet(wallet.id) ? 'adjust-only' : 'record-expense',
      );
      setReasonCategoryId(expenseCategories[0]?.id ?? 'cat-operational');
    } else {
      setAdjustReason('adjust-only');
    }
  }

  function openDepositToJago(preferredFromId?: string) {
    const candidate =
      otherWallets.find((w) => w.id === preferredFromId) ??
      otherWallets.find((w) => w.balance > 0) ??
      otherWallets[0];
    if (!candidate || !vault.vaultWallet) {
      setFeedback({ kind: 'error', message: 'Butuh Bank Jago dan minimal 1 dompet lain.' });
      return;
    }
    setTransferMode('deposit-to-jago');
    setTransferWalletId(candidate.id);
    setTransferAmount(candidate.balance);
    setTransferNote('Setor ke Brankas Target (Bank Jago)');
    setAdjustingWalletId(null);
    setConfirmDeleteId(null);
    setFeedback(null);
  }

  function openEmergencyFromJago() {
    const candidate = otherWallets[0];
    if (!candidate || !vault.vaultWallet) {
      setFeedback({ kind: 'error', message: 'Tambahkan minimal 1 dompet lain terlebih dahulu.' });
      return;
    }
    setTransferMode('emergency-from-jago');
    setTransferWalletId(candidate.id);
    setTransferAmount(0);
    setTransferNote('Pengalihan darurat dari Bank Jago');
    setAdjustingWalletId(null);
    setConfirmDeleteId(null);
    setFeedback(null);
  }

  function handleSubmitQuickTransfer(e: FormEvent) {
    e.preventDefault();
    if (!transferMode || !vault.vaultWallet) return;
    if (transferAmount <= 0) {
      setFeedback({ kind: 'error', message: 'Nominal pindah dana harus lebih dari Rp0.' });
      return;
    }

    const isDeposit = transferMode === 'deposit-to-jago';
    const res = onQuickTransfer({
      fromWalletId: isDeposit ? transferWalletId : PRIMARY_VAULT_WALLET_ID,
      toWalletId: isDeposit ? PRIMARY_VAULT_WALLET_ID : transferWalletId,
      amount: transferAmount,
      note: transferNote.trim() || (isDeposit ? 'Setor ke Bank Jago' : 'Alihkan darurat dari Bank Jago'),
    });

    if (!res.ok) {
      setFeedback({ kind: 'error', message: res.error });
      return;
    }

    const otherName = wallets.find((w) => w.id === transferWalletId)?.name ?? 'Dompet';
    setTransferMode(null);
    setFeedback({
      kind: 'success',
      message: isDeposit
        ? `${formatRupiah(transferAmount)} disetor dari ${otherName} ke Bank Jago.`
        : `Darurat: ${formatRupiah(transferAmount)} dialihkan dari Bank Jago ke ${otherName}.`,
    });
  }

  function handleApplyAdjust(e: FormEvent, wallet: Wallet) {
    e.preventDefault();
    const res = onReconcileRealBalance({
      walletId: wallet.id,
      actualBalance: actualInput,
      note: adjustNote.trim(),
      reason: actualInput === wallet.balance ? 'adjust-only' : adjustReason,
      categoryId: reasonCategoryId,
      counterpartyWalletId,
      syncCounterpartyBalance: syncCounterparty,
      reasonNote: reasonNote.trim(),
    });
    setAdjustingWalletId(null);
    const diffText =
      res.diff === 0
        ? 'tanpa selisih'
        : res.diff > 0
          ? `+${formatRupiah(res.diff)}`
          : formatRupiah(res.diff);
    setFeedback({
      kind: 'success',
      message: `${wallet.name} diperbarui ke ${formatRupiah(actualInput)} (${diffText})${
        res.recordedTx ? ' & otomatis dicatat ke riwayat.' : '.'
      }`,
    });
  }

  function openDeleteConfirm(wallet: Wallet) {
    setConfirmDeleteId(wallet.id);
    setAdjustingWalletId(null);
    setTransferMode(null);
    const other = wallets.find((w) => w.id !== wallet.id)?.id ?? '';
    setReassignWalletId(other);
    setTransferBalanceOnDelete(wallet.balance > 0);
    setFeedback(null);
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
    setFeedback({
      kind: 'success',
      message: `Dompet "${wallet.name}" dihapus.`,
    });
  }

  function renderRealBalancePanel(wallet: Wallet) {
    const diff = actualInput - wallet.balance;
    const isJago = isPrimaryVaultWallet(wallet.id);
    const hasJago = Boolean(vault.vaultWallet);

    return (
      <form
        onSubmit={(e) => handleApplyAdjust(e, wallet)}
        className="animate-tab-enter mt-3 space-y-2.5 rounded-xl border border-stone-200/80 bg-stone-50/90 p-3 dark:border-stone-800 dark:bg-[#161311]"
      >
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[#1C1917] dark:text-stone-200">
            Update Saldo Riil {wallet.name}
          </span>
          <span className="tabular-nums text-stone-500 dark:text-stone-400">
            Lama {formatRupiah(wallet.balance)}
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
            onChange={(e) => handleActualInputChange(wallet, parseRupiahInput(e.target.value))}
            placeholder="0"
            className="tabular-nums w-full rounded-lg border border-stone-200/70 bg-white py-2 pr-3 pl-9 text-sm font-semibold text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-800 dark:bg-[#1F1B18] dark:text-stone-100"
          />
        </div>

        {/* Selisih + Alasan Otomatis */}
        {diff !== 0 && (
          <div className="space-y-2 rounded-lg border border-stone-200/70 bg-white p-2.5 dark:border-stone-800 dark:bg-[#1F1B18]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-stone-500 dark:text-stone-400">
                Kenapa saldo {diff > 0 ? 'bertambah' : 'berkurang'}?
              </span>
              <span
                className={`tabular-nums font-bold ${
                  diff > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {diff > 0 ? '+' : ''}
                {formatRupiah(diff)}
              </span>
            </div>

            {diff > 0 ? (
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'record-income', label: 'Pemasukan' },
                    { id: 'transfer-from-other', label: 'Pindahan' },
                    { id: 'adjust-only', label: 'Koreksi Saja' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAdjustReason(opt.id)}
                    className={`rounded-lg border px-1.5 py-1.5 text-[11px] font-semibold transition ${
                      adjustReason === opt.id
                        ? 'border-[#C2410C] bg-[#C2410C] text-white'
                        : 'border-stone-200/70 bg-stone-50 text-stone-600 dark:border-stone-700 dark:bg-[#161311] dark:text-stone-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className={`grid gap-1 ${!isJago && hasJago ? 'grid-cols-3' : 'grid-cols-2'}`}>
                <button
                  type="button"
                  onClick={() => setAdjustReason('record-expense')}
                  className={`rounded-lg border px-1.5 py-1.5 text-[11px] font-semibold transition ${
                    adjustReason === 'record-expense'
                      ? 'border-[#C2410C] bg-[#C2410C] text-white'
                      : 'border-stone-200/70 bg-stone-50 text-stone-600 dark:border-stone-700 dark:bg-[#161311] dark:text-stone-300'
                  }`}
                >
                  Pengeluaran
                </button>
                {!isJago && hasJago && (
                  <button
                    type="button"
                    onClick={() => setAdjustReason('transfer-to-jago')}
                    className={`rounded-lg border px-1.5 py-1.5 text-[11px] font-semibold transition ${
                      adjustReason === 'transfer-to-jago'
                        ? 'border-[#C2410C] bg-[#C2410C] text-white'
                        : 'border-stone-200/70 bg-stone-50 text-stone-600 dark:border-stone-700 dark:bg-[#161311] dark:text-stone-300'
                    }`}
                  >
                    Setor ke Jago
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAdjustReason('adjust-only')}
                  className={`rounded-lg border px-1.5 py-1.5 text-[11px] font-semibold transition ${
                    adjustReason === 'adjust-only'
                      ? 'border-[#C2410C] bg-[#C2410C] text-white'
                      : 'border-stone-200/70 bg-stone-50 text-stone-600 dark:border-stone-700 dark:bg-[#161311] dark:text-stone-300'
                  }`}
                >
                  Koreksi Saja
                </button>
              </div>
            )}

            {(adjustReason === 'record-income' || adjustReason === 'record-expense') && (
              <div className="space-y-1.5">
                <select
                  aria-label="Kategori alasan selisih"
                  value={reasonCategoryId}
                  onChange={(e) => setReasonCategoryId(e.target.value)}
                  className="w-full rounded-lg border border-stone-200/70 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-[#1C1917] dark:border-stone-700 dark:bg-[#161311] dark:text-stone-100"
                >
                  {(adjustReason === 'record-income' ? incomeCategories : expenseCategories).map(
                    (cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ),
                  )}
                </select>
                <input
                  type="text"
                  value={reasonNote}
                  onChange={(e) => setReasonNote(e.target.value)}
                  placeholder={
                    adjustReason === 'record-income'
                      ? 'Keterangan (mis. Hasil narik hari ini)'
                      : 'Keterangan (mis. Bensin & makan siang)'
                  }
                  className="w-full rounded-lg border border-stone-200/70 bg-stone-50 px-2.5 py-1.5 text-xs text-[#1C1917] dark:border-stone-700 dark:bg-[#161311] dark:text-stone-200"
                />
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  Otomatis masuk ke Riwayat &amp; Analisa tanpa memotong/menambah saldo dua kali.
                </p>
              </div>
            )}

            {adjustReason === 'transfer-from-other' && wallets.length > 1 && (
              <div className="space-y-1.5">
                <select
                  aria-label="Dompet asal pindahan"
                  value={counterpartyWalletId}
                  onChange={(e) => setCounterpartyWalletId(e.target.value)}
                  className="w-full rounded-lg border border-stone-200/70 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-[#1C1917] dark:border-stone-700 dark:bg-[#161311] dark:text-stone-100"
                >
                  {wallets
                    .filter((w) => w.id !== wallet.id)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        Dari {w.name} ({formatRupiah(w.balance)})
                      </option>
                    ))}
                </select>
                <label className="flex items-center gap-2 text-[11px] text-stone-600 dark:text-stone-300">
                  <input
                    type="checkbox"
                    checked={syncCounterparty}
                    onChange={(e) => setSyncCounterparty(e.target.checked)}
                    className="accent-[#C2410C]"
                  />
                  Kurangi saldo dompet asal otomatis ({formatRupiah(diff)})
                </label>
              </div>
            )}

            {adjustReason === 'transfer-to-jago' && (
              <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                Saldo Bank Jago akan otomatis bertambah +{formatRupiah(Math.abs(diff))}.
              </p>
            )}
          </div>
        )}

        <input
          type="text"
          aria-label={`Catatan dompet ${wallet.name}`}
          value={adjustNote}
          onChange={(e) => setAdjustNote(e.target.value)}
          placeholder="Catatan dompet (opsional)"
          className="w-full rounded-lg border border-stone-200/70 bg-white px-2.5 py-1.5 text-xs text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-800 dark:bg-[#1F1B18] dark:text-stone-200"
        />

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setAdjustingWalletId(null)}
            className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-stone-500 hover:bg-stone-200/60 dark:text-stone-300"
          >
            Batal
          </button>
          <button
            type="submit"
            className="rounded-lg bg-[#C2410C] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#9A3412] active:scale-[0.98]"
          >
            Simpan Saldo Riil
          </button>
        </div>
      </form>
    );
  }

  const canDeleteAny = wallets.length > 1;

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-lg font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
          Dompet &amp; Kekayaan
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

      {/* Total Net Worth + Split: Saldo Target vs Di Luar Target */}
      <section className="rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]">
        <p className="text-xs text-stone-500 dark:text-stone-400">
          Total Net Worth (Semua Uang Riil)
        </p>
        <p className="tabular-nums mt-0.5 text-2xl font-bold tracking-tight text-[#1C1917] dark:text-stone-100">
          {formatRupiah(vault.totalNetWorth)}
        </p>

        {/* Distribution Bar: Bank Jago vs Di Luar Target */}
        <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800">
          {vault.vaultSharePercent > 0 && (
            <div
              className="h-full bg-[#F97316] transition-[width] duration-500 ease-out"
              style={{ width: `${vault.vaultSharePercent}%` }}
              title={`Saldo Target (Bank Jago): ${vault.vaultSharePercent}%`}
            />
          )}
          {vault.outsideSharePercent > 0 && (
            <div
              className="h-full bg-stone-400 transition-[width] duration-500 ease-out dark:bg-stone-500"
              style={{ width: `${vault.outsideSharePercent}%` }}
              title={`Saldo Di Luar Target: ${vault.outsideSharePercent}%`}
            />
          )}
        </div>

        {/* 2 Side-by-Side Breakdown Boxes */}
        <div className="mt-3 grid grid-cols-2 items-stretch gap-2.5">
          <div className="rounded-xl border border-[#F97316]/30 bg-[#FFF7ED]/70 p-3 dark:border-orange-900/60 dark:bg-orange-950/30">
            <span className="block text-[11px] font-medium text-[#C2410C] dark:text-[#FB923C]">
              Saldo Target (Jago)
            </span>
            <span className="tabular-nums mt-0.5 block truncate text-sm font-bold text-[#1C1917] dark:text-stone-100">
              {formatRupiah(vault.vaultBalance)}
            </span>
            <span className="tabular-nums text-[11px] text-stone-500 dark:text-stone-400">
              {vault.vaultSharePercent}% · Terintegrasi
            </span>
          </div>

          <div className="rounded-xl border border-stone-200/70 bg-stone-50/80 p-3 dark:border-stone-800 dark:bg-[#161311]">
            <span className="block text-[11px] font-medium text-stone-500 dark:text-stone-400">
              Di Luar Target
            </span>
            <span className="tabular-nums mt-0.5 block truncate text-sm font-bold text-[#1C1917] dark:text-stone-100">
              {formatRupiah(vault.outsideBalance)}
            </span>
            <span className="tabular-nums text-[11px] text-stone-500 dark:text-stone-400">
              {vault.outsideSharePercent}% · {otherWallets.length} dompet
            </span>
          </div>
        </div>

        {/* Reminder Note */}
        <p className="mt-3 rounded-xl bg-amber-50/80 px-3 py-2 text-[11px] leading-relaxed font-medium text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Catatan: Kalau tidak ada kepentingan mendesak, langsung masukkan saldo di luar target ke{' '}
          <strong>Saldo Target (Bank Jago)</strong>.
        </p>
      </section>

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

      {/* Tier 1: Brankas Target (Bank Jago — Terintegrasi) */}
      {vault.vaultWallet && (
        <section aria-label="Brankas Target Bank Jago">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
              Brankas Target
            </h2>
            <span className="rounded-md bg-[#FFF7ED] px-2 py-0.5 text-[11px] font-semibold text-[#C2410C] dark:bg-orange-950/50 dark:text-[#FB923C]">
              Terintegrasi Target
            </span>
          </div>

          <article className="rounded-2xl border-2 border-[#F97316]/60 bg-white p-4 shadow-xs dark:border-[#FB923C]/50 dark:bg-[#1F1B18]">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[#1C1917] dark:text-stone-100">
                  {vault.vaultWallet.name}
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Khusus pengumpulan &amp; penyelesaian target
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="tabular-nums text-lg font-bold text-[#C2410C] dark:text-[#FB923C]">
                  {formatRupiah(vault.vaultWallet.balance)}
                </p>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  {formatUpdatedAt(vault.vaultWallet.updatedAt)}
                </p>
              </div>
            </div>

            {vault.vaultWallet.note && (
              <p className="mt-2 rounded-lg bg-stone-50/80 px-2.5 py-1.5 text-xs text-stone-600 dark:bg-[#161311] dark:text-stone-300">
                {vault.vaultWallet.note}
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-stone-200/70 pt-3 dark:border-stone-800">
              <button
                type="button"
                onClick={() => openDepositToJago()}
                className="rounded-lg bg-[#C2410C] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#9A3412] active:scale-[0.98]"
              >
                + Setor ke Jago
              </button>
              <button
                type="button"
                onClick={openEmergencyFromJago}
                className="rounded-lg border border-amber-300/80 bg-amber-50/80 px-2.5 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 active:scale-[0.98] dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
              >
                Alihkan (Darurat)
              </button>
              <button
                type="button"
                onClick={() =>
                  adjustingWalletId === vault.vaultWallet!.id
                    ? setAdjustingWalletId(null)
                    : openAdjustPanel(vault.vaultWallet!)
                }
                className="rounded-lg bg-stone-100 px-2.5 py-1.5 text-xs font-medium text-[#1C1917] transition hover:bg-stone-200/70 dark:bg-stone-800 dark:text-stone-200"
              >
                {adjustingWalletId === vault.vaultWallet.id ? 'Tutup' : 'Update Riil'}
              </button>
              <button
                type="button"
                onClick={() => openEditModal(vault.vaultWallet!)}
                className="rounded-lg px-2 py-1.5 text-xs font-medium text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800"
              >
                Edit
              </button>
            </div>

            {/* Inline Quick Transfer Panel (Setor ke Jago / Alihkan Darurat) */}
            {transferMode && (
              <form
                onSubmit={handleSubmitQuickTransfer}
                className={`animate-tab-enter mt-3 space-y-2.5 rounded-xl border p-3 ${
                  transferMode === 'emergency-from-jago'
                    ? 'border-amber-300/80 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30'
                    : 'border-stone-200/80 bg-stone-50/90 dark:border-stone-800 dark:bg-[#161311]'
                }`}
              >
                <p className="text-xs font-semibold text-[#1C1917] dark:text-stone-100">
                  {transferMode === 'deposit-to-jago'
                    ? 'Setor Dana ke Bank Jago'
                    : 'Mode Darurat: Alihkan Dana Bank Jago ke Dompet Lain'}
                </p>
                {transferMode === 'emergency-from-jago' && (
                  <p className="text-[11px] text-amber-800 dark:text-amber-300">
                    Dana Bank Jago dikhususkan untuk Target. Gunakan ini hanya jika ada kebutuhan
                    mendesak.
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label={
                      transferMode === 'deposit-to-jago' ? 'Dari Dompet' : 'Ke Dompet Tujuan'
                    }
                    value={transferWalletId}
                    onChange={(e) => setTransferWalletId(e.target.value)}
                    className="rounded-lg border border-stone-200/70 bg-white px-2.5 py-2 text-xs font-medium text-[#1C1917] dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-100"
                  >
                    {otherWallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {transferMode === 'deposit-to-jago' ? 'Dari ' : 'Ke '}
                        {w.name} ({formatRupiah(w.balance)})
                      </option>
                    ))}
                  </select>

                  <div className="relative">
                    <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-xs font-medium text-stone-400">
                      Rp
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label="Nominal pindah dana"
                      value={formatInputRupiah(transferAmount)}
                      onChange={(e) => setTransferAmount(parseRupiahInput(e.target.value))}
                      placeholder="0"
                      className="tabular-nums w-full rounded-lg border border-stone-200/70 bg-white py-2 pr-2.5 pl-8 text-xs font-semibold text-[#1C1917] dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-100"
                    />
                  </div>
                </div>

                <input
                  type="text"
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  placeholder="Alasan / catatan"
                  className="w-full rounded-lg border border-stone-200/70 bg-white px-2.5 py-1.5 text-xs text-[#1C1917] dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-200"
                />

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setTransferMode(null)}
                    className="rounded-lg px-2.5 py-1.5 text-xs text-stone-500"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold text-white ${
                      transferMode === 'emergency-from-jago'
                        ? 'bg-amber-700 hover:bg-amber-800'
                        : 'bg-[#C2410C] hover:bg-[#9A3412]'
                    }`}
                  >
                    {transferMode === 'deposit-to-jago' ? 'Setor Sekarang' : 'Alihkan Darurat'}
                  </button>
                </div>
              </form>
            )}

            {adjustingWalletId === vault.vaultWallet.id && renderRealBalancePanel(vault.vaultWallet)}
          </article>
        </section>
      )}

      {/* Tier 2: Dompet Lainnya (Data & Organisasi Di Luar Target) */}
      <section aria-label="Dompet Di Luar Target" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
              Dompet Lainnya{' '}
              <span className="tabular-nums font-normal text-stone-500 dark:text-stone-400">
                ({otherWallets.length})
              </span>
            </h2>
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              Organisasi data uang di luar target · perbarui via Update Riil
            </p>
          </div>
          <span className="tabular-nums text-xs font-semibold text-stone-600 dark:text-stone-300">
            {formatRupiah(vault.outsideBalance)}
          </span>
        </div>

        {groupedOtherWallets.map((group, idx) => {
          const isMulti = group.members.length > 1;
          const dotColor = GROUP_BAR_COLORS[idx % GROUP_BAR_COLORS.length];

          return (
            <article
              key={group.group}
              className="rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} />
                    <h3 className="truncate text-sm font-semibold text-[#1C1917] dark:text-stone-100">
                      {isMulti ? group.group : group.members[0].name}
                    </h3>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-stone-500 dark:text-stone-400">
                    {isMulti ? group.members.map((w) => w.name).join(' · ') : group.group}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="tabular-nums text-sm font-bold text-[#1C1917] dark:text-stone-100">
                    {formatRupiah(group.balance)}
                  </p>
                  <p className="tabular-nums text-[11px] text-stone-500 dark:text-stone-400">
                    {group.sharePercent}%
                  </p>
                </div>
              </div>

              <div className={`mt-3 ${isMulti ? 'space-y-2.5' : ''}`}>
                {group.members.map((wallet) => {
                  const usedCount = countWalletTransactions(transactions, wallet.id);
                  const isDeleting = confirmDeleteId === wallet.id;

                  return (
                    <div
                      key={wallet.id}
                      className={
                        isMulti
                          ? 'rounded-xl border border-stone-200/70 bg-stone-50/70 p-3 dark:border-stone-800 dark:bg-[#161311]'
                          : 'border-t border-stone-100 pt-2.5 dark:border-stone-800/80'
                      }
                    >
                      {isMulti && (
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-xs font-semibold text-[#1C1917] dark:text-stone-100">
                            {wallet.name}
                          </span>
                          <span className="tabular-nums text-sm font-bold text-[#1C1917] dark:text-stone-100">
                            {formatRupiah(wallet.balance)}
                          </span>
                        </div>
                      )}

                      {wallet.note && (
                        <p className="mt-1 text-xs text-stone-600 dark:text-stone-300">
                          {wallet.note}
                        </p>
                      )}

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-stone-500 dark:text-stone-400">
                          {formatUpdatedAt(wallet.updatedAt)}
                        </span>

                        <div className="flex flex-wrap items-center gap-1">
                          {wallet.balance > 0 && vault.vaultWallet && (
                            <button
                              type="button"
                              onClick={() => openDepositToJago(wallet.id)}
                              className="rounded-lg bg-[#FFF7ED] px-2 py-1 text-[11px] font-semibold text-[#C2410C] transition hover:bg-[#FFEDD5] dark:bg-orange-950/40 dark:text-[#FB923C]"
                            >
                              → Jago
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              adjustingWalletId === wallet.id
                                ? setAdjustingWalletId(null)
                                : openAdjustPanel(wallet)
                            }
                            className="rounded-lg bg-stone-100 px-2 py-1 text-[11px] font-semibold text-[#1C1917] transition hover:bg-stone-200/70 dark:bg-stone-800 dark:text-stone-200"
                          >
                            {adjustingWalletId === wallet.id ? 'Tutup' : 'Update Riil'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(wallet)}
                            className="rounded-lg px-2 py-1 text-[11px] font-medium text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={!canDeleteAny}
                            onClick={() =>
                              isDeleting ? setConfirmDeleteId(null) : openDeleteConfirm(wallet)
                            }
                            className="rounded-lg px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 disabled:opacity-35 dark:text-red-400 dark:hover:bg-red-950/40"
                          >
                            Hapus
                          </button>
                        </div>
                      </div>

                      {adjustingWalletId === wallet.id && renderRealBalancePanel(wallet)}

                      {isDeleting && (
                        <div
                          role="alert"
                          className="animate-tab-enter mt-2.5 space-y-2 rounded-xl border border-red-200/80 bg-red-50/70 p-3 dark:border-red-900/60 dark:bg-red-950/30"
                        >
                          <p className="text-xs font-semibold text-red-800 dark:text-red-300">
                            {usedCount > 0
                              ? `Dipakai di ${usedCount} transaksi. Pindahkan ke:`
                              : `Hapus dompet "${wallet.name}"?`}
                          </p>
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
                                <strong className="tabular-nums">{formatRupiah(wallet.balance)}</strong>
                              </span>
                            </label>
                          )}
                          {(usedCount > 0 || (wallet.balance > 0 && transferBalanceOnDelete)) && (
                            <select
                              aria-label={`Dompet tujuan pengganti untuk ${wallet.name}`}
                              value={reassignWalletId}
                              onChange={(e) => setReassignWalletId(e.target.value)}
                              className="w-full rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1917] dark:border-red-900/60 dark:bg-[#1F1B18] dark:text-stone-100"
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
                              className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white"
                            >
                              {usedCount > 0 || (wallet.balance > 0 && transferBalanceOnDelete)
                                ? 'Pindahkan & Hapus'
                                : 'Hapus'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg px-2.5 py-1.5 text-xs text-stone-600 dark:text-stone-300"
                            >
                              Batal
                            </button>
                          </div>
                        </div>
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

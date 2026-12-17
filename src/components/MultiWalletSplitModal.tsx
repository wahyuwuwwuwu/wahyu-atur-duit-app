import { useMemo, useState, type FormEvent } from 'react';
import {
  DAY_STATUSES,
  type Category,
  type DayStatus,
  type Transaction,
  type Wallet,
} from '../types';
import { formatRupiah, isPrimaryVaultWallet, PRIMARY_VAULT_WALLET_ID } from '../utils/finance';
import { formatInputRupiah, parseRupiahInput } from '../utils/journal';
import { getCurrentTimeHHMM } from '../utils/transactions';
import { CATEGORY_COLOR_STYLES, CategoryIcon, PlusIcon, TrashIcon } from './Icons';
import { ModalSheet } from './ModalSheet';

interface WalletSplitRow {
  rowId: string;
  walletId: string;
  amount: number;
  syncBalance: boolean;
}

interface ExpenseDraftRow {
  rowId: string;
  categoryId: string;
  amount: number;
  note: string;
}

interface MultiWalletSplitModalProps {
  today: string;
  wallets: readonly Wallet[];
  categories: readonly Category[];
  onSubmitBatch: (txs: Transaction[], summaryText: string) => void;
  onClose: () => void;
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function initialWalletRows(wallets: readonly Wallet[]): WalletSplitRow[] {
  const preferredOrder = [PRIMARY_VAULT_WALLET_ID, 'cash', 'shopeepay'];
  const picked: Wallet[] = [];
  for (const id of preferredOrder) {
    const found = wallets.find((w) => w.id === id);
    if (found) picked.push(found);
  }
  if (picked.length === 0 && wallets.length > 0) {
    picked.push(...wallets.slice(0, 3));
  }
  return picked.map((w) => ({
    rowId: makeId('row'),
    walletId: w.id,
    amount: 0,
    syncBalance: isPrimaryVaultWallet(w.id),
  }));
}

export function MultiWalletSplitModal({
  today,
  wallets,
  categories,
  onSubmitBatch,
  onClose,
}: MultiWalletSplitModalProps) {
  const incomeCategories = useMemo(
    () => categories.filter((c) => c.type === 'income'),
    [categories],
  );
  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories],
  );

  const [incomeMode, setIncomeMode] = useState<'net' | 'gross'>('net');
  const [date, setDate] = useState(today);
  const [dayStatus, setDayStatus] = useState<DayStatus>('Narik');
  const [incomeCategoryId, setIncomeCategoryId] = useState(
    () =>
      incomeCategories.find((c) => c.id === 'cat-shopee')?.id ??
      incomeCategories[0]?.id ??
      'cat-shopee',
  );
  const [splitRows, setSplitRows] = useState<WalletSplitRow[]>(() =>
    initialWalletRows(wallets),
  );
  const [expenseRows, setExpenseRows] = useState<ExpenseDraftRow[]>([]);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const totalIncome = useMemo(
    () => splitRows.reduce((sum, r) => sum + r.amount, 0),
    [splitRows],
  );
  const totalExpense = useMemo(
    () => expenseRows.reduce((sum, r) => sum + r.amount, 0),
    [expenseRows],
  );
  const jagoTotal = useMemo(
    () =>
      splitRows
        .filter((r) => isPrimaryVaultWallet(r.walletId))
        .reduce((sum, r) => sum + r.amount, 0),
    [splitRows],
  );

  const usedWalletIds = useMemo(
    () => new Set(splitRows.map((r) => r.walletId)),
    [splitRows],
  );

  function handleAddWalletRow() {
    const unused = wallets.find((w) => !usedWalletIds.has(w.id)) ?? wallets[0];
    if (!unused) return;
    setSplitRows((prev) => [
      ...prev,
      {
        rowId: makeId('row'),
        walletId: unused.id,
        amount: 0,
        syncBalance: isPrimaryVaultWallet(unused.id),
      },
    ]);
  }

  function handleUpdateWalletRow(rowId: string, patch: Partial<WalletSplitRow>) {
    setSplitRows((prev) =>
      prev.map((row) => {
        if (row.rowId !== rowId) return row;
        const next = { ...row, ...patch };
        if (patch.walletId !== undefined) {
          next.syncBalance = isPrimaryVaultWallet(patch.walletId);
        }
        return next;
      }),
    );
    setError('');
  }

  function handleRemoveWalletRow(rowId: string) {
    setSplitRows((prev) => (prev.length > 1 ? prev.filter((r) => r.rowId !== rowId) : prev));
  }

  function handleAddExpenseRow(preferredCategoryId?: string) {
    const catId =
      preferredCategoryId ??
      expenseCategories.find((c) => c.id === 'cat-operational')?.id ??
      expenseCategories[0]?.id ??
      'cat-other';
    setExpenseRows((prev) => [
      ...prev,
      { rowId: makeId('exp'), categoryId: catId, amount: 0, note: '' },
    ]);
  }

  function handleUpdateExpenseRow(rowId: string, patch: Partial<ExpenseDraftRow>) {
    setExpenseRows((prev) =>
      prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)),
    );
    setError('');
  }

  function handleRemoveExpenseRow(rowId: string) {
    setExpenseRows((prev) => prev.filter((r) => r.rowId !== rowId));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const filledIncome = splitRows.filter((r) => r.amount > 0);
    const filledExpenses = expenseRows.filter((r) => r.amount > 0);

    if (filledIncome.length === 0 && filledExpenses.length === 0) {
      setError('Isi minimal 1 nominal dompet pemasukan atau pengeluaran.');
      return;
    }
    if (!date) {
      setError('Tanggal wajib diisi.');
      return;
    }

    const nowTime = getCurrentTimeHHMM();
    const cleanNote = note.trim();
    const batch: Transaction[] = [];

    for (const row of filledIncome) {
      batch.push({
        id: makeId('tx'),
        type: 'income',
        amount: row.amount,
        date,
        time: nowTime,
        categoryId: incomeCategoryId,
        walletId: row.walletId,
        note:
          cleanNote ||
          (incomeMode === 'net' ? 'Bagi pemasukan bersih' : 'Bagi pemasukan kotor'),
        dayStatus,
        affectsWallet: isPrimaryVaultWallet(row.walletId) ? true : row.syncBalance,
      });
    }

    const cashFallback =
      wallets.find((w) => w.id === 'cash')?.id ?? wallets[0]?.id ?? PRIMARY_VAULT_WALLET_ID;
    for (const exp of filledExpenses) {
      const catName =
        expenseCategories.find((c) => c.id === exp.categoryId)?.name ?? 'Pengeluaran';
      batch.push({
        id: makeId('tx'),
        type: 'expense',
        amount: exp.amount,
        date,
        time: nowTime,
        categoryId: exp.categoryId,
        walletId: cashFallback,
        note: exp.note.trim() || (cleanNote ? `${catName} · ${cleanNote}` : catName),
        // Logged for Analytics so it never double-deducts split wallet balances
        affectsWallet: false,
      });
    }

    const summaryText =
      jagoTotal > 0
        ? `Multi-dompet tersimpan (${formatRupiah(totalIncome)} · Bank Jago +${formatRupiah(jagoTotal)})`
        : `Multi-dompet tersimpan (${batch.length} catatan)`;

    onSubmitBatch(batch, summaryText);
    onClose();
  }

  return (
    <ModalSheet
      title="Bagi ke Multi-Dompet"
      subtitle="Pisahkan pemasukan ke Bank Jago, Cash, ShopeePay, atau dompet lain"
      titleId="multi-wallet-modal-title"
      closeLabel="Tutup bagi multi-dompet"
      onClose={onClose}
      footer={
        <div className="space-y-2">
          {(totalIncome > 0 || totalExpense > 0) && (
            <div className="flex items-center justify-between text-xs">
              <span className="text-stone-500 dark:text-stone-400">
                Total Masuk{' '}
                <strong className="tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatRupiah(totalIncome)}
                </strong>
                {jagoTotal > 0 && (
                  <span className="text-[#C2410C] dark:text-[#FB923C]">
                    {' '}
                    (Jago +{formatRupiah(jagoTotal)})
                  </span>
                )}
              </span>
              {totalExpense > 0 && (
                <span className="tabular-nums font-semibold text-red-600 dark:text-red-400">
                  Keluar {formatRupiah(totalExpense)}
                </span>
              )}
            </div>
          )}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2.5 text-xs font-medium text-stone-600 transition hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              Batal
            </button>
            <button
              type="submit"
              form="multi-wallet-form"
              className="rounded-xl bg-[#C2410C] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#9A3412] active:scale-[0.98]"
            >
              Simpan Pembagian
            </button>
          </div>
        </div>
      }
    >
      <form id="multi-wallet-form" onSubmit={handleSubmit} className="space-y-4">
        {/* Mode Bersih vs Kotor */}
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-stone-200/70 bg-stone-50/80 p-1 dark:border-stone-800 dark:bg-[#161311]">
          <button
            type="button"
            onClick={() => setIncomeMode('net')}
            className={`rounded-lg py-1.5 text-xs font-semibold transition ${
              incomeMode === 'net'
                ? 'bg-[#C2410C] text-white'
                : 'text-stone-500 dark:text-stone-400'
            }`}
          >
            Pendapatan Bersih
          </button>
          <button
            type="button"
            onClick={() => setIncomeMode('gross')}
            className={`rounded-lg py-1.5 text-xs font-semibold transition ${
              incomeMode === 'gross'
                ? 'bg-[#C2410C] text-white'
                : 'text-stone-500 dark:text-stone-400'
            }`}
          >
            Pendapatan Kotor
          </button>
        </div>

        {/* Tanggal, Status, Kategori Pemasukan */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="min-w-0">
            <label htmlFor="mw-date" className="block text-[11px] font-medium text-stone-500 dark:text-stone-400">
              Tanggal
            </label>
            <input
              id="mw-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="tabular-nums mt-1 w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-2.5 py-2 text-xs font-medium text-[#1C1917] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="mw-status" className="block text-[11px] font-medium text-stone-500 dark:text-stone-400">
              Status Hari
            </label>
            <select
              id="mw-status"
              value={dayStatus}
              onChange={(e) => setDayStatus(e.target.value as DayStatus)}
              className="mt-1 w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-2.5 py-2 text-xs font-medium text-[#1C1917] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
            >
              {DAY_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="mw-inc-cat" className="block text-[11px] font-medium text-stone-500 dark:text-stone-400">
            Sumber Pemasukan
          </label>
          <select
            id="mw-inc-cat"
            value={incomeCategoryId}
            onChange={(e) => setIncomeCategoryId(e.target.value)}
            className="mt-1 w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-3 py-2 text-xs font-semibold text-[#1C1917] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
          >
            {incomeCategories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>

        {/* Daftar Pembagian Dompet */}
        <div className="space-y-2.5 rounded-xl border border-stone-200/70 bg-stone-50/70 p-3 dark:border-stone-800 dark:bg-[#161311]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#1C1917] dark:text-stone-100">
              Tujuan Dompet ({splitRows.length})
            </span>
            <button
              type="button"
              onClick={handleAddWalletRow}
              className="inline-flex items-center gap-1 rounded-lg bg-[#FFF7ED] px-2 py-1 text-[11px] font-semibold text-[#C2410C] transition hover:bg-[#FFEDD5] dark:bg-orange-950/50 dark:text-[#FB923C]"
            >
              <PlusIcon className="h-3 w-3" />
              Dompet
            </button>
          </div>

          <div className="space-y-2">
            {splitRows.map((row) => {
              const isJago = isPrimaryVaultWallet(row.walletId);
              return (
                <div
                  key={row.rowId}
                  className="space-y-1.5 rounded-xl border border-stone-200/70 bg-white p-2.5 dark:border-stone-800 dark:bg-[#1F1B18]"
                >
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Pilih dompet tujuan"
                      value={row.walletId}
                      onChange={(e) =>
                        handleUpdateWalletRow(row.rowId, { walletId: e.target.value })
                      }
                      className="min-w-0 flex-1 rounded-lg border border-stone-200/70 bg-stone-50/80 px-2 py-1.5 text-xs font-semibold text-[#1C1917] dark:border-stone-700 dark:bg-[#161311] dark:text-stone-100"
                    >
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>

                    <div className="relative w-32 shrink-0">
                      <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-[11px] text-stone-400">
                        Rp
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label="Nominal masuk dompet"
                        value={formatInputRupiah(row.amount)}
                        onChange={(e) =>
                          handleUpdateWalletRow(row.rowId, {
                            amount: parseRupiahInput(e.target.value),
                          })
                        }
                        placeholder="0"
                        className="tabular-nums w-full rounded-lg border border-stone-200/70 bg-stone-50/80 py-1.5 pr-2 pl-7 text-xs font-bold text-emerald-700 dark:border-stone-700 dark:bg-[#161311] dark:text-emerald-400"
                      />
                    </div>

                    {splitRows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveWalletRow(row.rowId)}
                        aria-label="Hapus baris dompet"
                        className="rounded-lg p-1 text-stone-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/40"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {isJago ? (
                    <p className="text-[10px] font-semibold text-[#C2410C] dark:text-[#FB923C]">
                      ✓ Otomatis masuk ke Brankas Target (Bank Jago)
                    </p>
                  ) : (
                    <label className="flex items-center gap-1.5 text-[11px] text-stone-500 dark:text-stone-400">
                      <input
                        type="checkbox"
                        checked={row.syncBalance}
                        onChange={(e) =>
                          handleUpdateWalletRow(row.rowId, { syncBalance: e.target.checked })
                        }
                        className="accent-[#C2410C]"
                      />
                      Ikut tambah saldo dompet ini otomatis
                    </label>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Pengeluaran Opsional (Dengan Kategori Fleksibel) */}
        <div className="space-y-2.5 rounded-xl border border-stone-200/70 bg-stone-50/70 p-3 dark:border-stone-800 dark:bg-[#161311]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#1C1917] dark:text-stone-100">
              Pengeluaran Hari Ini (Opsional)
            </span>
            <button
              type="button"
              onClick={() => handleAddExpenseRow()}
              className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-[#C2410C] border border-stone-200/70 dark:border-stone-700 dark:bg-[#1F1B18] dark:text-[#FB923C]"
            >
              <PlusIcon className="h-3 w-3" />
              Pengeluaran
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {expenseCategories.slice(0, 5).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleAddExpenseRow(cat.id)}
                className="inline-flex items-center gap-1 rounded-full border border-stone-200/70 bg-white px-2 py-0.5 text-[11px] font-medium text-stone-600 transition hover:border-[#F97316] hover:text-[#C2410C] dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-300"
              >
                <CategoryIcon name={cat.icon} className="h-3 w-3" />
                + {cat.name.split('/')[0].trim()}
              </button>
            ))}
          </div>

          {expenseRows.length > 0 && (
            <div className="space-y-2">
              {expenseRows.map((row) => {
                const cat = expenseCategories.find((c) => c.id === row.categoryId);
                const badgeClass = cat
                  ? CATEGORY_COLOR_STYLES[cat.color].badge
                  : CATEGORY_COLOR_STYLES.stone.badge;
                return (
                  <div
                    key={row.rowId}
                    className="space-y-1.5 rounded-xl border border-stone-200/70 bg-white p-2.5 dark:border-stone-800 dark:bg-[#1F1B18]"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${badgeClass}`}
                      >
                        <CategoryIcon name={cat?.icon ?? 'tag'} className="h-3.5 w-3.5" />
                      </span>
                      <select
                        aria-label="Kategori pengeluaran"
                        value={row.categoryId}
                        onChange={(e) =>
                          handleUpdateExpenseRow(row.rowId, { categoryId: e.target.value })
                        }
                        className="min-w-0 flex-1 rounded-lg border border-stone-200/70 bg-stone-50/80 px-2 py-1.5 text-xs font-medium text-[#1C1917] dark:border-stone-700 dark:bg-[#161311] dark:text-stone-100"
                      >
                        {expenseCategories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <div className="relative w-28 shrink-0">
                        <span className="pointer-events-none absolute inset-y-0 left-2 flex items-center text-[11px] text-stone-400">
                          Rp
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          aria-label="Nominal pengeluaran"
                          value={formatInputRupiah(row.amount)}
                          onChange={(e) =>
                            handleUpdateExpenseRow(row.rowId, {
                              amount: parseRupiahInput(e.target.value),
                            })
                          }
                          placeholder="0"
                          className="tabular-nums w-full rounded-lg border border-stone-200/70 bg-stone-50/80 py-1.5 pr-2 pl-6 text-xs font-bold text-red-600 dark:border-stone-700 dark:bg-[#161311] dark:text-red-400"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveExpenseRow(row.rowId)}
                        aria-label="Hapus pengeluaran"
                        className="rounded-lg p-1 text-stone-400 hover:bg-red-50 hover:text-red-500"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={row.note}
                      onChange={(e) =>
                        handleUpdateExpenseRow(row.rowId, { note: e.target.value })
                      }
                      placeholder="Catatan singkat (opsional)"
                      className="w-full rounded-lg border border-stone-200/70 bg-stone-50/60 px-2.5 py-1 text-[11px] text-[#1C1917] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-200"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Catatan umum hari ini (opsional)"
          className="w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-3 py-2 text-xs text-[#1C1917] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
        />

        {error && (
          <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
      </form>
    </ModalSheet>
  );
}

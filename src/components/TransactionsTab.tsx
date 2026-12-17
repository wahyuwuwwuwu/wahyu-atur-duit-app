import { useMemo, useRef, useState, type FormEvent } from 'react';
import {
  DAY_STATUSES,
  type Category,
  type CategoryIconKey,
  type DayStatus,
  type Transaction,
  type TransactionType,
  type Wallet,
} from '../types';
import { formatRupiah, isPrimaryVaultWallet, PRIMARY_VAULT_WALLET_ID } from '../utils/finance';
import {
  formatIndonesianDate,
  formatInputRupiah,
  formatMonthLabel,
  parseRupiahInput,
} from '../utils/journal';
import {
  DEFAULT_TRANSACTION_FILTER,
  filterTransactions,
  getCurrentTimeHHMM,
  getTransactionAvailableMonths,
  groupTransactionsByDate,
  summarizeFilteredTransactions,
  willClampWalletBalance,
  type CategoryInput,
  type TransactionFilter,
} from '../utils/transactions';
import { CategoryModal } from './CategoryModal';
import {
  CATEGORY_COLOR_STYLES,
  CategoryIcon,
  PlusIcon,
  TransferIcon,
  TrashIcon,
} from './Icons';
import { MultiWalletSplitModal } from './MultiWalletSplitModal';

interface TransactionsTabProps {
  today: string;
  transactions: readonly Transaction[];
  categories: readonly Category[];
  wallets: readonly Wallet[];
  initialFilter?: Partial<TransactionFilter> | null;
  onAddTransaction: (tx: Transaction) => void;
  onAddBatchTransactions: (txs: Transaction[]) => void;
  onUpdateTransaction: (oldTxId: string, nextTx: Transaction) => void;
  onDeleteTransaction: (txId: string) => void;
  onUpsertCategory: (input: CategoryInput) => void;
}

interface QuickPreset {
  id: string;
  label: string;
  icon: CategoryIconKey;
  type: 'income' | 'expense';
  preferredCategoryId: string;
  preferredWalletId: string;
  note: string;
  dayStatus?: DayStatus;
}

const QUICK_PRESETS: readonly QuickPreset[] = [
  {
    id: 'preset-shopee',
    label: 'Narik Shopee',
    icon: 'bike',
    type: 'income',
    preferredCategoryId: 'cat-shopee',
    preferredWalletId: 'shopeepay',
    note: '',
    dayStatus: 'Narik',
  },
  {
    id: 'preset-bensin',
    label: 'Bensin',
    icon: 'fuel',
    type: 'expense',
    preferredCategoryId: 'cat-operational',
    preferredWalletId: 'cash',
    note: 'Bensin',
  },
  {
    id: 'preset-makan',
    label: 'Makan',
    icon: 'utensils',
    type: 'expense',
    preferredCategoryId: 'cat-food',
    preferredWalletId: 'cash',
    note: 'Makan',
  },
  {
    id: 'preset-parkir',
    label: 'Parkir',
    icon: 'car',
    type: 'expense',
    preferredCategoryId: 'cat-operational',
    preferredWalletId: 'cash',
    note: 'Parkir',
  },
  {
    id: 'preset-servis',
    label: 'Servis',
    icon: 'wrench',
    type: 'expense',
    preferredCategoryId: 'cat-service',
    preferredWalletId: 'cash',
    note: 'Servis',
  },
];

function makeTransactionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `tx-${crypto.randomUUID()}`;
  }
  return `tx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function findWalletOrFallback(wallets: readonly Wallet[], preferredId: string): string {
  return wallets.find((w) => w.id === preferredId)?.id ?? wallets[0]?.id ?? 'cash';
}

function findOtherWallet(wallets: readonly Wallet[], excludeId: string): string {
  return wallets.find((w) => w.id !== excludeId)?.id ?? '';
}

function findCategoryOrFallback(
  categories: readonly Category[],
  preferredId: string,
  type: 'income' | 'expense',
): string {
  const exact = categories.find((c) => c.id === preferredId && c.type === type);
  if (exact) return exact.id;
  return categories.find((c) => c.type === type)?.id ?? '';
}

export function TransactionsTab({
  today,
  transactions,
  categories,
  wallets,
  initialFilter,
  onAddTransaction,
  onAddBatchTransactions,
  onUpdateTransaction,
  onDeleteTransaction,
  onUpsertCategory,
}: TransactionsTabProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const amountInputRef = useRef<HTMLInputElement>(null);

  // Top entry mode: Rekap Narik (Bersih / Kotor) vs Manual
  const [entryMode, setEntryMode] = useState<'recap' | 'manual'>('recap');
  const [multiWalletOpen, setMultiWalletOpen] = useState(false);
  const [recapIncomeMode, setRecapIncomeMode] = useState<'net' | 'gross'>('net');
  const [recapAmount, setRecapAmount] = useState(0);
  const [recapDate, setRecapDate] = useState(today);
  const [recapDayStatus, setRecapDayStatus] = useState<DayStatus>('Narik');
  const [recapWalletId, setRecapWalletId] = useState(() =>
    findWalletOrFallback(wallets, PRIMARY_VAULT_WALLET_ID),
  );
  const [recapExpenses, setRecapExpenses] = useState<
    { rowId: string; categoryId: string; amount: number; note: string }[]
  >([]);
  const [recapNote, setRecapNote] = useState('');
  const [recapError, setRecapError] = useState('');

  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [amount, setAmount] = useState(0);
  const [date, setDate] = useState(today);
  const [time, setTime] = useState(() => getCurrentTimeHHMM());
  const [walletId, setWalletId] = useState(() => findWalletOrFallback(wallets, 'cash'));
  const [toWalletId, setToWalletId] = useState(() =>
    findOtherWallet(wallets, findWalletOrFallback(wallets, 'cash')),
  );
  const [categoryId, setCategoryId] = useState(() =>
    findCategoryOrFallback(categories, 'cat-operational', 'expense'),
  );
  const [note, setNote] = useState('');
  const [dayStatus, setDayStatus] = useState<DayStatus | ''>('');
  const [affectsWallet, setAffectsWallet] = useState(false);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [savedFeedback, setSavedFeedback] = useState('');

  // Category bottom-sheet modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);

  // History filters & delete confirmation
  const [filter, setFilter] = useState<TransactionFilter>(() => ({
    ...DEFAULT_TRANSACTION_FILTER,
    ...(initialFilter ?? {}),
  }));
  const [showDateRange, setShowDateRange] = useState(
    Boolean(initialFilter?.dateFrom || initialFilter?.dateTo),
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );
  const walletById = useMemo(
    () => new Map(wallets.map((w) => [w.id, w])),
    [wallets],
  );

  const visibleCategories = useMemo(
    () =>
      txType === 'transfer'
        ? []
        : categories.filter((c) => c.type === txType),
    [categories, txType],
  );

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories],
  );

  const totalRecapExpense = useMemo(
    () => recapExpenses.reduce((sum, item) => sum + item.amount, 0),
    [recapExpenses],
  );

  const selectedCategory = categoryById.get(categoryId) ?? null;

  // Guard against stale walletId/toWalletId if a wallet was deleted dynamically
  const effectiveWalletId = walletById.has(walletId)
    ? walletId
    : (wallets[0]?.id ?? '');
  const effectiveToWalletId =
    toWalletId && toWalletId !== effectiveWalletId && walletById.has(toWalletId)
      ? toWalletId
      : findOtherWallet(wallets, effectiveWalletId);

  const effectiveRecapWalletId = walletById.has(recapWalletId)
    ? recapWalletId
    : findWalletOrFallback(wallets, PRIMARY_VAULT_WALLET_ID);

  const effectiveAffectsWallet = txType === 'transfer' ? true : affectsWallet;

  const clampCheck = useMemo(
    () =>
      willClampWalletBalance(
        wallets,
        {
          type: txType,
          amount,
          walletId: effectiveWalletId,
          affectsWallet: effectiveAffectsWallet,
        },
        editingTx,
      ),
    [wallets, txType, amount, effectiveWalletId, effectiveAffectsWallet, editingTx],
  );

  function defaultAffectsWalletFor(type: TransactionType, targetWalletId: string): boolean {
    if (type === 'transfer') return true;
    // Bank Jago is integrated for income; Bank Jago expense requires explicit emergency opt-in;
    // non-Jago wallets default to record-only (managed via Update Saldo Riil).
    return type === 'income' && isPrimaryVaultWallet(targetWalletId);
  }

  function switchType(nextType: TransactionType) {
    setTxType(nextType);
    setActivePresetId(null);
    setFormError('');
    setAffectsWallet(defaultAffectsWalletFor(nextType, effectiveWalletId));
    if (nextType === 'transfer') {
      const nextDest =
        effectiveToWalletId && effectiveToWalletId !== effectiveWalletId
          ? effectiveToWalletId
          : findOtherWallet(wallets, effectiveWalletId);
      setToWalletId(nextDest);
      setDayStatus('');
    } else {
      const validCurrent = categories.some(
        (c) => c.id === categoryId && c.type === nextType,
      );
      if (!validCurrent) {
        const preferred = nextType === 'income' ? 'cat-shopee' : 'cat-operational';
        setCategoryId(findCategoryOrFallback(categories, preferred, nextType));
      }
      if (nextType === 'expense') {
        setDayStatus('');
      }
    }
  }

  function applyPreset(preset: QuickPreset) {
    setEntryMode('manual');
    setEditingTx(null);
    setActivePresetId(preset.id);
    setTxType(preset.type);
    setCategoryId(
      findCategoryOrFallback(categories, preset.preferredCategoryId, preset.type),
    );
    const nextWallet = findWalletOrFallback(
      wallets,
      preset.type === 'income' ? PRIMARY_VAULT_WALLET_ID : preset.preferredWalletId,
    );
    setWalletId(nextWallet);
    setAffectsWallet(defaultAffectsWalletFor(preset.type, nextWallet));
    setDate(today);
    setTime(getCurrentTimeHHMM());
    setNote(preset.note);
    setDayStatus(preset.dayStatus ?? '');
    setFormError('');
    setSavedFeedback('');
    requestAnimationFrame(() => amountInputRef.current?.focus());
  }

  function handleAddRecapExpense(preferredCategoryId?: string) {
    const catId =
      preferredCategoryId ??
      findCategoryOrFallback(categories, 'cat-operational', 'expense');
    setRecapExpenses((prev) => [
      ...prev,
      { rowId: makeTransactionId(), categoryId: catId, amount: 0, note: '' },
    ]);
    setRecapError('');
  }

  function handleUpdateRecapExpense(
    rowId: string,
    patch: Partial<{ categoryId: string; amount: number; note: string }>,
  ) {
    setRecapExpenses((prev) =>
      prev.map((item) => (item.rowId === rowId ? { ...item, ...patch } : item)),
    );
    setRecapError('');
  }

  function handleRemoveRecapExpense(rowId: string) {
    setRecapExpenses((prev) => prev.filter((item) => item.rowId !== rowId));
  }

  function handleRecapSubmit(e: FormEvent) {
    e.preventDefault();
    setRecapError('');
    const filledExpenses = recapExpenses.filter((item) => item.amount > 0);
    const totalOps = filledExpenses.reduce((sum, item) => sum + item.amount, 0);

    if (recapAmount <= 0 && totalOps <= 0) {
      setRecapError('Isi nominal pemasukan atau pengeluaran terlebih dahulu.');
      return;
    }
    if (!recapDate) {
      setRecapError('Tanggal wajib diisi.');
      return;
    }

    const nowTime = getCurrentTimeHHMM();
    const batch: Transaction[] = [];
    const targetIsJago = isPrimaryVaultWallet(effectiveRecapWalletId);
    const cleanNote = recapNote.trim();

    if (recapAmount > 0) {
      batch.push({
        id: makeTransactionId(),
        type: 'income',
        amount: recapAmount,
        date: recapDate,
        time: nowTime,
        categoryId: findCategoryOrFallback(categories, 'cat-shopee', 'income'),
        walletId: effectiveRecapWalletId,
        note:
          cleanNote ||
          (recapIncomeMode === 'net' ? 'Rekap bersih harian' : 'Rekap kotor harian'),
        dayStatus: recapDayStatus,
        affectsWallet: targetIsJago,
      });
    }

    // In Net mode, operational expenses are logged for Analytics ONLY (affectsWallet: false) so they
    // never double-deduct the net income already deposited into Bank Jago!
    const expenseAffectsWallet = recapIncomeMode === 'gross' && targetIsJago;
    const expenseWalletId =
      recapIncomeMode === 'gross'
        ? effectiveRecapWalletId
        : findWalletOrFallback(wallets, 'cash');

    for (const item of filledExpenses) {
      const catName = categoryById.get(item.categoryId)?.name ?? 'Pengeluaran';
      const itemNote =
        item.note.trim() || (cleanNote ? `${catName} · ${cleanNote}` : catName);
      batch.push({
        id: makeTransactionId(),
        type: 'expense',
        amount: item.amount,
        date: recapDate,
        time: nowTime,
        categoryId: item.categoryId,
        walletId: expenseWalletId,
        note: itemNote,
        affectsWallet: expenseAffectsWallet,
      });
    }

    onAddBatchTransactions(batch);
    const netIntoWallet =
      recapIncomeMode === 'net' ? recapAmount : Math.max(0, recapAmount - totalOps);
    const targetName = walletById.get(effectiveRecapWalletId)?.name ?? 'Dompet';
    setSavedFeedback(
      targetIsJago && netIntoWallet > 0
        ? `Rekap tersimpan · ${targetName} +${formatRupiah(netIntoWallet)}`
        : `Rekap tersimpan (${batch.length} catatan)`,
    );
    setRecapAmount(0);
    setRecapExpenses([]);
    setRecapNote('');
  }

  function resetFormForNextEntry() {
    setEditingTx(null);
    setAmount(0);
    setTime(getCurrentTimeHHMM());
    setNote('');
    setActivePresetId(null);
    setFormError('');
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');

    if (amount <= 0) {
      setFormError('Nominal transaksi harus lebih dari Rp0.');
      return;
    }
    if (!date) {
      setFormError('Tanggal wajib diisi.');
      return;
    }
    const cleanTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)
      ? time
      : getCurrentTimeHHMM();

    if (txType === 'transfer') {
      if (wallets.length < 2 || !effectiveToWalletId || effectiveToWalletId === effectiveWalletId) {
        setFormError('Pilih dompet tujuan yang berbeda (minimal 2 dompet tersedia).');
        return;
      }
    } else if (!categoryId) {
      setFormError('Pilih kategori transaksi terlebih dahulu.');
      return;
    }

    const nextTx: Transaction = {
      id: editingTx?.id ?? makeTransactionId(),
      type: txType,
      amount,
      date,
      time: cleanTime,
      categoryId: txType === 'transfer' ? '' : categoryId,
      walletId: effectiveWalletId,
      note: note.trim(),
      affectsWallet: effectiveAffectsWallet,
    };

    if (txType === 'transfer') {
      nextTx.toWalletId = effectiveToWalletId;
    } else if (txType === 'income' && dayStatus) {
      nextTx.dayStatus = dayStatus;
    }
    if (editingTx?.targetId) {
      nextTx.targetId = editingTx.targetId;
    }

    if (editingTx) {
      onUpdateTransaction(editingTx.id, nextTx);
      setSavedFeedback(`Transaksi diperbarui (${formatRupiah(amount)})`);
    } else {
      onAddTransaction(nextTx);
      setSavedFeedback(`Transaksi tersimpan (${formatRupiah(amount)})`);
    }

    resetFormForNextEntry();
  }

  function handleEditTx(tx: Transaction) {
    setEntryMode('manual');
    setEditingTx(tx);
    setActivePresetId(null);
    setTxType(tx.type);
    setAmount(tx.amount);
    setDate(tx.date);
    setTime(tx.time);
    setWalletId(tx.walletId);
    setToWalletId(tx.toWalletId ?? findOtherWallet(wallets, tx.walletId));
    setCategoryId(tx.categoryId);
    setNote(tx.note);
    setDayStatus(tx.dayStatus ?? '');
    setAffectsWallet(tx.affectsWallet !== false);
    setFormError('');
    setSavedFeedback('');
    requestAnimationFrame(() =>
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    );
  }

  function handleDeleteTx(txId: string) {
    onDeleteTransaction(txId);
    setConfirmDeleteId(null);
    if (editingTx?.id === txId) {
      resetFormForNextEntry();
    }
  }

  const availableMonths = useMemo(
    () => getTransactionAvailableMonths(transactions, today),
    [transactions, today],
  );

  const filteredList = useMemo(
    () => filterTransactions(transactions, filter, categories, wallets),
    [transactions, filter, categories, wallets],
  );

  const groupedByDate = useMemo(
    () => groupTransactionsByDate(filteredList),
    [filteredList],
  );

  const filteredTotals = useMemo(
    () => summarizeFilteredTransactions(filteredList),
    [filteredList],
  );

  const hasActiveFilter =
    filter.type !== 'all' ||
    filter.categoryId !== 'ALL' ||
    filter.walletId !== 'ALL' ||
    filter.month !== 'ALL' ||
    filter.dateFrom !== '' ||
    filter.dateTo !== '' ||
    filter.query.trim() !== '';

  return (
    <div className="space-y-5">
      {/* Page Title + Tombol Fitur Terpisah: Bagi Multi-Dompet */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
            Transaksi
          </h1>
          <span className="tabular-nums text-[11px] text-stone-500 dark:text-stone-400">
            {transactions.length} catatan tersimpan
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMultiWalletOpen(true)}
          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#F97316]/40 bg-[#FFF7ED] px-3 py-1.5 text-xs font-semibold text-[#C2410C] shadow-xs transition hover:bg-[#FFEDD5] active:scale-[0.98] dark:border-orange-900 dark:bg-orange-950/50 dark:text-[#FB923C]"
        >
          <TransferIcon className="h-3.5 w-3.5" />
          Bagi Multi-Dompet
        </button>
      </div>

      {/* Entry Mode Switcher: Rekap Narik Harian vs Input Manual */}
      <div
        role="tablist"
        aria-label="Mode pencatatan transaksi"
        className="grid grid-cols-2 gap-1 rounded-2xl border border-stone-200/70 bg-white p-1 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={entryMode === 'recap'}
          onClick={() => {
            setEntryMode('recap');
            setEditingTx(null);
          }}
          className={`rounded-xl py-2 text-xs font-semibold transition active:scale-[0.98] ${
            entryMode === 'recap'
              ? 'bg-[#C2410C] text-white shadow-xs'
              : 'text-stone-500 hover:text-[#1C1917] dark:text-stone-400 dark:hover:text-stone-200'
          }`}
        >
          Rekap Narik Harian
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={entryMode === 'manual'}
          onClick={() => setEntryMode('manual')}
          className={`rounded-xl py-2 text-xs font-semibold transition active:scale-[0.98] ${
            entryMode === 'manual'
              ? 'bg-[#C2410C] text-white shadow-xs'
              : 'text-stone-500 hover:text-[#1C1917] dark:text-stone-400 dark:hover:text-stone-200'
          }`}
        >
          Input Manual
        </button>
      </div>

      {/* Mode 1: Rekap Narik Harian (Pendapatan Bersih vs Pendapatan Kotor) */}
      {entryMode === 'recap' && (
        <form
          onSubmit={handleRecapSubmit}
          className="rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
              Rekap Harian
            </h2>
            <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
              Anti potong ganda
            </span>
          </div>

          {/* Pilihan Mode Bersih vs Kotor */}
          <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl border border-stone-200/70 bg-stone-50/80 p-1 dark:border-stone-800 dark:bg-[#161311]">
            <button
              type="button"
              onClick={() => setRecapIncomeMode('net')}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                recapIncomeMode === 'net'
                  ? 'bg-[#C2410C] text-white shadow-xs'
                  : 'text-stone-500 hover:text-[#1C1917] dark:text-stone-400'
              }`}
            >
              Pendapatan Bersih
            </button>
            <button
              type="button"
              onClick={() => setRecapIncomeMode('gross')}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                recapIncomeMode === 'gross'
                  ? 'bg-[#C2410C] text-white shadow-xs'
                  : 'text-stone-500 hover:text-[#1C1917] dark:text-stone-400'
              }`}
            >
              Pendapatan Kotor
            </button>
          </div>

          <p className="mt-2 rounded-xl bg-stone-50/80 px-3 py-2 text-[11px] leading-relaxed text-stone-600 dark:bg-[#161311] dark:text-stone-300">
            {recapIncomeMode === 'net'
              ? 'Mode Bersih: masukkan uang sisa bersih yang kamu sisihkan (default ke Bank Jago). Rincian pengeluaran di bawah hanya dicatat untuk Analisa — tidak memotong dana bersih lagi.'
              : 'Mode Kotor: masukkan total narik kotor. Pengeluaran operasional di bawah otomatis dikurangkan dari pemasukan kotor.'}
          </p>

          <div className="mt-3.5 space-y-3.5">
            <div>
              <label
                htmlFor="recap-amount"
                className="block text-xs font-medium text-stone-500 dark:text-stone-400"
              >
                {recapIncomeMode === 'net' ? 'Dana Bersih Disisihkan' : 'Total Pemasukan Kotor'}
              </label>
              <div className="relative mt-1">
                <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-base font-semibold text-stone-400">
                  Rp
                </span>
                <input
                  id="recap-amount"
                  type="text"
                  inputMode="numeric"
                  value={formatInputRupiah(recapAmount)}
                  onChange={(e) => {
                    setRecapAmount(parseRupiahInput(e.target.value));
                    setRecapError('');
                  }}
                  placeholder="0"
                  className="tabular-nums w-full rounded-xl border border-stone-200/70 bg-stone-50/80 py-3 pr-4 pl-11 text-2xl font-bold text-emerald-600 placeholder:text-stone-400/70 focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-emerald-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="min-w-0">
                <label
                  htmlFor="recap-date"
                  className="block text-xs font-medium text-stone-500 dark:text-stone-400"
                >
                  Tanggal
                </label>
                <input
                  id="recap-date"
                  type="date"
                  value={recapDate}
                  onChange={(e) => setRecapDate(e.target.value)}
                  className="tabular-nums mt-1 w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-2.5 py-2 text-xs font-medium text-[#1C1917] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
                />
              </div>
              <div className="min-w-0">
                <label
                  htmlFor="recap-status"
                  className="block text-xs font-medium text-stone-500 dark:text-stone-400"
                >
                  Status Hari
                </label>
                <select
                  id="recap-status"
                  value={recapDayStatus}
                  onChange={(e) => setRecapDayStatus(e.target.value as DayStatus)}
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
              <label
                htmlFor="recap-wallet"
                className="block text-xs font-medium text-stone-500 dark:text-stone-400"
              >
                Masuk ke Dompet
              </label>
              <select
                id="recap-wallet"
                value={effectiveRecapWalletId}
                onChange={(e) => setRecapWalletId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-3 py-2.5 text-xs font-semibold text-[#1C1917] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} {isPrimaryVaultWallet(w.id) ? '(Terintegrasi Target)' : '(Data)'} —{' '}
                    {formatRupiah(w.balance)}
                  </option>
                ))}
              </select>
            </div>

            {/* Rincian Pengeluaran Hari Ini — Pilih Kategori Fleksibel */}
            <div className="space-y-2.5 rounded-xl border border-stone-200/70 bg-stone-50/70 p-3 dark:border-stone-800 dark:bg-[#161311]">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="block text-xs font-semibold text-[#1C1917] dark:text-stone-200">
                    Pengeluaran Hari Ini (Opsional)
                  </span>
                  <span className="text-[10px] text-stone-500 dark:text-stone-400">
                    {recapIncomeMode === 'net'
                      ? 'Masuk ke Analisa saja (tidak potong dana bersih)'
                      : 'Otomatis dipotong dari pendapatan kotor'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleAddRecapExpense()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-stone-200/70 bg-white px-2 py-1 text-[11px] font-semibold text-[#C2410C] transition hover:border-[#F97316]/50 active:scale-[0.98] dark:border-stone-700 dark:bg-[#1F1B18] dark:text-[#FB923C]"
                >
                  <PlusIcon className="h-3 w-3" />
                  Item
                </button>
              </div>

              {/* Quick 1-Tap Category Pills */}
              <div className="flex flex-wrap gap-1.5">
                {expenseCategories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleAddRecapExpense(cat.id)}
                    className="inline-flex items-center gap-1 rounded-full border border-stone-200/70 bg-white px-2 py-0.5 text-[11px] font-medium text-stone-600 transition hover:border-[#F97316] hover:text-[#C2410C] active:scale-[0.97] dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-300"
                  >
                    <CategoryIcon name={cat.icon} className="h-3 w-3" />
                    <span>+ {cat.name.split('/')[0].trim()}</span>
                  </button>
                ))}
              </div>

              {recapExpenses.length > 0 && (
                <div className="space-y-2 pt-0.5">
                  {recapExpenses.map((row) => {
                    const cat = categoryById.get(row.categoryId);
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
                            aria-label="Pilih kategori pengeluaran harian"
                            value={row.categoryId}
                            onChange={(e) =>
                              handleUpdateRecapExpense(row.rowId, {
                                categoryId: e.target.value,
                              })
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
                              aria-label="Nominal pengeluaran harian"
                              value={formatInputRupiah(row.amount)}
                              onChange={(e) =>
                                handleUpdateRecapExpense(row.rowId, {
                                  amount: parseRupiahInput(e.target.value),
                                })
                              }
                              placeholder="0"
                              className="tabular-nums w-full rounded-lg border border-stone-200/70 bg-stone-50/80 py-1.5 pr-2 pl-6 text-xs font-bold text-red-600 dark:border-stone-700 dark:bg-[#161311] dark:text-red-400"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveRecapExpense(row.rowId)}
                            aria-label="Hapus item pengeluaran"
                            className="rounded-lg p-1 text-stone-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/40"
                          >
                            <TrashIcon className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={row.note}
                          onChange={(e) =>
                            handleUpdateRecapExpense(row.rowId, { note: e.target.value })
                          }
                          placeholder="Detail singkat (opsional, mis. Pertalite 2L)"
                          className="w-full rounded-lg border border-stone-200/70 bg-stone-50/60 px-2.5 py-1 text-[11px] text-[#1C1917] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-200"
                        />
                      </div>
                    );
                  })}

                  <div className="flex items-center justify-between px-1 text-[11px]">
                    <span className="text-stone-500 dark:text-stone-400">
                      Total Pengeluaran ({recapExpenses.length} item)
                    </span>
                    <span className="tabular-nums font-bold text-red-600 dark:text-red-400">
                      {formatRupiah(totalRecapExpense)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <input
              type="text"
              value={recapNote}
              onChange={(e) => setRecapNote(e.target.value)}
              placeholder="Catatan hari ini (opsional)"
              className="w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-3 py-2 text-xs text-[#1C1917] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
            />

            {/* Live Preview */}
            {(recapAmount > 0 || totalRecapExpense > 0) && (
              <div className="rounded-xl bg-[#FFF7ED]/80 px-3 py-2 text-[11px] font-medium text-[#9A3412] dark:bg-orange-950/40 dark:text-orange-200">
                {recapIncomeMode === 'net' ? (
                  <>
                    {isPrimaryVaultWallet(effectiveRecapWalletId)
                      ? `Bank Jago bertambah +${formatRupiah(recapAmount)}`
                      : `Tercatat ${formatRupiah(recapAmount)} (saldo dompet non-Jago tidak berubah otomatis)`}
                    {totalRecapExpense > 0
                      ? ` · Pengeluaran analisa ${formatRupiah(totalRecapExpense)} (est. kotor ${formatRupiah(recapAmount + totalRecapExpense)})`
                      : ''}
                  </>
                ) : (
                  <>
                    Kotor {formatRupiah(recapAmount)} − Keluar{' '}
                    {formatRupiah(totalRecapExpense)} = Bersih{' '}
                    <strong>{formatRupiah(recapAmount - totalRecapExpense)}</strong>
                  </>
                )}
              </div>
            )}

            {recapError && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">{recapError}</p>
            )}

            <button
              type="submit"
              className="w-full rounded-xl bg-[#C2410C] py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#9A3412] active:scale-[0.98]"
            >
              Simpan Rekap Harian
            </button>

            {savedFeedback && (
              <p role="status" className="text-center text-xs font-medium text-emerald-600 dark:text-emerald-400">
                ✓ {savedFeedback}
              </p>
            )}
          </div>
        </form>
      )}

      {/* Mode 2: Quick Presets + Manual Form */}
      {entryMode === 'manual' && (
        <>
      {/* Quick Preset 1-Tap Bar */}
      <section aria-label="Preset Cepat 1-Tap">
        <h2 className="text-xs font-medium text-stone-500 dark:text-stone-400">
          Preset Cepat
        </h2>
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
          {QUICK_PRESETS.map((preset) => {
            const active = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition active:scale-[0.98] ${
                  active
                    ? 'border-[#C2410C] bg-[#C2410C] text-white shadow-xs'
                    : 'border-stone-200/70 bg-white text-[#1C1917] hover:border-stone-300 dark:border-stone-800 dark:bg-[#1F1B18] dark:text-stone-200 dark:hover:border-stone-700'
                }`}
              >
                <CategoryIcon name={preset.icon} className="h-3.5 w-3.5" />
                <span>{preset.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Form Input Transaksi */}
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        className="rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
            {editingTx ? 'Edit Transaksi' : 'Catat Transaksi'}
          </h2>
          {editingTx && (
            <button
              type="button"
              onClick={resetFormForNextEntry}
              className="rounded-lg px-2 py-1 text-xs font-medium text-[#C2410C] transition hover:bg-[#FFF7ED] active:scale-[0.98] dark:text-[#FB923C] dark:hover:bg-orange-950/40"
            >
              Batal Edit
            </button>
          )}
        </div>

        {/* Toggle Masuk / Keluar / Transfer */}
        <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl border border-stone-200/70 bg-stone-50/80 p-1 dark:border-stone-800 dark:bg-[#161311]">
          {([
            { id: 'income', label: 'Masuk', activeClass: 'bg-emerald-700 text-white' },
            { id: 'expense', label: 'Keluar', activeClass: 'bg-red-600 text-white' },
            { id: 'transfer', label: 'Transfer', activeClass: 'bg-[#C2410C] text-white' },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => switchType(tab.id)}
              className={`rounded-lg py-2 text-xs font-semibold transition active:scale-[0.98] ${
                txType === tab.id
                  ? `${tab.activeClass} shadow-xs`
                  : 'text-stone-500 hover:text-[#1C1917] dark:text-stone-400 dark:hover:text-stone-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="mt-4 space-y-4">
          {/* Input Nominal Besar */}
          <div>
            <label htmlFor="tx-amount" className="block text-xs font-medium text-stone-500 dark:text-stone-400">
              Nominal
            </label>
            <div className="relative mt-1">
              <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-base font-semibold text-stone-400">
                Rp
              </span>
              <input
                ref={amountInputRef}
                id="tx-amount"
                type="text"
                inputMode="numeric"
                value={formatInputRupiah(amount)}
                onChange={(e) => {
                  setAmount(parseRupiahInput(e.target.value));
                  setFormError('');
                }}
                placeholder="0"
                className={`tabular-nums w-full rounded-xl border border-stone-200/70 bg-stone-50/80 py-3 pr-4 pl-11 text-2xl font-bold placeholder:text-stone-400/70 focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:focus:border-[#FB923C] ${
                  txType === 'income'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : txType === 'expense'
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-[#C2410C] dark:text-[#FB923C]'
                }`}
              />
            </div>
          </div>

          {/* Tanggal & Jam */}
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label htmlFor="tx-date" className="block text-xs font-medium text-stone-500 dark:text-stone-400">
                Tanggal
              </label>
              <input
                id="tx-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="tabular-nums mt-1 w-full min-w-0 rounded-xl border border-stone-200/70 bg-stone-50/80 px-2.5 py-2 text-xs font-medium text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="tx-time" className="block text-xs font-medium text-stone-500 dark:text-stone-400">
                Jam
              </label>
              <input
                id="tx-time"
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="tabular-nums mt-1 w-full min-w-0 rounded-xl border border-stone-200/70 bg-stone-50/80 px-2.5 py-2 text-xs font-medium text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
              />
            </div>
          </div>

          {/* Pemilih Dompet (& Dompet Tujuan jika transfer) */}
          <div className={txType === 'transfer' ? 'grid grid-cols-2 gap-3' : ''}>
            <div className="min-w-0">
              <label htmlFor="tx-wallet" className="block text-xs font-medium text-stone-500 dark:text-stone-400">
                {txType === 'transfer' ? 'Dari Dompet' : 'Dompet'}
              </label>
              <select
                id="tx-wallet"
                value={effectiveWalletId}
                onChange={(e) => {
                  const nextFrom = e.target.value;
                  setWalletId(nextFrom);
                  if (!editingTx) {
                    setAffectsWallet(defaultAffectsWalletFor(txType, nextFrom));
                  }
                  if (txType === 'transfer' && nextFrom === effectiveToWalletId) {
                    setToWalletId(findOtherWallet(wallets, nextFrom));
                  }
                }}
                className="mt-1 w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-3 py-2.5 text-xs font-medium text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({formatRupiah(w.balance)})
                  </option>
                ))}
              </select>
            </div>

            {txType === 'transfer' && (
              <div className="min-w-0">
                <label htmlFor="tx-to-wallet" className="block text-xs font-medium text-stone-500 dark:text-stone-400">
                  Ke Dompet
                </label>
                {wallets.length < 2 ? (
                  <p className="mt-1 rounded-xl border border-amber-200 bg-amber-50/80 px-2.5 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                    Minimal 2 dompet untuk transfer.
                  </p>
                ) : (
                  <select
                    id="tx-to-wallet"
                    value={effectiveToWalletId}
                    onChange={(e) => setToWalletId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-3 py-2.5 text-xs font-medium text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
                  >
                    {wallets
                      .filter((w) => w.id !== effectiveWalletId)
                      .map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({formatRupiah(w.balance)})
                        </option>
                      ))}
                  </select>
                )}
              </div>
            )}
          </div>

          {/* Bank Jago Vault Guard & Non-Jago Sync Option */}
          {txType === 'transfer' && isPrimaryVaultWallet(effectiveWalletId) && (
            <p className="rounded-xl border border-amber-300/80 bg-amber-50/80 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              <strong>Mode Darurat:</strong> Mengalihkan dana dari Bank Jago (Brankas Target) ke
              dompet lain.
            </p>
          )}

          {txType !== 'transfer' && (
            <div className="rounded-xl border border-stone-200/70 bg-stone-50/80 p-3 dark:border-stone-800 dark:bg-[#161311]">
              {isPrimaryVaultWallet(effectiveWalletId) && txType === 'expense' && (
                <p className="mb-2 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                  Bank Jago khusus Brankas Target. Untuk bayar target gunakan Tab Target; aktifkan
                  di bawah hanya jika pengeluaran darurat.
                </p>
              )}
              <label className="flex items-start gap-2 text-xs text-[#1C1917] dark:text-stone-200">
                <input
                  type="checkbox"
                  checked={affectsWallet}
                  onChange={(e) => setAffectsWallet(e.target.checked)}
                  className="mt-0.5 accent-[#C2410C]"
                />
                <span>
                  <strong className="font-semibold">
                    {isPrimaryVaultWallet(effectiveWalletId)
                      ? txType === 'expense'
                        ? 'Konfirmasi potong saldo Bank Jago (Darurat)'
                        : 'Tambahkan langsung ke saldo Bank Jago'
                      : 'Ikut ubah saldo dompet ini otomatis'}
                  </strong>
                  <span className="mt-0.5 block text-[11px] text-stone-500 dark:text-stone-400">
                    {affectsWallet
                      ? 'Saldo dompet langsung berubah saat transaksi disimpan.'
                      : 'Catat untuk Riwayat & Analisa saja — saldo dompet tidak dipotong/ditambah lagi.'}
                  </span>
                </span>
              </label>
            </div>
          )}

          {/* Gentle low-balance clamp warning */}
          {clampCheck.clamped && (
            <p
              role="alert"
              className="rounded-xl border border-amber-300/80 bg-amber-50/80 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
            >
              Saldo <strong>{clampCheck.walletName}</strong> tersisa{' '}
              <span className="tabular-nums font-semibold">{formatRupiah(clampCheck.available)}</span>{' '}
              (kurang <span className="tabular-nums font-semibold">{formatRupiah(clampCheck.shortage)}</span>) — akan menjadi Rp0.
            </p>
          )}

          {/* Pemilih Kategori dengan Icon + Tambah/Edit Custom */}
          {txType !== 'transfer' && (
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
                  Kategori
                </span>
                <div className="flex items-center gap-3">
                  {selectedCategory && selectedCategory.type === txType && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCategory(selectedCategory);
                        setCatModalOpen(true);
                      }}
                      className="text-xs font-medium text-stone-500 transition hover:text-[#1C1917] active:scale-[0.98] dark:text-stone-400 dark:hover:text-stone-200"
                    >
                      Edit
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCategory(null);
                      setCatModalOpen(true);
                    }}
                    className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#C2410C] transition hover:underline active:scale-[0.98] dark:text-[#FB923C]"
                  >
                    <PlusIcon className="h-3 w-3" />
                    Kategori
                  </button>
                </div>
              </div>

              <div className="mt-2 grid grid-cols-2 items-stretch gap-2">
                {visibleCategories.map((cat) => {
                  const active = cat.id === categoryId;
                  const style = CATEGORY_COLOR_STYLES[cat.color];
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryId(cat.id)}
                      className={`flex min-w-0 items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs font-medium transition active:scale-[0.98] ${
                        active
                          ? 'border-[#F97316] bg-[#FFF7ED] text-[#1C1917] dark:border-[#FB923C] dark:bg-orange-950/35 dark:text-stone-100'
                          : 'border-stone-200/70 bg-stone-50/70 text-[#1C1917] hover:border-stone-300 dark:border-stone-800 dark:bg-[#161311] dark:text-stone-300'
                      }`}
                    >
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${style.badge}`}>
                        <CategoryIcon name={cat.icon} className="h-3.5 w-3.5" />
                      </span>
                      <span className="truncate">{cat.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Optional Day Status on Income */}
          {txType === 'income' && (
            <div>
              <label htmlFor="tx-day-status" className="block text-xs font-medium text-stone-500 dark:text-stone-400">
                Status Hari
              </label>
              <select
                id="tx-day-status"
                value={dayStatus}
                onChange={(e) => setDayStatus(e.target.value as DayStatus | '')}
                className="mt-1 w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-3 py-2 text-xs font-medium text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
              >
                <option value="">Tanpa status</option>
                {DAY_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Catatan */}
          <div>
            <label htmlFor="tx-note" className="block text-xs font-medium text-stone-500 dark:text-stone-400">
              Catatan
            </label>
            <input
              id="tx-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Catatan singkat (opsional)"
              className="mt-1 w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-3 py-2 text-sm text-[#1C1917] placeholder:text-stone-400 focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
            />
          </div>

          {formError && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400">{formError}</p>
          )}

          <button
            type="submit"
            className="w-full rounded-xl bg-[#C2410C] py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#9A3412] active:scale-[0.98]"
          >
            {editingTx ? 'Perbarui Transaksi' : 'Simpan Transaksi'}
          </button>

          {savedFeedback && (
            <p role="status" className="text-center text-xs font-medium text-emerald-600 dark:text-emerald-400">
              ✓ {savedFeedback}
            </p>
          )}
        </div>
      </form>
        </>
      )}

      {/* Riwayat Keseluruhan */}
      <section aria-label="Riwayat Transaksi" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
            Riwayat <span className="tabular-nums font-normal text-stone-500 dark:text-stone-400">({filteredTotals.count})</span>
          </h2>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setFilter(DEFAULT_TRANSACTION_FILTER);
                setShowDateRange(false);
              }}
              className="text-xs font-semibold text-[#C2410C] transition hover:underline active:scale-[0.98] dark:text-[#FB923C]"
            >
              Reset Filter
            </button>
          )}
        </div>

        {/* Type Filter Pills */}
        <div className="grid grid-cols-4 gap-1 rounded-xl border border-stone-200/70 bg-white p-1 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]">
          {([
            { id: 'all', label: 'Semua' },
            { id: 'income', label: 'Masuk' },
            { id: 'expense', label: 'Keluar' },
            { id: 'transfer', label: 'Transfer' },
          ] as const).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilter((prev) => ({ ...prev, type: pill.id }))}
              className={`rounded-lg py-1.5 text-xs font-semibold transition active:scale-[0.98] ${
                filter.type === pill.id
                  ? 'bg-[#C2410C] text-white'
                  : 'text-stone-500 hover:text-[#1C1917] dark:text-stone-400 dark:hover:text-stone-200'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        {/* Search */}
        <input
          type="search"
          value={filter.query}
          onChange={(e) => setFilter((prev) => ({ ...prev, query: e.target.value }))}
          placeholder="Cari transaksi..."
          className="w-full rounded-xl border border-stone-200/70 bg-white px-3 py-2 text-sm text-[#1C1917] placeholder:text-stone-400 focus:border-[#F97316] focus:outline-none dark:border-stone-800 dark:bg-[#1F1B18] dark:text-stone-100"
        />

        {/* Month, Category, Wallet Filters */}
        <div className="grid grid-cols-3 gap-2">
          <select
            aria-label="Filter bulan"
            value={filter.month}
            onChange={(e) => setFilter((prev) => ({ ...prev, month: e.target.value }))}
            className="w-full min-w-0 rounded-xl border border-stone-200/70 bg-white px-2 py-1.5 text-xs font-medium text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-800 dark:bg-[#1F1B18] dark:text-stone-200"
          >
            <option value="ALL">Semua Bulan</option>
            {availableMonths.map((month) => (
              <option key={month} value={month}>
                {formatMonthLabel(month)}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter kategori"
            value={filter.categoryId}
            onChange={(e) => setFilter((prev) => ({ ...prev, categoryId: e.target.value }))}
            className="w-full min-w-0 rounded-xl border border-stone-200/70 bg-white px-2 py-1.5 text-xs font-medium text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-800 dark:bg-[#1F1B18] dark:text-stone-200"
          >
            <option value="ALL">Semua Kategori</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter dompet"
            value={filter.walletId}
            onChange={(e) => setFilter((prev) => ({ ...prev, walletId: e.target.value }))}
            className="w-full min-w-0 rounded-xl border border-stone-200/70 bg-white px-2 py-1.5 text-xs font-medium text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-800 dark:bg-[#1F1B18] dark:text-stone-200"
          >
            <option value="ALL">Semua Dompet</option>
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>

        {/* Optional Date Range Toggle */}
        <div>
          <button
            type="button"
            onClick={() => setShowDateRange((v) => !v)}
            className="text-xs font-medium text-stone-500 transition hover:text-[#C2410C] dark:text-stone-400 dark:hover:text-[#FB923C]"
          >
            {showDateRange || filter.dateFrom || filter.dateTo
              ? '▾ Tutup Rentang Tanggal'
              : '▸ Rentang Tanggal'}
          </button>
          {(showDateRange || filter.dateFrom || filter.dateTo) && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <input
                type="date"
                aria-label="Dari tanggal"
                value={filter.dateFrom}
                onChange={(e) => setFilter((prev) => ({ ...prev, dateFrom: e.target.value }))}
                className="tabular-nums w-full min-w-0 rounded-xl border border-stone-200/70 bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-800 dark:bg-[#1F1B18] dark:text-stone-200"
              />
              <input
                type="date"
                aria-label="Sampai tanggal"
                value={filter.dateTo}
                onChange={(e) => setFilter((prev) => ({ ...prev, dateTo: e.target.value }))}
                className="tabular-nums w-full min-w-0 rounded-xl border border-stone-200/70 bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-800 dark:bg-[#1F1B18] dark:text-stone-200"
              />
            </div>
          )}
        </div>

        {/* Filtered Totals Strip */}
        {filteredTotals.count > 0 && (
          <div className="grid grid-cols-3 gap-2 rounded-2xl border border-stone-200/70 bg-white p-3 text-center shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]">
            <div className="min-w-0">
              <span className="block text-xs text-stone-500 dark:text-stone-400">Masuk</span>
              <span className="tabular-nums block truncate text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {formatRupiah(filteredTotals.totalIncome)}
              </span>
            </div>
            <div className="min-w-0">
              <span className="block text-xs text-stone-500 dark:text-stone-400">Keluar</span>
              <span className="tabular-nums block truncate text-xs font-semibold text-red-600 dark:text-red-400">
                {formatRupiah(filteredTotals.totalExpense)}
              </span>
            </div>
            <div className="min-w-0">
              <span className="block text-xs text-stone-500 dark:text-stone-400">Netto</span>
              <span
                className={`tabular-nums block truncate text-xs font-semibold ${
                  filteredTotals.net >= 0
                    ? 'text-[#1C1917] dark:text-stone-100'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {formatRupiah(filteredTotals.net)}
              </span>
            </div>
          </div>
        )}

        {/* Date-Grouped All-Time List */}
        {groupedByDate.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300/80 bg-white/70 p-6 text-center dark:border-stone-800 dark:bg-[#1F1B18]/60">
            <p className="text-sm font-semibold text-[#1C1917] dark:text-stone-300">
              Belum ada transaksi
            </p>
            {hasActiveFilter && (
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                Ubah atau reset filter di atas.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {groupedByDate.map((group) => (
              <div key={group.date} className="space-y-2">
                <div className="flex items-center justify-between px-1 text-xs">
                  <span className="font-semibold text-[#1C1917] dark:text-stone-200">
                    {formatIndonesianDate(group.date)}
                  </span>
                  <span className="tabular-nums text-xs text-stone-500 dark:text-stone-400">
                    {group.totalIncome > 0 && (
                      <span className="font-medium text-emerald-600 dark:text-emerald-400">
                        +{formatRupiah(group.totalIncome)}
                      </span>
                    )}
                    {group.totalIncome > 0 && group.totalExpense > 0 && ' · '}
                    {group.totalExpense > 0 && (
                      <span className="font-medium text-red-600 dark:text-red-400">
                        -{formatRupiah(group.totalExpense)}
                      </span>
                    )}
                  </span>
                </div>

                <div className="divide-y divide-stone-200/70 overflow-hidden rounded-2xl border border-stone-200/70 bg-white shadow-xs dark:divide-stone-800 dark:border-stone-800 dark:bg-[#1F1B18]">
                  {group.transactions.map((tx) => {
                    const cat = categoryById.get(tx.categoryId);
                    const fromWallet = walletById.get(tx.walletId)?.name ?? tx.walletId;
                    const toWallet = tx.toWalletId
                      ? (walletById.get(tx.toWalletId)?.name ?? tx.toWalletId)
                      : '';
                    const isConfirming = confirmDeleteId === tx.id;
                    const catStyle = cat
                      ? CATEGORY_COLOR_STYLES[cat.color]
                      : CATEGORY_COLOR_STYLES.orange;

                    return (
                      <article key={tx.id} className="p-3.5">
                        <div className="flex items-start gap-3">
                          <span
                            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                              tx.type === 'transfer'
                                ? 'bg-[#FFF7ED] text-[#C2410C] dark:bg-orange-950/50 dark:text-[#FB923C]'
                                : catStyle.badge
                            }`}
                          >
                            {tx.type === 'transfer' ? (
                              <TransferIcon className="h-4 w-4" />
                            ) : (
                              <CategoryIcon name={cat?.icon ?? 'tag'} className="h-4 w-4" />
                            )}
                          </span>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-[#1C1917] dark:text-stone-100">
                                  {tx.type === 'transfer'
                                    ? `${fromWallet} → ${toWallet}`
                                    : (cat?.name ?? 'Kategori')}
                                </p>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
                                  <span className="tabular-nums">{tx.time}</span>
                                  <span>·</span>
                                  <span>
                                    {tx.type === 'transfer' ? 'Transfer' : fromWallet}
                                  </span>
                                  {tx.dayStatus && (
                                    <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[11px] font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-300">
                                      {tx.dayStatus}
                                    </span>
                                  )}
                                  {tx.targetId && (
                                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                      Target
                                    </span>
                                  )}
                                  {tx.affectsWallet === false && (
                                    <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-500 dark:bg-stone-800 dark:text-stone-400">
                                      Analisa
                                    </span>
                                  )}
                                </div>
                              </div>

                              <p
                                className={`tabular-nums shrink-0 text-right text-sm font-bold ${
                                  tx.type === 'income'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : tx.type === 'expense'
                                      ? 'text-red-600 dark:text-red-400'
                                      : 'text-[#C2410C] dark:text-[#FB923C]'
                                }`}
                              >
                                {tx.type === 'income'
                                  ? '+'
                                  : tx.type === 'expense'
                                    ? '-'
                                    : ''}
                                {formatRupiah(tx.amount)}
                              </p>
                            </div>

                            {tx.note && (
                              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                                {tx.note}
                              </p>
                            )}

                            <div className="mt-2 flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => handleEditTx(tx)}
                                className="rounded-lg px-2 py-0.5 text-xs font-medium text-stone-500 transition hover:bg-stone-100 hover:text-[#1C1917] active:scale-[0.98] dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-200"
                              >
                                Edit
                              </button>
                              {isConfirming ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteTx(tx.id)}
                                    className="rounded-lg bg-red-600 px-2.5 py-0.5 text-xs font-semibold text-white transition hover:bg-red-700 active:scale-[0.98]"
                                  >
                                    Hapus?
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="rounded-lg px-2 py-0.5 text-xs font-medium text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800"
                                  >
                                    Batal
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(tx.id)}
                                  className="rounded-lg px-2 py-0.5 text-xs font-medium text-red-600 transition hover:bg-red-50 active:scale-[0.98] dark:text-red-400 dark:hover:bg-red-950/40"
                                >
                                  Hapus
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {catModalOpen && txType !== 'transfer' && (
        <CategoryModal
          initialType={txType}
          editingCategory={editingCategory}
          onSave={(input) => {
            onUpsertCategory(input);
          }}
          onClose={() => {
            setCatModalOpen(false);
            setEditingCategory(null);
          }}
        />
      )}

      {multiWalletOpen && (
        <MultiWalletSplitModal
          today={today}
          wallets={wallets}
          categories={categories}
          onSubmitBatch={(txs, summaryText) => {
            onAddBatchTransactions(txs);
            setSavedFeedback(summaryText);
          }}
          onClose={() => setMultiWalletOpen(false)}
        />
      )}
    </div>
  );
}

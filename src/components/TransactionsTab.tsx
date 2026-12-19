import { useMemo, useRef, useState, type FormEvent } from 'react';
import type {
  AppSettings,
  Category,
  CategoryIconKey,
  DayStatus,
  Transaction,
  TransactionType,
  Wallet,
} from '../types';
import {
  formatRupiah,
  isPrimaryVaultWallet,
  PRIMARY_VAULT_WALLET_ID,
  resolveDailyTargetForDate,
} from '../utils/finance';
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
} from './Icons';

interface TransactionsTabProps {
  today: string;
  settings: AppSettings;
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
  categoryId: string;
  walletId: string;
  note: string;
  dayStatus?: DayStatus;
}

const QUICK_PRESETS: readonly QuickPreset[] = [
  {
    id: 'p-narik',
    label: 'Narik',
    icon: 'bike',
    type: 'income',
    categoryId: 'cat-shopee',
    walletId: PRIMARY_VAULT_WALLET_ID,
    note: '',
    dayStatus: 'Narik',
  },
  {
    id: 'p-bensin',
    label: 'Bensin',
    icon: 'fuel',
    type: 'expense',
    categoryId: 'cat-operational',
    walletId: 'cash',
    note: 'Bensin',
  },
  {
    id: 'p-makan',
    label: 'Makan',
    icon: 'utensils',
    type: 'expense',
    categoryId: 'cat-food',
    walletId: 'cash',
    note: 'Makan',
  },
  {
    id: 'p-parkir',
    label: 'Parkir',
    icon: 'car',
    type: 'expense',
    categoryId: 'cat-operational',
    walletId: 'cash',
    note: 'Parkir',
  },
  {
    id: 'p-servis',
    label: 'Servis',
    icon: 'wrench',
    type: 'expense',
    categoryId: 'cat-service',
    walletId: 'cash',
    note: 'Servis',
  },
];

const QUICK_AMOUNTS = [10000, 20000, 50000, 100000] as const;

function makeId(prefix = 'tx'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function findWallet(wallets: readonly Wallet[], preferredId: string): string {
  return wallets.find((w) => w.id === preferredId)?.id ?? wallets[0]?.id ?? 'cash';
}

function findOtherWallet(wallets: readonly Wallet[], excludeId: string): string {
  return wallets.find((w) => w.id !== excludeId)?.id ?? '';
}

function findCategory(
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
  settings,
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

  // 2 clear modes only: Catat Cepat (default) | Tutup Hari (night recap)
  const [mode, setMode] = useState<'quick' | 'close-day'>('quick');

  // --- Mode 1: Catat Cepat ---
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [amount, setAmount] = useState(0);
  const [date, setDate] = useState(today);
  const [time, setTime] = useState(() => getCurrentTimeHHMM());
  const [showDateTime, setShowDateTime] = useState(false);
  const [walletId, setWalletId] = useState(() => findWallet(wallets, 'cash'));
  const [toWalletId, setToWalletId] = useState(() =>
    findOtherWallet(wallets, findWallet(wallets, 'cash')),
  );
  const [categoryId, setCategoryId] = useState(() =>
    findCategory(categories, 'cat-operational', 'expense'),
  );
  const [note, setNote] = useState('');
  const [dayStatus, setDayStatus] = useState<DayStatus | ''>('');
  const [affectsWallet, setAffectsWallet] = useState(true);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');

  // --- Mode 2: Tutup Hari ---
  const [closeAmount, setCloseAmount] = useState(0);
  const [closeDate, setCloseDate] = useState(today);
  const [closeWalletId, setCloseWalletId] = useState(() =>
    findWallet(wallets, PRIMARY_VAULT_WALLET_ID),
  );
  const [closeNote, setCloseNote] = useState('');
  const [showCloseExpenses, setShowCloseExpenses] = useState(false);
  const [closeExpensesDeductWallet, setCloseExpensesDeductWallet] = useState(false);
  const [closeExpenses, setCloseExpenses] = useState<
    { rowId: string; categoryId: string; walletId: string; amount: number }[]
  >([]);
  const [closeError, setCloseError] = useState('');

  const [savedFeedback, setSavedFeedback] = useState('');

  // Category modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);

  // History filters
  const [filter, setFilter] = useState<TransactionFilter>(() => ({
    ...DEFAULT_TRANSACTION_FILTER,
    ...(initialFilter ?? {}),
  }));
  const [showFilters, setShowFilters] = useState(
    Boolean(initialFilter?.dateFrom || initialFilter?.dateTo),
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const walletById = useMemo(() => new Map(wallets.map((w) => [w.id, w])), [wallets]);

  const visibleCategories = useMemo(
    () => (txType === 'transfer' ? [] : categories.filter((c) => c.type === txType)),
    [categories, txType],
  );
  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories],
  );

  const todayTarget = useMemo(
    () => resolveDailyTargetForDate(today, settings),
    [today, settings],
  );

  const closeDateTarget = useMemo(
    () => resolveDailyTargetForDate(closeDate || today, settings),
    [closeDate, today, settings],
  );

  const todayNet = useMemo(() => {
    let inc = 0;
    let exp = 0;
    for (const tx of transactions) {
      if (tx.date !== today || tx.type === 'transfer') continue;
      if (tx.type === 'expense' && tx.targetId) continue;
      if (tx.type === 'income') inc += tx.amount;
      if (tx.type === 'expense') exp += tx.amount;
    }
    return inc - exp;
  }, [transactions, today]);

  const effectiveWalletId = wallets.some((w) => w.id === walletId)
    ? walletId
    : (wallets[0]?.id ?? '');
  const effectiveToWalletId =
    wallets.some((w) => w.id === toWalletId) && toWalletId !== effectiveWalletId
      ? toWalletId
      : findOtherWallet(wallets, effectiveWalletId);
  const effectiveCloseWalletId = wallets.some((w) => w.id === closeWalletId)
    ? closeWalletId
    : findWallet(wallets, PRIMARY_VAULT_WALLET_ID);

  const selectedCategory = categoryById.get(categoryId) ?? null;

  const clampCheck = useMemo(
    () =>
      willClampWalletBalance(
        wallets,
        {
          type: txType,
          amount,
          walletId: effectiveWalletId,
          affectsWallet: txType === 'transfer' ? true : affectsWallet,
        },
        editingTx,
      ),
    [wallets, txType, effectiveWalletId, amount, editingTx, affectsWallet],
  );

  const availableMonths = useMemo(
    () => getTransactionAvailableMonths(transactions, today),
    [transactions, today],
  );
  const filteredTransactions = useMemo(
    () => filterTransactions(transactions, filter, categories, wallets),
    [transactions, filter, categories, wallets],
  );
  const filteredTotals = useMemo(
    () => summarizeFilteredTransactions(filteredTransactions),
    [filteredTransactions],
  );
  const groupedByDate = useMemo(
    () => groupTransactionsByDate(filteredTransactions),
    [filteredTransactions],
  );

  const hasActiveFilter =
    filter.type !== 'all' ||
    filter.categoryId !== 'ALL' ||
    filter.walletId !== 'ALL' ||
    filter.month !== 'ALL' ||
    filter.dateFrom !== '' ||
    filter.dateTo !== '' ||
    filter.query.trim() !== '';

  function defaultSyncFor(nextType: TransactionType, nextWalletId: string): boolean {
    if (nextType === 'transfer') return true;
    // Protect Bank Jago from accidental expense deduction unless explicitly toggled on
    if (nextType === 'expense' && isPrimaryVaultWallet(nextWalletId)) return false;
    return true;
  }

  function switchType(nextType: TransactionType) {
    setTxType(nextType);
    setActivePresetId(null);
    setFormError('');
    setSavedFeedback('');
    if (nextType === 'income') {
      const nextW = findWallet(wallets, PRIMARY_VAULT_WALLET_ID);
      setWalletId(nextW);
      setCategoryId(findCategory(categories, 'cat-shopee', 'income'));
      if (!editingTx) setAffectsWallet(defaultSyncFor('income', nextW));
    } else if (nextType === 'expense') {
      const nextW = findWallet(wallets, 'cash');
      setWalletId(nextW);
      setCategoryId(findCategory(categories, 'cat-operational', 'expense'));
      setDayStatus('');
      if (!editingTx) setAffectsWallet(defaultSyncFor('expense', nextW));
    } else {
      const fromW = findWallet(wallets, 'cash');
      setWalletId(fromW);
      setToWalletId(findWallet(wallets, PRIMARY_VAULT_WALLET_ID) === fromW ? findOtherWallet(wallets, fromW) : findWallet(wallets, PRIMARY_VAULT_WALLET_ID));
      setDayStatus('');
      setAffectsWallet(true);
    }
  }

  function applyPreset(preset: QuickPreset) {
    setEditingTx(null);
    setActivePresetId(preset.id);
    setTxType(preset.type);
    const nextW = findWallet(wallets, preset.walletId);
    setWalletId(nextW);
    setCategoryId(findCategory(categories, preset.categoryId, preset.type));
    setNote(preset.note);
    setDayStatus(preset.dayStatus ?? '');
    setAffectsWallet(defaultSyncFor(preset.type, nextW));
    setDate(today);
    setTime(getCurrentTimeHHMM());
    setFormError('');
    setSavedFeedback('');
    amountInputRef.current?.focus();
  }

  function resetQuickForm() {
    setEditingTx(null);
    setAmount(0);
    setTime(getCurrentTimeHHMM());
    setNote('');
    setActivePresetId(null);
    setFormError('');
  }

  function handleEditTx(tx: Transaction) {
    setMode('quick');
    setEditingTx(tx);
    setTxType(tx.type);
    setAmount(tx.amount);
    setDate(tx.date);
    setTime(tx.time);
    setShowDateTime(true);
    setWalletId(tx.walletId);
    setToWalletId(tx.toWalletId ?? findOtherWallet(wallets, tx.walletId));
    setCategoryId(tx.categoryId);
    setNote(tx.note);
    setDayStatus(tx.dayStatus ?? '');
    setAffectsWallet(tx.affectsWallet !== false);
    setActivePresetId(null);
    setFormError('');
    setSavedFeedback('');
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleQuickSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    setSavedFeedback('');

    if (amount <= 0) {
      setFormError('Isi nominal lebih dari Rp0.');
      return;
    }
    if (txType === 'transfer') {
      if (!effectiveToWalletId || effectiveToWalletId === effectiveWalletId) {
        setFormError('Pilih dompet tujuan yang berbeda.');
        return;
      }
    } else if (!categoryId) {
      setFormError('Pilih kategori.');
      return;
    }

    const nextTx: Transaction = {
      id: editingTx ? editingTx.id : makeId('tx'),
      type: txType,
      amount,
      date: date || today,
      time: time || getCurrentTimeHHMM(),
      categoryId: txType === 'transfer' ? '' : categoryId,
      walletId: effectiveWalletId,
      note: note.trim(),
      affectsWallet: txType === 'transfer' ? true : affectsWallet,
    };

    if (txType === 'transfer') {
      nextTx.toWalletId = effectiveToWalletId;
    } else if (txType === 'income' && dayStatus) {
      nextTx.dayStatus = dayStatus;
    }

    if (editingTx) {
      onUpdateTransaction(editingTx.id, nextTx);
      setSavedFeedback('Transaksi diperbarui');
    } else {
      onAddTransaction(nextTx);
      setSavedFeedback(
        `${txType === 'income' ? '+' : txType === 'expense' ? '-' : ''}${formatRupiah(amount)} tersimpan`,
      );
    }
    resetQuickForm();
  }

  function handleAddCloseExpenseRow() {
    setShowCloseExpenses(true);
    setCloseExpenses((prev) => [
      ...prev,
      {
        rowId: makeId('exp'),
        categoryId: findCategory(categories, 'cat-operational', 'expense'),
        walletId: findWallet(wallets, 'cash'),
        amount: 0,
      },
    ]);
  }

  function handleCloseDaySubmit(e: FormEvent) {
    e.preventDefault();
    setCloseError('');
    setSavedFeedback('');

    const validExpenses = showCloseExpenses
      ? closeExpenses.filter((item) => item.amount > 0)
      : [];

    if (closeAmount <= 0 && validExpenses.length === 0) {
      setCloseError('Isi nominal bersih hari ini terlebih dahulu.');
      return;
    }

    const nowTime = getCurrentTimeHHMM();
    const cleanNote = closeNote.trim();
    const targetDayStatus: DayStatus = closeDateTarget.isOffDay ? 'Bonus Narik Minggu' : 'Narik';
    const batch: Transaction[] = [];

    if (closeAmount > 0) {
      batch.push({
        id: makeId('tx'),
        type: 'income',
        amount: closeAmount,
        date: closeDate || today,
        time: nowTime,
        categoryId: findCategory(categories, 'cat-shopee', 'income'),
        walletId: effectiveCloseWalletId,
        note: cleanNote || 'Tutup hari',
        dayStatus: targetDayStatus,
        affectsWallet: true,
      });
    }

    for (const row of validExpenses) {
      const catName = categoryById.get(row.categoryId)?.name ?? 'Pengeluaran';
      batch.push({
        id: makeId('tx'),
        type: 'expense',
        amount: row.amount,
        date: closeDate || today,
        time: nowTime,
        categoryId: row.categoryId,
        walletId: row.walletId,
        note: cleanNote ? `${catName} · ${cleanNote}` : catName,
        affectsWallet: closeExpensesDeductWallet,
      });
    }

    onAddBatchTransactions(batch);
    const wName = walletById.get(effectiveCloseWalletId)?.name ?? 'Dompet';
    setSavedFeedback(
      closeAmount > 0
        ? `Tutup hari tersimpan · ${wName} +${formatRupiah(closeAmount)}`
        : `${validExpenses.length} pengeluaran tersimpan`,
    );
    setCloseAmount(0);
    setCloseNote('');
    setCloseExpenses([]);
    setShowCloseExpenses(false);
  }

  const todayTargetRemaining = Math.max(0, todayTarget.targetAmount - todayNet);
  const todayTargetPct =
    !todayTarget.isOffDay && todayTarget.targetAmount > 0
      ? Math.min(100, Math.max(0, Math.round((todayNet / todayTarget.targetAmount) * 100)))
      : 100;

  return (
    <div className="space-y-4">
      {/* Mini-Bar Target Hari Ini */}
      <div className="rounded-2xl border border-[#F97316]/35 bg-white px-3.5 py-2.5 shadow-2xs dark:border-stone-800 dark:bg-[#1F1B18]">
        {todayTarget.isOffDay ? (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="rounded bg-[#FFF7ED] px-1.5 py-0.5 text-[10px] font-bold text-[#C2410C] dark:bg-orange-950/60 dark:text-[#FB923C]">
              {todayTarget.isHiatus ? todayTarget.hiatusLabel || 'Hiatus' : 'Libur Rutin'}
            </span>
            <span className="tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
              {todayNet > 0 ? `Bonus +${formatRupiah(todayNet)} ✓` : 'Bebas Target'}
            </span>
          </div>
        ) : (
          <div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="flex min-w-0 items-center gap-1.5">
                {todayTarget.phaseLabel && (
                  <span className="shrink-0 rounded bg-[#C2410C] px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {todayTarget.phaseLabel.split(' ')[0]} {todayTarget.phaseLabel.split(' ')[1] ?? ''}
                  </span>
                )}
                <span className="tabular-nums truncate font-bold text-[#1C1917] dark:text-stone-100">
                  {formatRupiah(todayNet)}{' '}
                  <span className="font-normal text-stone-400">
                    / {formatRupiah(todayTarget.targetAmount)}
                  </span>
                </span>
              </span>
              <span
                className={`tabular-nums shrink-0 font-bold ${
                  todayTargetRemaining === 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-[#C2410C] dark:text-[#FB923C]'
                }`}
              >
                {todayTargetRemaining === 0 ? 'Tercapai ✓' : `-${formatRupiah(todayTargetRemaining)}`}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-orange-100 dark:bg-stone-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#FB923C] to-[#C2410C] transition-[width] duration-300"
                style={{ width: `${todayTargetPct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* 2 Mode Switcher: Catat Cepat vs Tutup Hari */}
      <div
        role="tablist"
        aria-label="Mode pencatatan"
        className="grid grid-cols-2 gap-1 rounded-2xl border border-stone-200/70 bg-white p-1 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'quick'}
          onClick={() => {
            setMode('quick');
            setSavedFeedback('');
          }}
          className={`rounded-xl py-2 text-xs font-bold transition active:scale-[0.98] ${
            mode === 'quick'
              ? 'bg-[#C2410C] text-white shadow-xs'
              : 'text-stone-500 hover:text-[#1C1917] dark:text-stone-400'
          }`}
        >
          Catat Cepat
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'close-day'}
          onClick={() => {
            setMode('close-day');
            setEditingTx(null);
            setSavedFeedback('');
          }}
          className={`rounded-xl py-2 text-xs font-bold transition active:scale-[0.98] ${
            mode === 'close-day'
              ? 'bg-[#C2410C] text-white shadow-xs'
              : 'text-stone-500 hover:text-[#1C1917] dark:text-stone-400'
          }`}
        >
          Tutup Hari
        </button>
      </div>

      {/* MODE 1: CATAT CEPAT (Default) */}
      {mode === 'quick' && (
        <form
          ref={formRef}
          onSubmit={handleQuickSubmit}
          className="space-y-3.5 rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]"
        >
          {editingTx && (
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[#C2410C] dark:text-[#FB923C]">Edit Transaksi</span>
              <button
                type="button"
                onClick={resetQuickForm}
                className="font-semibold text-stone-500 hover:text-[#1C1917] dark:text-stone-400"
              >
                Batal
              </button>
            </div>
          )}

          {/* 3 Tipe: Keluar | Masuk | Pindah */}
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-stone-100/90 p-1 dark:bg-[#161311]">
            {([
              { id: 'expense', label: 'Keluar', cls: 'bg-red-600 text-white' },
              { id: 'income', label: 'Masuk', cls: 'bg-emerald-700 text-white' },
              { id: 'transfer', label: 'Pindah', cls: 'bg-[#C2410C] text-white' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchType(tab.id)}
                className={`rounded-lg py-2 text-xs font-bold transition active:scale-[0.98] ${
                  txType === tab.id
                    ? `${tab.cls} shadow-xs`
                    : 'text-stone-500 hover:text-[#1C1917] dark:text-stone-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Preset 1-Tap */}
          {!editingTx && (
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              {QUICK_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition active:scale-[0.97] ${
                    activePresetId === preset.id
                      ? 'border-[#C2410C] bg-[#C2410C] text-white'
                      : 'border-stone-200/80 bg-stone-50 text-[#1C1917] dark:border-stone-700 dark:bg-[#161311] dark:text-stone-200'
                  }`}
                >
                  <CategoryIcon name={preset.icon} className="h-3 w-3" />
                  {preset.label}
                </button>
              ))}
            </div>
          )}

          {/* Nominal Besar + Chip Cepat */}
          <div>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-base font-bold text-stone-400">
                Rp
              </span>
              <input
                ref={amountInputRef}
                id="tx-amount"
                type="text"
                inputMode="numeric"
                aria-label="Nominal transaksi"
                value={formatInputRupiah(amount)}
                onChange={(e) => {
                  setAmount(parseRupiahInput(e.target.value));
                  setFormError('');
                }}
                placeholder="0"
                className={`tabular-nums w-full rounded-xl border border-stone-200/80 bg-stone-50/80 py-3 pr-14 pl-11 text-2xl font-extrabold placeholder:text-stone-300 focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] ${
                  txType === 'income'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : txType === 'expense'
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-[#C2410C] dark:text-[#FB923C]'
                }`}
              />
              {amount > 0 && (
                <button
                  type="button"
                  onClick={() => setAmount(0)}
                  className="absolute inset-y-0 right-3 text-xs font-semibold text-stone-400 hover:text-stone-600"
                >
                  Hapus
                </button>
              )}
            </div>

            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {QUICK_AMOUNTS.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    setAmount((prev) => prev + val);
                    setFormError('');
                  }}
                  className="tabular-nums rounded-lg border border-stone-200/70 bg-stone-50/80 py-1.5 text-[11px] font-semibold text-stone-600 transition hover:border-[#F97316]/50 hover:text-[#C2410C] active:scale-[0.97] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-300"
                >
                  +{val / 1000}rb
                </button>
              ))}
            </div>
          </div>

          {/* Pilihan Dompet (Tap langsung) */}
          {txType === 'transfer' ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="min-w-0">
                <label htmlFor="tx-wallet" className="block text-[11px] font-medium text-stone-500">
                  Dari
                </label>
                <select
                  id="tx-wallet"
                  value={effectiveWalletId}
                  onChange={(e) => {
                    const nextFrom = e.target.value;
                    setWalletId(nextFrom);
                    if (nextFrom === effectiveToWalletId) {
                      setToWalletId(findOtherWallet(wallets, nextFrom));
                    }
                  }}
                  className="mt-1 w-full rounded-xl border border-stone-200/80 bg-stone-50/80 px-2.5 py-2 text-xs font-semibold text-[#1C1917] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({formatRupiah(w.balance)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label htmlFor="tx-to-wallet" className="block text-[11px] font-medium text-stone-500">
                  Ke
                </label>
                <select
                  id="tx-to-wallet"
                  value={effectiveToWalletId}
                  onChange={(e) => setToWalletId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-200/80 bg-stone-50/80 px-2.5 py-2 text-xs font-semibold text-[#1C1917] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
                >
                  {wallets
                    .filter((w) => w.id !== effectiveWalletId)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({formatRupiah(w.balance)})
                      </option>
                    ))}
                </select>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400">
                <span className="font-medium">Dompet</span>
                <label className="inline-flex items-center gap-1.5 font-medium">
                  <input
                    type="checkbox"
                    checked={affectsWallet}
                    onChange={(e) => setAffectsWallet(e.target.checked)}
                    className="accent-[#C2410C]"
                  />
                  <span>
                    {isPrimaryVaultWallet(effectiveWalletId) && txType === 'expense'
                      ? 'Potong Jago (Darurat)'
                      : 'Ubah saldo'}
                  </span>
                </label>
              </div>
              <div className="mt-1.5 flex gap-1.5 overflow-x-auto pb-0.5">
                {wallets.map((w) => {
                  const active = w.id === effectiveWalletId;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => {
                        setWalletId(w.id);
                        if (!editingTx) setAffectsWallet(defaultSyncFor(txType, w.id));
                      }}
                      className={`shrink-0 rounded-xl border px-2.5 py-1.5 text-left transition active:scale-[0.97] ${
                        active
                          ? 'border-[#C2410C] bg-[#FFF7ED] text-[#C2410C] dark:border-[#FB923C] dark:bg-orange-950/40 dark:text-[#FB923C]'
                          : 'border-stone-200/70 bg-stone-50/80 text-[#1C1917] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-300'
                      }`}
                    >
                      <span className="block text-[11px] font-bold">{w.name}</span>
                      <span className="tabular-nums block text-[10px] opacity-75">
                        {formatRupiah(w.balance)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {clampCheck.clamped && (
            <p role="alert" className="rounded-xl bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              Saldo {clampCheck.walletName} tinggal {formatRupiah(clampCheck.available)} → jadi Rp0.
            </p>
          )}

          {/* Kategori Grid */}
          {txType !== 'transfer' && (
            <div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-stone-500 dark:text-stone-400">Kategori</span>
                <div className="flex items-center gap-2.5">
                  {selectedCategory && selectedCategory.type === txType && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCategory(selectedCategory);
                        setCatModalOpen(true);
                      }}
                      className="font-medium text-stone-500 hover:text-[#1C1917] dark:text-stone-400"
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
                    className="inline-flex items-center gap-0.5 font-semibold text-[#C2410C] dark:text-[#FB923C]"
                  >
                    <PlusIcon className="h-3 w-3" /> Baru
                  </button>
                </div>
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                {visibleCategories.map((cat) => {
                  const active = cat.id === categoryId;
                  const style = CATEGORY_COLOR_STYLES[cat.color];
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryId(cat.id)}
                      className={`flex min-w-0 items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs font-semibold transition active:scale-[0.98] ${
                        active
                          ? 'border-[#F97316] bg-[#FFF7ED] text-[#1C1917] dark:border-[#FB923C] dark:bg-orange-950/35 dark:text-stone-100'
                          : 'border-stone-200/70 bg-stone-50/70 text-[#1C1917] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-300'
                      }`}
                    >
                      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${style.badge}`}>
                        <CategoryIcon name={cat.icon} className="h-3.5 w-3.5" />
                      </span>
                      <span className="truncate">{cat.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Catatan + Toggle Tanggal/Jam Kompak */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <input
                id="tx-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Catatan (opsional)"
                className="min-w-0 flex-1 rounded-xl border border-stone-200/70 bg-stone-50/80 px-3 py-2 text-xs text-[#1C1917] placeholder:text-stone-400 focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
              />
              <button
                type="button"
                onClick={() => setShowDateTime((v) => !v)}
                className="tabular-nums shrink-0 rounded-xl border border-stone-200/70 bg-stone-50/80 px-2.5 py-2 text-[11px] font-semibold text-stone-600 dark:border-stone-800 dark:bg-[#161311] dark:text-stone-300"
              >
                {date === today ? time : `${date.slice(5)}`} ▾
              </button>
            </div>

            {showDateTime && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  aria-label="Tanggal"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="tabular-nums w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-2.5 py-1.5 text-xs dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
                />
                <input
                  type="time"
                  aria-label="Jam"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="tabular-nums w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-2.5 py-1.5 text-xs dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
                />
              </div>
            )}
          </div>

          {formError && <p className="text-xs font-medium text-red-600 dark:text-red-400">{formError}</p>}

          <button
            type="submit"
            className="w-full rounded-xl bg-[#C2410C] py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-[#9A3412] active:scale-[0.98]"
          >
            {editingTx ? 'Perbarui' : 'Simpan'}
          </button>

          {savedFeedback && (
            <p role="status" className="text-center text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              ✓ {savedFeedback}
            </p>
          )}
        </form>
      )}

      {/* MODE 2: TUTUP HARI (Rekap Malam — 1 Layar Super Simpel) */}
      {mode === 'close-day' && (
        <form
          onSubmit={handleCloseDaySubmit}
          className="space-y-3.5 rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#1C1917] dark:text-stone-100">
              Bersih Hari Ini
            </span>
            {closeDateTarget.isOffDay ? (
              <span className="rounded bg-[#FFF7ED] px-2 py-0.5 text-[10px] font-bold text-[#C2410C] dark:bg-orange-950/60 dark:text-[#FB923C]">
                {closeDateTarget.isHiatus ? 'Hiatus · Bonus' : 'Libur · Bonus'}
              </span>
            ) : (
              closeDateTarget.targetAmount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCloseAmount(closeDateTarget.targetAmount);
                    setCloseError('');
                  }}
                  className="tabular-nums rounded-lg bg-[#FFF7ED] px-2.5 py-1 text-[11px] font-bold text-[#C2410C] transition hover:bg-[#FFEDD5] active:scale-[0.97] dark:bg-orange-950/50 dark:text-[#FB923C]"
                >
                  Isi Target {formatRupiah(closeDateTarget.targetAmount)}
                </button>
              )
            )}
          </div>

          <div className="relative">
            <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-base font-bold text-stone-400">
              Rp
            </span>
            <input
              id="close-amount"
              type="text"
              inputMode="numeric"
              aria-label="Bersih hari ini"
              value={formatInputRupiah(closeAmount)}
              onChange={(e) => {
                setCloseAmount(parseRupiahInput(e.target.value));
                setCloseError('');
              }}
              placeholder="0"
              className="tabular-nums w-full rounded-xl border border-stone-200/80 bg-stone-50/80 py-3 pr-4 pl-11 text-3xl font-extrabold text-emerald-600 placeholder:text-stone-300 focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-emerald-400"
            />
          </div>

          {/* Masuk ke Dompet */}
          <div>
            <span className="block text-[11px] font-medium text-stone-500 dark:text-stone-400">
              Simpan ke Dompet
            </span>
            <div className="mt-1.5 flex gap-1.5 overflow-x-auto pb-0.5">
              {wallets.map((w) => {
                const active = w.id === effectiveCloseWalletId;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => setCloseWalletId(w.id)}
                    className={`shrink-0 rounded-xl border px-2.5 py-1.5 text-left transition active:scale-[0.97] ${
                      active
                        ? 'border-[#C2410C] bg-[#FFF7ED] text-[#C2410C] dark:border-[#FB923C] dark:bg-orange-950/40 dark:text-[#FB923C]'
                        : 'border-stone-200/70 bg-stone-50/80 text-[#1C1917] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-300'
                    }`}
                  >
                    <span className="block text-[11px] font-bold">{w.name}</span>
                    <span className="tabular-nums block text-[10px] opacity-75">
                      {formatRupiah(w.balance)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Opsional: Tambah Pengeluaran Operasional */}
          <div className="rounded-xl border border-stone-200/70 bg-stone-50/70 p-2.5 dark:border-stone-800 dark:bg-[#161311]">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!showCloseExpenses && closeExpenses.length === 0) {
                    handleAddCloseExpenseRow();
                  } else {
                    setShowCloseExpenses((v) => !v);
                  }
                }}
                className="text-xs font-semibold text-[#C2410C] dark:text-[#FB923C]"
              >
                {showCloseExpenses ? '▾ Sembunyikan Pengeluaran' : '+ Catat Bensin / Makan (Opsional)'}
              </button>
              {showCloseExpenses && (
                <button
                  type="button"
                  onClick={handleAddCloseExpenseRow}
                  className="rounded-md bg-[#FFF7ED] px-2 py-0.5 text-[11px] font-bold text-[#C2410C] dark:bg-orange-950/50 dark:text-[#FB923C]"
                >
                  + Item
                </button>
              )}
            </div>

            {showCloseExpenses && (
              <div className="mt-2.5 space-y-2">
                {closeExpenses.map((row) => (
                  <div key={row.rowId} className="grid grid-cols-[1fr_1fr_auto] gap-1.5">
                    <select
                      aria-label="Kategori pengeluaran"
                      value={row.categoryId}
                      onChange={(e) =>
                        setCloseExpenses((prev) =>
                          prev.map((x) =>
                            x.rowId === row.rowId ? { ...x, categoryId: e.target.value } : x,
                          ),
                        )
                      }
                      className="min-w-0 rounded-lg border border-stone-200/70 bg-white px-2 py-1.5 text-xs font-medium dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-100"
                    >
                      {expenseCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label="Nominal pengeluaran"
                      value={formatInputRupiah(row.amount)}
                      onChange={(e) =>
                        setCloseExpenses((prev) =>
                          prev.map((x) =>
                            x.rowId === row.rowId
                              ? { ...x, amount: parseRupiahInput(e.target.value) }
                              : x,
                          ),
                        )
                      }
                      placeholder="Rp0"
                      className="tabular-nums min-w-0 rounded-lg border border-stone-200/70 bg-white px-2 py-1.5 text-xs font-bold text-red-600 dark:border-stone-700 dark:bg-[#1F1B18] dark:text-red-400"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setCloseExpenses((prev) => prev.filter((x) => x.rowId !== row.rowId))
                      }
                      aria-label="Hapus baris"
                      className="px-1.5 text-xs text-stone-400 hover:text-red-500"
                    >
                      ✕
                    </button>
                  </div>
                ))}

                <label className="flex items-center gap-1.5 pt-1 text-[11px] text-stone-500 dark:text-stone-400">
                  <input
                    type="checkbox"
                    checked={closeExpensesDeductWallet}
                    onChange={(e) => setCloseExpensesDeductWallet(e.target.checked)}
                    className="accent-[#C2410C]"
                  />
                  <span>Ikut potong saldo Cash</span>
                </label>
              </div>
            )}
          </div>

          <div className="grid grid-cols-[1fr_auto] gap-2">
            <input
              type="text"
              value={closeNote}
              onChange={(e) => setCloseNote(e.target.value)}
              placeholder="Catatan (opsional)"
              className="min-w-0 rounded-xl border border-stone-200/70 bg-stone-50/80 px-3 py-2 text-xs dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
            />
            <input
              type="date"
              aria-label="Tanggal tutup hari"
              value={closeDate}
              onChange={(e) => setCloseDate(e.target.value)}
              className="tabular-nums rounded-xl border border-stone-200/70 bg-stone-50/80 px-2 py-2 text-xs dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
            />
          </div>

          {closeError && <p className="text-xs font-medium text-red-600 dark:text-red-400">{closeError}</p>}

          <button
            type="submit"
            className="w-full rounded-xl bg-[#C2410C] py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-[#9A3412] active:scale-[0.98]"
          >
            Simpan Tutup Hari
          </button>

          {savedFeedback && (
            <p role="status" className="text-center text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              ✓ {savedFeedback}
            </p>
          )}
        </form>
      )}

      {/* RIWAYAT TRANSAKSI */}
      <section aria-label="Riwayat Transaksi" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold tracking-tight text-[#1C1917] dark:text-stone-100">
            Riwayat{' '}
            <span className="tabular-nums font-normal text-stone-400">
              ({filteredTotals.count})
            </span>
          </h2>
          <div className="flex items-center gap-2">
            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setFilter(DEFAULT_TRANSACTION_FILTER);
                  setShowFilters(false);
                }}
                className="text-xs font-semibold text-[#C2410C] dark:text-[#FB923C]"
              >
                Reset
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className="rounded-lg border border-stone-200/70 bg-white px-2.5 py-1 text-xs font-semibold text-stone-600 dark:border-stone-800 dark:bg-[#1F1B18] dark:text-stone-300"
            >
              Filter {showFilters ? '▴' : '▾'}
            </button>
          </div>
        </div>

        {showFilters && (
          <div className="space-y-2 rounded-2xl border border-stone-200/70 bg-white p-3 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]">
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-stone-100/80 p-1 dark:bg-[#161311]">
              {([
                { id: 'all', label: 'Semua' },
                { id: 'income', label: 'Masuk' },
                { id: 'expense', label: 'Keluar' },
                { id: 'transfer', label: 'Pindah' },
              ] as const).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setFilter((prev) => ({ ...prev, type: pill.id }))}
                  className={`rounded-lg py-1 text-xs font-semibold ${
                    filter.type === pill.id
                      ? 'bg-[#C2410C] text-white'
                      : 'text-stone-500 dark:text-stone-400'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            <input
              type="search"
              value={filter.query}
              onChange={(e) => setFilter((prev) => ({ ...prev, query: e.target.value }))}
              placeholder="Cari catatan / kategori..."
              className="w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-3 py-1.5 text-xs dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100"
            />

            <div className="grid grid-cols-3 gap-1.5">
              <select
                aria-label="Filter bulan"
                value={filter.month}
                onChange={(e) => setFilter((prev) => ({ ...prev, month: e.target.value }))}
                className="min-w-0 rounded-xl border border-stone-200/70 bg-stone-50/80 px-2 py-1.5 text-[11px] font-medium dark:border-stone-800 dark:bg-[#161311] dark:text-stone-200"
              >
                <option value="ALL">Bulan</option>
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
                className="min-w-0 rounded-xl border border-stone-200/70 bg-stone-50/80 px-2 py-1.5 text-[11px] font-medium dark:border-stone-800 dark:bg-[#161311] dark:text-stone-200"
              >
                <option value="ALL">Kategori</option>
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
                className="min-w-0 rounded-xl border border-stone-200/70 bg-stone-50/80 px-2 py-1.5 text-[11px] font-medium dark:border-stone-800 dark:bg-[#161311] dark:text-stone-200"
              >
                <option value="ALL">Dompet</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="date"
                aria-label="Dari tanggal"
                value={filter.dateFrom}
                onChange={(e) => setFilter((prev) => ({ ...prev, dateFrom: e.target.value }))}
                className="tabular-nums w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-2 py-1.5 text-[11px] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-200"
              />
              <input
                type="date"
                aria-label="Sampai tanggal"
                value={filter.dateTo}
                onChange={(e) => setFilter((prev) => ({ ...prev, dateTo: e.target.value }))}
                className="tabular-nums w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-2 py-1.5 text-[11px] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-200"
              />
            </div>
          </div>
        )}

        {groupedByDate.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300/80 bg-white/70 p-6 text-center text-xs font-medium text-stone-400 dark:border-stone-800 dark:bg-[#1F1B18]/60">
            Belum ada transaksi
          </div>
        ) : (
          <div className="space-y-3">
            {groupedByDate.map((group) => (
              <div key={group.date} className="space-y-1.5">
                <div className="flex items-center justify-between px-1 text-xs">
                  <span className="font-semibold text-[#1C1917] dark:text-stone-200">
                    {formatIndonesianDate(group.date)}
                  </span>
                  <span className="tabular-nums text-[11px]">
                    {group.totalIncome > 0 && (
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        +{formatRupiah(group.totalIncome)}
                      </span>
                    )}
                    {group.totalIncome > 0 && group.totalExpense > 0 && ' · '}
                    {group.totalExpense > 0 && (
                      <span className="font-semibold text-red-600 dark:text-red-400">
                        -{formatRupiah(group.totalExpense)}
                      </span>
                    )}
                  </span>
                </div>

                <div className="divide-y divide-stone-200/70 overflow-hidden rounded-2xl border border-stone-200/70 bg-white shadow-xs dark:divide-stone-800 dark:border-stone-800 dark:bg-[#1F1B18]">
                  {group.transactions.map((tx) => {
                    const cat = categoryById.get(tx.categoryId);
                    const fromW = walletById.get(tx.walletId)?.name ?? tx.walletId;
                    const toW = tx.toWalletId
                      ? (walletById.get(tx.toWalletId)?.name ?? tx.toWalletId)
                      : '';
                    const isConfirming = confirmDeleteId === tx.id;
                    const catStyle = cat
                      ? CATEGORY_COLOR_STYLES[cat.color]
                      : CATEGORY_COLOR_STYLES.orange;

                    return (
                      <article key={tx.id} className="p-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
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
                            <p className="truncate text-xs font-bold text-[#1C1917] dark:text-stone-100">
                              {tx.type === 'transfer'
                                ? `${fromW} → ${toW}`
                                : (cat?.name ?? 'Kategori')}
                            </p>
                            <p className="truncate text-[11px] text-stone-500 dark:text-stone-400">
                              {tx.time} · {tx.type === 'transfer' ? 'Pindah' : fromW}
                              {tx.note ? ` · ${tx.note}` : ''}
                            </p>
                          </div>

                          <div className="shrink-0 text-right">
                            <p
                              className={`tabular-nums text-xs font-bold ${
                                tx.type === 'income'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : tx.type === 'expense'
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-[#C2410C] dark:text-[#FB923C]'
                              }`}
                            >
                              {tx.type === 'income' ? '+' : tx.type === 'expense' ? '-' : ''}
                              {formatRupiah(tx.amount)}
                            </p>
                            <div className="mt-0.5 flex items-center justify-end gap-2 text-[10px]">
                              <button
                                type="button"
                                onClick={() => handleEditTx(tx)}
                                className="font-medium text-stone-400 hover:text-[#1C1917] dark:hover:text-stone-200"
                              >
                                Edit
                              </button>
                              {isConfirming ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteTransaction(tx.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="font-bold text-red-600"
                                >
                                  Ya, Hapus
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(tx.id)}
                                  className="font-medium text-red-500"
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
          onSave={(input) => onUpsertCategory(input)}
          onClose={() => {
            setCatModalOpen(false);
            setEditingCategory(null);
          }}
        />
      )}
    </div>
  );
}

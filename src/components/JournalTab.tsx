import { useMemo, useRef, useState, type FormEvent } from 'react';
import {
  DAY_STATUSES,
  UNEXPECTED_CATEGORIES,
  type DailyLog,
  type DailyTargetStatus,
  type DayStatus,
  type UnexpectedCategory,
  type UnexpectedExpense,
} from '../types';
import { calculateDailyLogSummary, formatRupiah } from '../utils/finance';
import {
  buildJournalEntries,
  formatIndonesianDate,
  formatInputRupiah,
  formatMonthLabel,
  getAvailableMonths,
  getIndonesianDayName,
  parseRupiahInput,
} from '../utils/journal';
import { PlusIcon, TrashIcon } from './Icons';

interface JournalTabProps {
  dailyTarget: number;
  today: string;
  dailyLogs: readonly DailyLog[];
  unexpectedExpenses: readonly UnexpectedExpense[];
  onSaveDay: (log: DailyLog, expensesForDate: UnexpectedExpense[]) => void;
  onDeleteDay: (date: string) => void;
}

interface DraftUnexpected {
  id: string;
  category: UnexpectedCategory;
  amount: number;
  note: string;
}

function makeExpenseId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `exp-${crypto.randomUUID()}`;
  }
  return `exp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function defaultStatusForDate(isoDate: string): DayStatus {
  return getIndonesianDayName(isoDate) === 'Minggu' ? 'Libur Minggu' : 'Narik';
}

function targetBadgeClasses(status: DailyTargetStatus): string {
  switch (status) {
    case 'TERCAPAI':
      return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300';
    case 'KURANG TARGET':
      return 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300';
    case 'BONUS LIBUR':
      return 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300';
    case 'LIBUR':
      return 'bg-[#FFF7ED] text-[#78716C] dark:bg-[#2A2420] dark:text-stone-300';
  }
}

interface MoneyFieldProps {
  id: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
  placeholder?: string;
}

function MoneyField({ id, label, value, onChange, placeholder = '0' }: MoneyFieldProps) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-[#78716C] dark:text-stone-300">
        {label}
      </label>
      <div className="relative mt-1">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-[#78716C]">
          Rp
        </span>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          value={formatInputRupiah(value)}
          onChange={(e) => onChange(parseRupiahInput(e.target.value))}
          placeholder={placeholder}
          className="tabular-nums w-full rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] py-2.5 pr-3 pl-9 text-sm font-semibold text-[#1C1917] placeholder:text-[#78716C]/60 focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-100 dark:focus:border-[#FB923C]"
        />
      </div>
    </div>
  );
}

export function JournalTab({
  dailyTarget,
  today,
  dailyLogs,
  unexpectedExpenses,
  onSaveDay,
  onDeleteDay,
}: JournalTabProps) {
  const formTopRef = useRef<HTMLFormElement>(null);

  const initialLog = dailyLogs.find((l) => l.date === today) ?? null;
  const initialExpenses = unexpectedExpenses
    .filter((e) => e.date === today)
    .map((e) => ({ id: e.id, category: e.category, amount: e.amount, note: e.note }));

  const [date, setDate] = useState(today);
  const [dayStatus, setDayStatus] = useState<DayStatus>(
    initialLog?.dayStatus ?? defaultStatusForDate(today),
  );
  const [shopeeIncome, setShopeeIncome] = useState(initialLog?.shopeeIncome ?? 0);
  const [extraIncome, setExtraIncome] = useState(initialLog?.extraIncome ?? 0);
  const [expenseOperational, setExpenseOperational] = useState(initialLog?.expenseOperational ?? 0);
  const [expenseFood, setExpenseFood] = useState(initialLog?.expenseFood ?? 0);
  const [note, setNote] = useState(initialLog?.note ?? '');
  const [draftUnexpected, setDraftUnexpected] = useState<DraftUnexpected[]>(initialExpenses);
  const [savedFeedback, setSavedFeedback] = useState('');

  const [monthFilter, setMonthFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteDate, setConfirmDeleteDate] = useState<string | null>(null);

  const existingForSelectedDate = useMemo(
    () =>
      dailyLogs.some((l) => l.date === date) ||
      unexpectedExpenses.some((e) => e.date === date),
    [dailyLogs, unexpectedExpenses, date],
  );

  function loadDateIntoForm(targetDate: string) {
    setDate(targetDate);
    setSavedFeedback('');
    const foundLog = dailyLogs.find((l) => l.date === targetDate) ?? null;
    const foundExps = unexpectedExpenses
      .filter((e) => e.date === targetDate)
      .map((e) => ({ id: e.id, category: e.category, amount: e.amount, note: e.note }));

    setDayStatus(foundLog?.dayStatus ?? defaultStatusForDate(targetDate));
    setShopeeIncome(foundLog?.shopeeIncome ?? 0);
    setExtraIncome(foundLog?.extraIncome ?? 0);
    setExpenseOperational(foundLog?.expenseOperational ?? 0);
    setExpenseFood(foundLog?.expenseFood ?? 0);
    setNote(foundLog?.note ?? '');
    setDraftUnexpected(foundExps);
  }

  function addUnexpectedRow() {
    setDraftUnexpected((prev) => [
      ...prev,
      {
        id: makeExpenseId(),
        category: UNEXPECTED_CATEGORIES[0],
        amount: 0,
        note: '',
      },
    ]);
  }

  function updateUnexpectedRow(id: string, patch: Partial<DraftUnexpected>) {
    setDraftUnexpected((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  }

  function removeUnexpectedRow(id: string) {
    setDraftUnexpected((prev) => prev.filter((item) => item.id !== id));
  }

  const liveSummary = useMemo(
    () =>
      calculateDailyLogSummary(
        {
          id: `log-${date}`,
          date,
          dayStatus,
          shopeeIncome,
          extraIncome,
          expenseOperational,
          expenseFood,
          note,
        },
        dailyTarget,
      ),
    [date, dayStatus, shopeeIncome, extraIncome, expenseOperational, expenseFood, note, dailyTarget],
  );

  const draftUnexpectedTotal = useMemo(
    () => draftUnexpected.reduce((sum, item) => sum + item.amount, 0),
    [draftUnexpected],
  );

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!date) return;

    const existingLog = dailyLogs.find((l) => l.date === date);
    const logToSave: DailyLog = {
      id: existingLog?.id ?? `log-${date}`,
      date,
      dayStatus,
      shopeeIncome,
      extraIncome,
      expenseOperational,
      expenseFood,
      note: note.trim(),
    };

    const expensesToSave: UnexpectedExpense[] = draftUnexpected
      .filter((item) => item.amount > 0 || item.note.trim().length > 0)
      .map((item) => ({
        id: item.id,
        date,
        category: item.category,
        amount: item.amount,
        note: item.note.trim(),
      }));

    onSaveDay(logToSave, expensesToSave);
    setDraftUnexpected(
      expensesToSave.map((item) => ({
        id: item.id,
        category: item.category,
        amount: item.amount,
        note: item.note,
      })),
    );
    setSavedFeedback(`Tersimpan untuk ${formatIndonesianDate(date)}`);
  }

  function handleEditEntry(targetDate: string) {
    loadDateIntoForm(targetDate);
    formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleConfirmDelete(targetDate: string) {
    onDeleteDay(targetDate);
    setConfirmDeleteDate(null);
    if (targetDate === date) {
      setDayStatus(defaultStatusForDate(targetDate));
      setShopeeIncome(0);
      setExtraIncome(0);
      setExpenseOperational(0);
      setExpenseFood(0);
      setNote('');
      setDraftUnexpected([]);
      setSavedFeedback('');
    }
  }

  const availableMonths = useMemo(
    () => getAvailableMonths(dailyLogs, unexpectedExpenses, today),
    [dailyLogs, unexpectedExpenses, today],
  );

  const entries = useMemo(
    () => buildJournalEntries(dailyLogs, unexpectedExpenses, monthFilter, searchQuery),
    [dailyLogs, unexpectedExpenses, monthFilter, searchQuery],
  );

  const filteredTotals = useMemo(() => {
    let net = 0;
    let routine = 0;
    let unexpected = 0;
    for (const entry of entries) {
      if (entry.log) {
        const s = calculateDailyLogSummary(entry.log, dailyTarget);
        net += s.netIncome;
        routine += s.routineExpense;
      }
      unexpected += entry.totalUnexpected;
    }
    return { net, routine, unexpected };
  }, [entries, dailyTarget]);

  const dayName = getIndonesianDayName(date);

  return (
    <div className="space-y-5">
      <form
        ref={formTopRef}
        onSubmit={handleSubmit}
        className="rounded-2xl border border-[#F3E8DE] bg-white p-4 shadow-xs dark:border-[#332B26] dark:bg-[#1F1B18]"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#1C1917] dark:text-stone-100">
              Input Cepat Harian
            </h2>
            <p className="text-xs text-[#78716C] dark:text-stone-400">
              {dayName ? `${formatIndonesianDate(date)}` : 'Pilih tanggal'}
            </p>
          </div>
          {date !== today && (
            <button
              type="button"
              onClick={() => loadDateIntoForm(today)}
              className="rounded-lg bg-[#FFF7ED] px-2.5 py-1 text-xs font-semibold text-[#F97316] transition hover:bg-[#FFEDD5] active:scale-[0.98] dark:bg-orange-950/40 dark:text-[#FB923C]"
            >
              Ke Hari Ini
            </button>
          )}
        </div>

        {existingForSelectedDate && (
          <p className="mt-2 rounded-lg bg-[#FFF7ED] px-3 py-1.5 text-xs font-medium text-[#C2410C] dark:bg-orange-950/40 dark:text-[#FB923C]">
            Catatan untuk tanggal ini sudah ada — simpan untuk memperbarui.
          </p>
        )}

        <div className="mt-3 space-y-4">
          {/* Tanggal */}
          <div>
            <label htmlFor="journal-date" className="block text-xs font-medium text-[#78716C] dark:text-stone-300">
              Tanggal
            </label>
            <input
              id="journal-date"
              type="date"
              required
              value={date}
              onChange={(e) => {
                if (e.target.value) loadDateIntoForm(e.target.value);
              }}
              className="mt-1 w-full rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] px-3 py-2.5 text-sm font-semibold text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-100 dark:focus:border-[#FB923C]"
            />
          </div>

          {/* Status Hari */}
          <div>
            <span className="block text-xs font-medium text-[#78716C] dark:text-stone-300">
              Status Hari
            </span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {DAY_STATUSES.map((status) => {
                const active = dayStatus === status;
                return (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setDayStatus(status)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition active:scale-[0.98] ${
                      active
                        ? 'border-[#F97316] bg-[#F97316] text-white shadow-xs'
                        : 'border-[#F3E8DE] bg-[#FFFBF7] text-[#1C1917] hover:bg-[#FFF7ED] dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-300 dark:hover:bg-[#29231F]'
                    }`}
                  >
                    {status}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pemasukan */}
          <div>
            <h3 className="text-xs font-bold tracking-wide text-emerald-700 uppercase dark:text-emerald-400">
              Pemasukan
            </h3>
            <div className="mt-1.5 grid grid-cols-2 gap-2.5">
              <MoneyField
                id="shopee-income"
                label="Narik Shopee (Kotor)"
                value={shopeeIncome}
                onChange={setShopeeIncome}
              />
              <MoneyField
                id="extra-income"
                label="Pendapatan Tambahan"
                value={extraIncome}
                onChange={setExtraIncome}
              />
            </div>
          </div>

          {/* Pengeluaran Rutin */}
          <div>
            <h3 className="text-xs font-bold tracking-wide text-[#78716C] uppercase dark:text-stone-400">
              Pengeluaran Rutin
            </h3>
            <div className="mt-1.5 grid grid-cols-2 gap-2.5">
              <MoneyField
                id="expense-operational"
                label="Operasional / Bensin"
                value={expenseOperational}
                onChange={setExpenseOperational}
              />
              <MoneyField
                id="expense-food"
                label="Makan & Jajan"
                value={expenseFood}
                onChange={setExpenseFood}
              />
            </div>
          </div>

          {/* Live Calculation Preview */}
          <div className="rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] p-3 dark:border-[#332B26] dark:bg-[#161311]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs text-[#78716C] dark:text-stone-400">Bersih Harian</p>
                <p
                  className={`tabular-nums text-lg font-bold ${
                    liveSummary.netIncome < 0
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-[#1C1917] dark:text-stone-100'
                  }`}
                >
                  {formatRupiah(liveSummary.netIncome)}
                </p>
              </div>
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-bold ${targetBadgeClasses(
                  liveSummary.targetStatus,
                )}`}
              >
                {liveSummary.targetStatus}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2 border-t border-[#F3E8DE] pt-2 text-xs dark:border-[#332B26]">
              <div>
                <span className="block text-[#78716C] dark:text-stone-400">Rutin</span>
                <span className="tabular-nums font-semibold text-[#1C1917] dark:text-stone-200">
                  {formatRupiah(liveSummary.routineExpense)}
                </span>
              </div>
              <div>
                <span className="block text-[#78716C] dark:text-stone-400">Target</span>
                <span className="tabular-nums font-semibold text-[#1C1917] dark:text-stone-200">
                  {formatRupiah(liveSummary.targetNet)}
                </span>
              </div>
              <div>
                <span className="block text-[#78716C] dark:text-stone-400">Selisih</span>
                <span
                  className={`tabular-nums font-semibold ${
                    liveSummary.targetDiff >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {liveSummary.targetDiff > 0 ? '+' : ''}
                  {formatRupiah(liveSummary.targetDiff)}
                </span>
              </div>
            </div>
          </div>

          {/* Pengeluaran Mendadak (>1 item per hari) */}
          <div className="rounded-xl border border-red-200/80 bg-red-50/40 p-3 dark:border-red-900/50 dark:bg-red-950/20">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold tracking-wide text-red-700 uppercase dark:text-red-400">
                  Pengeluaran Mendadak ({draftUnexpected.length})
                </h3>
                {draftUnexpectedTotal > 0 && (
                  <p className="tabular-nums text-xs font-semibold text-red-600 dark:text-red-400">
                    Total mendadak: -{formatRupiah(draftUnexpectedTotal)}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={addUnexpectedRow}
                className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-red-700 active:scale-[0.98]"
              >
                <PlusIcon className="h-3.5 w-3.5" />
                Tambah Item
              </button>
            </div>

            {draftUnexpected.length === 0 ? (
              <p className="mt-2 text-xs text-[#78716C] dark:text-stone-400">
                Belum ada pengeluaran mendadak hari ini. Klik &ldquo;Tambah Item&rdquo; jika ada (bisa lebih dari 1).
              </p>
            ) : (
              <div className="mt-2.5 space-y-2.5">
                {draftUnexpected.map((item, idx) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-red-200 bg-white p-2.5 dark:border-red-900/60 dark:bg-[#1F1B18]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#78716C] dark:text-stone-400">
                        Item #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeUnexpectedRow(item.id)}
                        aria-label={`Hapus item mendadak ${idx + 1}`}
                        className="rounded-md p-1 text-red-500 transition hover:bg-red-50 active:scale-[0.98] dark:hover:bg-red-950/40"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <select
                        aria-label={`Kategori mendadak ${idx + 1}`}
                        value={item.category}
                        onChange={(e) =>
                          updateUnexpectedRow(item.id, {
                            category: e.target.value as UnexpectedCategory,
                          })
                        }
                        className="w-full rounded-lg border border-[#F3E8DE] bg-[#FFFBF7] px-2.5 py-2 text-xs font-medium text-[#1C1917] focus:border-red-500 focus:bg-white focus:outline-none dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-100"
                      >
                        {UNEXPECTED_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>

                      <div className="relative">
                        <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-xs font-semibold text-[#78716C]">
                          Rp
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          aria-label={`Nominal mendadak ${idx + 1}`}
                          value={formatInputRupiah(item.amount)}
                          onChange={(e) =>
                            updateUnexpectedRow(item.id, {
                              amount: parseRupiahInput(e.target.value),
                            })
                          }
                          placeholder="0"
                          className="tabular-nums w-full rounded-lg border border-[#F3E8DE] bg-[#FFFBF7] py-2 pr-2.5 pl-8 text-xs font-semibold text-[#1C1917] focus:border-red-500 focus:bg-white focus:outline-none dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-100"
                        />
                      </div>
                    </div>
                    <input
                      type="text"
                      aria-label={`Keterangan mendadak ${idx + 1}`}
                      value={item.note}
                      onChange={(e) => updateUnexpectedRow(item.id, { note: e.target.value })}
                      placeholder="Keterangan singkat (mis. tambal ban belakang)"
                      className="mt-2 w-full rounded-lg border border-[#F3E8DE] bg-[#FFFBF7] px-2.5 py-1.5 text-xs text-[#1C1917] placeholder:text-[#78716C]/60 focus:border-red-500 focus:bg-white focus:outline-none dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-100"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Catatan Harian */}
          <div>
            <label htmlFor="journal-note" className="block text-xs font-medium text-[#78716C] dark:text-stone-300">
              Catatan Harian
            </label>
            <textarea
              id="journal-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Sumber pendapatan tambahan, cuaca, kendala, dll."
              className="mt-1 w-full rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#78716C]/60 focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-100 dark:focus:border-[#FB923C]"
            />
          </div>

          <button
            type="submit"
            className="w-full rounded-xl bg-[#F97316] py-3 text-sm font-bold text-white shadow-xs transition hover:bg-[#EA580C] active:scale-[0.98]"
          >
            {existingForSelectedDate ? 'Perbarui Jurnal' : 'Simpan Jurnal'}
          </button>

          {savedFeedback && (
            <p role="status" className="text-center text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              ✓ {savedFeedback}
            </p>
          )}
        </div>
      </form>

      {/* Riwayat & Filter */}
      <section aria-label="Riwayat Jurnal Harian" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#1C1917] dark:text-stone-100">
            Riwayat Jurnal ({entries.length})
          </h2>
          <select
            aria-label="Filter bulan"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="rounded-xl border border-[#F3E8DE] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-[#332B26] dark:bg-[#1F1B18] dark:text-stone-200 dark:focus:border-[#FB923C]"
          >
            <option value="ALL">Semua Bulan</option>
            {availableMonths.map((month) => (
              <option key={month} value={month}>
                {formatMonthLabel(month)}
              </option>
            ))}
          </select>
        </div>

        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Cari catatan, status, atau kategori mendadak..."
          className="w-full rounded-xl border border-[#F3E8DE] bg-white px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#78716C]/70 focus:border-[#F97316] focus:outline-none dark:border-[#332B26] dark:bg-[#1F1B18] dark:text-stone-100 dark:focus:border-[#FB923C]"
        />

        {entries.length > 0 && (
          <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#F3E8DE] bg-white p-2.5 text-center dark:border-[#332B26] dark:bg-[#1F1B18]">
            <div>
              <span className="block text-[11px] text-[#78716C] dark:text-stone-400">Bersih</span>
              <span className="tabular-nums text-xs font-bold text-emerald-600 dark:text-emerald-400">
                {formatRupiah(filteredTotals.net)}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-[#78716C] dark:text-stone-400">Rutin</span>
              <span className="tabular-nums text-xs font-bold text-[#1C1917] dark:text-stone-200">
                {formatRupiah(filteredTotals.routine)}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-[#78716C] dark:text-stone-400">Mendadak</span>
              <span className="tabular-nums text-xs font-bold text-red-600 dark:text-red-400">
                {formatRupiah(filteredTotals.unexpected)}
              </span>
            </div>
          </div>
        )}

        {entries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E7D7C9] bg-white/70 p-6 text-center dark:border-[#332B26] dark:bg-[#1F1B18]/60">
            <p className="text-sm font-semibold text-[#1C1917] dark:text-stone-300">
              Belum ada catatan jurnal
            </p>
            <p className="mt-1 text-xs text-[#78716C] dark:text-stone-400">
              {searchQuery || monthFilter !== 'ALL'
                ? 'Coba ubah filter bulan atau kata kunci pencarian.'
                : 'Isi form di atas untuk mulai mencatat hari ini.'}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {entries.map((entry) => {
              const summary = entry.log
                ? calculateDailyLogSummary(entry.log, dailyTarget)
                : null;
              const isConfirming = confirmDeleteDate === entry.date;

              return (
                <article
                  key={entry.date}
                  className="rounded-2xl border border-[#F3E8DE] bg-white p-3.5 shadow-xs dark:border-[#332B26] dark:bg-[#1F1B18]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[#1C1917] dark:text-stone-100">
                        {formatIndonesianDate(entry.date)}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {entry.log && (
                          <span className="rounded-md bg-[#FFF7ED] px-2 py-0.5 text-[11px] font-semibold text-[#78716C] dark:bg-[#2A2420] dark:text-stone-300">
                            {entry.log.dayStatus}
                          </span>
                        )}
                        {summary && (
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${targetBadgeClasses(
                              summary.targetStatus,
                            )}`}
                          >
                            {summary.targetStatus}
                          </span>
                        )}
                      </div>
                    </div>

                    {summary && (
                      <div className="text-right">
                        <p
                          className={`tabular-nums text-base font-bold ${
                            summary.netIncome < 0
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-[#1C1917] dark:text-stone-100'
                          }`}
                        >
                          {formatRupiah(summary.netIncome)}
                        </p>
                        <p
                          className={`tabular-nums text-[11px] font-semibold ${
                            summary.targetDiff >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {summary.targetDiff > 0 ? '+' : ''}
                          {formatRupiah(summary.targetDiff)}
                        </p>
                      </div>
                    )}
                  </div>

                  {entry.log && (
                    <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl bg-[#FFFBF7] px-3 py-2 text-xs dark:bg-[#161311]">
                      <div className="flex justify-between">
                        <span className="text-[#78716C] dark:text-stone-400">Shopee</span>
                        <span className="tabular-nums font-semibold text-[#1C1917] dark:text-stone-200">
                          {formatRupiah(entry.log.shopeeIncome)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#78716C] dark:text-stone-400">Tambahan</span>
                        <span className="tabular-nums font-semibold text-[#1C1917] dark:text-stone-200">
                          {formatRupiah(entry.log.extraIncome)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#78716C] dark:text-stone-400">Operasional</span>
                        <span className="tabular-nums font-semibold text-[#1C1917] dark:text-stone-300">
                          {formatRupiah(entry.log.expenseOperational)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#78716C] dark:text-stone-400">Makan</span>
                        <span className="tabular-nums font-semibold text-[#1C1917] dark:text-stone-300">
                          {formatRupiah(entry.log.expenseFood)}
                        </span>
                      </div>
                    </div>
                  )}

                  {entry.unexpectedExpenses.length > 0 && (
                    <div className="mt-2 space-y-1 rounded-xl bg-red-50/70 px-3 py-2 dark:bg-red-950/30">
                      <p className="text-[11px] font-bold text-red-700 dark:text-red-400">
                        Mendadak ({entry.unexpectedExpenses.length} item)
                      </p>
                      {entry.unexpectedExpenses.map((exp) => (
                        <div key={exp.id} className="flex items-start justify-between gap-2 text-xs">
                          <span className="text-[#1C1917] dark:text-stone-300">
                            <span className="font-semibold">{exp.category}</span>
                            {exp.note ? ` — ${exp.note}` : ''}
                          </span>
                          <span className="tabular-nums shrink-0 font-bold text-red-600 dark:text-red-400">
                            -{formatRupiah(exp.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {entry.log?.note && (
                    <p className="mt-2 text-xs text-[#78716C] dark:text-stone-300">
                      {entry.log.note}
                    </p>
                  )}

                  <div className="mt-2.5 flex items-center justify-end gap-2 border-t border-[#F3E8DE] pt-2 dark:border-[#332B26]">
                    <button
                      type="button"
                      onClick={() => handleEditEntry(entry.date)}
                      className="rounded-lg px-2.5 py-1 text-xs font-semibold text-[#F97316] transition hover:bg-[#FFF7ED] active:scale-[0.98] dark:text-[#FB923C] dark:hover:bg-orange-950/40"
                    >
                      Edit
                    </button>
                    {isConfirming ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleConfirmDelete(entry.date)}
                          className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-red-700 active:scale-[0.98]"
                        >
                          Yakin Hapus?
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteDate(null)}
                          className="rounded-lg px-2 py-1 text-xs font-semibold text-[#78716C] transition hover:bg-[#FFF7ED] active:scale-[0.98] dark:text-stone-400 dark:hover:bg-[#29231F]"
                        >
                          Batal
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteDate(entry.date)}
                        className="rounded-lg px-2.5 py-1 text-xs font-semibold text-red-600 transition hover:bg-red-50 active:scale-[0.98] dark:text-red-400 dark:hover:bg-red-950/40"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

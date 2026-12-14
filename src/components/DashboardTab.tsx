import { useMemo, useState } from 'react';
import type {
  AppData,
  FinanceSummary,
  ReconciliationStatus,
  TargetAllocationStatus,
} from '../types';
import { buildDailyTrendSeries, getNearestActiveTargets } from '../utils/dashboard';
import {
  calculateMerintisProgress,
  calculateTargetWaterfall,
  calculateWalletReconciliation,
  formatRupiah,
} from '../utils/finance';
import { formatIndonesianDate } from '../utils/journal';
import type { TabId } from '../utils/navigation';

interface DashboardTabProps {
  data: AppData;
  summary: FinanceSummary;
  today: string;
  onNavigate: (tab: TabId) => void;
  onOpenSettings: () => void;
}

function walletBadgeMeta(status: ReconciliationStatus, diff: number): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'KLOP':
      return {
        label: 'KLOP 100%',
        className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
      };
    case 'LEBIH':
      return {
        label: `LEBIH ${formatRupiah(diff)}`,
        className: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
      };
    case 'BOCOR':
      return {
        label: `BOCOR ${formatRupiah(Math.abs(diff))}`,
        className: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
      };
  }
}

function targetStatusMeta(status: TargetAllocationStatus): {
  label: string;
  badge: string;
  bar: string;
} {
  switch (status) {
    case 'SIAP BAYAR':
      return {
        label: 'SIAP BAYAR',
        badge: 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-stone-950',
        bar: 'bg-emerald-500',
      };
    case 'PROSES':
      return {
        label: 'PROSES',
        badge: 'bg-[#FFEDD5] text-[#C2410C] dark:bg-orange-950/60 dark:text-[#FB923C]',
        bar: 'bg-[#F97316] dark:bg-[#FB923C]',
      };
    default:
      return {
        label: 'ANTRI',
        badge: 'bg-[#FFF7ED] text-[#78716C] dark:bg-[#2A2420] dark:text-stone-300',
        bar: 'bg-[#E7D7C9] dark:bg-stone-600',
      };
  }
}

export function DashboardTab({
  data,
  summary,
  today,
  onNavigate,
  onOpenSettings,
}: DashboardTabProps) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const merintis = useMemo(
    () =>
      calculateMerintisProgress({
        startDate: data.settings.merintisStartDate,
        totalDays: data.settings.merintisTotalDays,
        today,
        activeWorkDays: summary.activeWorkDays,
      }),
    [data.settings.merintisStartDate, data.settings.merintisTotalDays, today, summary.activeWorkDays],
  );

  const todayStats = useMemo(() => {
    let income = 0;
    let expense = 0;
    let txCount = 0;
    let isWorkToday = false;

    for (const tx of data.transactions) {
      if (tx.date !== today) continue;
      if (tx.type === 'transfer') continue;
      txCount += 1;
      if (tx.type === 'income') income += tx.amount;
      if (tx.type === 'expense') expense += tx.amount;
      if (tx.dayStatus === 'Narik' || tx.dayStatus === 'Bonus Narik Minggu') {
        isWorkToday = true;
      }
    }

    return { income, expense, net: income - expense, txCount, isWorkToday };
  }, [data.transactions, today]);

  const reconciliation = useMemo(
    () => calculateWalletReconciliation(data.wallets, summary.availableBalance),
    [data.wallets, summary.availableBalance],
  );

  const waterfall = useMemo(
    () => calculateTargetWaterfall(data.targets, summary.availableBalance),
    [data.targets, summary.availableBalance],
  );

  const { items: nearestTargets, isFallbackQueue } = useMemo(
    () => getNearestActiveTargets(waterfall, 3),
    [waterfall],
  );

  const completedTargetsCount = useMemo(
    () => data.targets.filter((t) => t.executed).length,
    [data.targets],
  );

  const trendSeries = useMemo(
    () =>
      buildDailyTrendSeries(
        data.dailyLogs,
        data.unexpectedExpenses,
        7,
        today,
        data.transactions,
      ),
    [data.dailyLogs, data.unexpectedExpenses, today, data.transactions],
  );

  const trendStats = useMemo(() => {
    let maxVal = 0;
    let totalIncome = 0;
    let totalExpense = 0;
    for (const point of trendSeries) {
      if (point.income > maxVal) maxVal = point.income;
      if (point.expense > maxVal) maxVal = point.expense;
      totalIncome += point.income;
      totalExpense += point.expense;
    }
    const expenseRatio =
      totalIncome > 0 ? Math.round((totalExpense / totalIncome) * 100) : 0;
    return { maxVal, totalIncome, totalExpense, expenseRatio };
  }, [trendSeries]);

  const activePoint =
    trendSeries.find((p) => p.date === selectedDate) ??
    trendSeries[trendSeries.length - 1] ??
    null;

  const walletBadge = walletBadgeMeta(reconciliation.status, reconciliation.diff);

  return (
    <div className="space-y-4">
      {/* Kartu Tracker Fase Merintis */}
      <section
        aria-label="Tracker Fase Merintis"
        className="rounded-2xl border border-[#FFEDD5] bg-gradient-to-br from-[#FFF7ED] via-white to-white p-4 shadow-xs dark:border-[#3A2B22] dark:from-[#261D17] dark:via-[#1F1B18] dark:to-[#1F1B18]"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="inline-flex items-center rounded-full bg-[#FFEDD5] px-2 py-0.5 text-[10px] font-bold tracking-wide text-[#C2410C] uppercase dark:bg-orange-950/60 dark:text-[#FB923C]">
              Fase Merintis
            </span>
            <h2 className="tabular-nums mt-1.5 text-lg font-extrabold tracking-tight text-[#1C1917] dark:text-stone-100">
              Hari ke-{merintis.elapsedDays} dari {merintis.totalDays} Hari
            </h2>
            <p className="tabular-nums text-xs font-semibold text-[#C2410C] dark:text-[#FB923C]">
              {merintis.isCompleted
                ? 'Target hari aktif tercapai!'
                : merintis.elapsedDays === 0
                  ? `Mulai ${merintis.startDate ? formatIndonesianDate(merintis.startDate) : 'belum diatur'}`
                  : `Sisa ${merintis.calendarRemainingDays} Hari Lagi`}
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            className="shrink-0 rounded-xl border border-[#F3E8DE] bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#78716C] shadow-2xs transition hover:border-[#F97316]/50 hover:text-[#F97316] active:scale-[0.98] dark:border-[#332B26] dark:bg-[#29231F] dark:text-stone-300 dark:hover:text-[#FB923C]"
          >
            Atur Fase
          </button>
        </div>

        {/* Warm Soft-Orange Progress Bar */}
        <div className="mt-3">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-[#78716C] dark:text-stone-400">
              Hari Narik Aktif:{' '}
              <strong className="tabular-nums text-[#1C1917] dark:text-stone-200">
                {merintis.activeWorkDays} / {merintis.totalDays} hari
              </strong>
            </span>
            <span className="tabular-nums font-bold text-[#C2410C] dark:text-[#FB923C]">
              {merintis.progressPercent}%
            </span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#FFEDD5] dark:bg-[#2C2520]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#FB923C] to-[#F97316] transition-[width] duration-500 ease-out"
              style={{ width: `${merintis.progressPercent}%` }}
            />
          </div>
        </div>

        {/* Status Hari Ini Indicator */}
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#F3E8DE] bg-white/90 px-3 py-2 text-xs dark:border-[#332B26] dark:bg-[#161311]">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                todayStats.txCount > 0
                  ? todayStats.isWorkToday
                    ? 'bg-emerald-500'
                    : 'bg-[#F97316]'
                  : 'bg-stone-300 dark:bg-stone-600'
              }`}
            />
            <span className="font-semibold text-[#1C1917] dark:text-stone-200">
              {todayStats.isWorkToday
                ? 'Hari ini: Narik Aktif ✓'
                : todayStats.txCount > 0
                  ? `Hari ini: ${todayStats.txCount} transaksi tercatat`
                  : 'Hari ini: Belum ada catatan'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('transaksi')}
            className="shrink-0 font-bold text-[#C2410C] hover:underline dark:text-[#FB923C]"
          >
            {todayStats.txCount > 0 ? 'Tambah →' : 'Catat →'}
          </button>
        </div>
      </section>

      {/* Hero Card — Saldo Tersedia Siap Pakai */}
      <section className="rounded-2xl bg-gradient-to-br from-[#EA580C] via-[#C2410C] to-[#9A3412] p-4 text-white shadow-sm dark:from-[#C2410C] dark:via-[#9A3412] dark:to-[#29211C]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-orange-100">
              Saldo Tersedia Siap Pakai
            </p>
            <p className="tabular-nums mt-1 text-3xl font-extrabold tracking-tight">
              {formatRupiah(summary.availableBalance)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('transaksi')}
            className="shrink-0 rounded-xl bg-white/20 px-3 py-1.5 text-xs font-bold text-white backdrop-blur transition hover:bg-white/30 active:scale-[0.98]"
          >
            + Catat Hari Ini
          </button>
        </div>

        <div className="mt-4">
          <div className="flex items-center justify-between text-xs text-orange-100">
            <span>Progres Menuju Total Target</span>
            <span className="tabular-nums font-bold text-white">
              {summary.overallProgressPercent}%
            </span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/25">
            <div
              className="h-full rounded-full bg-white transition-[width] duration-500 ease-out"
              style={{ width: `${summary.overallProgressPercent}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-orange-100">
            <span className="tabular-nums">
              Terkumpul {formatRupiah(summary.totalNetCollected)}
            </span>
            <span className="tabular-nums">
              Target {formatRupiah(summary.totalTargetsAmount)}
            </span>
          </div>
        </div>
      </section>

      {/* Ringkasan Pemasukan vs Pengeluaran Hari Ini */}
      <section
        aria-label="Ringkasan Hari Ini"
        className="rounded-2xl border border-[#F3E8DE] bg-white p-3.5 shadow-xs dark:border-[#332B26] dark:bg-[#1F1B18]"
      >
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-[#1C1917] dark:text-stone-100">
            Arus Kas Hari Ini
          </span>
          <span className="text-[11px] text-[#78716C] dark:text-stone-400">
            {formatIndonesianDate(today)}
          </span>
        </div>
        <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-emerald-50/80 px-2 py-2 dark:bg-emerald-950/30">
            <span className="block text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
              Masuk
            </span>
            <span className="tabular-nums mt-0.5 block text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
              {formatRupiah(todayStats.income)}
            </span>
          </div>
          <div className="rounded-xl bg-red-50/80 px-2 py-2 dark:bg-red-950/30">
            <span className="block text-[10px] font-semibold text-red-700 dark:text-red-400">
              Keluar
            </span>
            <span className="tabular-nums mt-0.5 block text-xs font-extrabold text-red-700 dark:text-red-300">
              {formatRupiah(todayStats.expense)}
            </span>
          </div>
          <div className="rounded-xl bg-[#FFFBF7] px-2 py-2 dark:bg-[#161311]">
            <span className="block text-[10px] font-semibold text-[#78716C] dark:text-stone-400">
              Bersih
            </span>
            <span
              className={`tabular-nums mt-0.5 block text-xs font-extrabold ${
                todayStats.net >= 0
                  ? 'text-[#1C1917] dark:text-stone-100'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {formatRupiah(todayStats.net)}
            </span>
          </div>
        </div>
      </section>

      {/* Grid 2x2 KPI */}
      <section aria-label="Ringkasan Keuangan" className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl border border-[#F3E8DE] bg-white p-3.5 shadow-xs dark:border-[#332B26] dark:bg-[#1F1B18]">
          <p className="text-[11px] font-semibold text-[#78716C] dark:text-stone-400">
            Bersih Terkumpul
          </p>
          <p
            className={`tabular-nums mt-1 text-base font-extrabold ${
              summary.totalNetCollected < 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {formatRupiah(summary.totalNetCollected)}
          </p>
          <p className="tabular-nums mt-0.5 text-[11px] text-[#78716C]/80 dark:text-stone-500">
            Harian {formatRupiah(summary.totalDailyNet)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('target')}
          className="rounded-2xl border border-[#F3E8DE] bg-white p-3.5 text-left shadow-xs transition hover:border-[#F97316]/50 active:scale-[0.98] dark:border-[#332B26] dark:bg-[#1F1B18] dark:hover:border-[#FB923C]/50"
        >
          <p className="text-[11px] font-semibold text-[#78716C] dark:text-stone-400">
            Sudah Dieksekusi
          </p>
          <p className="tabular-nums mt-1 text-base font-extrabold text-[#1C1917] dark:text-stone-100">
            {formatRupiah(summary.totalExecutedTargets)}
          </p>
          <p className="tabular-nums mt-0.5 text-[11px] text-[#78716C]/80 dark:text-stone-500">
            {completedTargetsCount} / {data.targets.length} target selesai
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('transaksi')}
          className="rounded-2xl border border-[#F3E8DE] bg-white p-3.5 text-left shadow-xs transition hover:border-[#F97316]/50 active:scale-[0.98] dark:border-[#332B26] dark:bg-[#1F1B18] dark:hover:border-[#FB923C]/50"
        >
          <p className="text-[11px] font-semibold text-[#78716C] dark:text-stone-400">
            Hari Kerja Terlaksana
          </p>
          <p className="tabular-nums mt-1 text-base font-extrabold text-[#C2410C] dark:text-[#FB923C]">
            {summary.activeWorkDays}{' '}
            <span className="text-xs font-semibold text-[#78716C] dark:text-stone-400">
              / {data.settings.merintisTotalDays} hari
            </span>
          </p>
          <p className="mt-0.5 text-[11px] text-[#78716C]/80 dark:text-stone-500">
            Narik &amp; Bonus Minggu
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('dompet')}
          className="rounded-2xl border border-[#F3E8DE] bg-white p-3.5 text-left shadow-xs transition hover:border-[#F97316]/50 active:scale-[0.98] dark:border-[#332B26] dark:bg-[#1F1B18] dark:hover:border-[#FB923C]/50"
        >
          <p className="text-[11px] font-semibold text-[#78716C] dark:text-stone-400">
            Radar Keborosan
          </p>
          <p className="tabular-nums mt-1 text-base font-extrabold text-red-600 dark:text-red-400">
            {formatRupiah(summary.totalExpense)}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <span
              className={`tabular-nums rounded-md px-1.5 py-0.5 text-[10px] font-bold ${walletBadge.className}`}
            >
              {walletBadge.label}
            </span>
          </div>
        </button>
      </section>

      {/* Grafik Ringkas 7 Hari Terakhir + Pintasan ke Analisa Lengkap */}
      <section
        aria-label="Grafik Ringkas 7 Hari Terakhir"
        className="rounded-2xl border border-[#F3E8DE] bg-white p-4 shadow-xs dark:border-[#332B26] dark:bg-[#1F1B18]"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#1C1917] dark:text-stone-100">
              Tren 7 Hari Terakhir
            </h2>
            <p className="text-[11px] text-[#78716C] dark:text-stone-400">
              Pemasukan vs Pengeluaran harian
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('analisa')}
            className="shrink-0 rounded-lg bg-[#FFF7ED] px-2.5 py-1 text-[11px] font-bold text-[#C2410C] transition hover:bg-[#FFEDD5] active:scale-[0.98] dark:bg-orange-950/40 dark:text-[#FB923C]"
          >
            Lihat Analisa Lengkap →
          </button>
        </div>

        {/* Window totals + legend */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FFFBF7] px-3 py-2 text-xs dark:bg-[#161311]">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
              <span className="tabular-nums font-bold text-[#1C1917] dark:text-stone-200">
                {formatRupiah(trendStats.totalIncome)}
              </span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-red-500" />
              <span className="tabular-nums font-bold text-[#1C1917] dark:text-stone-200">
                {formatRupiah(trendStats.totalExpense)}
              </span>
            </span>
          </div>
          {trendStats.totalIncome > 0 && (
            <span className="tabular-nums text-[11px] font-semibold text-[#78716C] dark:text-stone-400">
              Rasio keluar {trendStats.expenseRatio}%
            </span>
          )}
        </div>

        {trendStats.maxVal === 0 ? (
          <p className="py-7 text-center text-xs text-[#78716C] dark:text-stone-500">
            Belum ada transaksi dalam 7 hari terakhir.
          </p>
        ) : (
          <>
            <div
              className="mt-3 flex h-28 items-end gap-1 border-b border-[#F3E8DE] pb-1 dark:border-[#332B26]"
              role="list"
              aria-label="Tren 7 hari terakhir"
            >
              {trendSeries.map((point) => {
                const incH =
                  point.income > 0
                    ? Math.max(6, Math.round((point.income / trendStats.maxVal) * 100))
                    : 0;
                const expH =
                  point.expense > 0
                    ? Math.max(6, Math.round((point.expense / trendStats.maxVal) * 100))
                    : 0;
                const isSelected = activePoint?.date === point.date;

                return (
                  <button
                    key={point.date}
                    type="button"
                    onClick={() => setSelectedDate(point.date)}
                    aria-label={`${formatIndonesianDate(point.date)}: Masuk ${formatRupiah(point.income)}, Keluar ${formatRupiah(point.expense)}`}
                    className={`flex h-full flex-1 flex-col items-center justify-end rounded-t-md pt-1 transition active:scale-[0.98] ${
                      isSelected
                        ? 'bg-[#FFF7ED] dark:bg-orange-950/35'
                        : 'hover:bg-[#FFFBF7] dark:hover:bg-[#29231F]'
                    }`}
                  >
                    <div className="flex h-full w-full items-end justify-center gap-0.5 px-0.5">
                      <span
                        className="w-1/2 max-w-[10px] rounded-t-xs bg-emerald-500 transition-[height] duration-300 ease-out"
                        style={{ height: `${incH}%` }}
                      />
                      <span
                        className="w-1/2 max-w-[10px] rounded-t-xs bg-red-500 transition-[height] duration-300 ease-out"
                        style={{ height: `${expH}%` }}
                      />
                    </div>
                    <span
                      className={`tabular-nums mt-1 text-[9px] leading-none ${
                        isSelected
                          ? 'font-bold text-[#F97316] dark:text-[#FB923C]'
                          : 'text-[#78716C] dark:text-stone-500'
                      }`}
                    >
                      {point.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>

            {activePoint && (
              <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-[#78716C] dark:text-stone-300">
                  {formatIndonesianDate(activePoint.date)}
                </span>
                <span className="tabular-nums text-[#78716C] dark:text-stone-300">
                  <strong className="text-emerald-600 dark:text-emerald-400">
                    +{formatRupiah(activePoint.income)}
                  </strong>{' '}
                  ·{' '}
                  <strong className="text-red-600 dark:text-red-400">
                    -{formatRupiah(activePoint.expense)}
                  </strong>
                </span>
              </div>
            )}
          </>
        )}
      </section>

      {/* Ringkasan 3 Target Terdekat (dengan thumbnail 16:9 jika ada foto) */}
      <section
        aria-label="Target Terdekat"
        className="rounded-2xl border border-[#F3E8DE] bg-white p-4 shadow-xs dark:border-[#332B26] dark:bg-[#1F1B18]"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#1C1917] dark:text-stone-100">
              {isFallbackQueue ? '3 Target Berikutnya' : '3 Target Terdekat'}
            </h2>
            <p className="text-[11px] text-[#78716C] dark:text-stone-400">
              {isFallbackQueue
                ? 'Mulai catat pemasukan untuk mengisi prioritas pertama'
                : 'Target berstatus SIAP BAYAR atau PROSES'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('target')}
            className="text-xs font-bold text-[#C2410C] transition hover:underline active:scale-[0.98] dark:text-[#FB923C]"
          >
            Lihat Semua →
          </button>
        </div>

        {nearestTargets.length === 0 ? (
          <p className="mt-3 text-center text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            Semua target finansial sudah selesai!
          </p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {nearestTargets.map((item) => {
              const meta = targetStatusMeta(item.status);
              return (
                <div
                  key={item.target.id}
                  className="rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] p-3 dark:border-[#332B26] dark:bg-[#161311]"
                >
                  <div className="flex items-center gap-2.5">
                    {item.target.imageDataUrl && (
                      <img
                        src={item.target.imageDataUrl}
                        alt={item.target.name}
                        loading="lazy"
                        className="aspect-video w-16 shrink-0 rounded-lg border border-[#F3E8DE] object-cover dark:border-[#332B26]"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-[#1C1917] dark:text-stone-100">
                            #{item.target.order} {item.target.name}
                          </p>
                          <p className="text-[11px] text-[#78716C] dark:text-stone-400">
                            {item.target.deadline || 'Tanpa deadline'}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${meta.badge}`}
                        >
                          {meta.label}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-2 flex items-center justify-between text-[11px]">
                    <span className="tabular-nums font-bold text-[#1C1917] dark:text-stone-200">
                      {formatRupiah(item.allocated)}{' '}
                      <span className="font-normal text-[#78716C] dark:text-stone-400">
                        / {formatRupiah(item.target.amount)}
                      </span>
                    </span>
                    <span className="tabular-nums font-semibold text-[#78716C] dark:text-stone-400">
                      {item.progressPercent}%
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#F3E8DE] dark:bg-[#2C2520]">
                    <div
                      className={`h-full rounded-full transition-[width] duration-500 ease-out ${meta.bar}`}
                      style={{ width: `${item.progressPercent}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

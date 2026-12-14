import { useMemo, useState } from 'react';
import type {
  AppData,
  FinanceSummary,
  ReconciliationStatus,
  TargetAllocationStatus,
} from '../types';
import { buildDailyTrendSeries, getNearestActiveTargets } from '../utils/dashboard';
import {
  calculateTargetWaterfall,
  calculateWalletReconciliation,
  formatRupiah,
} from '../utils/finance';
import { formatIndonesianDate, getTodayIsoDate } from '../utils/journal';

interface DashboardTabProps {
  data: AppData;
  summary: FinanceSummary;
  onNavigate: (tab: 'jurnal' | 'target' | 'dompet') => void;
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
        badge: 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950',
        bar: 'bg-emerald-500',
      };
    case 'PROSES':
      return {
        label: 'PROSES',
        badge: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
        bar: 'bg-blue-600',
      };
    default:
      return {
        label: 'ANTRI',
        badge: 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300',
        bar: 'bg-slate-300 dark:bg-slate-600',
      };
  }
}

export function DashboardTab({ data, summary, onNavigate }: DashboardTabProps) {
  const today = useMemo(() => getTodayIsoDate(), []);
  const [trendDays, setTrendDays] = useState<7 | 14>(7);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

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
        trendDays,
        today,
      ),
    [data.dailyLogs, data.unexpectedExpenses, trendDays, today],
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
      {/* Hero Card — Saldo Tersedia Siap Pakai */}
      <section className="rounded-2xl bg-gradient-to-br from-blue-600 to-blue-700 p-4 text-white shadow-sm dark:from-blue-700 dark:to-slate-800">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-blue-100">
              Saldo Tersedia Siap Pakai
            </p>
            <p className="tabular-nums mt-1 text-3xl font-extrabold tracking-tight">
              {formatRupiah(summary.availableBalance)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('jurnal')}
            className="shrink-0 rounded-xl bg-white/15 px-3 py-1.5 text-xs font-bold text-white backdrop-blur transition hover:bg-white/25"
          >
            + Catat Hari Ini
          </button>
        </div>

        <div className="mt-4">
          <div className="flex items-center justify-between text-xs text-blue-100">
            <span>Progres Menuju Total Target</span>
            <span className="tabular-nums font-bold text-white">
              {summary.overallProgressPercent}%
            </span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/20">
            <div
              className="h-full rounded-full bg-emerald-400 transition-all"
              style={{ width: `${summary.overallProgressPercent}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-blue-100">
            <span className="tabular-nums">
              Terkumpul {formatRupiah(summary.totalNetCollected)}
            </span>
            <span className="tabular-nums">
              Target {formatRupiah(summary.totalTargetsAmount)}
            </span>
          </div>
        </div>
      </section>

      {/* Grid 2x2 KPI */}
      <section aria-label="Ringkasan Keuangan" className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-700 dark:bg-slate-800">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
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
          <p className="tabular-nums mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
            Harian {formatRupiah(summary.totalDailyNet)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('target')}
          className="rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-xs transition hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-blue-700"
        >
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Sudah Dieksekusi
          </p>
          <p className="tabular-nums mt-1 text-base font-extrabold text-slate-900 dark:text-slate-100">
            {formatRupiah(summary.totalExecutedTargets)}
          </p>
          <p className="tabular-nums mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
            {completedTargetsCount} / {data.targets.length} target selesai
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('jurnal')}
          className="rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-xs transition hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-blue-700"
        >
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Hari Kerja Terlaksana
          </p>
          <p className="tabular-nums mt-1 text-base font-extrabold text-blue-600 dark:text-blue-400">
            {summary.activeWorkDays}{' '}
            <span className="text-xs font-semibold text-slate-400">
              / {data.settings.targetActiveDays} hari
            </span>
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
            Narik &amp; Bonus Minggu
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('dompet')}
          className="rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-xs transition hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-blue-700"
        >
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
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

      {/* Grafik Tren Pemasukan vs Pengeluaran 7-14 Hari */}
      <section
        aria-label="Grafik Tren Pemasukan dan Pengeluaran"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-700 dark:bg-slate-800"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Pemasukan vs Pengeluaran
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Rutin + mendadak · {trendDays} hari terakhir
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-900">
            {([7, 14] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => {
                  setTrendDays(days);
                  setSelectedDate(null);
                }}
                className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition ${
                  trendDays === days
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {days}H
              </button>
            ))}
          </div>
        </div>

        {/* Window totals + legend */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-slate-900/60">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
              <span className="tabular-nums font-bold text-slate-800 dark:text-slate-200">
                {formatRupiah(trendStats.totalIncome)}
              </span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-red-500" />
              <span className="tabular-nums font-bold text-slate-800 dark:text-slate-200">
                {formatRupiah(trendStats.totalExpense)}
              </span>
            </span>
          </div>
          {trendStats.totalIncome > 0 && (
            <span className="tabular-nums text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Rasio keluar {trendStats.expenseRatio}%
            </span>
          )}
        </div>

        {/* Pure CSS Lightweight Paired Bar Chart */}
        {trendStats.maxVal === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
            Belum ada transaksi dalam {trendDays} hari terakhir.
          </p>
        ) : (
          <>
            <div
              className="mt-3 flex h-32 items-end gap-1 border-b border-slate-200 pb-1 dark:border-slate-700"
              role="list"
              aria-label={`Tren ${trendDays} hari terakhir`}
            >
              {trendSeries.map((point, idx) => {
                const incH =
                  point.income > 0
                    ? Math.max(6, Math.round((point.income / trendStats.maxVal) * 100))
                    : 0;
                const expH =
                  point.expense > 0
                    ? Math.max(6, Math.round((point.expense / trendStats.maxVal) * 100))
                    : 0;
                const isSelected = activePoint?.date === point.date;
                const showLabel =
                  trendDays === 7 || idx % 2 === 1 || idx === trendSeries.length - 1;

                return (
                  <button
                    key={point.date}
                    type="button"
                    onClick={() => setSelectedDate(point.date)}
                    aria-label={`${formatIndonesianDate(point.date)}: Masuk ${formatRupiah(point.income)}, Keluar ${formatRupiah(point.expense)}`}
                    className={`flex h-full flex-1 flex-col items-center justify-end rounded-t-md pt-1 transition ${
                      isSelected
                        ? 'bg-blue-50/90 dark:bg-blue-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-700/40'
                    }`}
                  >
                    <div className="flex h-full w-full items-end justify-center gap-0.5 px-0.5">
                      <span
                        className="w-1/2 max-w-[10px] rounded-t-xs bg-emerald-500 transition-all"
                        style={{ height: `${incH}%` }}
                      />
                      <span
                        className="w-1/2 max-w-[10px] rounded-t-xs bg-red-500 transition-all"
                        style={{ height: `${expH}%` }}
                      />
                    </div>
                    <span
                      className={`tabular-nums mt-1 text-[9px] leading-none ${
                        isSelected
                          ? 'font-bold text-blue-600 dark:text-blue-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {showLabel ? point.shortLabel : '\u00A0'}
                    </span>
                  </button>
                );
              })}
            </div>

            {activePoint && (
              <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  {formatIndonesianDate(activePoint.date)}
                </span>
                <span className="tabular-nums text-slate-600 dark:text-slate-300">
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

      {/* Ringkasan 3 Target Terdekat */}
      <section
        aria-label="Target Terdekat"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-700 dark:bg-slate-800"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {isFallbackQueue ? '3 Target Berikutnya' : '3 Target Terdekat'}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isFallbackQueue
                ? 'Mulai catat pemasukan untuk mengisi prioritas pertama'
                : 'Target berstatus SIAP BAYAR atau PROSES'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('target')}
            className="text-xs font-bold text-blue-600 hover:underline dark:text-blue-400"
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
                  className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-900/50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                        #{item.target.order} {item.target.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.target.deadline || 'Tanpa deadline'}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${meta.badge}`}
                    >
                      {meta.label}
                    </span>
                  </div>

                  <div className="mt-2 flex items-center justify-between text-[11px]">
                    <span className="tabular-nums font-bold text-slate-800 dark:text-slate-200">
                      {formatRupiah(item.allocated)}{' '}
                      <span className="font-normal text-slate-400">
                        / {formatRupiah(item.target.amount)}
                      </span>
                    </span>
                    <span className="tabular-nums font-semibold text-slate-500 dark:text-slate-400">
                      {item.progressPercent}%
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                    <div
                      className={`h-full rounded-full transition-all ${meta.bar}`}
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

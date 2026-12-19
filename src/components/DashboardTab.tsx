import { useMemo, useState } from 'react';
import type {
  AppData,
  FinanceSummary,
  TargetAllocationStatus,
} from '../types';
import { buildDailyTrendSeries, getNearestActiveTargets } from '../utils/dashboard';
import {
  calculateMerintisProgress,
  calculatePhasedProjection,
  calculateTargetWaterfall,
  daysBetweenIsoDates,
  estimateTargetCompletionByPhases,
  formatRupiah,
  getVaultBalances,
  resolveDailyTargetForDate,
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

function targetStatusMeta(status: TargetAllocationStatus): {
  label: string;
  badge: string;
  bar: string;
} {
  switch (status) {
    case 'SIAP BAYAR':
      return {
        label: 'Siap Bayar',
        badge: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
        bar: 'bg-emerald-500',
      };
    case 'PROSES':
      return {
        label: 'Proses',
        badge: 'bg-[#FFF7ED] text-[#C2410C] dark:bg-orange-950/50 dark:text-[#FB923C]',
        bar: 'bg-[#F97316] dark:bg-[#FB923C]',
      };
    default:
      return {
        label: 'Antri',
        badge: 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300',
        bar: 'bg-stone-300 dark:bg-stone-600',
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
      if (tx.type === 'expense' && tx.targetId) continue;
      txCount += 1;
      if (tx.type === 'income') {
        income += tx.amount;
        if (tx.categoryId === 'cat-shopee') isWorkToday = true;
      }
      if (tx.type === 'expense') expense += tx.amount;
      if (tx.dayStatus === 'Narik' || tx.dayStatus === 'Bonus Narik Minggu') {
        isWorkToday = true;
      }
    }

    return { income, expense, net: income - expense, txCount, isWorkToday };
  }, [data.transactions, today]);

  const vault = useMemo(() => getVaultBalances(data.wallets), [data.wallets]);

  const waterfall = useMemo(
    () => calculateTargetWaterfall(data.targets, vault.vaultBalance),
    [data.targets, vault.vaultBalance],
  );

  const { items: nearestTargets, isFallbackQueue } = useMemo(
    () => getNearestActiveTargets(waterfall, 3),
    [waterfall],
  );

  const focusTargetItem = useMemo(
    () => waterfall.find((w) => !w.target.executed && !w.target.onHold) ?? null,
    [waterfall],
  );

  const focusPhaseEstimate = useMemo(() => {
    if (!focusTargetItem || focusTargetItem.remaining <= 0) return null;
    return estimateTargetCompletionByPhases({
      remainingAmount: focusTargetItem.remaining,
      today,
      settings: data.settings,
      todayLoggedNet: todayStats.net,
    });
  }, [focusTargetItem, today, data.settings, todayStats.net]);

  const backupDaysAgo = useMemo(() => {
    if (data.transactions.length === 0) return null;
    const lastRef = data.settings.lastExportedAt;
    if (!lastRef) return 8;
    const diff = daysBetweenIsoDates(lastRef, today);
    return diff !== null && diff >= 7 ? diff : null;
  }, [data.transactions.length, data.settings.lastExportedAt, today]);

  const completedTargetsCount = useMemo(
    () => data.targets.filter((t) => t.executed).length,
    [data.targets],
  );

  const nonHeldTargetsCount = useMemo(
    () => data.targets.filter((t) => !t.onHold || t.executed).length,
    [data.targets],
  );

  const heldTargetsCount = useMemo(
    () => data.targets.filter((t) => t.onHold && !t.executed).length,
    [data.targets],
  );

  const todayTarget = useMemo(
    () => resolveDailyTargetForDate(today, data.settings),
    [today, data.settings],
  );

  const phasedProjection = useMemo(
    () =>
      calculatePhasedProjection({
        settings: data.settings,
        currentFunds: summary.totalExecutedTargets + vault.totalNetWorth,
        today,
        todayLoggedNet: todayStats.net,
      }),
    [data.settings, summary.totalExecutedTargets, vault.totalNetWorth, today, todayStats.net],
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

  return (
    <div className="space-y-5">
      {/* Pengingat Halus Backup Offline (> 7 Hari) */}
      {backupDaysAgo !== null && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-2xl border border-[#F97316]/35 bg-[#FFF7ED] px-3.5 py-2.5 text-xs dark:border-orange-900/60 dark:bg-orange-950/30"
        >
          <p className="min-w-0 font-medium text-[#9A3412] dark:text-[#FDBA74]">
            {data.settings.lastExportedAt
              ? `Sudah ${backupDaysAgo} hari belum Export Backup JSON.`
              : 'Belum pernah Export Backup JSON sejak mulai mencatat.'}
          </p>
          <button
            type="button"
            onClick={onOpenSettings}
            className="shrink-0 rounded-lg bg-[#C2410C] px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs transition hover:bg-[#9A3412] active:scale-[0.98]"
          >
            Backup →
          </button>
        </div>
      )}

      {/* Tracker Fase Merintis */}
      <section
        aria-label="Tracker Fase Merintis"
        className="rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-stone-500 dark:text-stone-400">
              Fase Merintis
            </p>
            <h1 className="tabular-nums mt-0.5 text-lg font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
              Hari ke-{merintis.elapsedDays} dari {merintis.totalDays}
            </h1>
            <p className="tabular-nums mt-0.5 text-xs font-medium text-[#C2410C] dark:text-[#FB923C]">
              {merintis.isCompleted
                ? 'Target hari tercapai'
                : merintis.elapsedDays === 0
                  ? `Mulai ${merintis.startDate ? formatIndonesianDate(merintis.startDate) : 'belum diatur'}`
                  : `Sisa ${merintis.calendarRemainingDays} hari lagi`}
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            className="shrink-0 rounded-lg border border-stone-200/70 bg-stone-50/80 px-2.5 py-1.5 text-xs font-medium text-stone-600 transition hover:border-stone-300 hover:text-[#1C1917] active:scale-[0.98] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-300"
          >
            Atur
          </button>
        </div>

        {/* Warm Soft-Orange Progress Bar */}
        <div className="mt-3.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-stone-500 dark:text-stone-400">
              Hari aktif{' '}
              <strong className="tabular-nums font-semibold text-[#1C1917] dark:text-stone-200">
                {merintis.activeWorkDays}/{merintis.totalDays}
              </strong>
            </span>
            <span className="tabular-nums font-semibold text-[#C2410C] dark:text-[#FB923C]">
              {merintis.progressPercent}%
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800">
            <div
              className="h-full rounded-full bg-[#F97316] transition-[width] duration-500 ease-out dark:bg-[#FB923C]"
              style={{ width: `${merintis.progressPercent}%` }}
            />
          </div>
        </div>

        {/* Status Hari Ini */}
        <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-stone-200/70 pt-3 text-xs dark:border-stone-800">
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
            <span className="font-medium text-[#1C1917] dark:text-stone-200">
              {todayStats.isWorkToday
                ? 'Hari ini: Narik Aktif'
                : todayStats.txCount > 0
                  ? `Hari ini: ${todayStats.txCount} transaksi`
                  : 'Hari ini: Belum dicatat'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('transaksi')}
            className="shrink-0 font-semibold text-[#C2410C] hover:underline dark:text-[#FB923C]"
          >
            {todayStats.txCount > 0 ? 'Tambah →' : 'Catat →'}
          </button>
        </div>
      </section>

      {/* Hero Card — Saldo Target (Bank Jago) & Total Net Worth Sampingan */}
      <section className="rounded-2xl bg-gradient-to-br from-[#EA580C] via-[#C2410C] to-[#9A3412] p-4 text-white shadow-sm dark:from-[#C2410C] dark:via-[#9A3412] dark:to-[#29211C]">
        <div className="grid grid-cols-2 items-stretch gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('target')}
            className="min-w-0 rounded-xl bg-white/12 p-3 text-left backdrop-blur transition hover:bg-white/20 active:scale-[0.98]"
          >
            <p className="text-[11px] font-medium text-orange-100">Saldo Target (Jago)</p>
            <p className="tabular-nums mt-1 truncate text-xl font-bold tracking-tight">
              {formatRupiah(vault.vaultBalance)}
            </p>
            <p className="mt-0.5 text-[10px] text-orange-100/85">Terintegrasi target</p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('dompet')}
            className="min-w-0 rounded-xl bg-white/12 p-3 text-left backdrop-blur transition hover:bg-white/20 active:scale-[0.98]"
          >
            <p className="text-[11px] font-medium text-orange-100">Total Net Worth</p>
            <p className="tabular-nums mt-1 truncate text-xl font-bold tracking-tight">
              {formatRupiah(vault.totalNetWorth)}
            </p>
            <p className="mt-0.5 text-[10px] text-orange-100/85">
              Semua {data.wallets.length} dompet
            </p>
          </button>
        </div>

        <div className="mt-3.5">
          <div className="flex items-center justify-between text-xs text-orange-100">
            <span>Progres Target</span>
            <span className="tabular-nums font-semibold text-white">
              {summary.overallProgressPercent}%
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/25">
            <div
              className="h-full rounded-full bg-white transition-[width] duration-500 ease-out"
              style={{ width: `${summary.overallProgressPercent}%` }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-orange-100/90">
            <span className="tabular-nums">
              Selesai + Jago {formatRupiah(summary.totalExecutedTargets + vault.vaultBalance)}
            </span>
            <span className="tabular-nums">
              Target {formatRupiah(summary.totalTargetsAmount)}
            </span>
          </div>
        </div>

        {/* Saldo Di Luar Target Reminder */}
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-black/15 px-3 py-2 text-xs">
          <div className="min-w-0">
            <span className="tabular-nums font-semibold text-white">
              Di Luar Target: {formatRupiah(vault.outsideBalance)}
            </span>
            <span className="block text-[10px] text-orange-100/90">
              Kalau tidak mendesak, langsung masukkan ke Bank Jago
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('dompet')}
            className="shrink-0 rounded-lg bg-white/20 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-white/30 active:scale-[0.98]"
          >
            Setor →
          </button>
        </div>
      </section>

      {/* Arus Kas Hari Ini */}
      <section
        aria-label="Ringkasan Hari Ini"
        className="rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
            Hari Ini
          </h2>
          <span className="text-xs text-stone-500 dark:text-stone-400">
            {formatIndonesianDate(today)}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-3 items-stretch gap-2 text-center">
          <div className="min-w-0 rounded-xl bg-stone-50/80 px-2 py-2.5 dark:bg-[#161311]">
            <span className="block text-xs text-stone-500 dark:text-stone-400">
              Masuk
            </span>
            <span className="tabular-nums mt-0.5 block truncate text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              {formatRupiah(todayStats.income)}
            </span>
          </div>
          <div className="min-w-0 rounded-xl bg-stone-50/80 px-2 py-2.5 dark:bg-[#161311]">
            <span className="block text-xs text-stone-500 dark:text-stone-400">
              Keluar
            </span>
            <span className="tabular-nums mt-0.5 block truncate text-xs font-semibold text-red-600 dark:text-red-400">
              {formatRupiah(todayStats.expense)}
            </span>
          </div>
          <div className="min-w-0 rounded-xl bg-stone-50/80 px-2 py-2.5 dark:bg-[#161311]">
            <span className="block text-xs text-stone-500 dark:text-stone-400">
              Bersih
            </span>
            <span
              className={`tabular-nums mt-0.5 block truncate text-xs font-semibold ${
                todayStats.net >= 0
                  ? 'text-[#1C1917] dark:text-stone-100'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {formatRupiah(todayStats.net)}
            </span>
          </div>
        </div>

        {/* Mini Tracker Target Harian (Dinamis sesuai Fase & Hari Libur) */}
        {todayTarget.isOffDay ? (
          <div className="mt-3 border-t border-stone-200/70 pt-3 dark:border-stone-800">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-medium text-stone-600 dark:text-stone-300">
                <span className="rounded bg-[#FFF7ED] px-1.5 py-0.5 text-[10px] font-semibold text-[#C2410C] dark:bg-orange-950/60 dark:text-[#FB923C]">
                  {todayTarget.isHiatus ? 'Hiatus' : 'Libur Rutin'}
                </span>
                <span className="truncate">
                  {todayTarget.isHiatus
                    ? todayTarget.hiatusLabel || 'Blok Libur Panjang'
                    : 'Tidak dihitung gagal target'}
                </span>
              </span>
              <span
                className={`tabular-nums shrink-0 font-semibold ${
                  todayStats.net > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-stone-500 dark:text-stone-400'
                }`}
              >
                {todayStats.net > 0
                  ? `Bonus +${formatRupiah(todayStats.net)} ✓`
                  : 'Bebas Target'}
              </span>
            </div>
          </div>
        ) : (
          todayTarget.targetAmount > 0 &&
          (() => {
            const dailyPct = Math.min(
              100,
              Math.max(0, Math.round((todayStats.net / todayTarget.targetAmount) * 100)),
            );
            const remainingDaily = Math.max(0, todayTarget.targetAmount - todayStats.net);
            return (
              <div className="mt-3 border-t border-stone-200/70 pt-3 dark:border-stone-800">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="flex min-w-0 items-center gap-1.5 text-stone-500 dark:text-stone-400">
                    {todayTarget.phaseLabel && (
                      <span className="shrink-0 rounded bg-[#FFF7ED] px-1.5 py-0.5 text-[10px] font-semibold text-[#C2410C] dark:bg-orange-950/60 dark:text-[#FB923C]">
                        {todayTarget.phaseLabel}
                      </span>
                    )}
                    <span className="truncate">
                      Target{' '}
                      <strong className="tabular-nums font-semibold text-[#1C1917] dark:text-stone-200">
                        {formatRupiah(todayTarget.targetAmount)}
                      </strong>
                    </span>
                  </span>
                  <span className="tabular-nums shrink-0 font-semibold text-[#C2410C] dark:text-[#FB923C]">
                    {remainingDaily === 0
                      ? 'Tercapai ✓'
                      : `Kurang ${formatRupiah(remainingDaily)}`}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#FB923C] to-[#C2410C] transition-[width] duration-500 ease-out"
                    style={{ width: `${dailyPct}%` }}
                  />
                </div>
              </div>
            );
          })()
        )}

        {/* Penghubung Target Harian <-> Target Utama yang Sedang Dikejar */}
        {focusTargetItem && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#F97316]/25 bg-[#FFF7ED]/75 px-3 py-2 text-[11px] dark:border-orange-900/50 dark:bg-orange-950/25">
            <div className="min-w-0">
              <p className="truncate font-semibold text-[#1C1917] dark:text-stone-100">
                Fokus #{focusTargetItem.target.order}: {focusTargetItem.target.name}
              </p>
              <p className="tabular-nums mt-0.5 text-stone-600 dark:text-stone-300">
                {focusTargetItem.remaining === 0
                  ? 'Dana di Jago sudah cukup — siap diselesaikan!'
                  : focusPhaseEstimate && focusPhaseEstimate.estimatedDate
                    ? `Est. lunas ${formatIndonesianDate(focusPhaseEstimate.estimatedDate)} (${focusPhaseEstimate.workDaysNeeded} hr narik)`
                    : `Kurang ${formatRupiah(focusTargetItem.remaining)}`}
                {focusTargetItem.remaining > 0 &&
                  !todayTarget.isOffDay &&
                  todayTarget.targetAmount > 0 &&
                  focusTargetItem.target.amount > 0 &&
                  ` · +target hari ini → ${Math.min(
                    100,
                    Math.round(
                      ((focusTargetItem.allocated + todayTarget.targetAmount) /
                        focusTargetItem.target.amount) *
                        100,
                    ),
                  )}%`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('target')}
              className="shrink-0 rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-[#C2410C] shadow-2xs transition hover:bg-orange-50 active:scale-[0.98] dark:bg-[#1F1B18] dark:text-[#FB923C]"
            >
              Target →
            </button>
          </div>
        )}
      </section>

      {/* Proyeksi Target Bertahap */}
      {phasedProjection.hasPhases && (
        <section
          aria-label="Proyeksi Target Bertahap"
          className="rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
                Proyeksi Target Bertahap
              </h2>
              <p className="tabular-nums text-[11px] text-stone-500 dark:text-stone-400">
                {phasedProjection.totalWorkDays} hari kerja aktif · {phasedProjection.totalOffDays} hari libur
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="shrink-0 text-xs font-semibold text-[#C2410C] transition hover:underline active:scale-[0.98] dark:text-[#FB923C]"
            >
              Atur Fase →
            </button>
          </div>

          <div className="mt-3 space-y-1.5">
            {phasedProjection.phases.map(({ phase, workDays, projectedIncome }) => {
              const isCurrent = phase.startDate <= today && today <= phase.endDate;
              return (
                <div
                  key={phase.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                    isCurrent
                      ? 'border-[#F97316]/60 bg-[#FFF7ED]/80 dark:border-[#FB923C]/50 dark:bg-orange-950/30'
                      : 'border-stone-200/70 bg-stone-50/70 dark:border-stone-800 dark:bg-[#161311]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-semibold text-[#1C1917] dark:text-stone-100">
                        {phase.label}
                      </span>
                      {isCurrent && (
                        <span className="shrink-0 rounded bg-[#C2410C] px-1.5 py-0.5 text-[9px] font-bold text-white uppercase">
                          Aktif
                        </span>
                      )}
                    </div>
                    <p className="tabular-nums text-[11px] text-stone-500 dark:text-stone-400">
                      {workDays} hr × {formatRupiah(phase.dailyTarget)}
                    </p>
                  </div>
                  <span className="tabular-nums shrink-0 font-bold text-[#C2410C] dark:text-[#FB923C]">
                    +{formatRupiah(projectedIncome)}
                  </span>
                </div>
              );
            })}
          </div>

          {(() => {
            const projDiff = phasedProjection.projectedTotalFunds - summary.totalTargetsAmount;
            const bonusOffDayGain = data.settings.dailyTarget > 0 ? data.settings.dailyTarget : 120000;
            const extraOffDaysNeeded =
              projDiff < 0 ? Math.ceil(Math.abs(projDiff) / bonusOffDayGain) : 0;
            return (
              <div className="mt-3 space-y-2 rounded-xl bg-stone-50/90 px-3 py-2.5 text-xs dark:bg-[#161311]">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="block text-[11px] text-stone-500 dark:text-stone-400">
                      Proyeksi Dana ({phasedProjection.remainingWorkDays} hr sisa + saldo)
                    </span>
                    <span className="tabular-nums text-sm font-bold text-[#1C1917] dark:text-stone-100">
                      {formatRupiah(phasedProjection.projectedTotalFunds)}
                    </span>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="tabular-nums block text-[11px] text-stone-500 dark:text-stone-400">
                      Target {formatRupiah(summary.totalTargetsAmount)}
                    </span>
                    <span
                      className={`tabular-nums text-xs font-semibold ${
                        projDiff >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-[#C2410C] dark:text-[#FB923C]'
                      }`}
                    >
                      {projDiff >= 0
                        ? `Surplus +${formatRupiah(projDiff)}`
                        : `Selisih ${formatRupiah(projDiff)}`}
                    </span>
                  </div>
                </div>
                {projDiff < 0 && extraOffDaysNeeded > 0 && (
                  <p className="tabular-nums border-t border-stone-200/70 pt-1.5 text-[11px] text-stone-600 dark:border-stone-800 dark:text-stone-300">
                    Tip Pace: ambil{' '}
                    <strong className="font-semibold text-[#C2410C] dark:text-[#FB923C]">
                      {extraOffDaysNeeded}x narik di hari libur
                    </strong>{' '}
                    ({formatRupiah(bonusOffDayGain)}/hr) → langsung surplus{' '}
                    <strong className="font-semibold text-emerald-600 dark:text-emerald-400">
                      +{formatRupiah(projDiff + extraOffDaysNeeded * bonusOffDayGain)}
                    </strong>
                    .
                  </p>
                )}
              </div>
            );
          })()}

          {data.settings.hiatusRanges && data.settings.hiatusRanges.length > 0 && (
            <p className="mt-2.5 text-[11px] text-stone-500 dark:text-stone-400">
              Hiatus terjadwal:{' '}
              <strong className="font-medium text-[#1C1917] dark:text-stone-200">
                {data.settings.hiatusRanges[0].label}
              </strong>{' '}
              ({data.settings.hiatusRanges[0].startDate} s.d.{' '}
              {data.settings.hiatusRanges[0].endDate})
            </p>
          )}
        </section>
      )}

      {/* Grid 2x2 KPI (uniform heights) */}
      <section aria-label="Ringkasan Keuangan" className="grid grid-cols-2 items-stretch gap-3">
        <div className="flex flex-col justify-between rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]">
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Bersih Terkumpul
          </p>
          <p
            className={`tabular-nums mt-1.5 text-base font-bold ${
              summary.totalNetCollected < 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {formatRupiah(summary.totalNetCollected)}
          </p>
          <p className="tabular-nums mt-1 text-xs text-stone-500 dark:text-stone-400">
            Harian {formatRupiah(summary.totalDailyNet)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('target')}
          className="flex flex-col justify-between rounded-2xl border border-stone-200/70 bg-white p-4 text-left shadow-xs transition hover:border-stone-300 active:scale-[0.98] dark:border-stone-800 dark:bg-[#1F1B18] dark:hover:border-stone-700"
        >
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Sudah Dieksekusi
          </p>
          <p className="tabular-nums mt-1.5 text-base font-bold text-[#1C1917] dark:text-stone-100">
            {formatRupiah(summary.totalExecutedTargets)}
          </p>
          <p className="tabular-nums mt-1 text-xs text-stone-500 dark:text-stone-400">
            {completedTargetsCount}/{nonHeldTargetsCount} target
            {heldTargetsCount > 0 ? ` · ${heldTargetsCount} hold` : ''}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('transaksi')}
          className="flex flex-col justify-between rounded-2xl border border-stone-200/70 bg-white p-4 text-left shadow-xs transition hover:border-stone-300 active:scale-[0.98] dark:border-stone-800 dark:bg-[#1F1B18] dark:hover:border-stone-700"
        >
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Hari Kerja Aktif
          </p>
          <p className="tabular-nums mt-1.5 text-base font-bold text-[#C2410C] dark:text-[#FB923C]">
            {summary.activeWorkDays}{' '}
            <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
              / {data.settings.merintisTotalDays}
            </span>
          </p>
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            Narik &amp; Bonus
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('analisa')}
          className="flex flex-col justify-between rounded-2xl border border-stone-200/70 bg-white p-4 text-left shadow-xs transition hover:border-stone-300 active:scale-[0.98] dark:border-stone-800 dark:bg-[#1F1B18] dark:hover:border-stone-700"
        >
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Total Pengeluaran
          </p>
          <p className="tabular-nums mt-1.5 text-base font-bold text-red-600 dark:text-red-400">
            {formatRupiah(summary.totalExpense)}
          </p>
          <p className="tabular-nums mt-1 text-xs text-stone-500 dark:text-stone-400">
            Rutin {formatRupiah(summary.totalRoutineExpense)}
          </p>
        </button>
      </section>

      {/* Grafik Ringkas 7 Hari Terakhir */}
      <section
        aria-label="Grafik Ringkas 7 Hari Terakhir"
        className="rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
            Tren 7 Hari
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('analisa')}
            className="shrink-0 text-xs font-semibold text-[#C2410C] transition hover:underline active:scale-[0.98] dark:text-[#FB923C]"
          >
            Analisa →
          </button>
        </div>

        {/* Totals + legend */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-stone-50/80 px-3 py-2 text-xs dark:bg-[#161311]">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span className="tabular-nums font-semibold text-[#1C1917] dark:text-stone-200">
                {formatRupiah(trendStats.totalIncome)}
              </span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-red-500" />
              <span className="tabular-nums font-semibold text-[#1C1917] dark:text-stone-200">
                {formatRupiah(trendStats.totalExpense)}
              </span>
            </span>
          </div>
          {trendStats.totalIncome > 0 && (
            <span className="tabular-nums text-xs text-stone-500 dark:text-stone-400">
              Rasio {trendStats.expenseRatio}%
            </span>
          )}
        </div>

        {trendStats.maxVal === 0 ? (
          <p className="py-7 text-center text-xs text-stone-500 dark:text-stone-400">
            Belum ada transaksi 7 hari terakhir
          </p>
        ) : (
          <>
            <div
              className="mt-3 flex h-28 items-end gap-1 border-b border-stone-200/70 pb-1 dark:border-stone-800"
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
                        : 'hover:bg-stone-50 dark:hover:bg-[#29231F]'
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
                      className={`tabular-nums mt-1 text-[10px] leading-none ${
                        isSelected
                          ? 'font-semibold text-[#C2410C] dark:text-[#FB923C]'
                          : 'text-stone-500 dark:text-stone-400'
                      }`}
                    >
                      {point.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>

            {activePoint && (
              <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
                <span className="text-stone-500 dark:text-stone-400">
                  {formatIndonesianDate(activePoint.date)}
                </span>
                <span className="tabular-nums text-stone-500 dark:text-stone-400">
                  <strong className="font-semibold text-emerald-600 dark:text-emerald-400">
                    +{formatRupiah(activePoint.income)}
                  </strong>{' '}
                  ·{' '}
                  <strong className="font-semibold text-red-600 dark:text-red-400">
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
        className="rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
            {isFallbackQueue ? 'Target Berikutnya' : 'Target Terdekat'}
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('target')}
            className="text-xs font-semibold text-[#C2410C] transition hover:underline active:scale-[0.98] dark:text-[#FB923C]"
          >
            Semua →
          </button>
        </div>

        {nearestTargets.length === 0 ? (
          <p className="mt-3 text-center text-xs font-medium text-emerald-600 dark:text-emerald-400">
            Semua target selesai
          </p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {nearestTargets.map((item) => {
              const meta = targetStatusMeta(item.status);
              return (
                <div
                  key={item.target.id}
                  className="rounded-xl border border-stone-200/70 bg-stone-50/70 p-3 dark:border-stone-800 dark:bg-[#161311]"
                >
                  <div className="flex items-center gap-2.5">
                    {item.target.imageDataUrl && (
                      <img
                        src={item.target.imageDataUrl}
                        alt={item.target.name}
                        loading="lazy"
                        className="aspect-video w-16 shrink-0 rounded-lg border border-stone-200/70 object-cover dark:border-stone-800"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[#1C1917] dark:text-stone-100">
                            #{item.target.order} {item.target.name}
                          </p>
                          <p className="text-xs text-stone-500 dark:text-stone-400">
                            {item.target.deadline || 'Fleksibel'}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium ${meta.badge}`}
                        >
                          {meta.label}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-2 flex items-center justify-between text-xs">
                    <span className="tabular-nums font-semibold text-[#1C1917] dark:text-stone-200">
                      {formatRupiah(item.allocated)}{' '}
                      <span className="font-normal text-stone-500 dark:text-stone-400">
                        / {formatRupiah(item.target.amount)}
                      </span>
                    </span>
                    <span className="tabular-nums text-stone-500 dark:text-stone-400">
                      {item.progressPercent}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-200/70 dark:bg-stone-800">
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

import { useMemo, useState } from 'react';
import type { AppData, FinanceSummary } from '../types';
import { buildDailyTrendSeries } from '../utils/dashboard';
import {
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

export function DashboardTab({
  data,
  summary,
  today,
  onNavigate,
  onOpenSettings,
}: DashboardTabProps) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const todayStats = useMemo(() => {
    let income = 0;
    let expense = 0;
    let txCount = 0;

    for (const tx of data.transactions) {
      if (tx.date !== today || tx.type === 'transfer') continue;
      if (tx.type === 'expense' && tx.targetId) continue;
      txCount += 1;
      if (tx.type === 'income') income += tx.amount;
      if (tx.type === 'expense') expense += tx.amount;
    }

    return { income, expense, net: income - expense, txCount };
  }, [data.transactions, today]);

  const vault = useMemo(() => getVaultBalances(data.wallets), [data.wallets]);

  const waterfall = useMemo(
    () => calculateTargetWaterfall(data.targets, vault.vaultBalance),
    [data.targets, vault.vaultBalance],
  );

  const focusTargetItem = useMemo(
    () => waterfall.find((w) => !w.target.executed && !w.target.onHold) ?? null,
    [waterfall],
  );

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
    return { maxVal, totalIncome, totalExpense };
  }, [trendSeries]);

  const activePoint =
    trendSeries.find((p) => p.date === selectedDate) ??
    trendSeries[trendSeries.length - 1] ??
    null;

  const dailyPct =
    !todayTarget.isOffDay && todayTarget.targetAmount > 0
      ? Math.min(100, Math.max(0, Math.round((todayStats.net / todayTarget.targetAmount) * 100)))
      : 100;
  const remainingDaily = Math.max(0, todayTarget.targetAmount - todayStats.net);
  const projDiff = phasedProjection.projectedTotalFunds - summary.totalTargetsAmount;

  return (
    <div className="space-y-4">
      {/* Pengingat Backup Offline (> 7 Hari) — 1 baris tipis */}
      {backupDaysAgo !== null && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-2xl border border-[#F97316]/35 bg-[#FFF7ED] px-3.5 py-2 text-xs dark:border-orange-900/60 dark:bg-orange-950/30"
        >
          <span className="truncate font-medium text-[#9A3412] dark:text-[#FDBA74]">
            {data.settings.lastExportedAt
              ? `Backup terakhir ${backupDaysAgo} hari lalu`
              : 'Belum backup JSON'}
          </span>
          <button
            type="button"
            onClick={onOpenSettings}
            className="shrink-0 rounded-lg bg-[#C2410C] px-2.5 py-1 text-[11px] font-semibold text-white active:scale-[0.98]"
          >
            Backup
          </button>
        </div>
      )}

      {/* BLOK 1 (PALING ATAS & BESAR): Target Push Hari Ini */}
      <section
        aria-label="Target Push Hari Ini"
        className="overflow-hidden rounded-2xl border-2 border-[#F97316]/45 bg-white shadow-sm dark:border-[#FB923C]/40 dark:bg-[#1F1B18]"
      >
        <div className="bg-gradient-to-br from-[#FFF7ED] via-white to-white p-4 dark:from-orange-950/40 dark:via-[#1F1B18] dark:to-[#1F1B18]">
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-md bg-[#C2410C] px-2 py-0.5 text-[10px] font-bold tracking-wide text-white uppercase">
              {todayTarget.isHiatus
                ? todayTarget.hiatusLabel || 'Hiatus'
                : todayTarget.isWeeklyOffDay
                  ? 'Libur Rutin'
                  : todayTarget.phaseLabel || 'Target Harian'}
            </span>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                {formatIndonesianDate(today)}
              </span>
              <button
                type="button"
                onClick={onOpenSettings}
                className="rounded-md border border-stone-200/80 bg-white px-2 py-0.5 text-[10px] font-semibold text-stone-600 transition hover:border-[#F97316] hover:text-[#C2410C] dark:border-stone-700 dark:bg-[#161311] dark:text-stone-300"
              >
                Atur
              </button>
            </div>
          </div>

          {todayTarget.isOffDay ? (
            <div className="mt-3 flex items-end justify-between gap-3">
              <div>
                <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                  Target Hari Ini
                </p>
                <p className="mt-0.5 text-2xl font-extrabold tracking-tight text-[#1C1917] dark:text-stone-100">
                  {todayStats.net > 0 ? `+${formatRupiah(todayStats.net)}` : 'Bebas Target'}
                </p>
              </div>
              <span
                className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                  todayStats.net > 0
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300'
                }`}
              >
                {todayStats.net > 0 ? 'Bonus Libur ✓' : 'Hari Libur'}
              </span>
            </div>
          ) : (
            <div className="mt-3">
              <div className="flex items-baseline justify-between gap-2">
                <div className="min-w-0">
                  <span className="tabular-nums text-3xl font-extrabold tracking-tight text-[#1C1917] dark:text-stone-100">
                    {formatRupiah(todayStats.net)}
                  </span>
                  <span className="tabular-nums ml-1.5 text-sm font-semibold text-stone-400 dark:text-stone-500">
                    / {formatRupiah(todayTarget.targetAmount)}
                  </span>
                </div>
                <span
                  className={`tabular-nums shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold ${
                    remainingDaily === 0
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-[#FFF7ED] text-[#C2410C] dark:bg-orange-950/60 dark:text-[#FB923C]'
                  }`}
                >
                  {remainingDaily === 0 ? 'Tercapai ✓' : `-${formatRupiah(remainingDaily)}`}
                </span>
              </div>

              <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-orange-100 dark:bg-stone-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#FB923C] to-[#C2410C] transition-[width] duration-500 ease-out"
                  style={{ width: `${dailyPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Footer 1 baris: Masuk/Keluar + Tombol Catat */}
          <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-stone-200/70 pt-3 dark:border-stone-800">
            <div className="tabular-nums flex items-center gap-3 text-xs">
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                +{formatRupiah(todayStats.income)}
              </span>
              <span className="font-semibold text-red-600 dark:text-red-400">
                -{formatRupiah(todayStats.expense)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('transaksi')}
              className="rounded-xl bg-[#C2410C] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#9A3412] active:scale-[0.98]"
            >
              + Catat
            </button>
          </div>
        </div>
      </section>

      {/* BLOK 2: Brankas Jago & Total Net Worth */}
      <section className="rounded-2xl bg-gradient-to-br from-[#EA580C] via-[#C2410C] to-[#9A3412] p-4 text-white shadow-sm dark:from-[#C2410C] dark:via-[#9A3412] dark:to-[#29211C]">
        <div className="grid grid-cols-2 items-stretch gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('target')}
            className="min-w-0 rounded-xl bg-white/12 p-3 text-left backdrop-blur transition hover:bg-white/20 active:scale-[0.98]"
          >
            <p className="text-[11px] font-medium text-orange-100">Brankas Jago</p>
            <p className="tabular-nums mt-0.5 truncate text-xl font-bold tracking-tight">
              {formatRupiah(vault.vaultBalance)}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('dompet')}
            className="min-w-0 rounded-xl bg-white/12 p-3 text-left backdrop-blur transition hover:bg-white/20 active:scale-[0.98]"
          >
            <p className="text-[11px] font-medium text-orange-100">Total Net Worth</p>
            <p className="tabular-nums mt-0.5 truncate text-xl font-bold tracking-tight">
              {formatRupiah(vault.totalNetWorth)}
            </p>
          </button>
        </div>

        <div className="mt-3">
          <div className="flex items-center justify-between text-xs text-orange-100">
            <span className="tabular-nums">
              {formatRupiah(summary.totalExecutedTargets + vault.vaultBalance)} /{' '}
              {formatRupiah(summary.totalTargetsAmount)}
            </span>
            <span className="tabular-nums font-bold text-white">
              {summary.overallProgressPercent}%
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/25">
            <div
              className="h-full rounded-full bg-white transition-[width] duration-500 ease-out"
              style={{ width: `${summary.overallProgressPercent}%` }}
            />
          </div>
        </div>

        {vault.outsideBalance > 0 && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-black/15 px-3 py-2 text-xs">
            <span className="tabular-nums font-medium text-orange-50">
              Luar Jago: <strong className="text-white">{formatRupiah(vault.outsideBalance)}</strong>
            </span>
            <button
              type="button"
              onClick={() => onNavigate('dompet')}
              className="shrink-0 rounded-lg bg-white/20 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-white/30 active:scale-[0.98]"
            >
              Setor →
            </button>
          </div>
        )}
      </section>

      {/* BLOK 3: 3-Stat Ringkas + Fokus Target #1 + Proyeksi 3 Fase */}
      <section className="rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]">
        {/* Strip 3 Angka Utama */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-stone-50/90 px-2 py-2 dark:bg-[#161311]">
            <span className="block text-[10px] font-medium text-stone-500 dark:text-stone-400">
              Hari Aktif
            </span>
            <span className="tabular-nums mt-0.5 block text-sm font-bold text-[#C2410C] dark:text-[#FB923C]">
              {summary.activeWorkDays}/{data.settings.merintisTotalDays}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('target')}
            className="rounded-xl bg-stone-50/90 px-2 py-2 transition hover:bg-stone-100 active:scale-[0.98] dark:bg-[#161311]"
          >
            <span className="block text-[10px] font-medium text-stone-500 dark:text-stone-400">
              Target{heldTargetsCount > 0 ? ` (+${heldTargetsCount}H)` : ''}
            </span>
            <span className="tabular-nums mt-0.5 block text-sm font-bold text-[#1C1917] dark:text-stone-100">
              {completedTargetsCount}/{nonHeldTargetsCount}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('analisa')}
            className="rounded-xl bg-stone-50/90 px-2 py-2 transition hover:bg-stone-100 active:scale-[0.98] dark:bg-[#161311]"
          >
            <span className="block text-[10px] font-medium text-stone-500 dark:text-stone-400">
              Keluar
            </span>
            <span className="tabular-nums mt-0.5 block truncate text-sm font-bold text-red-600 dark:text-red-400">
              {formatRupiah(summary.totalExpense)}
            </span>
          </button>
        </div>

        {/* Fokus Target #1 */}
        {focusTargetItem && (
          <div className="mt-3.5 border-t border-stone-200/70 pt-3.5 dark:border-stone-800">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-[#1C1917] dark:text-stone-100">
                  #{focusTargetItem.target.order} {focusTargetItem.target.name}
                </p>
                <p className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                  {focusTargetItem.target.deadline || 'Fleksibel'}
                  {focusPhaseEstimate?.estimatedDate
                    ? ` · Est. ${formatIndonesianDate(focusPhaseEstimate.estimatedDate)}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('target')}
                className="shrink-0 text-xs font-semibold text-[#C2410C] hover:underline dark:text-[#FB923C]"
              >
                Semua →
              </button>
            </div>

            <div className="mt-2 flex items-center justify-between text-xs">
              <span className="tabular-nums font-semibold text-[#1C1917] dark:text-stone-200">
                {formatRupiah(focusTargetItem.allocated)}{' '}
                <span className="font-normal text-stone-500 dark:text-stone-400">
                  / {formatRupiah(focusTargetItem.target.amount)}
                </span>
              </span>
              <span className="tabular-nums font-bold text-[#C2410C] dark:text-[#FB923C]">
                {focusTargetItem.progressPercent}%
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800">
              <div
                className="h-full rounded-full bg-[#F97316] transition-[width] duration-500 dark:bg-[#FB923C]"
                style={{ width: `${focusTargetItem.progressPercent}%` }}
              />
            </div>
          </div>
        )}

        {/* Proyeksi 3 Fase — Visual Pills Padat */}
        {phasedProjection.hasPhases && (
          <div className="mt-3.5 border-t border-stone-200/70 pt-3.5 dark:border-stone-800">
            <div className="grid grid-cols-3 gap-1.5">
              {phasedProjection.phases.slice(0, 3).map(({ phase, workDays }, idx) => {
                const isCurrent = phase.startDate <= today && today <= phase.endDate;
                return (
                  <div
                    key={phase.id}
                    className={`rounded-xl border px-2 py-2 text-center ${
                      isCurrent
                        ? 'border-[#F97316] bg-[#FFF7ED] dark:border-[#FB923C] dark:bg-orange-950/35'
                        : 'border-stone-200/70 bg-stone-50/70 dark:border-stone-800 dark:bg-[#161311]'
                    }`}
                  >
                    <span className="block text-[10px] font-semibold text-stone-500 dark:text-stone-400">
                      F{idx + 1} · {workDays} hr
                    </span>
                    <span className="tabular-nums mt-0.5 block text-xs font-bold text-[#C2410C] dark:text-[#FB923C]">
                      {Math.round(phase.dailyTarget / 1000)}rb/hr
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="mt-2.5 flex items-center justify-between text-xs">
              <span className="tabular-nums text-stone-500 dark:text-stone-400">
                Proyeksi{' '}
                <strong className="font-bold text-[#1C1917] dark:text-stone-100">
                  {formatRupiah(phasedProjection.projectedTotalFunds)}
                </strong>
              </span>
              <span
                className={`tabular-nums font-bold ${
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
        )}
      </section>

      {/* BLOK 4: Tren 7 Hari */}
      <section
        aria-label="Tren 7 Hari"
        className="rounded-2xl border border-stone-200/70 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-[#1F1B18]"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
            Tren 7 Hari
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('analisa')}
            className="shrink-0 text-xs font-semibold text-[#C2410C] hover:underline dark:text-[#FB923C]"
          >
            Analisa →
          </button>
        </div>

        {trendStats.maxVal === 0 ? (
          <p className="py-6 text-center text-xs text-stone-400 dark:text-stone-500">
            Belum ada transaksi 7 hari terakhir
          </p>
        ) : (
          <>
            <div
              className="mt-3 flex h-24 items-end gap-1 border-b border-stone-200/70 pb-1 dark:border-stone-800"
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
                        className="w-1/2 max-w-[10px] rounded-t-xs bg-emerald-500 transition-[height] duration-300"
                        style={{ height: `${incH}%` }}
                      />
                      <span
                        className="w-1/2 max-w-[10px] rounded-t-xs bg-red-500 transition-[height] duration-300"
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
              <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                <span className="text-stone-500 dark:text-stone-400">
                  {formatIndonesianDate(activePoint.date)}
                </span>
                <span className="tabular-nums">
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
    </div>
  );
}

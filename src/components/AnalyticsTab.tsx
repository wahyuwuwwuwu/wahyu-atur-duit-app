import { useMemo, useState } from 'react';
import type { Category, Transaction } from '../types';
import {
  buildAnalyticsReport,
  buildDonutChartData,
  formatCompactRupiah,
  shiftAnalyticsAnchor,
  type AnalyticsPeriod,
} from '../utils/analytics';
import { formatRupiah } from '../utils/finance';
import { DonutChart } from './DonutChart';
import {
  CATEGORY_COLOR_STYLES,
  CategoryIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from './Icons';

interface AnalyticsTabProps {
  today: string;
  transactions: readonly Transaction[];
  categories: readonly Category[];
  onOpenHistoryForRange: (dateFrom: string, dateTo: string) => void;
}

const PERIOD_TABS: readonly { id: AnalyticsPeriod; label: string }[] = [
  { id: 'daily', label: 'Harian' },
  { id: 'weekly', label: 'Mingguan' },
  { id: 'monthly', label: 'Bulanan' },
  { id: 'yearly', label: 'Tahunan' },
];

export function AnalyticsTab({
  today,
  transactions,
  categories,
  onOpenHistoryForRange,
}: AnalyticsTabProps) {
  const [period, setPeriod] = useState<AnalyticsPeriod>('monthly');
  const [anchorDate, setAnchorDate] = useState(today);
  const [selectedBucketKey, setSelectedBucketKey] = useState<string | null>(null);
  const [donutMode, setDonutMode] = useState<'expense' | 'income'>('expense');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);

  const report = useMemo(
    () => buildAnalyticsReport(transactions, categories, period, anchorDate),
    [transactions, categories, period, anchorDate],
  );

  const activeBreakdown =
    donutMode === 'expense' ? report.expenseBreakdown : report.incomeBreakdown;

  const donutData = useMemo(
    () => buildDonutChartData(activeBreakdown),
    [activeBreakdown],
  );

  const donutColorById = useMemo(
    () => new Map(donutData.segments.map((s) => [s.id, s.colorHex])),
    [donutData.segments],
  );

  const maxVal = useMemo(() => {
    let max = 0;
    for (const b of report.buckets) {
      if (b.income > max) max = b.income;
      if (b.expense > max) max = b.expense;
    }
    return max;
  }, [report.buckets]);

  const activeBucket = useMemo(() => {
    if (selectedBucketKey) {
      const found = report.buckets.find((b) => b.key === selectedBucketKey);
      if (found) return found;
    }
    const nonEmpty = [...report.buckets]
      .reverse()
      .find((b) => b.income > 0 || b.expense > 0);
    return nonEmpty ?? report.buckets[0] ?? null;
  }, [report.buckets, selectedBucketKey]);

  const ratioTone =
    report.totalIncome === 0
      ? 'text-[#78716C] dark:text-stone-400'
      : report.expenseRatio > 80
        ? 'text-red-600 dark:text-red-400'
        : report.expenseRatio > 50
          ? 'text-amber-600 dark:text-amber-400'
          : 'text-emerald-600 dark:text-emerald-400';

  function handleChangePeriod(next: AnalyticsPeriod) {
    setPeriod(next);
    setSelectedBucketKey(null);
    setSelectedCategoryId(null);
  }

  function handleShift(delta: number) {
    setAnchorDate((prev) => shiftAnalyticsAnchor(period, prev, delta));
    setSelectedBucketKey(null);
    setSelectedCategoryId(null);
  }

  function handleChangeDonutMode(next: 'expense' | 'income') {
    setDonutMode(next);
    setSelectedCategoryId(null);
  }

  // SVG chart layout constants
  const svgW = 360;
  const svgH = 166;
  const padLeft = 50;
  const padRight = 8;
  const padTop = 12;
  const padBottom = 26;
  const plotW = svgW - padLeft - padRight;
  const plotH = svgH - padTop - padBottom;
  const slotW = report.buckets.length > 0 ? plotW / report.buckets.length : plotW;
  const barW = Math.max(4, Math.min(14, slotW * 0.32));

  return (
    <div className="space-y-4">
      {/* Period Switcher + Prev/Next Navigator */}
      <section className="rounded-2xl border border-[#F3E8DE] bg-white p-3.5 shadow-xs dark:border-[#332B26] dark:bg-[#1F1B18]">
        <div
          role="tablist"
          aria-label="Pilih periode analisa"
          className="grid grid-cols-4 gap-1 rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] p-1 dark:border-[#332B26] dark:bg-[#161311]"
        >
          {PERIOD_TABS.map((tab) => {
            const active = period === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleChangePeriod(tab.id)}
                className={`rounded-lg py-1.5 text-xs font-bold transition active:scale-[0.98] ${
                  active
                    ? 'bg-[#F97316] text-white shadow-2xs'
                    : 'text-[#78716C] hover:text-[#1C1917] dark:text-stone-400 dark:hover:text-stone-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => handleShift(-1)}
            aria-label="Periode sebelumnya"
            className="rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] p-2 text-[#1C1917] transition hover:bg-[#FFF7ED] active:scale-[0.98] dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-200"
          >
            <ChevronLeftIcon />
          </button>

          <div className="min-w-0 text-center">
            <p className="truncate text-sm font-extrabold text-[#1C1917] dark:text-stone-100">
              {report.label}
            </p>
            <div className="mt-0.5 flex items-center justify-center gap-2 text-[11px] text-[#78716C] dark:text-stone-400">
              <span className="tabular-nums">{report.transactionCount} transaksi</span>
              {anchorDate !== today && (
                <button
                  type="button"
                  onClick={() => {
                    setAnchorDate(today);
                    setSelectedBucketKey(null);
                    setSelectedCategoryId(null);
                  }}
                  className="font-bold text-[#C2410C] hover:underline dark:text-[#FB923C]"
                >
                  Ke Hari Ini
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleShift(1)}
            aria-label="Periode berikutnya"
            className="rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] p-2 text-[#1C1917] transition hover:bg-[#FFF7ED] active:scale-[0.98] dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-200"
          >
            <ChevronRightIcon />
          </button>
        </div>
      </section>

      {/* Summary 2x2 KPIs */}
      <section aria-label="Ringkasan Periode" className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl border border-[#F3E8DE] bg-white p-3.5 shadow-xs dark:border-[#332B26] dark:bg-[#1F1B18]">
          <p className="text-[11px] font-semibold text-[#78716C] dark:text-stone-400">
            Total Pemasukan
          </p>
          <p className="tabular-nums mt-1 text-base font-extrabold text-emerald-600 dark:text-emerald-400">
            {formatRupiah(report.totalIncome)}
          </p>
        </div>

        <div className="rounded-2xl border border-[#F3E8DE] bg-white p-3.5 shadow-xs dark:border-[#332B26] dark:bg-[#1F1B18]">
          <p className="text-[11px] font-semibold text-[#78716C] dark:text-stone-400">
            Total Pengeluaran
          </p>
          <p className="tabular-nums mt-1 text-base font-extrabold text-red-600 dark:text-red-400">
            {formatRupiah(report.totalExpense)}
          </p>
        </div>

        <div className="rounded-2xl border border-[#F3E8DE] bg-white p-3.5 shadow-xs dark:border-[#332B26] dark:bg-[#1F1B18]">
          <p className="text-[11px] font-semibold text-[#78716C] dark:text-stone-400">
            Selisih Bersih
          </p>
          <p
            className={`tabular-nums mt-1 text-base font-extrabold ${
              report.net >= 0
                ? 'text-[#1C1917] dark:text-stone-100'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {report.net > 0 ? '+' : ''}
            {formatRupiah(report.net)}
          </p>
        </div>

        <div className="rounded-2xl border border-[#F3E8DE] bg-white p-3.5 shadow-xs dark:border-[#332B26] dark:bg-[#1F1B18]">
          <p className="text-[11px] font-semibold text-[#78716C] dark:text-stone-400">
            Rasio Pengeluaran
          </p>
          <p className={`tabular-nums mt-1 text-base font-extrabold ${ratioTone}`}>
            {report.totalIncome > 0 ? `${report.expenseRatio}%` : '—'}
          </p>
        </div>
      </section>

      {/* Pure Responsive SVG Bar Chart */}
      <section
        aria-label="Grafik Tren Pemasukan vs Pengeluaran"
        className="rounded-2xl border border-[#F3E8DE] bg-white p-4 shadow-xs dark:border-[#332B26] dark:bg-[#1F1B18]"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#1C1917] dark:text-stone-100">
              Grafik Tren Periode
            </h2>
            <p className="text-[11px] text-[#78716C] dark:text-stone-400">
              Tap batang untuk melihat rincian (transfer dikecualikan)
            </p>
          </div>
          <div className="flex items-center gap-2.5 text-[11px] font-semibold text-[#78716C] dark:text-stone-400">
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
              Masuk
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-red-500" />
              Keluar
            </span>
          </div>
        </div>

        {maxVal === 0 ? (
          <p className="py-10 text-center text-xs text-[#78716C] dark:text-stone-500">
            Belum ada pemasukan atau pengeluaran pada periode ini.
          </p>
        ) : (
          <>
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="mt-3 w-full select-none"
              role="img"
              aria-label={`Grafik tren ${report.label}`}
            >
              {/* Horizontal gridlines: 100%, 50%, 0% */}
              {[1, 0.5, 0].map((ratio) => {
                const y = padTop + plotH * (1 - ratio);
                const val = Math.round(maxVal * ratio);
                return (
                  <g key={ratio}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={svgW - padRight}
                      y2={y}
                      stroke="currentColor"
                      strokeOpacity={ratio === 0 ? 0.25 : 0.12}
                      strokeDasharray={ratio === 0 ? undefined : '3 3'}
                      className="text-[#78716C] dark:text-stone-400"
                    />
                    <text
                      x={padLeft - 6}
                      y={y + 3}
                      textAnchor="end"
                      fontSize="9"
                      fill="currentColor"
                      className="text-[#78716C] dark:text-stone-400"
                    >
                      {formatCompactRupiah(val)}
                    </text>
                  </g>
                );
              })}

              {/* Interactive Bucket Bars */}
              {report.buckets.map((bucket, idx) => {
                const xStart = padLeft + idx * slotW;
                const centerX = xStart + slotW / 2;
                const incH =
                  bucket.income > 0
                    ? Math.max(3, (bucket.income / maxVal) * plotH)
                    : 0;
                const expH =
                  bucket.expense > 0
                    ? Math.max(3, (bucket.expense / maxVal) * plotH)
                    : 0;
                const isSelected = activeBucket?.key === bucket.key;
                const gap = 2;

                return (
                  <g
                    key={bucket.key}
                    role="button"
                    tabIndex={0}
                    aria-label={`${bucket.fullLabel}: Masuk ${formatRupiah(bucket.income)}, Keluar ${formatRupiah(bucket.expense)}`}
                    onClick={() => setSelectedBucketKey(bucket.key)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedBucketKey(bucket.key);
                      }
                    }}
                    className="cursor-pointer focus:outline-none"
                  >
                    <rect
                      x={xStart + 1}
                      y={padTop}
                      width={Math.max(1, slotW - 2)}
                      height={plotH + padBottom}
                      rx="6"
                      fill={isSelected ? '#F97316' : 'transparent'}
                      fillOpacity={isSelected ? 0.12 : 0}
                    />
                    {incH > 0 && (
                      <rect
                        x={centerX - barW - gap / 2}
                        y={padTop + plotH - incH}
                        width={barW}
                        height={incH}
                        rx="3"
                        fill="#10B981"
                      />
                    )}
                    {expH > 0 && (
                      <rect
                        x={centerX + gap / 2}
                        y={padTop + plotH - expH}
                        width={barW}
                        height={expH}
                        rx="3"
                        fill="#EF4444"
                      />
                    )}
                    <text
                      x={centerX}
                      y={svgH - 8}
                      textAnchor="middle"
                      fontSize={report.buckets.length > 8 ? '8.5' : '10'}
                      fontWeight={isSelected ? '700' : '500'}
                      fill={isSelected ? '#F97316' : 'currentColor'}
                      className={isSelected ? '' : 'text-[#78716C] dark:text-stone-400'}
                    >
                      {bucket.label}
                    </text>
                  </g>
                );
              })}
            </svg>

            {activeBucket && (
              <div className="mt-2 rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] px-3 py-2 text-xs dark:border-[#332B26] dark:bg-[#161311]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#1C1917] dark:text-stone-100">
                    {activeBucket.fullLabel}
                  </span>
                  <span
                    className={`tabular-nums font-extrabold ${
                      activeBucket.net >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    Bersih {activeBucket.net > 0 ? '+' : ''}
                    {formatRupiah(activeBucket.net)}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-3 text-[11px] text-[#78716C] dark:text-stone-400">
                  <span className="tabular-nums">
                    Masuk:{' '}
                    <strong className="text-emerald-600 dark:text-emerald-400">
                      +{formatRupiah(activeBucket.income)}
                    </strong>
                  </span>
                  <span className="tabular-nums">
                    Keluar:{' '}
                    <strong className="text-red-600 dark:text-red-400">
                      -{formatRupiah(activeBucket.expense)}
                    </strong>
                  </span>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* Donut Chart + Breakdown Kategori (Pengeluaran | Pemasukan) */}
      <section
        aria-label="Distribusi dan Breakdown Kategori"
        className="rounded-2xl border border-[#F3E8DE] bg-white p-4 shadow-xs dark:border-[#332B26] dark:bg-[#1F1B18]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#1C1917] dark:text-stone-100">
              {donutMode === 'expense'
                ? 'Distribusi Pengeluaran'
                : 'Distribusi Pemasukan'}
            </h2>
            <p className="text-[11px] text-[#78716C] dark:text-stone-400">
              {donutMode === 'expense'
                ? 'Diurutkan dari kategori paling boros'
                : 'Sumber pemasukan terbesar pada periode ini'}
            </p>
          </div>

          {/* Toggle Pengeluaran | Pemasukan */}
          <div
            role="tablist"
            aria-label="Jenis distribusi kategori"
            className="inline-flex rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] p-0.5 dark:border-[#332B26] dark:bg-[#161311]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={donutMode === 'expense'}
              onClick={() => handleChangeDonutMode('expense')}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition active:scale-[0.98] ${
                donutMode === 'expense'
                  ? 'bg-[#C2410C] text-white dark:bg-[#EA580C]'
                  : 'text-[#78716C] hover:text-[#1C1917] dark:text-stone-400 dark:hover:text-stone-200'
              }`}
            >
              Pengeluaran
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={donutMode === 'income'}
              onClick={() => handleChangeDonutMode('income')}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition active:scale-[0.98] ${
                donutMode === 'income'
                  ? 'bg-emerald-600 text-white'
                  : 'text-[#78716C] hover:text-[#1C1917] dark:text-stone-400 dark:hover:text-stone-200'
              }`}
            >
              Pemasukan
            </button>
          </div>
        </div>

        {/* Pure SVG Donut Chart + 2-Col Symmetrical Legend */}
        <div className="mt-4">
          <DonutChart
            data={donutData}
            totalLabel={
              donutMode === 'expense' ? 'Total Pengeluaran' : 'Total Pemasukan'
            }
            emptyText={
              donutMode === 'expense'
                ? 'Belum ada pengeluaran'
                : 'Belum ada pemasukan'
            }
            selectedId={selectedCategoryId}
            onSelect={setSelectedCategoryId}
          />
        </div>

        {/* Detailed Category Progress Bars */}
        {activeBreakdown.length > 0 && (
          <div className="mt-4 space-y-2.5 border-t border-[#F3E8DE] pt-4 dark:border-[#332B26]">
            {activeBreakdown.map((item) => {
              const style = CATEGORY_COLOR_STYLES[item.color];
              const segHex = donutColorById.get(item.categoryId);
              const isSelected = selectedCategoryId === item.categoryId;
              const segPercent =
                donutData.segments.find((s) => s.id === item.categoryId)?.percent ??
                item.percent;

              return (
                <button
                  key={item.categoryId}
                  type="button"
                  onClick={() =>
                    setSelectedCategoryId((prev) =>
                      prev === item.categoryId ? null : item.categoryId,
                    )
                  }
                  className={`block w-full rounded-xl p-2 text-left transition active:scale-[0.99] ${
                    isSelected
                      ? 'bg-[#FFF7ED] ring-1 ring-[#F97316] dark:bg-orange-950/35 dark:ring-[#FB923C]'
                      : 'hover:bg-[#FFFBF7] dark:hover:bg-[#161311]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${style.badge}`}
                      >
                        <CategoryIcon name={item.icon} className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#1C1917] dark:text-stone-100">
                          {item.name}
                        </p>
                        <p className="tabular-nums text-[10px] text-[#78716C] dark:text-stone-400">
                          {item.count}× transaksi
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="tabular-nums text-xs font-extrabold text-[#1C1917] dark:text-stone-100">
                        {formatRupiah(item.amount)}
                      </p>
                      <p className="tabular-nums text-[10px] font-bold text-[#C2410C] dark:text-[#FB923C]">
                        {segPercent}%
                      </p>
                    </div>
                  </div>

                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F3E8DE] dark:bg-[#2C2520]">
                    <div
                      className="h-full rounded-full transition-[width] duration-500 ease-out"
                      style={{
                        width: `${Math.min(100, segPercent)}%`,
                        backgroundColor: segHex ?? '#F97316',
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Shortcut to Filtered Transaction History */}
      <button
        type="button"
        onClick={() => onOpenHistoryForRange(report.dateFrom, report.dateTo)}
        className="w-full rounded-2xl border border-[#F97316]/40 bg-[#FFF7ED] py-3 text-xs font-bold text-[#C2410C] shadow-2xs transition hover:bg-[#FFEDD5] active:scale-[0.98] dark:border-[#FB923C]/40 dark:bg-orange-950/30 dark:text-[#FB923C] dark:hover:bg-orange-950/50"
      >
        Lihat Riwayat Transaksi Periode Ini ({report.label}) →
      </button>
    </div>
  );
}

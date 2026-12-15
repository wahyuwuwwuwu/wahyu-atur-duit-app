import type { DonutChartData, DonutSegment } from '../utils/analytics';
import { formatRupiah } from '../utils/finance';

interface DonutChartProps {
  data: DonutChartData;
  totalLabel: string;
  emptyText?: string;
  selectedId: string | null;
  onSelect: (segmentId: string | null) => void;
}

export function DonutChart({
  data,
  totalLabel,
  emptyText = 'Belum ada transaksi',
  selectedId,
  onSelect,
}: DonutChartProps) {
  const size = 212;
  const center = size / 2;
  const radius = 78;
  const baseStroke = 26;
  const activeStroke = 31;
  const circumference = 2 * Math.PI * radius;

  const isEmpty = data.total <= 0 || data.segments.length === 0;
  const selectedSegment: DonutSegment | null =
    selectedId !== null
      ? (data.segments.find((s) => s.id === selectedId) ?? null)
      : null;

  function toggleSegment(id: string) {
    onSelect(selectedId === id ? null : id);
  }

  return (
    <div className="space-y-3">
      {/* Donut Ring + Center Overlay */}
      <div className="relative mx-auto flex h-[212px] w-[212px] items-center justify-center">
        <svg
          viewBox={`0 0 ${size} ${size}`}
          className="h-full w-full select-none"
          role="img"
          aria-label={
            isEmpty
              ? `${totalLabel}: Rp0 (${emptyText})`
              : `${totalLabel}: ${formatRupiah(data.total)}`
          }
        >
          {/* Base soft ring (also serves as empty state ring) */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={baseStroke}
            className="text-stone-200 dark:text-[#2C2520]"
          />

          {/* Interactive Donut Segments */}
          {!isEmpty && (
            <g transform={`rotate(-90 ${center} ${center})`}>
              {data.segments.map((seg) => {
                const isSelected = selectedSegment?.id === seg.id;
                const isDimmed = selectedSegment !== null && !isSelected;
                const rawLen = seg.fraction * circumference;
                const gap = data.segments.length > 1 ? Math.min(2.5, rawLen * 0.25) : 0;
                const dashLen = Math.max(2, rawLen - gap);
                const dashOffset = -(seg.startFraction * circumference);

                return (
                  <circle
                    key={seg.id}
                    cx={center}
                    cy={center}
                    r={radius}
                    fill="none"
                    stroke={seg.colorHex}
                    strokeWidth={isSelected ? activeStroke : baseStroke}
                    strokeDasharray={`${dashLen} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    strokeLinecap="butt"
                    opacity={isDimmed ? 0.38 : 1}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    aria-label={`${seg.name}: ${formatRupiah(seg.amount)} (${seg.percent}%)`}
                    onClick={() => toggleSegment(seg.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleSegment(seg.id);
                      }
                    }}
                    className="cursor-pointer transition-[stroke-dasharray,stroke-dashoffset,stroke-width,opacity] duration-500 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C] dark:focus-visible:outline-[#FB923C]"
                  />
                );
              })}
            </g>
          )}
        </svg>

        {/* Center Readout (clickable to reset when a slice is active) */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          {isEmpty ? (
            <div className="max-w-[122px] text-center">
              <p className="text-xs font-medium text-stone-500 dark:text-stone-400">
                {emptyText}
              </p>
              <p className="tabular-nums mt-0.5 text-sm font-bold text-stone-500 dark:text-stone-400">
                Rp0
              </p>
            </div>
          ) : selectedSegment ? (
            <button
              type="button"
              onClick={() => onSelect(null)}
              aria-label="Kembali ke total periode"
              className="pointer-events-auto flex max-w-[126px] flex-col items-center rounded-full px-2 py-1 text-center transition hover:opacity-85 active:scale-[0.98]"
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: selectedSegment.colorHex }}
              />
              <span className="mt-1 line-clamp-2 text-[11px] font-semibold leading-tight text-[#1C1917] dark:text-stone-100">
                {selectedSegment.name}
              </span>
              <span className="tabular-nums mt-0.5 text-xs font-bold text-[#1C1917] dark:text-stone-100">
                {formatRupiah(selectedSegment.amount)}
              </span>
              <span className="tabular-nums text-[11px] font-semibold text-[#C2410C] dark:text-[#FB923C]">
                {selectedSegment.percent}%
              </span>
            </button>
          ) : (
            <div className="max-w-[126px] text-center">
              <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                {totalLabel}
              </p>
              <p className="tabular-nums mt-0.5 text-sm font-bold leading-tight text-[#1C1917] dark:text-stone-100">
                {formatRupiah(data.total)}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Symmetrical 2-Column Legend (360px friendly) */}
      {!isEmpty && (
        <ul
          aria-label={`Legend ${totalLabel}`}
          className="grid grid-cols-2 items-stretch gap-2"
        >
          {data.segments.map((seg) => {
            const isSelected = selectedSegment?.id === seg.id;
            return (
              <li key={seg.id} className="min-w-0">
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => toggleSegment(seg.id)}
                  className={`flex h-full w-full min-w-0 items-center justify-between gap-1.5 rounded-xl border px-2.5 py-2 text-left transition active:scale-[0.98] ${
                    isSelected
                      ? 'border-[#F97316] bg-[#FFF7ED] dark:border-[#FB923C] dark:bg-orange-950/35'
                      : 'border-stone-200/70 bg-stone-50/70 hover:border-stone-300 dark:border-stone-800 dark:bg-[#161311] dark:hover:border-stone-700'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: seg.colorHex }}
                    />
                    <span className="truncate text-xs font-medium text-[#1C1917] dark:text-stone-200">
                      {seg.name}
                    </span>
                  </div>
                  <span className="tabular-nums shrink-0 text-xs font-semibold text-[#C2410C] dark:text-[#FB923C]">
                    {seg.percent}%
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

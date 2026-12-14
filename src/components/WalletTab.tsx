import { useMemo } from 'react';
import type { ReconciliationStatus, Wallet } from '../types';
import { calculateWalletReconciliation, formatRupiah } from '../utils/finance';
import {
  formatIndonesianDate,
  formatInputRupiah,
  parseRupiahInput,
} from '../utils/journal';

interface WalletTabProps {
  wallets: readonly Wallet[];
  availableBalance: number;
  onUpdateWallet: (walletId: string, patch: { balance?: number; note?: string }) => void;
}

const GROUP_BAR_COLORS = [
  'bg-emerald-500',
  'bg-blue-600',
  'bg-amber-500',
  'bg-slate-400',
] as const;

function reconciliationStyles(status: ReconciliationStatus): {
  card: string;
  badge: string;
  label: string;
} {
  switch (status) {
    case 'KLOP':
      return {
        card: 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200',
        badge: 'bg-emerald-600 text-white',
        label: 'KLOP 100%',
      };
    case 'LEBIH':
      return {
        card: 'border-amber-200 bg-amber-50/80 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200',
        badge: 'bg-amber-500 text-white',
        label: 'LEBIH SALDO',
      };
    case 'BOCOR':
      return {
        card: 'border-red-200 bg-red-50/80 text-red-950 dark:border-red-800 dark:bg-red-950/30 dark:text-red-200',
        badge: 'bg-red-600 text-white',
        label: 'UANG BOCOR',
      };
  }
}

function formatUpdatedAt(iso: string): string {
  if (!iso) return 'Belum pernah diperbarui';
  const datePart = iso.slice(0, 10);
  const timeMatch = /T(\d{2}:\d{2})/.exec(iso);
  const formattedDate = formatIndonesianDate(datePart);
  return timeMatch ? `${formattedDate}, ${timeMatch[1]}` : formattedDate;
}

export function WalletTab({
  wallets,
  availableBalance,
  onUpdateWallet,
}: WalletTabProps) {
  const reconciliation = useMemo(
    () => calculateWalletReconciliation(wallets, availableBalance),
    [wallets, availableBalance],
  );

  const shareById = useMemo(
    () => new Map(reconciliation.wallets.map((w) => [w.wallet.id, w.sharePercent])),
    [reconciliation.wallets],
  );

  const recStyle = reconciliationStyles(reconciliation.status);

  return (
    <div className="space-y-4">
      {/* Total Net Worth Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-700 dark:bg-slate-800">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Total Net Worth (Uang Riil)
        </p>
        <p className="tabular-nums mt-0.5 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
          {formatRupiah(reconciliation.totalRealMoney)}
        </p>

        {/* Stacked Distribution Bar */}
        <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
          {reconciliation.groups.map((group, idx) =>
            group.sharePercent > 0 ? (
              <div
                key={group.group}
                className={`${GROUP_BAR_COLORS[idx % GROUP_BAR_COLORS.length]} h-full transition-all`}
                style={{ width: `${group.sharePercent}%` }}
                title={`${group.group}: ${group.sharePercent}%`}
              />
            ) : null,
          )}
        </div>

        {/* Group Proportion Legend */}
        <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-xs">
          {reconciliation.groups.map((group, idx) => (
            <div key={group.group} className="flex items-center justify-between gap-1.5">
              <span className="flex items-center gap-1.5 truncate text-slate-600 dark:text-slate-300">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${GROUP_BAR_COLORS[idx % GROUP_BAR_COLORS.length]}`}
                />
                <span className="truncate">{group.group}</span>
              </span>
              <span className="tabular-nums shrink-0 font-bold text-slate-800 dark:text-slate-200">
                {group.sharePercent}%
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Indikator Cek Kecocokan Saldo / Uang Bocor */}
      <section
        aria-label="Cek Kecocokan Saldo"
        className={`rounded-2xl border p-4 shadow-xs ${recStyle.card}`}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold tracking-wide uppercase">
            Cek Kecocokan Saldo
          </h2>
          <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${recStyle.badge}`}>
            {recStyle.label}
          </span>
        </div>

        <p className="mt-2 text-sm font-bold leading-snug">{reconciliation.message}</p>

        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-current/15 pt-2.5 text-xs">
          <div>
            <span className="block opacity-75">Uang Riil</span>
            <span className="tabular-nums font-bold">
              {formatRupiah(reconciliation.totalRealMoney)}
            </span>
          </div>
          <div>
            <span className="block opacity-75">Saldo Tersedia</span>
            <span className="tabular-nums font-bold">
              {formatRupiah(reconciliation.availableBalance)}
            </span>
          </div>
          <div>
            <span className="block opacity-75">Selisih</span>
            <span className="tabular-nums font-bold">
              {reconciliation.diff > 0 ? '+' : ''}
              {formatRupiah(reconciliation.diff)}
            </span>
          </div>
        </div>
      </section>

      {/* 4 Kelompok Dompet Fungsional */}
      <section aria-label="Kelompok Dompet" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Kelompok Dompet ({reconciliation.groups.length})
          </h2>
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Otomatis tersimpan
          </span>
        </div>

        {reconciliation.groups.map((group, idx) => {
          const isMulti = group.wallets.length > 1;
          const dotColor = GROUP_BAR_COLORS[idx % GROUP_BAR_COLORS.length];

          return (
            <article
              key={group.group}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-700 dark:bg-slate-800"
            >
              {/* Group Header */}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className={`h-2.5 w-2.5 rounded-full ${dotColor}`} />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {isMulti ? group.group : group.wallets[0].name}
                    </h3>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {isMulti
                      ? group.wallets.map((w) => w.name).join(' + ')
                      : group.group}
                  </p>
                </div>

                <div className="text-right">
                  <p className="tabular-nums text-sm font-extrabold text-slate-900 dark:text-slate-100">
                    {formatRupiah(group.balance)}
                  </p>
                  <p className="tabular-nums text-[11px] font-bold text-blue-600 dark:text-blue-400">
                    {group.sharePercent}% porsi
                  </p>
                </div>
              </div>

              {/* Group Progress Bar */}
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
                <div
                  className={`h-full rounded-full transition-all ${dotColor}`}
                  style={{ width: `${group.sharePercent}%` }}
                />
              </div>

              {/* Sub-items (SeaBank + ShopeePay) or Single Wallet Input */}
              <div className={`mt-3 ${isMulti ? 'space-y-3' : ''}`}>
                {group.wallets.map((wallet) => {
                  const pct = shareById.get(wallet.id) ?? 0;
                  return (
                    <div
                      key={wallet.id}
                      className={
                        isMulti
                          ? 'rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-700 dark:bg-slate-900/50'
                          : ''
                      }
                    >
                      {isMulti && (
                        <div className="mb-1.5 flex items-center justify-between text-xs">
                          <label
                            htmlFor={`wallet-balance-${wallet.id}`}
                            className="font-bold text-slate-800 dark:text-slate-200"
                          >
                            {wallet.name}
                          </label>
                          <span className="tabular-nums font-semibold text-slate-500 dark:text-slate-400">
                            {pct}% Net Worth
                          </span>
                        </div>
                      )}

                      <div className="relative">
                        {!isMulti && (
                          <label htmlFor={`wallet-balance-${wallet.id}`} className="sr-only">
                            Saldo {wallet.name}
                          </label>
                        )}
                        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-slate-400">
                          Rp
                        </span>
                        <input
                          id={`wallet-balance-${wallet.id}`}
                          type="text"
                          inputMode="numeric"
                          value={formatInputRupiah(wallet.balance)}
                          onChange={(e) =>
                            onUpdateWallet(wallet.id, {
                              balance: parseRupiahInput(e.target.value),
                            })
                          }
                          placeholder="0"
                          className="tabular-nums w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3 pl-9 text-sm font-bold text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>

                      <input
                        type="text"
                        aria-label={`Catatan ${wallet.name}`}
                        value={wallet.note}
                        onChange={(e) =>
                          onUpdateWallet(wallet.id, { note: e.target.value })
                        }
                        placeholder="Catatan singkat (opsional)"
                        className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      />

                      <p className="mt-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                        Update: {formatUpdatedAt(wallet.updatedAt)}
                      </p>
                    </div>
                  );
                })}
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}

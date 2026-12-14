import { useMemo, useState, type FormEvent } from 'react';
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
  onAdjustWallet: (walletId: string, actualBalance: number, note?: string) => number;
}

const GROUP_BAR_COLORS = [
  'bg-emerald-500',
  'bg-[#F97316]',
  'bg-amber-400',
  'bg-stone-400',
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
  onAdjustWallet,
}: WalletTabProps) {
  const [adjustingWalletId, setAdjustingWalletId] = useState<string | null>(null);
  const [actualInput, setActualInput] = useState(0);
  const [adjustNote, setAdjustNote] = useState('');
  const [adjustFeedback, setAdjustFeedback] = useState('');

  const reconciliation = useMemo(
    () => calculateWalletReconciliation(wallets, availableBalance),
    [wallets, availableBalance],
  );

  function openAdjustPanel(wallet: Wallet) {
    setAdjustingWalletId(wallet.id);
    setActualInput(wallet.balance);
    setAdjustNote(wallet.note);
    setAdjustFeedback('');
  }

  function handleApplyAdjust(e: FormEvent, wallet: Wallet) {
    e.preventDefault();
    const diff = onAdjustWallet(wallet.id, actualInput, adjustNote.trim());
    setAdjustingWalletId(null);
    const diffText =
      diff === 0
        ? 'klop (selisih Rp0)'
        : diff > 0
          ? `selisih +${formatRupiah(diff)}`
          : `selisih ${formatRupiah(diff)}`;
    setAdjustFeedback(`${wallet.name} disesuaikan ke ${formatRupiah(actualInput)} (${diffText}).`);
  }

  const shareById = useMemo(
    () => new Map(reconciliation.wallets.map((w) => [w.wallet.id, w.sharePercent])),
    [reconciliation.wallets],
  );

  const recStyle = reconciliationStyles(reconciliation.status);

  return (
    <div className="space-y-4">
      {/* Total Net Worth Card */}
      <section className="rounded-2xl border border-[#F3E8DE] bg-white p-4 shadow-xs dark:border-[#332B26] dark:bg-[#1F1B18]">
        <p className="text-xs font-medium text-[#78716C] dark:text-stone-400">
          Total Net Worth (Uang Riil)
        </p>
        <p className="tabular-nums mt-0.5 text-2xl font-extrabold tracking-tight text-[#1C1917] dark:text-stone-100">
          {formatRupiah(reconciliation.totalRealMoney)}
        </p>

        {/* Stacked Distribution Bar */}
        <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-[#F3E8DE] dark:bg-[#2C2520]">
          {reconciliation.groups.map((group, idx) =>
            group.sharePercent > 0 ? (
              <div
                key={group.group}
                className={`${GROUP_BAR_COLORS[idx % GROUP_BAR_COLORS.length]} h-full transition-[width] duration-500 ease-out`}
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
              <span className="flex items-center gap-1.5 truncate text-[#78716C] dark:text-stone-300">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${GROUP_BAR_COLORS[idx % GROUP_BAR_COLORS.length]}`}
                />
                <span className="truncate">{group.group}</span>
              </span>
              <span className="tabular-nums shrink-0 font-bold text-[#1C1917] dark:text-stone-200">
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
          <h2 className="text-base font-bold text-[#1C1917] dark:text-stone-100">
            Kelompok Dompet ({reconciliation.groups.length})
          </h2>
          <span className="text-[11px] font-medium text-[#78716C] dark:text-stone-400">
            Otomatis tersimpan
          </span>
        </div>

        {adjustFeedback && (
          <p
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
          >
            ✓ {adjustFeedback}
          </p>
        )}

        {reconciliation.groups.map((group, idx) => {
          const isMulti = group.wallets.length > 1;
          const dotColor = GROUP_BAR_COLORS[idx % GROUP_BAR_COLORS.length];

          return (
            <article
              key={group.group}
              className="rounded-2xl border border-[#F3E8DE] bg-white p-4 shadow-xs dark:border-[#332B26] dark:bg-[#1F1B18]"
            >
              {/* Group Header */}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className={`h-2.5 w-2.5 rounded-full ${dotColor}`} />
                    <h3 className="text-sm font-bold text-[#1C1917] dark:text-stone-100">
                      {isMulti ? group.group : group.wallets[0].name}
                    </h3>
                  </div>
                  <p className="mt-0.5 text-xs text-[#78716C] dark:text-stone-400">
                    {isMulti
                      ? group.wallets.map((w) => w.name).join(' + ')
                      : group.group}
                  </p>
                </div>

                <div className="text-right">
                  <p className="tabular-nums text-sm font-extrabold text-[#1C1917] dark:text-stone-100">
                    {formatRupiah(group.balance)}
                  </p>
                  <p className="tabular-nums text-[11px] font-bold text-[#F97316] dark:text-[#FB923C]">
                    {group.sharePercent}% porsi
                  </p>
                </div>
              </div>

              {/* Group Progress Bar */}
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#F3E8DE] dark:bg-[#2C2520]">
                <div
                  className={`h-full rounded-full transition-[width] duration-500 ease-out ${dotColor}`}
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
                          ? 'rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] p-3 dark:border-[#332B26] dark:bg-[#161311]'
                          : ''
                      }
                    >
                      {isMulti && (
                        <div className="mb-1.5 flex items-center justify-between text-xs">
                          <label
                            htmlFor={`wallet-balance-${wallet.id}`}
                            className="font-bold text-[#1C1917] dark:text-stone-200"
                          >
                            {wallet.name}
                          </label>
                          <span className="tabular-nums font-semibold text-[#78716C] dark:text-stone-400">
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
                        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-[#78716C]">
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
                          className="tabular-nums w-full rounded-xl border border-[#F3E8DE] bg-white py-2.5 pr-3 pl-9 text-sm font-bold text-[#1C1917] placeholder:text-[#78716C]/60 focus:border-[#F97316] focus:outline-none dark:border-[#332B26] dark:bg-[#141210] dark:text-stone-100 dark:focus:border-[#FB923C]"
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
                        className="mt-2 w-full rounded-lg border border-[#F3E8DE] bg-white px-2.5 py-1.5 text-xs text-[#1C1917] placeholder:text-[#78716C]/60 focus:border-[#F97316] focus:outline-none dark:border-[#332B26] dark:bg-[#141210] dark:text-stone-200 dark:focus:border-[#FB923C]"
                      />

                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <p className="text-[11px] text-[#78716C]/80 dark:text-stone-500">
                          Update: {formatUpdatedAt(wallet.updatedAt)}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            adjustingWalletId === wallet.id
                              ? setAdjustingWalletId(null)
                              : openAdjustPanel(wallet)
                          }
                          className="rounded-lg bg-[#FFF7ED] px-2 py-1 text-[11px] font-bold text-[#EA580C] transition hover:bg-[#FFEDD5] active:scale-[0.98] dark:bg-orange-950/40 dark:text-[#FB923C]"
                        >
                          {adjustingWalletId === wallet.id ? 'Tutup' : 'Sesuaikan Saldo Riil'}
                        </button>
                      </div>

                      {adjustingWalletId === wallet.id && (
                        <form
                          onSubmit={(e) => handleApplyAdjust(e, wallet)}
                          className="animate-tab-enter mt-2.5 space-y-2 rounded-xl border border-[#F97316]/40 bg-[#FFF7ED]/70 p-3 dark:border-[#FB923C]/40 dark:bg-[#161311]"
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-[#1C1917] dark:text-stone-200">
                              Sesuaikan Saldo Riil {wallet.name}
                            </span>
                            <span className="tabular-nums font-semibold text-[#78716C] dark:text-stone-400">
                              Tercatat: {formatRupiah(wallet.balance)}
                            </span>
                          </div>
                          <div className="relative">
                            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-[#78716C]">
                              Rp
                            </span>
                            <input
                              type="text"
                              inputMode="numeric"
                              aria-label={`Saldo riil baru ${wallet.name}`}
                              value={formatInputRupiah(actualInput)}
                              onChange={(e) => setActualInput(parseRupiahInput(e.target.value))}
                              placeholder="0"
                              className="tabular-nums w-full rounded-lg border border-[#F3E8DE] bg-white py-2 pr-3 pl-9 text-xs font-bold text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-[#332B26] dark:bg-[#1F1B18] dark:text-stone-100"
                            />
                          </div>
                          <input
                            type="text"
                            aria-label={`Catatan penyesuaian ${wallet.name}`}
                            value={adjustNote}
                            onChange={(e) => setAdjustNote(e.target.value)}
                            placeholder="Catatan penyesuaian (mis. cek saldo fisik)"
                            className="w-full rounded-lg border border-[#F3E8DE] bg-white px-2.5 py-1.5 text-xs text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-[#332B26] dark:bg-[#1F1B18] dark:text-stone-200"
                          />
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="tabular-nums font-semibold text-[#78716C] dark:text-stone-300">
                              Selisih:{' '}
                              <strong
                                className={
                                  actualInput - wallet.balance === 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : actualInput - wallet.balance > 0
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-red-600 dark:text-red-400'
                                }
                              >
                                {actualInput - wallet.balance > 0 ? '+' : ''}
                                {formatRupiah(actualInput - wallet.balance)}
                              </strong>
                            </span>
                            <button
                              type="submit"
                              className="rounded-lg bg-[#F97316] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#EA580C] active:scale-[0.98]"
                            >
                              Terapkan
                            </button>
                          </div>
                        </form>
                      )}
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

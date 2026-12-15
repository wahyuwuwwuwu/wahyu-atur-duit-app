import { useEffect, useState, type FormEvent } from 'react';
import type { ValidationResult, Wallet } from '../types';
import { formatInputRupiah, parseRupiahInput } from '../utils/journal';
import {
  WALLET_GROUP_SUGGESTIONS,
  type AddWalletInput,
  type UpdateWalletPatch,
} from '../utils/wallets';
import { CloseIcon } from './Icons';

interface WalletModalProps {
  editingWallet?: Wallet | null;
  onAdd: (input: AddWalletInput) => ValidationResult<unknown>;
  onEdit: (walletId: string, patch: UpdateWalletPatch) => ValidationResult<unknown>;
  onClose: () => void;
}

export function WalletModal({
  editingWallet,
  onAdd,
  onEdit,
  onClose,
}: WalletModalProps) {
  const [name, setName] = useState(editingWallet?.name ?? '');
  const [group, setGroup] = useState(editingWallet?.group ?? 'Rekening Bank');
  const [balance, setBalance] = useState(editingWallet?.balance ?? 0);
  const [note, setNote] = useState(editingWallet?.note ?? '');
  const [error, setError] = useState('');

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    const res = editingWallet
      ? onEdit(editingWallet.id, {
          name: name.trim(),
          group: group.trim(),
          balance,
          note: note.trim(),
        })
      : onAdd({
          name: name.trim(),
          group: group.trim(),
          balance,
          note: note.trim(),
        });

    if (!res.ok) {
      setError(res.error);
      return;
    }
    onClose();
  }

  return (
    <div
      className="animate-backdrop-enter fixed inset-0 z-50 flex items-end justify-center bg-[#1C1917]/50 p-3 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wallet-modal-title"
      onClick={onClose}
    >
      <div
        className="animate-sheet-enter max-h-[90vh] w-full max-w-[456px] overflow-y-auto rounded-2xl border border-[#F3E8DE] bg-white p-5 shadow-xl dark:border-[#332B26] dark:bg-[#1F1B18]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 id="wallet-modal-title" className="text-base font-bold text-[#1C1917] dark:text-stone-100">
            {editingWallet ? `Edit Dompet: ${editingWallet.name}` : 'Tambah Dompet Baru'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal dompet"
            className="rounded-lg p-1.5 text-[#78716C] transition hover:bg-[#FFF7ED] active:scale-[0.98] dark:text-stone-400 dark:hover:bg-[#29231F]"
          >
            <CloseIcon />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="wallet-name" className="block text-xs font-semibold text-[#78716C] dark:text-stone-300">
              Nama Dompet
            </label>
            <input
              id="wallet-name"
              type="text"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              placeholder="Mis. BCA, OVO, BRI, Rekening Darurat"
              className="mt-1 w-full rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] px-3 py-2.5 text-sm font-semibold text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-100 dark:focus:border-[#FB923C]"
            />
          </div>

          <div>
            <label htmlFor="wallet-group" className="block text-xs font-semibold text-[#78716C] dark:text-stone-300">
              Kelompok Dompet
            </label>
            <input
              id="wallet-group"
              type="text"
              required
              value={group}
              onChange={(e) => {
                setGroup(e.target.value);
                setError('');
              }}
              placeholder="Mis. Rekening Bank / E-Wallet Lain"
              className="mt-1 w-full rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] px-3 py-2 text-sm font-medium text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-100 dark:focus:border-[#FB923C]"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {WALLET_GROUP_SUGGESTIONS.map((suggestion) => {
                const active = group.trim().toLowerCase() === suggestion.toLowerCase();
                return (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => {
                      setGroup(suggestion);
                      setError('');
                    }}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition active:scale-[0.98] ${
                      active
                        ? 'border-[#C2410C] bg-[#C2410C] text-white dark:border-[#EA580C] dark:bg-[#EA580C]'
                        : 'border-[#F3E8DE] bg-[#FFFBF7] text-[#78716C] hover:bg-[#FFF7ED] dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-300'
                    }`}
                  >
                    {suggestion}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="wallet-balance" className="block text-xs font-semibold text-[#78716C] dark:text-stone-300">
              {editingWallet ? 'Saldo Riil (Rp)' : 'Saldo Awal (Rp)'}
            </label>
            <div className="relative mt-1">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-semibold text-[#78716C]">
                Rp
              </span>
              <input
                id="wallet-balance"
                type="text"
                inputMode="numeric"
                value={formatInputRupiah(balance)}
                onChange={(e) => setBalance(parseRupiahInput(e.target.value))}
                placeholder="0"
                className="tabular-nums w-full rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] py-2.5 pr-3 pl-9 text-sm font-bold text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-100 dark:focus:border-[#FB923C]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="wallet-note" className="block text-xs font-semibold text-[#78716C] dark:text-stone-300">
              Catatan (Opsional)
            </label>
            <input
              id="wallet-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Mis. Rekening khusus tabungan motor"
              className="mt-1 w-full rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#78716C]/60 focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-100"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-semibold text-red-600 dark:text-red-400">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-xs font-semibold text-[#78716C] transition hover:bg-[#FFF7ED] active:scale-[0.98] dark:text-stone-300 dark:hover:bg-[#29231F]"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#C2410C] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#9A3412] active:scale-[0.98] dark:bg-[#EA580C] dark:hover:bg-[#C2410C]"
            >
              {editingWallet ? 'Simpan Perubahan' : 'Tambah Dompet'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

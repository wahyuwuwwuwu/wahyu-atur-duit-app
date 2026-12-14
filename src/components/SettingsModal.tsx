import { useState, type FormEvent } from 'react';
import type { AppSettings, ThemeMode } from '../types';
import { formatInputRupiah, parseRupiahInput } from '../utils/journal';
import { CloseIcon } from './Icons';

interface SettingsModalProps {
  settings: AppSettings;
  onSave: (next: AppSettings) => void;
  onClose: () => void;
}

export function SettingsModal({ settings, onSave, onClose }: SettingsModalProps) {
  const [dailyTarget, setDailyTarget] = useState(settings.dailyTarget);
  const [targetActiveDays, setTargetActiveDays] = useState(settings.targetActiveDays);
  const [theme, setTheme] = useState<ThemeMode>(settings.theme);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    onSave({ dailyTarget, targetActiveDays, theme });
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-3 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[456px] rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 id="settings-title" className="text-base font-bold text-slate-900 dark:text-slate-100">
            Pengaturan
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-700"
          >
            <CloseIcon />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="setting-daily-target" className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Target Bersih Harian (Status Narik)
            </label>
            <div className="relative mt-1">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-medium text-slate-400">
                Rp
              </span>
              <input
                id="setting-daily-target"
                type="text"
                inputMode="numeric"
                value={formatInputRupiah(dailyTarget)}
                onChange={(e) => setDailyTarget(parseRupiahInput(e.target.value))}
                placeholder="120.000"
                className="tabular-nums w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pr-3 pl-9 text-sm font-semibold text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label htmlFor="setting-active-days" className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Target Hari Aktif
            </label>
            <input
              id="setting-active-days"
              type="text"
              inputMode="numeric"
              value={targetActiveDays === 0 ? '' : String(targetActiveDays)}
              onChange={(e) => setTargetActiveDays(parseRupiahInput(e.target.value))}
              placeholder="72"
              className="tabular-nums mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Mode Tampilan
            </span>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {(['light', 'dark'] as const).map((mode) => {
                const active = theme === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setTheme(mode)}
                    className={`rounded-xl border px-3 py-2 text-sm font-semibold transition ${
                      active
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {mode === 'light' ? 'Terang (Light)' : 'Gelap (Dark)'}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Simpan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

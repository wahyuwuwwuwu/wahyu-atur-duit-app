import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import type { AppData, AppSettings, ThemeMode } from '../types';
import { formatInputRupiah, getTodayIsoDate, parseRupiahInput } from '../utils/journal';
import {
  exportAppDataToJson,
  exportDailyLogsToCsv,
  exportTransactionsToCsv,
  exportUnexpectedExpensesToCsv,
  getBackupFilename,
  getStorageUsageInfo,
  parseAndValidateImportJson,
} from '../utils/storage';
import { CloseIcon } from './Icons';

interface SettingsModalProps {
  data: AppData;
  onSaveSettings: (next: AppSettings) => void;
  onConfirmImport: (nextData: AppData) => { ok: true } | { ok: false; error: string };
  onClose: () => void;
}

interface PendingRestore {
  filename: string;
  data: AppData;
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function SettingsModal({
  data,
  onSaveSettings,
  onConfirmImport,
  onClose,
}: SettingsModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [dailyTarget, setDailyTarget] = useState(data.settings.dailyTarget);
  const [merintisStartDate, setMerintisStartDate] = useState(data.settings.merintisStartDate);
  const [merintisTotalDays, setMerintisTotalDays] = useState(data.settings.merintisTotalDays);
  const [theme, setTheme] = useState<ThemeMode>(data.settings.theme);
  const [pendingRestore, setPendingRestore] = useState<PendingRestore | null>(null);
  const [backupStatus, setBackupStatus] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  const storageUsage = getStorageUsageInfo(data);
  const usedKb = Math.max(1, Math.round(storageUsage.usedBytes / 1024));
  const limitKb = Math.round(storageUsage.limitBytes / 1024);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const safeTotalDays = merintisTotalDays > 0 ? merintisTotalDays : 72;
    onSaveSettings({
      ...data.settings,
      dailyTarget,
      targetActiveDays: safeTotalDays,
      merintisStartDate,
      merintisTotalDays: safeTotalDays,
      theme,
    });
    onClose();
  }

  function handleExportJson() {
    const filename = getBackupFilename();
    const json = exportAppDataToJson(data);
    downloadTextFile(filename, json, 'application/json;charset=utf-8');
    setBackupStatus({ kind: 'success', message: `Backup diunduh: ${filename}` });
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const result = parseAndValidateImportJson(text);
      if (!result.ok) {
        setPendingRestore(null);
        setBackupStatus({
          kind: 'error',
          message: `Import ditolak: ${result.error} Data lama tetap aman.`,
        });
        return;
      }

      setBackupStatus(null);
      setPendingRestore({ filename: file.name, data: result.data });
    } catch {
      setPendingRestore(null);
      setBackupStatus({
        kind: 'error',
        message: 'Gagal membaca file backup. Data lama tetap aman.',
      });
    }
  }

  function handleApplyPendingRestore() {
    if (!pendingRestore) return;
    const commit = onConfirmImport(pendingRestore.data);
    if (!commit.ok) {
      setBackupStatus({
        kind: 'error',
        message: `Gagal menyimpan restore: ${commit.error}`,
      });
      return;
    }

    setDailyTarget(pendingRestore.data.settings.dailyTarget);
    setMerintisStartDate(pendingRestore.data.settings.merintisStartDate);
    setMerintisTotalDays(pendingRestore.data.settings.merintisTotalDays);
    setTheme(pendingRestore.data.settings.theme);
    setBackupStatus({
      kind: 'success',
      message: `Backup dipulihkan (${pendingRestore.data.transactions.length} transaksi, ${pendingRestore.data.targets.length} target).`,
    });
    setPendingRestore(null);
  }

  function handleExportTransactionsCsv() {
    const today = getTodayIsoDate();
    const filename = `wahyu-finansial-transaksi-${today}.csv`;
    const csv = exportTransactionsToCsv(data.transactions, data.categories, data.wallets);
    downloadTextFile(filename, `\uFEFF${csv}`, 'text/csv;charset=utf-8');
    setBackupStatus({ kind: 'success', message: `CSV Transaksi diunduh: ${filename}` });
  }

  function handleExportDailyCsv() {
    const today = getTodayIsoDate();
    const filename = `wahyu-finansial-jurnal-${today}.csv`;
    const csv = exportDailyLogsToCsv(data.dailyLogs, data.settings.dailyTarget);
    downloadTextFile(filename, `\uFEFF${csv}`, 'text/csv;charset=utf-8');
    setBackupStatus({ kind: 'success', message: `CSV Jurnal diunduh: ${filename}` });
  }

  function handleExportUnexpectedCsv() {
    const today = getTodayIsoDate();
    const filename = `wahyu-finansial-mendadak-${today}.csv`;
    const csv = exportUnexpectedExpensesToCsv(data.unexpectedExpenses);
    downloadTextFile(filename, `\uFEFF${csv}`, 'text/csv;charset=utf-8');
    setBackupStatus({ kind: 'success', message: `CSV Mendadak diunduh: ${filename}` });
  }

  return (
    <div
      className="animate-backdrop-enter fixed inset-0 z-50 flex items-end justify-center bg-[#1C1917]/50 p-3 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
      onClick={onClose}
    >
      <div
        className="animate-sheet-enter max-h-[90vh] w-full max-w-[456px] overflow-y-auto rounded-2xl border border-[#F3E8DE] bg-white p-5 shadow-xl dark:border-[#332B26] dark:bg-[#1F1B18]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 id="settings-title" className="text-base font-bold text-[#1C1917] dark:text-stone-100">
            Pengaturan &amp; Backup
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="rounded-lg p-1.5 text-[#78716C] transition hover:bg-[#FFF7ED] active:scale-[0.98] dark:text-stone-400 dark:hover:bg-[#29231F]"
          >
            <CloseIcon />
          </button>
        </div>

        {/* Parameter & Tema */}
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="setting-daily-target" className="block text-xs font-semibold text-[#78716C] dark:text-stone-300">
              Target Bersih Harian (Status Narik)
            </label>
            <div className="relative mt-1">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-medium text-[#78716C]">
                Rp
              </span>
              <input
                id="setting-daily-target"
                type="text"
                inputMode="numeric"
                value={formatInputRupiah(dailyTarget)}
                onChange={(e) => setDailyTarget(parseRupiahInput(e.target.value))}
                placeholder="120.000"
                className="tabular-nums w-full rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] py-2.5 pr-3 pl-9 text-sm font-semibold text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-100 dark:focus:border-[#FB923C]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="min-w-0">
              <label htmlFor="setting-merintis-start" className="block text-xs font-semibold text-[#78716C] dark:text-stone-300">
                Mulai Fase Merintis
              </label>
              <input
                id="setting-merintis-start"
                type="date"
                value={merintisStartDate}
                onChange={(e) => setMerintisStartDate(e.target.value)}
                className="mt-1 w-full min-w-0 rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] px-2.5 py-2.5 text-xs font-semibold text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-100 dark:focus:border-[#FB923C]"
              />
            </div>

            <div className="min-w-0">
              <label htmlFor="setting-merintis-days" className="block text-xs font-semibold text-[#78716C] dark:text-stone-300">
                Total Hari Target
              </label>
              <input
                id="setting-merintis-days"
                type="text"
                inputMode="numeric"
                value={merintisTotalDays === 0 ? '' : String(merintisTotalDays)}
                onChange={(e) => setMerintisTotalDays(parseRupiahInput(e.target.value))}
                placeholder="72"
                className="tabular-nums mt-1 w-full min-w-0 rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] px-3 py-2.5 text-sm font-semibold text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-100 dark:focus:border-[#FB923C]"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-[#78716C] dark:text-stone-300">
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
                    className={`rounded-xl border px-3 py-2 text-sm font-semibold transition active:scale-[0.98] ${
                      active
                        ? 'border-[#F97316] bg-[#F97316] text-white'
                        : 'border-[#F3E8DE] bg-[#FFFBF7] text-[#1C1917] hover:bg-[#FFF7ED] dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-300 dark:hover:bg-[#29231F]'
                    }`}
                  >
                    {mode === 'light' ? 'Terang (Light)' : 'Gelap (Dark)'}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            className="w-full rounded-xl bg-[#C2410C] py-2.5 text-sm font-bold text-white transition hover:bg-[#9A3412] active:scale-[0.98] dark:bg-[#EA580C] dark:hover:bg-[#C2410C]"
          >
            Simpan Pengaturan
          </button>
        </form>

        {/* Kapasitas Penyimpanan Lokal */}
        <div className="mt-5 rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] p-3 dark:border-[#332B26] dark:bg-[#161311]">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-[#78716C] dark:text-stone-300">
              Kapasitas Penyimpanan Lokal
            </span>
            <span
              className={`tabular-nums font-bold ${
                storageUsage.isNearLimit
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-[#1C1917] dark:text-stone-200'
              }`}
            >
              {usedKb} KB / {limitKb} KB ({storageUsage.percent}%)
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F3E8DE] dark:bg-[#2C2520]">
            <div
              className={`h-full rounded-full transition-[width] duration-500 ease-out ${
                storageUsage.isNearLimit ? 'bg-red-500' : 'bg-[#F97316]'
              }`}
              style={{ width: `${Math.max(2, storageUsage.percent)}%` }}
            />
          </div>
          {storageUsage.isNearLimit && (
            <p className="mt-1.5 text-[11px] font-semibold text-red-600 dark:text-red-400">
              Penyimpanan hampir penuh — export backup JSON atau hapus beberapa foto target.
            </p>
          )}
        </div>

        {/* Backup JSON & Export CSV */}
        <div className="mt-5 border-t border-[#F3E8DE] pt-4 dark:border-[#332B26]">
          <h3 className="text-xs font-bold tracking-wide text-[#78716C] uppercase dark:text-stone-300">
            Backup &amp; Export Data
          </h3>
          <p className="mt-1 text-xs text-[#78716C] dark:text-stone-400">
            Data tersimpan 100% lokal di browser. Simpan backup JSON secara berkala.
          </p>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 active:scale-[0.98] dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
            >
              Export JSON
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-xl border border-[#FFEDD5] bg-[#FFF7ED] px-3 py-2.5 text-xs font-bold text-[#C2410C] transition hover:bg-[#FFEDD5] active:scale-[0.98] dark:border-orange-900/60 dark:bg-orange-950/40 dark:text-[#FB923C]"
            >
              Import JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="hidden"
              aria-label="Pilih file backup JSON"
            />
          </div>

          {/* 1-Click Confirmation after strict JSON validation */}
          {pendingRestore && (
            <div
              role="alert"
              className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-700 dark:bg-amber-950/40"
            >
              <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                File valid: {pendingRestore.filename}
              </p>
              <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
                Isi backup: {pendingRestore.data.transactions.length} transaksi,{' '}
                {pendingRestore.data.targets.length} target,{' '}
                {pendingRestore.data.wallets.length} dompet. Melanjutkan akan menggantikan seluruh data saat ini.
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleApplyPendingRestore}
                  className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-amber-700 active:scale-[0.98]"
                >
                  Ya, Timpa &amp; Pulihkan
                </button>
                <button
                  type="button"
                  onClick={() => setPendingRestore(null)}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 active:scale-[0.98] dark:text-amber-200 dark:hover:bg-amber-900/40"
                >
                  Batal
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleExportTransactionsCsv}
            className="mt-2 w-full rounded-xl border border-[#F3E8DE] bg-[#FFF7ED] px-3 py-2 text-xs font-bold text-[#C2410C] transition hover:bg-[#FFEDD5] active:scale-[0.98] dark:border-orange-900/60 dark:bg-orange-950/40 dark:text-[#FB923C]"
          >
            Export CSV Transaksi ({data.transactions.length})
          </button>

          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleExportDailyCsv}
              className="rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] px-3 py-2 text-xs font-semibold text-[#1C1917] transition hover:bg-[#FFF7ED] active:scale-[0.98] dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-300 dark:hover:bg-[#29231F]"
            >
              CSV Jurnal Harian
            </button>

            <button
              type="button"
              onClick={handleExportUnexpectedCsv}
              className="rounded-xl border border-[#F3E8DE] bg-[#FFFBF7] px-3 py-2 text-xs font-semibold text-[#1C1917] transition hover:bg-[#FFF7ED] active:scale-[0.98] dark:border-[#332B26] dark:bg-[#161311] dark:text-stone-300 dark:hover:bg-[#29231F]"
            >
              CSV Mendadak
            </button>
          </div>

          {backupStatus && (
            <p
              role="status"
              className={`mt-3 rounded-xl px-3 py-2 text-xs font-semibold ${
                backupStatus.kind === 'success'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
              }`}
            >
              {backupStatus.message}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

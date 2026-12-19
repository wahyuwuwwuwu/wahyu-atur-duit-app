import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import type {
  AppData,
  AppSettings,
  DailyTargetPhase,
  HiatusRange,
  NotificationSettings,
  NotificationSoundMode,
  ThemeMode,
} from '../types';
import { calculatePhasedProjection, formatRupiah } from '../utils/finance';
import { formatInputRupiah, getTodayIsoDate, parseRupiahInput } from '../utils/journal';
import { exportTextFile } from '../utils/native';
import {
  isNativeNotificationPlatform,
  sendTestNotification,
  type NotificationSyncResult,
} from '../utils/notifications';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  exportAppDataToJson,
  exportDailyLogsToCsv,
  exportTransactionsToCsv,
  exportUnexpectedExpensesToCsv,
  getBackupFilename,
  getStorageUsageInfo,
  parseAndValidateImportJson,
  resolveNotificationSettings,
} from '../utils/storage';
import { ModalSheet } from './ModalSheet';

const WEEKDAY_OPTIONS = [
  { value: 1, short: 'Min', full: 'Minggu' },
  { value: 2, short: 'Sen', full: 'Senin' },
  { value: 3, short: 'Sel', full: 'Selasa' },
  { value: 4, short: 'Rab', full: 'Rabu' },
  { value: 5, short: 'Kam', full: 'Kamis' },
  { value: 6, short: 'Jum', full: 'Jumat' },
  { value: 7, short: 'Sab', full: 'Sabtu' },
] as const;

const TIME_HHMM_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

interface SettingsModalProps {
  data: AppData;
  onSaveSettings: (next: AppSettings) => Promise<NotificationSyncResult>;
  onMarkExported: (exportedAt: string) => void;
  onConfirmImport: (
    nextData: AppData,
  ) => Promise<
    | { ok: true; notificationResult: NotificationSyncResult }
    | { ok: false; error: string }
  >;
  onClose: () => void;
}

interface PendingRestore {
  filename: string;
  data: AppData;
}

export function SettingsModal({
  data,
  onSaveSettings,
  onMarkExported,
  onConfirmImport,
  onClose,
}: SettingsModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const initialNotif = resolveNotificationSettings(data.settings.notifications);
  const isNative = isNativeNotificationPlatform();

  const [dailyTarget, setDailyTarget] = useState(data.settings.dailyTarget);
  const [merintisStartDate, setMerintisStartDate] = useState(data.settings.merintisStartDate);
  const [merintisTotalDays, setMerintisTotalDays] = useState(data.settings.merintisTotalDays);
  const [dailyTargetPhases, setDailyTargetPhases] = useState<DailyTargetPhase[]>(
    () => (data.settings.dailyTargetPhases ?? []).map((p) => ({ ...p })),
  );
  const [weeklyOffDays, setWeeklyOffDays] = useState<number[]>(
    () => [...(data.settings.weeklyOffDays ?? [])],
  );
  const [hiatusRanges, setHiatusRanges] = useState<HiatusRange[]>(
    () => (data.settings.hiatusRanges ?? []).map((h) => ({ ...h })),
  );
  const [newPhaseLabel, setNewPhaseLabel] = useState('');
  const [newPhaseStart, setNewPhaseStart] = useState('');
  const [newPhaseEnd, setNewPhaseEnd] = useState('');
  const [newPhaseTarget, setNewPhaseTarget] = useState(0);
  const [phaseError, setPhaseError] = useState('');
  const [newHiatusLabel, setNewHiatusLabel] = useState('');
  const [newHiatusStart, setNewHiatusStart] = useState('');
  const [newHiatusEnd, setNewHiatusEnd] = useState('');
  const [hiatusError, setHiatusError] = useState('');
  const [theme, setTheme] = useState<ThemeMode>(data.settings.theme);
  const [dailyReminderEnabled, setDailyReminderEnabled] = useState(
    initialNotif.dailyReminderEnabled,
  );
  const [dailyReminderTime, setDailyReminderTime] = useState(initialNotif.dailyReminderTime);
  const [dailyReminderDays, setDailyReminderDays] = useState<number[]>(
    initialNotif.dailyReminderDays,
  );
  const [dailyReminderTitle, setDailyReminderTitle] = useState(initialNotif.dailyReminderTitle);
  const [dailyReminderBody, setDailyReminderBody] = useState(initialNotif.dailyReminderBody);
  const [weeklyBackupEnabled, setWeeklyBackupEnabled] = useState(
    initialNotif.weeklyBackupEnabled,
  );
  const [weeklyBackupDay, setWeeklyBackupDay] = useState(initialNotif.weeklyBackupDay);
  const [weeklyBackupTime, setWeeklyBackupTime] = useState(initialNotif.weeklyBackupTime);
  const [weeklyBackupTitle, setWeeklyBackupTitle] = useState(initialNotif.weeklyBackupTitle);
  const [weeklyBackupBody, setWeeklyBackupBody] = useState(initialNotif.weeklyBackupBody);
  const [soundMode, setSoundMode] = useState<NotificationSoundMode>(initialNotif.soundMode);
  const [isSaving, setIsSaving] = useState(false);
  const [isTestingNotif, setIsTestingNotif] = useState(false);
  const [notifStatus, setNotifStatus] = useState<{
    kind: 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);
  const [pendingRestore, setPendingRestore] = useState<PendingRestore | null>(null);
  const [backupStatus, setBackupStatus] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  const storageUsage = getStorageUsageInfo(data);
  const usedKb = Math.max(1, Math.round(storageUsage.usedBytes / 1024));
  const limitKb = Math.round(storageUsage.limitBytes / 1024);

  const draftProjection = useMemo(
    () =>
      calculatePhasedProjection({
        settings: {
          dailyTarget,
          dailyTargetPhases,
          weeklyOffDays,
          hiatusRanges,
        },
        currentFunds: 0,
      }),
    [dailyTarget, dailyTargetPhases, weeklyOffDays, hiatusRanges],
  );

  function handleToggleWeeklyOffDay(day: number) {
    setWeeklyOffDays((prev) =>
      prev.includes(day)
        ? prev.filter((d) => d !== day)
        : [...prev, day].sort((a, b) => a - b),
    );
  }

  function handleAddPhase() {
    const label = newPhaseLabel.trim();
    if (!label) {
      setPhaseError('Nama fase wajib diisi (mis. Fase 1 Ngebut).');
      return;
    }
    if (!newPhaseStart || !newPhaseEnd) {
      setPhaseError('Tanggal mulai dan selesai wajib diisi.');
      return;
    }
    if (newPhaseEnd < newPhaseStart) {
      setPhaseError('Tanggal selesai tidak boleh sebelum tanggal mulai.');
      return;
    }
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `phase-${crypto.randomUUID().slice(0, 8)}`
        : `phase-${Date.now()}`;
    setDailyTargetPhases((prev) =>
      [
        ...prev,
        {
          id,
          label,
          startDate: newPhaseStart,
          endDate: newPhaseEnd,
          dailyTarget: Math.max(0, Math.trunc(newPhaseTarget)),
        },
      ].sort((a, b) => a.startDate.localeCompare(b.startDate)),
    );
    setNewPhaseLabel('');
    setNewPhaseStart('');
    setNewPhaseEnd('');
    setNewPhaseTarget(0);
    setPhaseError('');
  }

  function handleRemovePhase(phaseId: string) {
    setDailyTargetPhases((prev) => prev.filter((p) => p.id !== phaseId));
  }

  function handleAddHiatus() {
    const label = newHiatusLabel.trim();
    if (!label) {
      setHiatusError('Nama blok hiatus wajib diisi (mis. Fokus GrowClie).');
      return;
    }
    if (!newHiatusStart || !newHiatusEnd) {
      setHiatusError('Tanggal mulai dan selesai hiatus wajib diisi.');
      return;
    }
    if (newHiatusEnd < newHiatusStart) {
      setHiatusError('Tanggal selesai hiatus tidak boleh sebelum tanggal mulai.');
      return;
    }
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `hiatus-${crypto.randomUUID().slice(0, 8)}`
        : `hiatus-${Date.now()}`;
    setHiatusRanges((prev) =>
      [
        ...prev,
        {
          id,
          label,
          startDate: newHiatusStart,
          endDate: newHiatusEnd,
        },
      ].sort((a, b) => a.startDate.localeCompare(b.startDate)),
    );
    setNewHiatusLabel('');
    setNewHiatusStart('');
    setNewHiatusEnd('');
    setHiatusError('');
  }

  function handleRemoveHiatus(hiatusId: string) {
    setHiatusRanges((prev) => prev.filter((h) => h.id !== hiatusId));
  }

  function formatNotificationStatus(
    res: NotificationSyncResult,
  ): { kind: 'success' | 'warning' | 'error'; message: string } | null {
    if (res.status === 'scheduled') {
      return {
        kind: 'success',
        message: 'Notifikasi lokal berhasil dijadwalkan.',
      };
    }
    if (res.status === 'denied') {
      return {
        kind: 'warning',
        message: 'Izin notifikasi ditolak. Aktifkan izin di pengaturan Android.',
      };
    }
    if (res.status === 'error') {
      return {
        kind: 'error',
        message: res.error,
      };
    }
    return null;
  }

  function buildDraftNotificationSettings(): NotificationSettings {
    const sortedDays = [...dailyReminderDays].sort((a, b) => a - b);
    const safeDailyTime = TIME_HHMM_RE.test(dailyReminderTime)
      ? dailyReminderTime
      : DEFAULT_NOTIFICATION_SETTINGS.dailyReminderTime;
    const safeWeeklyTime = TIME_HHMM_RE.test(weeklyBackupTime)
      ? weeklyBackupTime
      : DEFAULT_NOTIFICATION_SETTINGS.weeklyBackupTime;

    return {
      dailyReminderEnabled,
      dailyReminderTime: safeDailyTime,
      dailyReminderDays: sortedDays,
      skipTuesday: !sortedDays.includes(3),
      dailyReminderTitle:
        dailyReminderTitle.trim() || DEFAULT_NOTIFICATION_SETTINGS.dailyReminderTitle,
      dailyReminderBody:
        dailyReminderBody.trim() || DEFAULT_NOTIFICATION_SETTINGS.dailyReminderBody,
      weeklyBackupEnabled,
      weeklyBackupDay,
      weeklyBackupTime: safeWeeklyTime,
      weeklyBackupTitle:
        weeklyBackupTitle.trim() || DEFAULT_NOTIFICATION_SETTINGS.weeklyBackupTitle,
      weeklyBackupBody:
        weeklyBackupBody.trim() || DEFAULT_NOTIFICATION_SETTINGS.weeklyBackupBody,
      soundMode,
    };
  }

  function handleToggleReminderDay(day: number) {
    setDailyReminderDays((prev) =>
      prev.includes(day)
        ? prev.filter((d) => d !== day)
        : [...prev, day].sort((a, b) => a - b),
    );
    setNotifStatus(null);
  }

  async function handleTestNotification() {
    if (isTestingNotif) return;
    setIsTestingNotif(true);
    try {
      const res = await sendTestNotification(buildDraftNotificationSettings());
      if (res.status === 'scheduled') {
        setNotifStatus({
          kind: 'success',
          message: 'Tes notifikasi dijadwalkan — muncul dalam 5 detik.',
        });
      } else if (res.status === 'denied') {
        setNotifStatus({
          kind: 'warning',
          message: 'Izin notifikasi ditolak. Aktifkan izin di pengaturan Android.',
        });
      } else if (res.status === 'web-noop') {
        setNotifStatus({
          kind: 'warning',
          message: 'Tes notifikasi hanya aktif di aplikasi Android (.apk).',
        });
      } else {
        setNotifStatus({
          kind: 'error',
          message: res.error,
        });
      }
    } finally {
      setIsTestingNotif(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSaving) return;

    const prevNotif = resolveNotificationSettings(data.settings.notifications);
    const wasAnyNotifEnabled =
      prevNotif.dailyReminderEnabled || prevNotif.weeklyBackupEnabled;
    const safeTotalDays = merintisTotalDays > 0 ? merintisTotalDays : 42;

    setIsSaving(true);
    try {
      const syncResult = await onSaveSettings({
        ...data.settings,
        dailyTarget,
        targetActiveDays: safeTotalDays,
        merintisStartDate,
        merintisTotalDays: safeTotalDays,
        dailyTargetPhases: dailyTargetPhases.map((p) => ({ ...p })),
        weeklyOffDays: [...weeklyOffDays].sort((a, b) => a - b),
        hiatusRanges: hiatusRanges.map((h) => ({ ...h })),
        theme,
        notifications: buildDraftNotificationSettings(),
      });

      const statusBanner = formatNotificationStatus(syncResult);
      if (statusBanner) {
        setNotifStatus(statusBanner);
        return;
      }
      if (syncResult.status === 'disabled' && wasAnyNotifEnabled) {
        setNotifStatus({
          kind: 'success',
          message: 'Pengaturan tersimpan. Notifikasi lokal dimatikan.',
        });
        return;
      }
      onClose();
    } finally {
      setIsSaving(false);
    }
  }

  async function triggerExport(
    label: string,
    filename: string,
    content: string,
    mimeType: string,
  ) {
    const res = await exportTextFile({
      filename,
      content,
      mimeType,
      shareTitle: `${label} — Wahyu Finansial`,
      dialogTitle: `Simpan atau Bagikan ${label}`,
    });
    if (!res.ok) {
      setBackupStatus({ kind: 'error', message: res.error });
      return;
    }
    if (res.canceled) {
      setBackupStatus(null);
      return;
    }
    const verb = res.method === 'native-share' ? 'dibagikan' : 'diunduh';
    setBackupStatus({ kind: 'success', message: `${label} ${verb}: ${filename}` });
    return true;
  }

  async function handleExportJson() {
    const filename = getBackupFilename();
    const json = exportAppDataToJson(data);
    const ok = await triggerExport('Backup JSON', filename, json, 'application/json;charset=utf-8');
    if (ok) {
      onMarkExported(getTodayIsoDate());
    }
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

  async function handleApplyPendingRestore() {
    if (!pendingRestore) return;
    const commit = await onConfirmImport(pendingRestore.data);
    if (!commit.ok) {
      setBackupStatus({
        kind: 'error',
        message: `Gagal menyimpan restore: ${commit.error}`,
      });
      return;
    }

    const restoredNotif = resolveNotificationSettings(
      pendingRestore.data.settings.notifications,
    );
    setDailyTarget(pendingRestore.data.settings.dailyTarget);
    setMerintisStartDate(pendingRestore.data.settings.merintisStartDate);
    setMerintisTotalDays(pendingRestore.data.settings.merintisTotalDays);
    setDailyTargetPhases(
      (pendingRestore.data.settings.dailyTargetPhases ?? []).map((p) => ({ ...p })),
    );
    setWeeklyOffDays([...(pendingRestore.data.settings.weeklyOffDays ?? [])]);
    setHiatusRanges((pendingRestore.data.settings.hiatusRanges ?? []).map((h) => ({ ...h })));
    setTheme(pendingRestore.data.settings.theme);
    setDailyReminderEnabled(restoredNotif.dailyReminderEnabled);
    setDailyReminderTime(restoredNotif.dailyReminderTime);
    setDailyReminderDays(restoredNotif.dailyReminderDays);
    setDailyReminderTitle(restoredNotif.dailyReminderTitle);
    setDailyReminderBody(restoredNotif.dailyReminderBody);
    setWeeklyBackupEnabled(restoredNotif.weeklyBackupEnabled);
    setWeeklyBackupDay(restoredNotif.weeklyBackupDay);
    setWeeklyBackupTime(restoredNotif.weeklyBackupTime);
    setWeeklyBackupTitle(restoredNotif.weeklyBackupTitle);
    setWeeklyBackupBody(restoredNotif.weeklyBackupBody);
    setSoundMode(restoredNotif.soundMode);
    setNotifStatus(formatNotificationStatus(commit.notificationResult));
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
    void triggerExport('CSV Transaksi', filename, `\uFEFF${csv}`, 'text/csv;charset=utf-8');
  }

  function handleExportDailyCsv() {
    const today = getTodayIsoDate();
    const filename = `wahyu-finansial-jurnal-${today}.csv`;
    const csv = exportDailyLogsToCsv(data.dailyLogs, data.settings.dailyTarget);
    void triggerExport('CSV Jurnal', filename, `\uFEFF${csv}`, 'text/csv;charset=utf-8');
  }

  function handleExportUnexpectedCsv() {
    const today = getTodayIsoDate();
    const filename = `wahyu-finansial-mendadak-${today}.csv`;
    const csv = exportUnexpectedExpensesToCsv(data.unexpectedExpenses);
    void triggerExport('CSV Mendadak', filename, `\uFEFF${csv}`, 'text/csv;charset=utf-8');
  }

  return (
    <ModalSheet
      title="Pengaturan"
      subtitle="Target harian, tema, notifikasi lokal & backup"
      titleId="settings-title"
      closeLabel="Tutup pengaturan"
      onClose={onClose}
    >
        {/* Parameter & Tema */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="setting-daily-target" className="block text-xs font-medium text-stone-500 dark:text-stone-400">
              Target Harian Default (Stabil)
            </label>
            <div className="relative mt-1">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-medium text-stone-400">
                Rp
              </span>
              <input
                id="setting-daily-target"
                type="text"
                inputMode="numeric"
                value={formatInputRupiah(dailyTarget)}
                onChange={(e) => setDailyTarget(parseRupiahInput(e.target.value))}
                placeholder="120.000"
                className="tabular-nums w-full rounded-xl border border-stone-200/70 bg-stone-50/80 py-2.5 pr-3 pl-9 text-sm font-semibold text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100 dark:focus:border-[#FB923C]"
              />
            </div>
            <p className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
              Dipakai otomatis jika tanggal hari ini berada di luar rentang fase di bawah.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label htmlFor="setting-merintis-start" className="block text-xs font-medium text-stone-500 dark:text-stone-400">
                Mulai Merintis
              </label>
              <input
                id="setting-merintis-start"
                type="date"
                value={merintisStartDate}
                onChange={(e) => setMerintisStartDate(e.target.value)}
                className="tabular-nums mt-1 w-full min-w-0 rounded-xl border border-stone-200/70 bg-stone-50/80 px-2.5 py-2.5 text-xs font-medium text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100 dark:focus:border-[#FB923C]"
              />
            </div>

            <div className="min-w-0">
              <label htmlFor="setting-merintis-days" className="block text-xs font-medium text-stone-500 dark:text-stone-400">
                Total Hari Kerja
              </label>
              <input
                id="setting-merintis-days"
                type="text"
                inputMode="numeric"
                value={merintisTotalDays === 0 ? '' : String(merintisTotalDays)}
                onChange={(e) => setMerintisTotalDays(parseRupiahInput(e.target.value))}
                placeholder="42"
                className="tabular-nums mt-1 w-full min-w-0 rounded-xl border border-stone-200/70 bg-stone-50/80 px-3 py-2.5 text-sm font-semibold text-[#1C1917] focus:border-[#F97316] focus:bg-white focus:outline-none dark:border-stone-800 dark:bg-[#161311] dark:text-stone-100 dark:focus:border-[#FB923C]"
              />
            </div>
          </div>

          {/* Fase Target Harian Bertahap */}
          <div className="space-y-2.5 rounded-xl border border-stone-200/70 bg-stone-50/80 p-3 dark:border-stone-800 dark:bg-[#161311]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-[#1C1917] dark:text-stone-100">
                  Fase Target Harian Bertahap
                </h3>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  Atur target beda per rentang tanggal (mis. fase ngebut → transisi → stabil)
                </p>
              </div>
              {draftProjection.hasPhases && (
                <button
                  type="button"
                  onClick={() => setMerintisTotalDays(draftProjection.totalWorkDays)}
                  className="shrink-0 rounded-lg bg-[#FFF7ED] px-2 py-1 text-[10px] font-semibold text-[#C2410C] transition hover:bg-[#FFEDD5] dark:bg-orange-950/50 dark:text-[#FB923C]"
                >
                  Pakai {draftProjection.totalWorkDays} hr
                </button>
              )}
            </div>

            {draftProjection.phases.length > 0 && (
              <div className="space-y-1.5">
                {draftProjection.phases.map(({ phase, workDays, projectedIncome }) => (
                  <div
                    key={phase.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-stone-200/70 bg-white px-2.5 py-2 dark:border-stone-800 dark:bg-[#1F1B18]"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[#1C1917] dark:text-stone-100">
                        {phase.label}
                      </p>
                      <p className="tabular-nums text-[11px] text-stone-500 dark:text-stone-400">
                        {phase.startDate} s.d. {phase.endDate} · {workDays} hari kerja
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <div className="text-right">
                        <p className="tabular-nums text-xs font-bold text-[#C2410C] dark:text-[#FB923C]">
                          {formatRupiah(phase.dailyTarget)}/hr
                        </p>
                        <p className="tabular-nums text-[10px] text-stone-500 dark:text-stone-400">
                          Est. {formatRupiah(projectedIncome)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemovePhase(phase.id)}
                        aria-label={`Hapus fase ${phase.label}`}
                        className="rounded-md px-1.5 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}

                <div className="flex items-center justify-between rounded-lg bg-[#FFF7ED] px-2.5 py-1.5 text-[11px] font-semibold text-[#C2410C] dark:bg-orange-950/40 dark:text-[#FB923C]">
                  <span className="tabular-nums">
                    Total {draftProjection.totalWorkDays} hari kerja ({draftProjection.totalOffDays} libur)
                  </span>
                  <span className="tabular-nums">
                    +{formatRupiah(draftProjection.totalProjectedIncome)}
                  </span>
                </div>
              </div>
            )}

            <div className="space-y-2 border-t border-stone-200/70 pt-2.5 dark:border-stone-800">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  maxLength={50}
                  value={newPhaseLabel}
                  onChange={(e) => {
                    setNewPhaseLabel(e.target.value);
                    setPhaseError('');
                  }}
                  placeholder="Nama fase (mis. Ngebut)"
                  aria-label="Nama fase target harian"
                  className="w-full rounded-lg border border-stone-200/70 bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-100"
                />
                <div className="relative">
                  <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-[11px] font-medium text-stone-400">
                    Rp
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={formatInputRupiah(newPhaseTarget)}
                    onChange={(e) => {
                      setNewPhaseTarget(parseRupiahInput(e.target.value));
                      setPhaseError('');
                    }}
                    placeholder="200.000"
                    aria-label="Nominal target harian fase"
                    className="tabular-nums w-full rounded-lg border border-stone-200/70 bg-white py-1.5 pr-2.5 pl-8 text-xs font-semibold text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-100"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={newPhaseStart}
                  onChange={(e) => {
                    setNewPhaseStart(e.target.value);
                    setPhaseError('');
                  }}
                  aria-label="Tanggal mulai fase"
                  className="tabular-nums w-full min-w-0 rounded-lg border border-stone-200/70 bg-white px-2 py-1.5 text-xs text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-100"
                />
                <input
                  type="date"
                  value={newPhaseEnd}
                  onChange={(e) => {
                    setNewPhaseEnd(e.target.value);
                    setPhaseError('');
                  }}
                  aria-label="Tanggal selesai fase"
                  className="tabular-nums w-full min-w-0 rounded-lg border border-stone-200/70 bg-white px-2 py-1.5 text-xs text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-100"
                />
              </div>
              {phaseError && (
                <p className="text-[11px] font-medium text-red-600 dark:text-red-400">{phaseError}</p>
              )}
              <button
                type="button"
                onClick={handleAddPhase}
                className="w-full rounded-lg border border-[#F97316]/40 bg-white py-1.5 text-xs font-semibold text-[#C2410C] transition hover:bg-[#FFF7ED] active:scale-[0.98] dark:border-stone-700 dark:bg-[#1F1B18] dark:text-[#FB923C]"
              >
                + Tambah Fase Target
              </button>
            </div>
          </div>

          {/* Hari Libur Rutin & Blok Hiatus */}
          <div className="space-y-3 rounded-xl border border-stone-200/70 bg-stone-50/80 p-3 dark:border-stone-800 dark:bg-[#161311]">
            <div>
              <h3 className="text-xs font-semibold text-[#1C1917] dark:text-stone-100">
                Hari Libur Mingguan Rutin
              </h3>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                Tidak dianggap gagal target; pemasukan di hari libur tetap masuk &amp; jadi bonus.
              </p>
              <div
                role="group"
                aria-label="Pilih hari libur mingguan rutin"
                className="mt-2 grid grid-cols-7 gap-1"
              >
                {WEEKDAY_OPTIONS.map((day) => {
                  const isOff = weeklyOffDays.includes(day.value);
                  return (
                    <button
                      key={day.value}
                      type="button"
                      aria-pressed={isOff}
                      aria-label={`Libur ${day.full}`}
                      onClick={() => handleToggleWeeklyOffDay(day.value)}
                      className={`rounded-lg border py-1.5 text-[11px] font-semibold transition active:scale-[0.97] ${
                        isOff
                          ? 'border-[#C2410C] bg-[#C2410C] text-white'
                          : 'border-stone-200/70 bg-white text-stone-500 hover:border-stone-300 dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-400'
                      }`}
                    >
                      {day.short}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 border-t border-stone-200/70 pt-2.5 dark:border-stone-800">
              <div>
                <h4 className="text-xs font-semibold text-[#1C1917] dark:text-stone-100">
                  Blok Libur Panjang / Hiatus
                </h4>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  Rentang tanggal libur narik total (mis. fokus proyek GrowClie).
                </p>
              </div>

              {hiatusRanges.length > 0 && (
                <div className="space-y-1.5">
                  {hiatusRanges.map((range) => (
                    <div
                      key={range.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-stone-200/70 bg-white px-2.5 py-2 dark:border-stone-800 dark:bg-[#1F1B18]"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#1C1917] dark:text-stone-100">
                          {range.label}
                        </p>
                        <p className="tabular-nums text-[11px] text-stone-500 dark:text-stone-400">
                          {range.startDate} s.d. {range.endDate}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveHiatus(range.id)}
                        aria-label={`Hapus hiatus ${range.label}`}
                        className="shrink-0 rounded-md px-1.5 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <input
                type="text"
                maxLength={60}
                value={newHiatusLabel}
                onChange={(e) => {
                  setNewHiatusLabel(e.target.value);
                  setHiatusError('');
                }}
                placeholder="Alasan hiatus (mis. Fokus GrowClie)"
                aria-label="Nama blok hiatus"
                className="w-full rounded-lg border border-stone-200/70 bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-100"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={newHiatusStart}
                  onChange={(e) => {
                    setNewHiatusStart(e.target.value);
                    setHiatusError('');
                  }}
                  aria-label="Tanggal mulai hiatus"
                  className="tabular-nums w-full min-w-0 rounded-lg border border-stone-200/70 bg-white px-2 py-1.5 text-xs text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-100"
                />
                <input
                  type="date"
                  value={newHiatusEnd}
                  onChange={(e) => {
                    setNewHiatusEnd(e.target.value);
                    setHiatusError('');
                  }}
                  aria-label="Tanggal selesai hiatus"
                  className="tabular-nums w-full min-w-0 rounded-lg border border-stone-200/70 bg-white px-2 py-1.5 text-xs text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-100"
                />
              </div>
              {hiatusError && (
                <p className="text-[11px] font-medium text-red-600 dark:text-red-400">{hiatusError}</p>
              )}
              <button
                type="button"
                onClick={handleAddHiatus}
                className="w-full rounded-lg border border-[#F97316]/40 bg-white py-1.5 text-xs font-semibold text-[#C2410C] transition hover:bg-[#FFF7ED] active:scale-[0.98] dark:border-stone-700 dark:bg-[#1F1B18] dark:text-[#FB923C]"
              >
                + Tambah Blok Hiatus
              </button>
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-stone-500 dark:text-stone-400">
              Tema
            </span>
            <div className="mt-1.5 grid grid-cols-2 items-stretch gap-2">
              {(['light', 'dark'] as const).map((mode) => {
                const active = theme === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setTheme(mode)}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition active:scale-[0.98] ${
                      active
                        ? 'border-[#C2410C] bg-[#C2410C] text-white'
                        : 'border-stone-200/70 bg-stone-50/80 text-[#1C1917] hover:border-stone-300 dark:border-stone-800 dark:bg-[#161311] dark:text-stone-300 dark:hover:border-stone-700'
                    }`}
                  >
                    {mode === 'light' ? 'Terang' : 'Gelap'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Notifikasi Lokal */}
          <div className="border-t border-stone-200/70 pt-4 dark:border-stone-800">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
                Notifikasi Lokal
              </h3>
              {!isNative && (
                <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                  Aktif di aplikasi Android (.apk)
                </span>
              )}
            </div>

            <div className="mt-3 space-y-3">
              {/* Pengingat Harian */}
              <div className="space-y-2.5 rounded-xl border border-stone-200/70 bg-stone-50/80 p-3 dark:border-stone-800 dark:bg-[#161311]">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span
                      id="label-daily-reminder"
                      className="block text-xs font-semibold text-[#1C1917] dark:text-stone-100"
                    >
                      Pengingat Catat Harian
                    </span>
                    <span className="block text-[11px] text-stone-500 dark:text-stone-400">
                      Pilih jam, hari aktif, judul &amp; pesan
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={dailyReminderEnabled}
                    aria-labelledby="label-daily-reminder"
                    onClick={() => {
                      setDailyReminderEnabled((v) => !v);
                      setNotifStatus(null);
                    }}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                      dailyReminderEnabled
                        ? 'bg-[#C2410C]'
                        : 'bg-stone-300 dark:bg-stone-700'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform ${
                        dailyReminderEnabled ? 'translate-x-5.5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div
                  className={`space-y-2.5 border-t border-stone-200/70 pt-2.5 dark:border-stone-800 ${
                    dailyReminderEnabled ? '' : 'opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <label
                      htmlFor="setting-reminder-time"
                      className="text-xs font-medium text-stone-600 dark:text-stone-300"
                    >
                      Jam Pengingat
                    </label>
                    <input
                      id="setting-reminder-time"
                      type="time"
                      value={dailyReminderTime}
                      onChange={(e) => {
                        setDailyReminderTime(e.target.value);
                        setNotifStatus(null);
                      }}
                      className="tabular-nums rounded-lg border border-stone-200/70 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-100 dark:focus:border-[#FB923C]"
                    />
                  </div>

                  <div>
                    <span className="block text-[11px] font-medium text-stone-500 dark:text-stone-400">
                      Hari Aktif
                    </span>
                    <div
                      role="group"
                      aria-label="Hari aktif pengingat harian"
                      className="mt-1.5 grid grid-cols-7 gap-1"
                    >
                      {WEEKDAY_OPTIONS.map((day) => {
                        const active = dailyReminderDays.includes(day.value);
                        return (
                          <button
                            key={day.value}
                            type="button"
                            aria-pressed={active}
                            aria-label={day.full}
                            onClick={() => handleToggleReminderDay(day.value)}
                            className={`rounded-lg border py-1.5 text-[11px] font-semibold transition active:scale-[0.97] ${
                              active
                                ? 'border-[#C2410C] bg-[#C2410C] text-white'
                                : 'border-stone-200/70 bg-white text-stone-500 hover:border-stone-300 dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-400'
                            }`}
                          >
                            {day.short}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div>
                      <label
                        htmlFor="setting-daily-title"
                        className="block text-[11px] font-medium text-stone-500 dark:text-stone-400"
                      >
                        Judul Pengingat
                      </label>
                      <input
                        id="setting-daily-title"
                        type="text"
                        maxLength={60}
                        value={dailyReminderTitle}
                        onChange={(e) => {
                          setDailyReminderTitle(e.target.value);
                          setNotifStatus(null);
                        }}
                        placeholder={DEFAULT_NOTIFICATION_SETTINGS.dailyReminderTitle}
                        className="mt-1 w-full rounded-lg border border-stone-200/70 bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-100 dark:focus:border-[#FB923C]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="setting-daily-body"
                        className="block text-[11px] font-medium text-stone-500 dark:text-stone-400"
                      >
                        Pesan Pengingat
                      </label>
                      <input
                        id="setting-daily-body"
                        type="text"
                        maxLength={140}
                        value={dailyReminderBody}
                        onChange={(e) => {
                          setDailyReminderBody(e.target.value);
                          setNotifStatus(null);
                        }}
                        placeholder={DEFAULT_NOTIFICATION_SETTINGS.dailyReminderBody}
                        className="mt-1 w-full rounded-lg border border-stone-200/70 bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-100 dark:focus:border-[#FB923C]"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Pengingat Backup Mingguan */}
              <div className="space-y-2.5 rounded-xl border border-stone-200/70 bg-stone-50/80 p-3 dark:border-stone-800 dark:bg-[#161311]">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span
                      id="label-weekly-backup"
                      className="block text-xs font-semibold text-[#1C1917] dark:text-stone-100"
                    >
                      Pengingat Backup Mingguan
                    </span>
                    <span className="block text-[11px] text-stone-500 dark:text-stone-400">
                      Jadwal rutin export backup JSON
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={weeklyBackupEnabled}
                    aria-labelledby="label-weekly-backup"
                    onClick={() => {
                      setWeeklyBackupEnabled((v) => !v);
                      setNotifStatus(null);
                    }}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                      weeklyBackupEnabled
                        ? 'bg-[#C2410C]'
                        : 'bg-stone-300 dark:bg-stone-700'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform ${
                        weeklyBackupEnabled ? 'translate-x-5.5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div
                  className={`space-y-2.5 border-t border-stone-200/70 pt-2.5 dark:border-stone-800 ${
                    weeklyBackupEnabled ? '' : 'opacity-60'
                  }`}
                >
                  <div className="grid grid-cols-2 gap-2">
                    <div className="min-w-0">
                      <label
                        htmlFor="setting-weekly-day"
                        className="block text-[11px] font-medium text-stone-500 dark:text-stone-400"
                      >
                        Hari Backup
                      </label>
                      <select
                        id="setting-weekly-day"
                        value={weeklyBackupDay}
                        onChange={(e) => {
                          setWeeklyBackupDay(Number(e.target.value));
                          setNotifStatus(null);
                        }}
                        className="mt-1 w-full rounded-lg border border-stone-200/70 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-100 dark:focus:border-[#FB923C]"
                      >
                        {WEEKDAY_OPTIONS.map((day) => (
                          <option key={day.value} value={day.value}>
                            {day.full}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="min-w-0">
                      <label
                        htmlFor="setting-weekly-time"
                        className="block text-[11px] font-medium text-stone-500 dark:text-stone-400"
                      >
                        Jam Backup
                      </label>
                      <input
                        id="setting-weekly-time"
                        type="time"
                        value={weeklyBackupTime}
                        onChange={(e) => {
                          setWeeklyBackupTime(e.target.value);
                          setNotifStatus(null);
                        }}
                        className="tabular-nums mt-1 w-full rounded-lg border border-stone-200/70 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-100 dark:focus:border-[#FB923C]"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div>
                      <label
                        htmlFor="setting-weekly-title"
                        className="block text-[11px] font-medium text-stone-500 dark:text-stone-400"
                      >
                        Judul Backup
                      </label>
                      <input
                        id="setting-weekly-title"
                        type="text"
                        maxLength={60}
                        value={weeklyBackupTitle}
                        onChange={(e) => {
                          setWeeklyBackupTitle(e.target.value);
                          setNotifStatus(null);
                        }}
                        placeholder={DEFAULT_NOTIFICATION_SETTINGS.weeklyBackupTitle}
                        className="mt-1 w-full rounded-lg border border-stone-200/70 bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-100 dark:focus:border-[#FB923C]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="setting-weekly-body"
                        className="block text-[11px] font-medium text-stone-500 dark:text-stone-400"
                      >
                        Pesan Backup
                      </label>
                      <input
                        id="setting-weekly-body"
                        type="text"
                        maxLength={140}
                        value={weeklyBackupBody}
                        onChange={(e) => {
                          setWeeklyBackupBody(e.target.value);
                          setNotifStatus(null);
                        }}
                        placeholder={DEFAULT_NOTIFICATION_SETTINGS.weeklyBackupBody}
                        className="mt-1 w-full rounded-lg border border-stone-200/70 bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1917] focus:border-[#F97316] focus:outline-none dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-100 dark:focus:border-[#FB923C]"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Mode Suara & Tes Notifikasi */}
              <div className="space-y-2.5 rounded-xl border border-stone-200/70 bg-stone-50/80 p-3 dark:border-stone-800 dark:bg-[#161311]">
                <span className="block text-xs font-semibold text-[#1C1917] dark:text-stone-100">
                  Mode Suara
                </span>
                <div className="grid grid-cols-2 items-stretch gap-2">
                  {(
                    [
                      { value: 'default', label: 'Suara Bawaan HP' },
                      { value: 'silent', label: 'Hening / Tanpa Suara' },
                    ] as const
                  ).map((opt) => {
                    const active = soundMode === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setSoundMode(opt.value);
                          setNotifStatus(null);
                        }}
                        className={`rounded-xl border px-2.5 py-2 text-xs font-semibold transition active:scale-[0.98] ${
                          active
                            ? 'border-[#C2410C] bg-[#C2410C] text-white'
                            : 'border-stone-200/70 bg-white text-[#1C1917] hover:border-stone-300 dark:border-stone-700 dark:bg-[#1F1B18] dark:text-stone-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] leading-relaxed text-stone-500 dark:text-stone-400">
                  Nada dering kustom (MP3/nada lain) bisa diubah lewat Pengaturan HP → Aplikasi →
                  Wahyu Finansial → Notifikasi.
                </p>

                <button
                  type="button"
                  disabled={isTestingNotif}
                  onClick={() => void handleTestNotification()}
                  className="w-full rounded-xl border border-stone-200/70 bg-white px-3 py-2 text-xs font-semibold text-[#C2410C] transition hover:border-[#F97316]/50 active:scale-[0.98] disabled:opacity-60 dark:border-stone-700 dark:bg-[#1F1B18] dark:text-[#FB923C]"
                >
                  {isTestingNotif ? 'Menyiapkan tes...' : 'Tes Notifikasi (5 detik)'}
                </button>
              </div>
            </div>

            {notifStatus && (
              <p
                role="status"
                className={`mt-2.5 rounded-xl px-3 py-2 text-xs font-medium ${
                  notifStatus.kind === 'success'
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : notifStatus.kind === 'warning'
                      ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                      : 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
                }`}
              >
                {notifStatus.message}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="w-full rounded-xl bg-[#C2410C] py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#9A3412] active:scale-[0.98] disabled:opacity-60"
          >
            {isSaving ? 'Menyimpan...' : 'Simpan Pengaturan'}
          </button>
        </form>

        {/* Kapasitas Penyimpanan Lokal */}
        <div className="mt-5 rounded-xl border border-stone-200/70 bg-stone-50/80 p-3 dark:border-stone-800 dark:bg-[#161311]">
          <div className="flex items-center justify-between text-xs">
            <span className="text-stone-500 dark:text-stone-400">
              Penyimpanan Lokal
            </span>
            <span
              className={`tabular-nums font-semibold ${
                storageUsage.isNearLimit
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-[#1C1917] dark:text-stone-200'
              }`}
            >
              {usedKb} / {limitKb} KB ({storageUsage.percent}%)
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-stone-200/70 dark:bg-stone-800">
            <div
              className={`h-full rounded-full transition-[width] duration-500 ease-out ${
                storageUsage.isNearLimit ? 'bg-red-500' : 'bg-[#F97316]'
              }`}
              style={{ width: `${Math.max(2, storageUsage.percent)}%` }}
            />
          </div>
          {storageUsage.isNearLimit && (
            <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
              Hampir penuh — export JSON atau hapus beberapa foto target.
            </p>
          )}
        </div>

        {/* Backup JSON & Export CSV */}
        <div className="mt-5 border-t border-stone-200/70 pt-4 dark:border-stone-800">
          <h3 className="text-sm font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
            Backup &amp; Export
          </h3>

          <div className="mt-3 grid grid-cols-2 items-stretch gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              className="rounded-xl border border-stone-200/70 bg-stone-50/80 px-3 py-2.5 text-xs font-semibold text-emerald-700 transition hover:border-emerald-300 active:scale-[0.98] dark:border-stone-800 dark:bg-[#161311] dark:text-emerald-400"
            >
              Export JSON
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-xl border border-stone-200/70 bg-stone-50/80 px-3 py-2.5 text-xs font-semibold text-[#C2410C] transition hover:border-[#F97316]/50 active:scale-[0.98] dark:border-stone-800 dark:bg-[#161311] dark:text-[#FB923C]"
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
              className="mt-3 rounded-xl border border-amber-300/80 bg-amber-50/80 p-3 dark:border-amber-800 dark:bg-amber-950/40"
            >
              <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                File valid: {pendingRestore.filename}
              </p>
              <p className="tabular-nums mt-1 text-xs text-amber-800 dark:text-amber-300">
                {pendingRestore.data.transactions.length} transaksi ·{' '}
                {pendingRestore.data.targets.length} target ·{' '}
                {pendingRestore.data.wallets.length} dompet. Timpa data saat ini?
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleApplyPendingRestore}
                  className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-800 active:scale-[0.98]"
                >
                  Ya, Pulihkan
                </button>
                <button
                  type="button"
                  onClick={() => setPendingRestore(null)}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-amber-900 transition hover:bg-amber-100 active:scale-[0.98] dark:text-amber-200 dark:hover:bg-amber-900/40"
                >
                  Batal
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleExportTransactionsCsv}
            className="mt-2 w-full rounded-xl border border-stone-200/70 bg-stone-50/80 px-3 py-2 text-xs font-semibold text-[#1C1917] transition hover:border-stone-300 active:scale-[0.98] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-200"
          >
            Export CSV Transaksi ({data.transactions.length})
          </button>

          <div className="mt-2 grid grid-cols-2 items-stretch gap-2">
            <button
              type="button"
              onClick={handleExportDailyCsv}
              className="rounded-xl border border-stone-200/70 bg-white px-3 py-2 text-xs font-medium text-stone-600 transition hover:border-stone-300 active:scale-[0.98] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-300"
            >
              CSV Jurnal
            </button>

            <button
              type="button"
              onClick={handleExportUnexpectedCsv}
              className="rounded-xl border border-stone-200/70 bg-white px-3 py-2 text-xs font-medium text-stone-600 transition hover:border-stone-300 active:scale-[0.98] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-300"
            >
              CSV Mendadak
            </button>
          </div>

          {backupStatus && (
            <p
              role="status"
              className={`mt-3 rounded-xl px-3 py-2 text-xs font-medium ${
                backupStatus.kind === 'success'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
              }`}
            >
              {backupStatus.message}
            </p>
          )}
        </div>
    </ModalSheet>
  );
}

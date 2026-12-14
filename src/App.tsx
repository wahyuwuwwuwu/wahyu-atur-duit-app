import { useEffect, useMemo, useRef, useState } from 'react';
import { DashboardTab } from './components/DashboardTab';
import {
  HomeIcon,
  JournalIcon,
  SettingsIcon,
  TargetIcon,
  WalletIcon,
} from './components/Icons';
import { JournalTab } from './components/JournalTab';
import { SettingsModal } from './components/SettingsModal';
import { TargetTab } from './components/TargetTab';
import { WalletTab } from './components/WalletTab';
import type {
  AppData,
  AppSettings,
  DailyLog,
  UnexpectedExpense,
} from './types';
import { calculateFinanceSummary } from './utils/finance';
import { getTodayIsoDate } from './utils/journal';
import {
  formatLocalIsoTimestamp,
  loadAppDataWithStatus,
  saveAppData,
} from './utils/storage';
import {
  deleteTarget,
  moveTargetOrder,
  toggleTargetExecuted,
  upsertTarget,
  type TargetInput,
} from './utils/targets';

type TabId = 'beranda' | 'jurnal' | 'target' | 'dompet';

const TABS: readonly { id: TabId; label: string }[] = [
  { id: 'beranda', label: 'Beranda' },
  { id: 'jurnal', label: 'Jurnal' },
  { id: 'target', label: 'Target' },
  { id: 'dompet', label: 'Dompet' },
];

function TabIcon({ id }: { id: TabId }) {
  switch (id) {
    case 'beranda':
      return <HomeIcon />;
    case 'jurnal':
      return <JournalIcon />;
    case 'target':
      return <TargetIcon />;
    case 'dompet':
      return <WalletIcon />;
  }
}

export default function App() {
  const initialLoad = useMemo(() => loadAppDataWithStatus(), []);
  const [data, setData] = useState<AppData>(initialLoad.data);
  const dataRef = useRef<AppData>(initialLoad.data);
  const [dataRevision, setDataRevision] = useState(0);
  const [activeTab, setActiveTab] = useState<TabId>('beranda');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [today, setToday] = useState(() => getTodayIsoDate());
  const [storageWarning, setStorageWarning] = useState<string | null>(
    initialLoad.recoveredFromCorruption
      ? 'Data lama di browser rusak dan dicadangkan otomatis sebelum reset ke data awal. Pulihkan dari backup JSON jika ada.'
      : null,
  );

  const financeSummary = useMemo(() => calculateFinanceSummary(data), [data]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', data.settings.theme === 'dark');
  }, [data.settings.theme]);

  useEffect(() => {
    function syncToday() {
      const current = getTodayIsoDate();
      setToday((prev) => (prev === current ? prev : current));
    }
    window.addEventListener('focus', syncToday);
    document.addEventListener('visibilitychange', syncToday);
    return () => {
      window.removeEventListener('focus', syncToday);
      document.removeEventListener('visibilitychange', syncToday);
    };
  }, []);

  function commitData(next: AppData): { ok: true } | { ok: false; error: string } {
    try {
      saveAppData(next);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan ke penyimpanan lokal browser.';
      setStorageWarning(`Gagal menyimpan data: ${message}`);
      return { ok: false, error: message };
    }
    dataRef.current = next;
    setData(next);
    setStorageWarning(null);
    return { ok: true };
  }

  function updateData(updater: (prev: AppData) => AppData) {
    commitData(updater(dataRef.current));
  }

  function handleSaveSettings(nextSettings: AppSettings) {
    updateData((prev) => ({ ...prev, settings: nextSettings }));
  }

  function handleConfirmImport(nextData: AppData) {
    const result = commitData(nextData);
    if (result.ok) {
      setDataRevision((r) => r + 1);
    }
    return result;
  }

  function handleSaveDay(log: DailyLog, expensesForDate: UnexpectedExpense[]) {
    updateData((prev) => {
      const remainingLogs = prev.dailyLogs.filter(
        (item) => item.date !== log.date && item.id !== log.id,
      );
      const remainingExpenses = prev.unexpectedExpenses.filter(
        (item) => item.date !== log.date,
      );
      return {
        ...prev,
        dailyLogs: [...remainingLogs, log],
        unexpectedExpenses: [...remainingExpenses, ...expensesForDate],
      };
    });
  }

  function handleDeleteDay(date: string) {
    updateData((prev) => ({
      ...prev,
      dailyLogs: prev.dailyLogs.filter((item) => item.date !== date),
      unexpectedExpenses: prev.unexpectedExpenses.filter((item) => item.date !== date),
    }));
  }

  function handleUpsertTarget(input: TargetInput) {
    updateData((prev) => ({
      ...prev,
      targets: upsertTarget(prev.targets, input),
    }));
  }

  function handleToggleTargetExecuted(targetId: string) {
    const nowIso = formatLocalIsoTimestamp();
    updateData((prev) => ({
      ...prev,
      targets: toggleTargetExecuted(prev.targets, targetId, nowIso),
    }));
  }

  function handleMoveTargetOrder(targetId: string, direction: 'up' | 'down') {
    updateData((prev) => ({
      ...prev,
      targets: moveTargetOrder(prev.targets, targetId, direction),
    }));
  }

  function handleDeleteTarget(targetId: string) {
    updateData((prev) => ({
      ...prev,
      targets: deleteTarget(prev.targets, targetId),
    }));
  }

  function handleUpdateWallet(
    walletId: string,
    patch: { balance?: number; note?: string },
  ) {
    const updatedAt = formatLocalIsoTimestamp();
    updateData((prev) => ({
      ...prev,
      wallets: prev.wallets.map((wallet) =>
        wallet.id === walletId
          ? {
              ...wallet,
              balance: patch.balance !== undefined ? patch.balance : wallet.balance,
              note: patch.note !== undefined ? patch.note : wallet.note,
              updatedAt,
            }
          : wallet,
      ),
    }));
  }

  const activeTabLabel = TABS.find((t) => t.id === activeTab)?.label ?? 'Beranda';

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-[480px] flex-col bg-slate-50 shadow-sm dark:bg-slate-900">
        {/* Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
          <div>
            <h1 className="text-base font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
              Wahyu Atur Duit
            </h1>
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
              {activeTabLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Pengaturan"
            className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <SettingsIcon />
          </button>
        </header>

        {storageWarning && (
          <div
            role="alert"
            className="mx-4 mt-3 flex items-start justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <span>{storageWarning}</span>
            <button
              type="button"
              onClick={() => setStorageWarning(null)}
              className="shrink-0 font-bold underline"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Main Content */}
        <main className="flex-1 px-4 pt-4 pb-24">
          {activeTab === 'beranda' && (
            <DashboardTab
              data={data}
              summary={financeSummary}
              today={today}
              onNavigate={(tab) => setActiveTab(tab)}
            />
          )}
          {activeTab === 'jurnal' && (
            <JournalTab
              key={dataRevision}
              dailyTarget={data.settings.dailyTarget}
              today={today}
              dailyLogs={data.dailyLogs}
              unexpectedExpenses={data.unexpectedExpenses}
              onSaveDay={handleSaveDay}
              onDeleteDay={handleDeleteDay}
            />
          )}
          {activeTab === 'target' && (
            <TargetTab
              targets={data.targets}
              summary={financeSummary}
              onUpsertTarget={handleUpsertTarget}
              onToggleExecuted={handleToggleTargetExecuted}
              onMoveOrder={handleMoveTargetOrder}
              onDeleteTarget={handleDeleteTarget}
            />
          )}
          {activeTab === 'dompet' && (
            <WalletTab
              wallets={data.wallets}
              availableBalance={financeSummary.availableBalance}
              onUpdateWallet={handleUpdateWallet}
            />
          )}
        </main>

        {/* Bottom Navigation Bar */}
        <nav
          aria-label="Navigasi utama"
          className="fixed bottom-0 left-1/2 z-30 w-full max-w-[480px] -translate-x-1/2 border-t border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95"
        >
          <ul className="grid grid-cols-4">
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <li key={tab.id}>
                  <button
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex w-full flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold transition ${
                      active
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    <TabIcon id={tab.id} />
                    <span>{tab.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {settingsOpen && (
          <SettingsModal
            data={data}
            onSaveSettings={handleSaveSettings}
            onConfirmImport={handleConfirmImport}
            onClose={() => setSettingsOpen(false)}
          />
        )}
      </div>
    </div>
  );
}

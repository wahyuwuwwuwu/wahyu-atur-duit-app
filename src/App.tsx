import { useEffect, useState } from 'react';
import {
  HomeIcon,
  JournalIcon,
  SettingsIcon,
  TargetIcon,
  WalletIcon,
} from './components/Icons';
import { JournalTab } from './components/JournalTab';
import { SettingsModal } from './components/SettingsModal';
import type { AppData, AppSettings, DailyLog, UnexpectedExpense } from './types';
import { loadAppData, saveAppData } from './utils/storage';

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

function PlaceholderTab({
  title,
  description,
  onGoToJournal,
}: {
  title: string;
  description: string;
  onGoToJournal: () => void;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs dark:border-slate-700 dark:bg-slate-800">
      <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{title}</h2>
      <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">{description}</p>
      <button
        type="button"
        onClick={onGoToJournal}
        className="mt-4 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
      >
        Buka Jurnal Harian
      </button>
    </div>
  );
}

export default function App() {
  const [data, setData] = useState<AppData>(() => loadAppData());
  const [activeTab, setActiveTab] = useState<TabId>('jurnal');
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', data.settings.theme === 'dark');
  }, [data.settings.theme]);

  function updateData(updater: (prev: AppData) => AppData) {
    setData((prev) => {
      const next = updater(prev);
      saveAppData(next);
      return next;
    });
  }

  function handleSaveSettings(nextSettings: AppSettings) {
    updateData((prev) => ({ ...prev, settings: nextSettings }));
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

  const activeTabLabel = TABS.find((t) => t.id === activeTab)?.label ?? 'Jurnal';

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

        {/* Main Content */}
        <main className="flex-1 px-4 pt-4 pb-24">
          {activeTab === 'jurnal' && (
            <JournalTab
              dailyTarget={data.settings.dailyTarget}
              dailyLogs={data.dailyLogs}
              unexpectedExpenses={data.unexpectedExpenses}
              onSaveDay={handleSaveDay}
              onDeleteDay={handleDeleteDay}
            />
          )}
          {activeTab === 'beranda' && (
            <PlaceholderTab
              title="Beranda (Dashboard)"
              description="Ringkasan Saldo Tersedia, grafik tren harian, dan target terdekat akan dibangun di tahap berikutnya."
              onGoToJournal={() => setActiveTab('jurnal')}
            />
          )}
          {activeTab === 'target' && (
            <PlaceholderTab
              title="Target Finansial (Waterfall)"
              description="Alokasi otomatis untuk 16 target finansial akan dibangun di tahap berikutnya."
              onGoToJournal={() => setActiveTab('jurnal')}
            />
          )}
          {activeTab === 'dompet' && (
            <PlaceholderTab
              title="Dompet & Net Worth"
              description="Pencatatan saldo riil dompet dan cek kecocokan saldo akan dibangun di tahap berikutnya."
              onGoToJournal={() => setActiveTab('jurnal')}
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
            settings={data.settings}
            onSave={handleSaveSettings}
            onClose={() => setSettingsOpen(false)}
          />
        )}
      </div>
    </div>
  );
}

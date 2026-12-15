import { useEffect, useMemo, useRef, useState } from 'react';
import { AnalyticsTab } from './components/AnalyticsTab';
import { DashboardTab } from './components/DashboardTab';
import {
  AnalyticsIcon,
  HomeIcon,
  JournalIcon,
  SettingsIcon,
  TargetIcon,
  WalletIcon,
} from './components/Icons';
import { SettingsModal } from './components/SettingsModal';
import { TargetTab } from './components/TargetTab';
import { TransactionsTab } from './components/TransactionsTab';
import { WalletTab } from './components/WalletTab';
import type {
  AppData,
  AppSettings,
  TargetLayout,
  Transaction,
  ValidationResult,
} from './types';
import {
  addTransactionWithWalletSync,
  adjustWalletBalance,
  calculateFinanceSummary,
  deleteTransactionWithWalletSync,
  updateTransactionWithWalletSync,
} from './utils/finance';
import { getTodayIsoDate } from './utils/journal';
import { parseTabFromHash, tabToHash, type TabId } from './utils/navigation';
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
import {
  upsertCategory,
  type CategoryInput,
  type TransactionFilter,
} from './utils/transactions';
import {
  addWallet,
  deleteWallet,
  updateWallet,
  type AddWalletInput,
  type DeleteWalletResult,
  type UpdateWalletPatch,
} from './utils/wallets';

const TABS: readonly { id: TabId; label: string }[] = [
  { id: 'beranda', label: 'Beranda' },
  { id: 'transaksi', label: 'Transaksi' },
  { id: 'target', label: 'Target' },
  { id: 'dompet', label: 'Dompet' },
  { id: 'analisa', label: 'Analisa' },
];

function TabIcon({ id }: { id: TabId }) {
  switch (id) {
    case 'beranda':
      return <HomeIcon />;
    case 'transaksi':
      return <JournalIcon />;
    case 'target':
      return <TargetIcon />;
    case 'dompet':
      return <WalletIcon />;
    case 'analisa':
      return <AnalyticsIcon />;
  }
}

export default function App() {
  const initialLoad = useMemo(() => loadAppDataWithStatus(), []);
  const [data, setData] = useState<AppData>(initialLoad.data);
  const dataRef = useRef<AppData>(initialLoad.data);
  const [dataRevision, setDataRevision] = useState(0);
  const [activeTab, setActiveTab] = useState<TabId>(() =>
    typeof window !== 'undefined' ? parseTabFromHash(window.location.hash) : 'beranda',
  );
  const [txPresetFilter, setTxPresetFilter] = useState<Partial<TransactionFilter> | null>(
    null,
  );
  const [txFilterNonce, setTxFilterNonce] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [today, setToday] = useState(() => getTodayIsoDate());
  const [storageWarning, setStorageWarning] = useState<string | null>(
    initialLoad.recoveredFromCorruption
      ? 'Data lama di browser rusak dan dicadangkan otomatis sebelum reset ke data awal. Pulihkan dari backup JSON jika ada.'
      : null,
  );

  const financeSummary = useMemo(() => calculateFinanceSummary(data), [data]);

  useEffect(() => {
    const isDark = data.settings.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#141210' : '#F97316');
    }
  }, [data.settings.theme]);

  useEffect(() => {
    // Normalize legacy #jurnal bookmark in the address bar without adding history entry
    if (window.location.hash.replace(/^#\/?/, '').trim().toLowerCase() === 'jurnal') {
      window.history.replaceState(null, '', tabToHash('transaksi'));
    }

    function handleHashChange() {
      const next = parseTabFromHash(window.location.hash);
      setActiveTab(next);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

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

  function navigateTab(nextTab: TabId) {
    if (nextTab !== 'transaksi') {
      setTxPresetFilter(null);
    }
    if (activeTab === nextTab) {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      return;
    }
    const nextHash = tabToHash(nextTab);
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    } else {
      setActiveTab(nextTab);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }

  function handleOpenHistoryForRange(dateFrom: string, dateTo: string) {
    setTxPresetFilter({ dateFrom, dateTo });
    setTxFilterNonce((n) => n + 1);
    navigateTab('transaksi');
  }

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

  function handleAddTransaction(tx: Transaction) {
    const updatedAt = formatLocalIsoTimestamp();
    updateData((prev) => ({
      ...prev,
      ...addTransactionWithWalletSync(
        { transactions: prev.transactions, wallets: prev.wallets },
        tx,
        updatedAt,
      ),
    }));
  }

  function handleUpdateTransaction(oldTxId: string, nextTx: Transaction) {
    const updatedAt = formatLocalIsoTimestamp();
    updateData((prev) => ({
      ...prev,
      ...updateTransactionWithWalletSync(
        { transactions: prev.transactions, wallets: prev.wallets },
        oldTxId,
        nextTx,
        updatedAt,
      ),
    }));
  }

  function handleDeleteTransaction(txId: string) {
    const updatedAt = formatLocalIsoTimestamp();
    updateData((prev) => ({
      ...prev,
      ...deleteTransactionWithWalletSync(
        { transactions: prev.transactions, wallets: prev.wallets },
        txId,
        updatedAt,
      ),
    }));
  }

  function handleUpsertCategory(input: CategoryInput) {
    updateData((prev) => ({
      ...prev,
      categories: upsertCategory(prev.categories, input),
    }));
  }

  function handleChangeTargetLayout(targetLayout: TargetLayout) {
    updateData((prev) => ({
      ...prev,
      settings: { ...prev.settings, targetLayout },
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

  function handleAddWallet(input: AddWalletInput): ValidationResult<unknown> {
    const updatedAt = formatLocalIsoTimestamp();
    const res = addWallet(dataRef.current.wallets, input, updatedAt);
    if (!res.ok) return res;
    const committed = commitData({ ...dataRef.current, wallets: res.data.wallets });
    return committed.ok ? { ok: true, data: res.data.created } : committed;
  }

  function handleUpdateWallet(
    walletId: string,
    patch: UpdateWalletPatch,
  ): ValidationResult<unknown> {
    const updatedAt = formatLocalIsoTimestamp();
    const res = updateWallet(dataRef.current.wallets, walletId, patch, updatedAt);
    if (!res.ok) return res;
    const committed = commitData({ ...dataRef.current, wallets: res.data });
    return committed.ok ? { ok: true, data: res.data } : committed;
  }

  function handleDeleteWallet(
    walletId: string,
    reassignToWalletId?: string,
  ): ValidationResult<DeleteWalletResult> {
    const res = deleteWallet(
      { wallets: dataRef.current.wallets, transactions: dataRef.current.transactions },
      walletId,
      { reassignToWalletId },
    );
    if (!res.ok) return res;
    const committed = commitData({
      ...dataRef.current,
      wallets: res.data.wallets,
      transactions: res.data.transactions,
    });
    return committed.ok ? res : committed;
  }

  function handleAdjustWallet(
    walletId: string,
    actualBalance: number,
    note?: string,
  ): number {
    const updatedAt = formatLocalIsoTimestamp();
    const { wallets: nextWallets, diff } = adjustWalletBalance(
      dataRef.current.wallets,
      walletId,
      actualBalance,
      updatedAt,
      note,
    );
    commitData({ ...dataRef.current, wallets: nextWallets });
    return diff;
  }

  const activeTabLabel = TABS.find((t) => t.id === activeTab)?.label ?? 'Beranda';

  return (
    <div className="min-h-screen bg-[#F5EFE9] text-[#1C1917] dark:bg-[#0D0B0A] dark:text-stone-100">
      <div className="mx-auto flex min-h-screen max-w-[480px] flex-col bg-[#FFFBF7] shadow-sm dark:bg-[#141210]">
        {/* Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#F3E8DE] bg-white/95 px-4 py-3 backdrop-blur dark:border-[#2C2520] dark:bg-[#1F1B18]/95">
          <div className="flex items-center gap-2.5">
            <img
              src="/favicon.svg"
              alt=""
              aria-hidden="true"
              className="h-9 w-9 shrink-0 rounded-xl shadow-xs"
            />
            <div>
              <h1 className="text-base font-extrabold tracking-tight text-[#1C1917] dark:text-stone-100">
                Wahyu Finansial
              </h1>
              <p className="text-xs font-semibold text-[#C2410C] dark:text-[#FB923C]">
                {activeTabLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Pengaturan"
            className="rounded-xl border border-[#F3E8DE] bg-[#FFF7ED] p-2 text-[#78716C] transition hover:bg-[#FFEDD5] hover:text-[#1C1917] active:scale-[0.98] dark:border-[#332B26] dark:bg-[#29231F] dark:text-stone-300 dark:hover:bg-[#352D27]"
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
              className="shrink-0 font-bold underline active:scale-[0.98]"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Main Content with smooth tab enter transition */}
        <main className="flex-1 px-4 pt-4 pb-24">
          <div key={activeTab} className="animate-tab-enter">
            {activeTab === 'beranda' && (
              <DashboardTab
                data={data}
                summary={financeSummary}
                today={today}
                onNavigate={navigateTab}
                onOpenSettings={() => setSettingsOpen(true)}
              />
            )}
            {activeTab === 'transaksi' && (
              <TransactionsTab
                key={`${dataRevision}-${txFilterNonce}`}
                today={today}
                transactions={data.transactions}
                categories={data.categories}
                wallets={data.wallets}
                initialFilter={txPresetFilter}
                onAddTransaction={handleAddTransaction}
                onUpdateTransaction={handleUpdateTransaction}
                onDeleteTransaction={handleDeleteTransaction}
                onUpsertCategory={handleUpsertCategory}
              />
            )}
            {activeTab === 'target' && (
              <TargetTab
                targets={data.targets}
                summary={financeSummary}
                targetLayout={data.settings.targetLayout}
                onChangeTargetLayout={handleChangeTargetLayout}
                onUpsertTarget={handleUpsertTarget}
                onToggleExecuted={handleToggleTargetExecuted}
                onMoveOrder={handleMoveTargetOrder}
                onDeleteTarget={handleDeleteTarget}
              />
            )}
            {activeTab === 'dompet' && (
              <WalletTab
                wallets={data.wallets}
                transactions={data.transactions}
                availableBalance={financeSummary.availableBalance}
                onAddWallet={handleAddWallet}
                onUpdateWallet={handleUpdateWallet}
                onDeleteWallet={handleDeleteWallet}
                onAdjustWallet={handleAdjustWallet}
              />
            )}
            {activeTab === 'analisa' && (
              <AnalyticsTab
                today={today}
                transactions={data.transactions}
                categories={data.categories}
                onOpenHistoryForRange={handleOpenHistoryForRange}
              />
            )}
          </div>
        </main>

        {/* Bottom Navigation Bar (5 Tabs, proportional on 360px+ mobile with safe-area) */}
        <nav
          aria-label="Navigasi utama"
          className="fixed bottom-0 left-1/2 z-30 w-full max-w-[480px] -translate-x-1/2 border-t border-[#F3E8DE] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-[#2C2520] dark:bg-[#1F1B18]/95"
        >
          <ul className="grid grid-cols-5">
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <li key={tab.id} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => navigateTab(tab.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex w-full min-w-0 flex-col items-center gap-0.5 px-0.5 py-2 text-[10px] font-semibold transition active:scale-[0.98] ${
                      active
                        ? 'text-[#C2410C] dark:text-[#FB923C]'
                        : 'text-[#78716C] hover:text-[#1C1917] dark:text-stone-400 dark:hover:text-stone-200'
                    }`}
                  >
                    <TabIcon id={tab.id} />
                    <span className="max-w-full truncate">{tab.label}</span>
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

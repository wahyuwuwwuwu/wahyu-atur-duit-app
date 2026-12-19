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
import {
  WalletTab,
  type QuickTransferInput,
  type RealBalanceUpdateInput,
} from './components/WalletTab';
import type {
  AppData,
  AppSettings,
  TargetLayout,
  Transaction,
  ValidationResult,
} from './types';
import {
  addBatchTransactionsWithWalletSync,
  addTransactionWithWalletSync,
  adjustWalletBalance,
  applyGrossRecapToState,
  calculateFinanceSummary,
  deleteTransactionWithWalletSync,
  getVaultBalances,
  PRIMARY_VAULT_WALLET_ID,
  updateTransactionWithWalletSync,
  type GrossRecapCommitInput,
} from './utils/finance';
import { getTodayIsoDate } from './utils/journal';
import {
  exitNativeApp,
  registerAndroidBackButton,
  resolveAndroidBackAction,
} from './utils/native';
import { parseTabFromHash, tabToHash, type TabId } from './utils/navigation';
import {
  syncLocalNotifications,
  type NotificationSyncResult,
} from './utils/notifications';
import {
  formatLocalIsoTimestamp,
  loadAppDataWithStatus,
  saveAppData,
} from './utils/storage';
import {
  completeTargetWithVaultSync,
  deleteTarget,
  moveTargetOrder,
  toggleTargetOnHold,
  undoTargetWithVaultSync,
  upsertTarget,
  type TargetInput,
} from './utils/targets';
import {
  getCurrentTimeHHMM,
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
  const activeTabRef = useRef<TabId>(activeTab);
  const settingsOpenRef = useRef(settingsOpen);
  const tabHistoryRef = useRef<TabId[]>([]);
  activeTabRef.current = activeTab;
  settingsOpenRef.current = settingsOpen;
  const [today, setToday] = useState(() => getTodayIsoDate());
  const [storageWarning, setStorageWarning] = useState<string | null>(
    initialLoad.recoveredFromCorruption
      ? 'Data lama di browser rusak dan dicadangkan otomatis sebelum reset ke data awal. Pulihkan dari backup JSON jika ada.'
      : null,
  );

  const financeSummary = useMemo(() => calculateFinanceSummary(data), [data]);
  const vault = useMemo(() => getVaultBalances(data.wallets), [data.wallets]);
  const todayLoggedNet = useMemo(() => {
    let inc = 0;
    let exp = 0;
    for (const tx of data.transactions) {
      if (tx.date !== today || tx.type === 'transfer') continue;
      if (tx.type === 'expense' && tx.targetId) continue;
      if (tx.type === 'income') inc += tx.amount;
      if (tx.type === 'expense') exp += tx.amount;
    }
    return inc - exp;
  }, [data.transactions, today]);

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
    return registerAndroidBackButton(() => {
      const hasOpenModal =
        settingsOpenRef.current || Boolean(document.querySelector('[role="dialog"]'));
      const decision = resolveAndroidBackAction({
        hasOpenModal,
        activeTab: activeTabRef.current,
        tabHistory: tabHistoryRef.current,
      });

      if (decision.action === 'close-modal') {
        if (settingsOpenRef.current) {
          setSettingsOpen(false);
        } else {
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        }
        return;
      }

      if (decision.action === 'navigate-tab') {
        tabHistoryRef.current = decision.nextHistory;
        if (decision.tab !== 'transaksi') {
          setTxPresetFilter(null);
        }
        window.history.replaceState(null, '', tabToHash(decision.tab));
        setActiveTab(decision.tab);
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        return;
      }

      void exitNativeApp();
    });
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
    tabHistoryRef.current = [...tabHistoryRef.current.slice(-19), activeTab];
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

  async function handleSaveSettings(
    nextSettings: AppSettings,
  ): Promise<NotificationSyncResult> {
    const committed = commitData({ ...dataRef.current, settings: nextSettings });
    if (!committed.ok) {
      return { status: 'error', scheduledCount: 0, error: committed.error };
    }
    return syncLocalNotifications(nextSettings.notifications);
  }

  function handleMarkExported(exportedAt: string) {
    updateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        lastExportedAt: exportedAt,
      },
    }));
  }

  async function handleConfirmImport(
    nextData: AppData,
  ): Promise<
    | { ok: true; notificationResult: NotificationSyncResult }
    | { ok: false; error: string }
  > {
    const result = commitData(nextData);
    if (!result.ok) {
      return result;
    }
    setDataRevision((r) => r + 1);
    const notificationResult = await syncLocalNotifications(nextData.settings.notifications);
    return { ok: true, notificationResult };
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

  function handleAddBatchTransactions(txs: Transaction[]) {
    if (txs.length === 0) return;
    const updatedAt = formatLocalIsoTimestamp();
    updateData((prev) => ({
      ...prev,
      ...addBatchTransactionsWithWalletSync(
        { transactions: prev.transactions, wallets: prev.wallets },
        txs,
        updatedAt,
      ),
    }));
  }

  function handleSaveGrossRecap(input: GrossRecapCommitInput) {
    const updatedAt = formatLocalIsoTimestamp();
    updateData((prev) => ({
      ...prev,
      ...applyGrossRecapToState(
        { transactions: prev.transactions, wallets: prev.wallets },
        input,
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

  function handleCompleteTarget(options: {
    targetId: string;
    executedDate: string;
    executedTime: string;
    actualAmount: number;
    deductFromVault: boolean;
  }) {
    const updatedAt = formatLocalIsoTimestamp();
    updateData((prev) => {
      const synced = completeTargetWithVaultSync(
        { targets: prev.targets, wallets: prev.wallets, transactions: prev.transactions },
        { ...options, updatedAt },
      );
      return {
        ...prev,
        targets: synced.targets,
        wallets: synced.wallets,
        transactions: synced.transactions,
      };
    });
  }

  function handleUndoTarget(options: { targetId: string; refundToVault: boolean }) {
    const updatedAt = formatLocalIsoTimestamp();
    updateData((prev) => {
      const synced = undoTargetWithVaultSync(
        { targets: prev.targets, wallets: prev.wallets, transactions: prev.transactions },
        { ...options, updatedAt },
      );
      return {
        ...prev,
        targets: synced.targets,
        wallets: synced.wallets,
        transactions: synced.transactions,
      };
    });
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

  function handleToggleTargetOnHold(targetId: string) {
    updateData((prev) => ({
      ...prev,
      targets: toggleTargetOnHold(prev.targets, targetId),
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
    transferBalance?: boolean,
  ): ValidationResult<DeleteWalletResult> {
    const updatedAt = formatLocalIsoTimestamp();
    const res = deleteWallet(
      { wallets: dataRef.current.wallets, transactions: dataRef.current.transactions },
      walletId,
      { reassignToWalletId, transferBalance, updatedAt },
    );
    if (!res.ok) return res;
    const committed = commitData({
      ...dataRef.current,
      wallets: res.data.wallets,
      transactions: res.data.transactions,
    });
    return committed.ok ? res : committed;
  }

  function handleReconcileRealBalance(
    input: RealBalanceUpdateInput,
  ): { diff: number; recordedTx: boolean } {
    const updatedAt = formatLocalIsoTimestamp();
    const prev = dataRef.current;
    const { wallets: adjustedWallets, diff } = adjustWalletBalance(
      prev.wallets,
      input.walletId,
      input.actualBalance,
      updatedAt,
      input.note,
    );

    if (diff === 0 || input.reason === 'adjust-only') {
      commitData({ ...prev, wallets: adjustedWallets });
      return { diff, recordedTx: false };
    }

    const txId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `tx-adj-${crypto.randomUUID()}`
        : `tx-adj-${Date.now()}`;
    const timeNow = getCurrentTimeHHMM();
    const absDiff = Math.abs(diff);
    let nextWallets = adjustedWallets;
    let nextTx: Transaction | null = null;

    if (diff > 0 && input.reason === 'record-income') {
      nextTx = {
        id: txId,
        type: 'income',
        amount: absDiff,
        date: today,
        time: timeNow,
        categoryId: input.categoryId || 'cat-shopee',
        walletId: input.walletId,
        note: input.reasonNote || 'Selisih update saldo riil',
        affectsWallet: false,
      };
    } else if (diff < 0 && input.reason === 'record-expense') {
      nextTx = {
        id: txId,
        type: 'expense',
        amount: absDiff,
        date: today,
        time: timeNow,
        categoryId: input.categoryId || 'cat-operational',
        walletId: input.walletId,
        note: input.reasonNote || 'Selisih update saldo riil',
        affectsWallet: false,
      };
    } else if (
      diff < 0 &&
      input.reason === 'transfer-to-jago' &&
      input.walletId !== PRIMARY_VAULT_WALLET_ID &&
      nextWallets.some((w) => w.id === PRIMARY_VAULT_WALLET_ID)
    ) {
      nextWallets = nextWallets.map((w) =>
        w.id === PRIMARY_VAULT_WALLET_ID
          ? { ...w, balance: w.balance + absDiff, updatedAt }
          : w,
      );
      nextTx = {
        id: txId,
        type: 'transfer',
        amount: absDiff,
        date: today,
        time: timeNow,
        categoryId: '',
        walletId: input.walletId,
        toWalletId: PRIMARY_VAULT_WALLET_ID,
        note: input.reasonNote || 'Setor ke Bank Jago (Update Riil)',
        affectsWallet: false,
      };
    } else if (
      diff > 0 &&
      input.reason === 'transfer-from-other' &&
      input.counterpartyWalletId &&
      input.counterpartyWalletId !== input.walletId &&
      nextWallets.some((w) => w.id === input.counterpartyWalletId)
    ) {
      if (input.syncCounterpartyBalance) {
        nextWallets = nextWallets.map((w) =>
          w.id === input.counterpartyWalletId
            ? { ...w, balance: Math.max(0, w.balance - absDiff), updatedAt }
            : w,
        );
      }
      nextTx = {
        id: txId,
        type: 'transfer',
        amount: absDiff,
        date: today,
        time: timeNow,
        categoryId: '',
        walletId: input.counterpartyWalletId,
        toWalletId: input.walletId,
        note: input.reasonNote || 'Pindah saldo (Update Riil)',
        affectsWallet: false,
      };
    }

    commitData({
      ...prev,
      wallets: nextWallets,
      transactions: nextTx ? [...prev.transactions, nextTx] : prev.transactions,
    });
    return { diff, recordedTx: Boolean(nextTx) };
  }

  function handleQuickTransfer(input: QuickTransferInput): ValidationResult<unknown> {
    if (input.amount <= 0 || !Number.isSafeInteger(input.amount)) {
      return { ok: false, error: 'Nominal pindah dana harus bilangan bulat > 0.' };
    }
    if (input.fromWalletId === input.toWalletId) {
      return { ok: false, error: 'Dompet asal dan tujuan harus berbeda.' };
    }
    const updatedAt = formatLocalIsoTimestamp();
    const tx: Transaction = {
      id:
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `tx-trf-${crypto.randomUUID()}`
          : `tx-trf-${Date.now()}`,
      type: 'transfer',
      amount: input.amount,
      date: today,
      time: getCurrentTimeHHMM(),
      categoryId: '',
      walletId: input.fromWalletId,
      toWalletId: input.toWalletId,
      note: input.note,
      affectsWallet: true,
    };
    const prev = dataRef.current;
    const synced = addTransactionWithWalletSync(
      { transactions: prev.transactions, wallets: prev.wallets },
      tx,
      updatedAt,
    );
    const committed = commitData({
      ...prev,
      transactions: synced.transactions,
      wallets: synced.wallets,
    });
    return committed.ok ? { ok: true, data: tx } : committed;
  }

  return (
    <div className="min-h-screen bg-[#F5EFE9] text-[#1C1917] dark:bg-[#0D0B0A] dark:text-stone-100">
      <div className="mx-auto flex min-h-screen max-w-[480px] flex-col bg-[#FFFBF7] shadow-sm dark:bg-[#141210]">
        {/* Slim Classic Header */}
        <header className="sticky top-0 z-30 flex h-13 items-center justify-between border-b border-stone-200/70 bg-white/95 px-4 backdrop-blur dark:border-stone-800 dark:bg-[#1F1B18]/95">
          <div className="flex items-center gap-2.5">
            <img
              src="/favicon.svg"
              alt=""
              aria-hidden="true"
              className="h-7 w-7 shrink-0 rounded-lg shadow-xs"
            />
            <span className="text-base font-semibold tracking-tight text-[#1C1917] dark:text-stone-100">
              Wahyu Finansial
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Pengaturan"
            className="rounded-lg border border-stone-200/70 bg-white p-1.5 text-stone-500 transition hover:border-stone-300 hover:text-[#1C1917] active:scale-[0.98] dark:border-stone-800 dark:bg-[#161311] dark:text-stone-400 dark:hover:text-stone-100"
          >
            <SettingsIcon className="h-4.5 w-4.5" />
          </button>
        </header>

        {storageWarning && (
          <div
            role="alert"
            className="mx-4 mt-3 flex items-start justify-between gap-2 rounded-xl border border-amber-300/80 bg-amber-50/90 px-3 py-2 text-xs font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <span>{storageWarning}</span>
            <button
              type="button"
              onClick={() => setStorageWarning(null)}
              className="shrink-0 font-semibold underline active:scale-[0.98]"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Main Content with smooth tab enter transition */}
        <main className="flex-1 px-4 pt-5 pb-24">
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
                settings={data.settings}
                transactions={data.transactions}
                categories={data.categories}
                wallets={data.wallets}
                initialFilter={txPresetFilter}
                onAddTransaction={handleAddTransaction}
                onAddBatchTransactions={handleAddBatchTransactions}
                onSaveGrossRecap={handleSaveGrossRecap}
                onUpdateTransaction={handleUpdateTransaction}
                onDeleteTransaction={handleDeleteTransaction}
                onUpsertCategory={handleUpsertCategory}
              />
            )}
            {activeTab === 'target' && (
              <TargetTab
                today={today}
                settings={data.settings}
                vaultBalance={vault.vaultBalance}
                outsideBalance={vault.outsideBalance}
                todayLoggedNet={todayLoggedNet}
                targets={data.targets}
                summary={financeSummary}
                targetLayout={data.settings.targetLayout}
                onChangeTargetLayout={handleChangeTargetLayout}
                onNavigateDompet={() => navigateTab('dompet')}
                onUpsertTarget={handleUpsertTarget}
                onCompleteTarget={handleCompleteTarget}
                onUndoTarget={handleUndoTarget}
                onToggleOnHold={handleToggleTargetOnHold}
                onMoveOrder={handleMoveTargetOrder}
                onDeleteTarget={handleDeleteTarget}
              />
            )}
            {activeTab === 'dompet' && (
              <WalletTab
                wallets={data.wallets}
                categories={data.categories}
                transactions={data.transactions}
                onAddWallet={handleAddWallet}
                onUpdateWallet={handleUpdateWallet}
                onDeleteWallet={handleDeleteWallet}
                onReconcileRealBalance={handleReconcileRealBalance}
                onQuickTransfer={handleQuickTransfer}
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

        {/* Bottom Navigation Bar (5 symmetrical single-line tabs on 360px+) */}
        <nav
          aria-label="Navigasi utama"
          className="fixed bottom-0 left-1/2 z-30 w-full max-w-[480px] -translate-x-1/2 border-t border-stone-200/70 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-stone-800 dark:bg-[#1F1B18]/95"
        >
          <ul className="grid grid-cols-5 items-stretch">
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <li key={tab.id} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => navigateTab(tab.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`relative flex w-full min-w-0 flex-col items-center justify-center gap-1 px-0.5 py-2.5 text-[10px] leading-none transition active:scale-[0.98] ${
                      active
                        ? 'font-semibold text-[#C2410C] dark:text-[#FB923C]'
                        : 'font-medium text-stone-500 hover:text-[#1C1917] dark:text-stone-400 dark:hover:text-stone-200'
                    }`}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute top-0 left-1/2 h-0.5 w-7 -translate-x-1/2 rounded-full bg-[#F97316] dark:bg-[#FB923C]"
                      />
                    )}
                    <TabIcon id={tab.id} />
                    <span className="max-w-full truncate whitespace-nowrap">{tab.label}</span>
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
            onMarkExported={handleMarkExported}
            onConfirmImport={handleConfirmImport}
            onClose={() => setSettingsOpen(false)}
          />
        )}
      </div>
    </div>
  );
}

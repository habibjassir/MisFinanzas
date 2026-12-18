import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Account,
  CurrencyDef,
  ExchangeRateTable,
  Money,
  Transaction,
} from './domain/index.js';
import { createDexieRepository, type FinanceRepository } from './storage/repository.js';
import type {
  AppPreferences,
  CategoryDef,
  FinanceSnapshot,
} from './storage/types.js';
import { AppShell, type AppTab } from './ui/AppShell.js';
import { AddCurrencyModal } from './ui/components/AddCurrencyModal.js';
import { CalculatorModal } from './ui/components/CalculatorModal.js';
import { OnboardingTour } from './ui/components/OnboardingTour.js';
import { QuickEntryModal } from './ui/components/QuickEntryModal.js';
import { ReconcileModal } from './ui/components/ReconcileModal.js';
import { AccountsView } from './ui/views/AccountsView.js';
import { BudgetView } from './ui/views/BudgetView.js';
import { CalendarView } from './ui/views/CalendarView.js';
import { ChartsView } from './ui/views/ChartsView.js';
import { HomeView } from './ui/views/HomeView.js';
import { SettingsView } from './ui/views/SettingsView.js';

export interface AppProps {
  repository?: FinanceRepository;
}

const DEFAULT_YEAR_MONTH = '2026-12';

function computeDefaultDate(yearMonth: string): string {
  const now = new Date();
  const isoToday = `${String(now.getFullYear()).padStart(4, '0')}-${String(
    now.getMonth() + 1,
  ).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (isoToday.startsWith(`${yearMonth}-`)) {
    return isoToday;
  }
  return `${yearMonth}-16`;
}

function LoadingSkeleton() {
  return (
    <div
      className="flex min-h-[100dvh] w-full flex-col md:flex-row"
      style={{ backgroundColor: 'var(--app-bg)' }}
      aria-busy="true"
    >
      <div
        className="hidden md:block md:w-[244px] md:shrink-0 md:border-r md:p-5"
        style={{
          backgroundColor: 'var(--app-card)',
          borderColor: 'var(--app-border)',
        }}
      >
        <div
          className="h-9 w-36 rounded-xl"
          style={{ backgroundColor: 'var(--app-elevated)' }}
        />
        <div
          className="mt-6 h-11 w-full rounded-full"
          style={{ backgroundColor: 'var(--app-elevated)' }}
        />
        <div className="mt-6 space-y-2">
          {[0, 1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="h-11 w-full rounded-2xl"
              style={{ backgroundColor: 'var(--app-elevated)' }}
            />
          ))}
        </div>
      </div>

      <div className="flex-1 p-5 md:p-8">
        <div className="mx-auto max-w-5xl space-y-5">
          <div
            className="h-11 w-48 rounded-full"
            style={{ backgroundColor: 'var(--app-elevated)' }}
          />
          <div
            className="h-44 w-full rounded-3xl"
            style={{ backgroundColor: 'var(--app-elevated)' }}
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => (
              <div
                key={idx}
                className="h-[104px] rounded-2xl"
                style={{ backgroundColor: 'var(--app-elevated)' }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function App({ repository }: AppProps) {
  const defaultRepoRef = useRef<FinanceRepository | null>(null);
  const repo = repository ?? (defaultRepoRef.current ??= createDexieRepository());

  const [snapshot, setSnapshot] = useState<FinanceSnapshot | null>(null);
  const [outboxCount, setOutboxCount] = useState(0);
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [yearMonth, setYearMonth] = useState<string>(DEFAULT_YEAR_MONTH);

  const [selectedCategory, setSelectedCategory] = useState<CategoryDef | null>(null);
  const [quickEntryOpen, setQuickEntryOpen] = useState(false);
  const [reconcileTarget, setReconcileTarget] = useState<{
    account: Account;
    balance: Money;
  } | null>(null);
  const [addCurrencyOpen, setAddCurrencyOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);

  const refreshState = useCallback(async (): Promise<FinanceSnapshot> => {
    const [nextSnapshot, nextOutbox] = await Promise.all([
      repo.loadSnapshot(),
      repo.getOutboxCount(),
    ]);
    setSnapshot(nextSnapshot);
    setOutboxCount(nextOutbox);
    return nextSnapshot;
  }, [repo]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([repo.loadSnapshot(), repo.getOutboxCount()]).then(
      ([loaded, pending]) => {
        if (cancelled) {
          return;
        }
        setSnapshot(loaded);
        setOutboxCount(pending);
        setTourOpen(!loaded.preferences.tourCompleted);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [repo]);

  useEffect(() => {
    if (!snapshot) {
      return;
    }
    document.documentElement.dataset.finish = snapshot.preferences.finish;
    document.documentElement.dataset.theme = snapshot.preferences.theme;
    document.documentElement.lang = snapshot.preferences.locale;
  }, [
    snapshot?.preferences.finish,
    snapshot?.preferences.theme,
    snapshot?.preferences.locale,
  ]);

  useEffect(() => {
    if (
      snapshot &&
      activeTab === 'charts' &&
      snapshot.preferences.hiddenModules.includes('charts')
    ) {
      setActiveTab('home');
    }
  }, [snapshot, activeTab]);

  const defaultDate = useMemo(() => computeDefaultDate(yearMonth), [yearMonth]);

  const handleSaveTransaction = useCallback(
    async (tx: Transaction): Promise<void> => {
      await repo.upsertTransaction(tx);
      await refreshState();
    },
    [repo, refreshState],
  );

  const handleDeleteTransaction = useCallback(
    async (id: string): Promise<void> => {
      await repo.deleteTransaction(id);
      await refreshState();
    },
    [repo, refreshState],
  );

  const handleUpdateCategoryBudget = useCallback(
    async (category: CategoryDef): Promise<void> => {
      await repo.upsertCategory(category);
      await refreshState();
    },
    [repo, refreshState],
  );

  const handleAddCurrency = useCallback(
    async (currency: CurrencyDef, rateToBase: number): Promise<void> => {
      await repo.addCurrency(currency, rateToBase);
      await refreshState();
    },
    [repo, refreshState],
  );

  const handleSavePreferences = useCallback(
    async (prefs: AppPreferences): Promise<void> => {
      await repo.savePreferences(prefs);
      await refreshState();
    },
    [repo, refreshState],
  );

  const handleSaveRateTable = useCallback(
    async (rateTable: ExchangeRateTable): Promise<void> => {
      await repo.saveRateTable(rateTable);
      await refreshState();
    },
    [repo, refreshState],
  );

  const handleClearSampleData = useCallback(async (): Promise<void> => {
    const cleared = await repo.clearSampleData();
    const nextOutbox = await repo.getOutboxCount();
    setSnapshot(cleared);
    setOutboxCount(nextOutbox);
  }, [repo]);

  const handleRestoreSampleData = useCallback(async (): Promise<void> => {
    const restored = await repo.restoreSampleData();
    const nextOutbox = await repo.getOutboxCount();
    setSnapshot(restored);
    setOutboxCount(nextOutbox);
  }, [repo]);

  const handleTourClose = useCallback((): void => {
    setTourOpen(false);
    if (snapshot && !snapshot.preferences.tourCompleted) {
      void repo
        .savePreferences({ ...snapshot.preferences, tourCompleted: true })
        .then(() => refreshState());
    }
  }, [snapshot, repo, refreshState]);

  const handleTourComplete = useCallback(
    async (clearSample: boolean): Promise<void> => {
      if (clearSample) {
        const cleared = await repo.clearSampleData();
        const nextOutbox = await repo.getOutboxCount();
        setSnapshot(cleared);
        setOutboxCount(nextOutbox);
      } else if (snapshot) {
        await repo.savePreferences({ ...snapshot.preferences, tourCompleted: true });
        await refreshState();
      }
      setTourOpen(false);
    },
    [repo, snapshot, refreshState],
  );

  if (!snapshot) {
    return <LoadingSkeleton />;
  }

  const reconcileCurrencyDef =
    reconcileTarget !== null
      ? snapshot.currencies.find(
          (cur) => cur.code === reconcileTarget.account.currency,
        ) ?? null
      : null;

  return (
    <AppShell
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      onOpenQuickEntry={() => setQuickEntryOpen(true)}
      locale={snapshot.preferences.locale}
      baseCurrency={snapshot.preferences.baseCurrency}
      hiddenModules={snapshot.preferences.hiddenModules}
    >
      {activeTab === 'home' && (
        <HomeView
          snapshot={snapshot}
          yearMonth={yearMonth}
          onChangeMonth={setYearMonth}
          onSelectCategory={setSelectedCategory}
          onOpenClearSample={() => void handleClearSampleData()}
          onOpenQuickEntry={() => setQuickEntryOpen(true)}
        />
      )}

      {activeTab === 'calendar' && (
        <CalendarView
          snapshot={snapshot}
          yearMonth={yearMonth}
          onChangeMonth={setYearMonth}
          onDeleteTransaction={handleDeleteTransaction}
        />
      )}

      {activeTab === 'accounts' && (
        <AccountsView
          snapshot={snapshot}
          yearMonth={yearMonth}
          onReconcileAccount={(account, balance) =>
            setReconcileTarget({ account, balance })
          }
          onOpenAddCurrency={() => setAddCurrencyOpen(true)}
        />
      )}

      {activeTab === 'budget' && (
        <BudgetView
          snapshot={snapshot}
          yearMonth={yearMonth}
          onUpdateCategoryBudget={handleUpdateCategoryBudget}
        />
      )}

      {activeTab === 'charts' && (
        <ChartsView snapshot={snapshot} yearMonth={yearMonth} />
      )}

      {activeTab === 'settings' && (
        <SettingsView
          snapshot={snapshot}
          outboxCount={outboxCount}
          onSavePreferences={handleSavePreferences}
          onSaveRateTable={handleSaveRateTable}
          onClearSampleData={handleClearSampleData}
          onRestoreSampleData={handleRestoreSampleData}
          onRepeatTour={() => setTourOpen(true)}
        />
      )}

      <CalculatorModal
        open={selectedCategory !== null}
        category={selectedCategory}
        accounts={snapshot.accounts}
        currencies={snapshot.currencies}
        defaultDate={defaultDate}
        locale={snapshot.preferences.locale}
        onClose={() => setSelectedCategory(null)}
        onSave={handleSaveTransaction}
      />

      <QuickEntryModal
        open={quickEntryOpen}
        accounts={snapshot.accounts}
        categories={snapshot.categories}
        currencies={snapshot.currencies}
        baseCurrency={snapshot.preferences.baseCurrency}
        defaultDate={defaultDate}
        locale={snapshot.preferences.locale}
        onClose={() => setQuickEntryOpen(false)}
        onSave={handleSaveTransaction}
      />

      <ReconcileModal
        open={reconcileTarget !== null}
        account={reconcileTarget?.account ?? null}
        currentBalance={reconcileTarget?.balance ?? null}
        currencyDef={reconcileCurrencyDef}
        defaultDate={defaultDate}
        locale={snapshot.preferences.locale}
        onClose={() => setReconcileTarget(null)}
        onSave={handleSaveTransaction}
      />

      <AddCurrencyModal
        open={addCurrencyOpen}
        baseCurrency={snapshot.preferences.baseCurrency}
        existingCurrencies={snapshot.currencies}
        locale={snapshot.preferences.locale}
        onClose={() => setAddCurrencyOpen(false)}
        onSave={handleAddCurrency}
      />

      <OnboardingTour
        open={tourOpen}
        locale={snapshot.preferences.locale}
        isSampleData={snapshot.preferences.isSampleData}
        onClose={handleTourClose}
        onComplete={handleTourComplete}
      />
    </AppShell>
  );
}

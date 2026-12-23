import {
  registerCustomCurrency,
  type Account,
  type CurrencyDef,
  type DebtItem,
  type ExchangeRateTable,
  type RecurrenceRule,
  type SavingsGoal,
  type Transaction,
} from '../domain/index.js';
import { MisFinanzasDB } from './db.js';
import {
  DEFAULT_PREFERENCES,
  DEFAULT_RATE_TABLE,
  createEmptySnapshot,
  createSampleSnapshot,
} from './seed.js';
import type { AppPreferences, CategoryDef, FinanceSnapshot, SyncOutboxItem } from './types.js';

const META_PREFERENCES_KEY = 'preferences';
const META_RATE_TABLE_KEY = 'rateTable';

export interface FinanceRepository {
  loadSnapshot(): Promise<FinanceSnapshot>;
  upsertTransaction(tx: Transaction): Promise<void>;
  deleteTransaction(id: string): Promise<void>;
  importTransactions(txs: readonly Transaction[]): Promise<number>;
  upsertAccount(account: Account): Promise<void>;
  deleteAccount(id: string): Promise<void>;
  upsertCategory(category: CategoryDef): Promise<void>;
  deleteCategory(id: string): Promise<void>;
  upsertGoal(goal: SavingsGoal): Promise<void>;
  deleteGoal(id: string): Promise<void>;
  upsertDebt(debt: DebtItem): Promise<void>;
  deleteDebt(id: string): Promise<void>;
  upsertRecurrence(rule: RecurrenceRule): Promise<void>;
  addCurrency(currency: CurrencyDef, rateToBase: number): Promise<void>;
  saveRateTable(rateTable: ExchangeRateTable): Promise<void>;
  savePreferences(prefs: AppPreferences): Promise<void>;
  replaceSnapshot(snapshot: FinanceSnapshot): Promise<void>;
  clearSampleData(): Promise<FinanceSnapshot>;
  restoreSampleData(): Promise<FinanceSnapshot>;
  getOutboxCount(): Promise<number>;
  listOutbox(): Promise<readonly SyncOutboxItem[]>;
  clearOutbox(ids: readonly string[]): Promise<void>;
}

function cloneSnapshot(snapshot: FinanceSnapshot): FinanceSnapshot {
  return structuredClone(snapshot);
}

function cloneValue<T>(value: T): T {
  return structuredClone(value);
}

function makeOutboxItem(
  entity: string,
  entityId: string,
  op: 'upsert' | 'delete',
): SyncOutboxItem {
  return {
    id: `${entity}:${entityId}`,
    entity,
    entityId,
    op,
    updatedAt: new Date().toISOString(),
  };
}

function assertValidRateToBase(rateToBase: number, code: string): void {
  if (typeof rateToBase !== 'number' || !Number.isFinite(rateToBase) || rateToBase <= 0) {
    throw new Error(`Invalid rateToBase for currency ${code}: ${String(rateToBase)}`);
  }
}

function upsertById<T extends { readonly id: string }>(items: readonly T[], next: T): T[] {
  const index = items.findIndex((item) => item.id === next.id);
  if (index === -1) {
    return [...items, cloneValue(next)];
  }
  const copy = items.map((item) => cloneValue(item));
  copy[index] = cloneValue(next);
  return copy;
}

/** Builds an empty snapshot from the current one while preserving visual preferences. */
export function clearSampleData(current: FinanceSnapshot): FinanceSnapshot {
  const prev = current.preferences;
  return createEmptySnapshot(prev.baseCurrency, {
    finish: prev.finish,
    theme: prev.theme,
    locale: prev.locale,
    baseCurrency: prev.baseCurrency,
    hiddenModules: [...prev.hiddenModules],
    tourCompleted: true,
    isSampleData: false,
  });
}

function buildRestoredSampleSnapshot(prev: AppPreferences): FinanceSnapshot {
  const sample = createSampleSnapshot();
  return {
    ...sample,
    preferences: {
      ...sample.preferences,
      finish: prev.finish,
      theme: prev.theme,
      locale: prev.locale,
      hiddenModules: [...prev.hiddenModules],
      tourCompleted: prev.tourCompleted,
      isSampleData: true,
    },
  };
}

async function replaceDexieSnapshot(db: MisFinanzasDB, snapshot: FinanceSnapshot): Promise<void> {
  await db.accounts.clear();
  await db.transactions.clear();
  await db.categories.clear();
  await db.goals.clear();
  await db.recurrences.clear();
  await db.debts.clear();
  await db.currencies.clear();

  if (snapshot.accounts.length > 0) {
    await db.accounts.bulkPut(snapshot.accounts.map(cloneValue));
  }
  if (snapshot.transactions.length > 0) {
    await db.transactions.bulkPut(snapshot.transactions.map(cloneValue));
  }
  if (snapshot.categories.length > 0) {
    await db.categories.bulkPut(snapshot.categories.map(cloneValue));
  }
  if (snapshot.goals.length > 0) {
    await db.goals.bulkPut(snapshot.goals.map(cloneValue));
  }
  if (snapshot.recurrences.length > 0) {
    await db.recurrences.bulkPut(snapshot.recurrences.map(cloneValue));
  }
  if (snapshot.debts.length > 0) {
    await db.debts.bulkPut(snapshot.debts.map(cloneValue));
  }
  if (snapshot.currencies.length > 0) {
    await db.currencies.bulkPut(snapshot.currencies.map(cloneValue));
  }

  await db.meta.put({ key: META_RATE_TABLE_KEY, value: cloneValue(snapshot.rateTable) });
  await db.meta.put({ key: META_PREFERENCES_KEY, value: cloneValue(snapshot.preferences) });
}

export function createDexieRepository(db: MisFinanzasDB = new MisFinanzasDB()): FinanceRepository {
  let initPromise: Promise<void> | null = null;

  const ensureSeeded = (): Promise<void> => {
    if (initPromise === null) {
      initPromise = db.transaction(
        'rw',
        [
          db.accounts,
          db.transactions,
          db.categories,
          db.goals,
          db.recurrences,
          db.debts,
          db.currencies,
          db.meta,
        ],
        async () => {
          const existingPrefs = await db.meta.get(META_PREFERENCES_KEY);
          if (existingPrefs === undefined) {
            await replaceDexieSnapshot(db, createSampleSnapshot());
          }
        },
      ).catch((error: unknown) => {
        initPromise = null;
        throw error;
      });
    }
    return initPromise;
  };

  const readSnapshot = async (): Promise<FinanceSnapshot> => {
    const [
      accounts,
      transactions,
      categories,
      goals,
      recurrences,
      debts,
      currencies,
      rateTableRecord,
      preferencesRecord,
    ] = await Promise.all([
      db.accounts.toArray(),
      db.transactions.toArray(),
      db.categories.toArray(),
      db.goals.toArray(),
      db.recurrences.toArray(),
      db.debts.toArray(),
      db.currencies.toArray(),
      db.meta.get(META_RATE_TABLE_KEY),
      db.meta.get(META_PREFERENCES_KEY),
    ]);

    const rateTable = (rateTableRecord?.value ?? DEFAULT_RATE_TABLE) as ExchangeRateTable;
    const preferences = (preferencesRecord?.value ?? DEFAULT_PREFERENCES) as AppPreferences;

    return cloneSnapshot({
      accounts,
      transactions,
      categories,
      goals,
      recurrences,
      debts,
      currencies,
      rateTable,
      preferences,
    });
  };

  return {
    async loadSnapshot(): Promise<FinanceSnapshot> {
      await ensureSeeded();
      return readSnapshot();
    },

    async upsertTransaction(tx: Transaction): Promise<void> {
      await ensureSeeded();
      await db.transaction('rw', [db.transactions, db.syncOutbox], async () => {
        await db.transactions.put(cloneValue(tx));
        await db.syncOutbox.put(makeOutboxItem('transactions', tx.id, 'upsert'));
      });
    },

    async deleteTransaction(id: string): Promise<void> {
      await ensureSeeded();
      await db.transaction('rw', [db.transactions, db.syncOutbox], async () => {
        await db.transactions.delete(id);
        await db.syncOutbox.put(makeOutboxItem('transactions', id, 'delete'));
      });
    },

    async importTransactions(txs: readonly Transaction[]): Promise<number> {
      await ensureSeeded();
      if (txs.length === 0) {
        return 0;
      }
      await db.transaction('rw', [db.transactions, db.syncOutbox], async () => {
        await db.transactions.bulkPut(txs.map(cloneValue));
        await db.syncOutbox.bulkPut(
          txs.map((tx) => makeOutboxItem('transactions', tx.id, 'upsert')),
        );
      });
      return txs.length;
    },

    async upsertAccount(account: Account): Promise<void> {
      await ensureSeeded();
      await db.transaction('rw', [db.accounts, db.syncOutbox], async () => {
        await db.accounts.put(cloneValue(account));
        await db.syncOutbox.put(makeOutboxItem('accounts', account.id, 'upsert'));
      });
    },

    async deleteAccount(id: string): Promise<void> {
      await ensureSeeded();
      await db.transaction('rw', [db.accounts, db.syncOutbox], async () => {
        await db.accounts.delete(id);
        await db.syncOutbox.put(makeOutboxItem('accounts', id, 'delete'));
      });
    },

    async upsertCategory(category: CategoryDef): Promise<void> {
      await ensureSeeded();
      await db.transaction('rw', [db.categories, db.syncOutbox], async () => {
        await db.categories.put(cloneValue(category));
        await db.syncOutbox.put(makeOutboxItem('categories', category.id, 'upsert'));
      });
    },

    async deleteCategory(id: string): Promise<void> {
      await ensureSeeded();
      await db.transaction('rw', [db.categories, db.syncOutbox], async () => {
        await db.categories.delete(id);
        await db.syncOutbox.put(makeOutboxItem('categories', id, 'delete'));
      });
    },

    async upsertGoal(goal: SavingsGoal): Promise<void> {
      await ensureSeeded();
      await db.transaction('rw', [db.goals, db.syncOutbox], async () => {
        await db.goals.put(cloneValue(goal));
        await db.syncOutbox.put(makeOutboxItem('goals', goal.id, 'upsert'));
      });
    },

    async deleteGoal(id: string): Promise<void> {
      await ensureSeeded();
      await db.transaction('rw', [db.goals, db.syncOutbox], async () => {
        await db.goals.delete(id);
        await db.syncOutbox.put(makeOutboxItem('goals', id, 'delete'));
      });
    },

    async upsertDebt(debt: DebtItem): Promise<void> {
      await ensureSeeded();
      await db.transaction('rw', [db.debts, db.syncOutbox], async () => {
        await db.debts.put(cloneValue(debt));
        await db.syncOutbox.put(makeOutboxItem('debts', debt.id, 'upsert'));
      });
    },

    async deleteDebt(id: string): Promise<void> {
      await ensureSeeded();
      await db.transaction('rw', [db.debts, db.syncOutbox], async () => {
        await db.debts.delete(id);
        await db.syncOutbox.put(makeOutboxItem('debts', id, 'delete'));
      });
    },

    async upsertRecurrence(rule: RecurrenceRule): Promise<void> {
      await ensureSeeded();
      await db.transaction('rw', [db.recurrences, db.syncOutbox], async () => {
        await db.recurrences.put(cloneValue(rule));
        await db.syncOutbox.put(makeOutboxItem('recurrences', rule.id, 'upsert'));
      });
    },

    async addCurrency(currency: CurrencyDef, rateToBase: number): Promise<void> {
      await ensureSeeded();
      await db.transaction('rw', [db.currencies, db.meta, db.syncOutbox], async () => {
        const existingCurrencies = await db.currencies.toArray();
        registerCustomCurrency(existingCurrencies, currency);
        assertValidRateToBase(rateToBase, currency.code);

        const rateRecord = await db.meta.get(META_RATE_TABLE_KEY);
        const currentRateTable = (rateRecord?.value ?? DEFAULT_RATE_TABLE) as ExchangeRateTable;
        const nextRateTable: ExchangeRateTable = {
          baseCurrency: currentRateTable.baseCurrency,
          ratesToBase: {
            ...currentRateTable.ratesToBase,
            [currency.code]: rateToBase,
          },
        };

        await db.currencies.put(cloneValue(currency));
        await db.meta.put({ key: META_RATE_TABLE_KEY, value: nextRateTable });
        await db.syncOutbox.bulkPut([
          makeOutboxItem('currencies', currency.code, 'upsert'),
          makeOutboxItem('rateTable', 'default', 'upsert'),
        ]);
      });
    },

    async saveRateTable(rateTable: ExchangeRateTable): Promise<void> {
      await ensureSeeded();
      await db.transaction('rw', [db.meta, db.syncOutbox], async () => {
        await db.meta.put({ key: META_RATE_TABLE_KEY, value: cloneValue(rateTable) });
        await db.syncOutbox.put(makeOutboxItem('rateTable', 'default', 'upsert'));
      });
    },

    async savePreferences(prefs: AppPreferences): Promise<void> {
      await ensureSeeded();
      await db.transaction('rw', [db.meta, db.syncOutbox], async () => {
        await db.meta.put({ key: META_PREFERENCES_KEY, value: cloneValue(prefs) });
        await db.syncOutbox.put(makeOutboxItem('preferences', 'default', 'upsert'));
      });
    },

    async replaceSnapshot(snapshot: FinanceSnapshot): Promise<void> {
      await ensureSeeded();
      await db.transaction(
        'rw',
        [
          db.accounts,
          db.transactions,
          db.categories,
          db.goals,
          db.recurrences,
          db.debts,
          db.currencies,
          db.meta,
        ],
        async () => {
          await replaceDexieSnapshot(db, snapshot);
        },
      );
    },

    async clearSampleData(): Promise<FinanceSnapshot> {
      await ensureSeeded();
      return db.transaction(
        'rw',
        [
          db.accounts,
          db.transactions,
          db.categories,
          db.goals,
          db.recurrences,
          db.debts,
          db.currencies,
          db.meta,
          db.syncOutbox,
        ],
        async () => {
          const current = await readSnapshot();
          const cleared = clearSampleData(current);
          await replaceDexieSnapshot(db, cleared);
          await db.syncOutbox.put(makeOutboxItem('workspace', 'clearSampleData', 'upsert'));
          return cloneSnapshot(cleared);
        },
      );
    },

    async restoreSampleData(): Promise<FinanceSnapshot> {
      await ensureSeeded();
      return db.transaction(
        'rw',
        [
          db.accounts,
          db.transactions,
          db.categories,
          db.goals,
          db.recurrences,
          db.debts,
          db.currencies,
          db.meta,
          db.syncOutbox,
        ],
        async () => {
          const prefsRecord = await db.meta.get(META_PREFERENCES_KEY);
          const prevPrefs = (prefsRecord?.value ?? DEFAULT_PREFERENCES) as AppPreferences;
          const restored = buildRestoredSampleSnapshot(prevPrefs);
          await replaceDexieSnapshot(db, restored);
          await db.syncOutbox.put(makeOutboxItem('workspace', 'restoreSampleData', 'upsert'));
          return cloneSnapshot(restored);
        },
      );
    },

    async getOutboxCount(): Promise<number> {
      await ensureSeeded();
      return db.syncOutbox.count();
    },

    async listOutbox(): Promise<readonly SyncOutboxItem[]> {
      await ensureSeeded();
      const items = await db.syncOutbox.toArray();
      return items.map(cloneValue);
    },

    async clearOutbox(ids: readonly string[]): Promise<void> {
      await ensureSeeded();
      if (ids.length === 0) {
        return;
      }
      await db.transaction('rw', [db.syncOutbox], async () => {
        await db.syncOutbox.bulkDelete([...ids]);
      });
    },
  };
}

export function createMemoryRepository(initial?: FinanceSnapshot): FinanceRepository {
  let state: FinanceSnapshot = cloneSnapshot(initial ?? createSampleSnapshot());
  const outbox = new Map<string, SyncOutboxItem>();

  const recordOutbox = (entity: string, entityId: string, op: 'upsert' | 'delete'): void => {
    const item = makeOutboxItem(entity, entityId, op);
    outbox.set(item.id, item);
  };

  return {
    async loadSnapshot(): Promise<FinanceSnapshot> {
      return cloneSnapshot(state);
    },

    async upsertTransaction(tx: Transaction): Promise<void> {
      state = {
        ...state,
        transactions: upsertById(state.transactions, tx),
      };
      recordOutbox('transactions', tx.id, 'upsert');
    },

    async deleteTransaction(id: string): Promise<void> {
      state = {
        ...state,
        transactions: state.transactions.filter((tx) => tx.id !== id),
      };
      recordOutbox('transactions', id, 'delete');
    },

    async importTransactions(txs: readonly Transaction[]): Promise<number> {
      if (txs.length === 0) {
        return 0;
      }
      let nextTransactions = state.transactions.map(cloneValue);
      for (const tx of txs) {
        nextTransactions = upsertById(nextTransactions, tx);
        recordOutbox('transactions', tx.id, 'upsert');
      }
      state = {
        ...state,
        transactions: nextTransactions,
      };
      return txs.length;
    },

    async upsertAccount(account: Account): Promise<void> {
      state = {
        ...state,
        accounts: upsertById(state.accounts, account),
      };
      recordOutbox('accounts', account.id, 'upsert');
    },

    async deleteAccount(id: string): Promise<void> {
      state = {
        ...state,
        accounts: state.accounts.filter((account) => account.id !== id),
      };
      recordOutbox('accounts', id, 'delete');
    },

    async upsertCategory(category: CategoryDef): Promise<void> {
      state = {
        ...state,
        categories: upsertById(state.categories, category),
      };
      recordOutbox('categories', category.id, 'upsert');
    },

    async deleteCategory(id: string): Promise<void> {
      state = {
        ...state,
        categories: state.categories.filter((category) => category.id !== id),
      };
      recordOutbox('categories', id, 'delete');
    },

    async upsertGoal(goal: SavingsGoal): Promise<void> {
      state = {
        ...state,
        goals: upsertById(state.goals, goal),
      };
      recordOutbox('goals', goal.id, 'upsert');
    },

    async deleteGoal(id: string): Promise<void> {
      state = {
        ...state,
        goals: state.goals.filter((goal) => goal.id !== id),
      };
      recordOutbox('goals', id, 'delete');
    },

    async upsertDebt(debt: DebtItem): Promise<void> {
      state = {
        ...state,
        debts: upsertById(state.debts, debt),
      };
      recordOutbox('debts', debt.id, 'upsert');
    },

    async deleteDebt(id: string): Promise<void> {
      state = {
        ...state,
        debts: state.debts.filter((debt) => debt.id !== id),
      };
      recordOutbox('debts', id, 'delete');
    },

    async upsertRecurrence(rule: RecurrenceRule): Promise<void> {
      state = {
        ...state,
        recurrences: upsertById(state.recurrences, rule),
      };
      recordOutbox('recurrences', rule.id, 'upsert');
    },

    async addCurrency(currency: CurrencyDef, rateToBase: number): Promise<void> {
      const nextCurrencies = registerCustomCurrency(state.currencies, currency);
      assertValidRateToBase(rateToBase, currency.code);
      state = {
        ...state,
        currencies: nextCurrencies.map(cloneValue),
        rateTable: {
          baseCurrency: state.rateTable.baseCurrency,
          ratesToBase: {
            ...state.rateTable.ratesToBase,
            [currency.code]: rateToBase,
          },
        },
      };
      recordOutbox('currencies', currency.code, 'upsert');
      recordOutbox('rateTable', 'default', 'upsert');
    },

    async saveRateTable(rateTable: ExchangeRateTable): Promise<void> {
      state = {
        ...state,
        rateTable: cloneValue(rateTable),
      };
      recordOutbox('rateTable', 'default', 'upsert');
    },

    async savePreferences(prefs: AppPreferences): Promise<void> {
      state = {
        ...state,
        preferences: cloneValue(prefs),
      };
      recordOutbox('preferences', 'default', 'upsert');
    },

    async replaceSnapshot(snapshot: FinanceSnapshot): Promise<void> {
      state = cloneSnapshot(snapshot);
    },

    async clearSampleData(): Promise<FinanceSnapshot> {
      state = clearSampleData(state);
      recordOutbox('workspace', 'clearSampleData', 'upsert');
      return cloneSnapshot(state);
    },

    async restoreSampleData(): Promise<FinanceSnapshot> {
      state = buildRestoredSampleSnapshot(state.preferences);
      recordOutbox('workspace', 'restoreSampleData', 'upsert');
      return cloneSnapshot(state);
    },

    async getOutboxCount(): Promise<number> {
      return outbox.size;
    },

    async listOutbox(): Promise<readonly SyncOutboxItem[]> {
      return Array.from(outbox.values(), cloneValue);
    },

    async clearOutbox(ids: readonly string[]): Promise<void> {
      for (const id of ids) {
        outbox.delete(id);
      }
    },
  };
}

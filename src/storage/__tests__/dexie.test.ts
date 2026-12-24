import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Transaction } from '../../domain/index.js';
import { MisFinanzasDB } from '../db.js';
import { createDexieRepository } from '../repository.js';
import { createEmptySnapshot } from '../seed.js';

describe('createDexieRepository (IndexedDB)', () => {
  let dbName: string;
  let openDbs: MisFinanzasDB[];

  function openDb(name = dbName): MisFinanzasDB {
    const instance = new MisFinanzasDB(name);
    openDbs.push(instance);
    return instance;
  }

  beforeEach(() => {
    dbName = `test-${crypto.randomUUID()}`;
    openDbs = [];
  });

  afterEach(async () => {
    for (const instance of openDbs) {
      instance.close();
    }
    await MisFinanzasDB.delete(dbName);
  });

  it('auto-seeds COP + USD sample snapshot on first loadSnapshot()', async () => {
    const repo = createDexieRepository(openDb());
    const snapshot = await repo.loadSnapshot();

    expect(snapshot.preferences.baseCurrency).toBe('COP');
    expect(snapshot.preferences.isSampleData).toBe(true);
    expect(snapshot.rateTable.baseCurrency).toBe('COP');
    expect(snapshot.rateTable.ratesToBase.COP).toBe(1);
    expect(snapshot.rateTable.ratesToBase.USD).toBe(4100);
    expect(snapshot.accounts.some((acc) => acc.currency === 'COP')).toBe(true);
    expect(snapshot.accounts.some((acc) => acc.currency === 'USD')).toBe(true);
    expect(snapshot.accounts).toHaveLength(6);
    expect(snapshot.transactions.length).toBeGreaterThanOrEqual(10);
    expect(snapshot.goals).toHaveLength(2);
    expect(await repo.getOutboxCount()).toBe(0);
  });

  it('persists upserted transactions across a second repository instance', async () => {
    const firstRepo = createDexieRepository(openDb(dbName));
    const initial = await firstRepo.loadSnapshot();

    const created: Transaction = {
      id: 'tx-idb-persist',
      date: '2026-12-20',
      kind: 'expense',
      amount: { minorUnits: 35000, currency: 'COP' },
      accountId: 'acc-cash',
      categoryId: 'food',
      description: 'Almuerzo',
    };

    await firstRepo.upsertTransaction(created);

    const secondRepo = createDexieRepository(openDb(dbName));
    const reloaded = await secondRepo.loadSnapshot();

    expect(reloaded.transactions).toHaveLength(initial.transactions.length + 1);
    expect(reloaded.transactions.find((tx) => tx.id === created.id)).toEqual(created);
    expect(await secondRepo.getOutboxCount()).toBe(1);
  });

  it('batch-inserts transactions via importTransactions and tracks outbox entries', async () => {
    const repo = createDexieRepository(openDb());
    const initial = await repo.loadSnapshot();

    const emptyCount = await repo.importTransactions([]);
    expect(emptyCount).toBe(0);
    expect(await repo.getOutboxCount()).toBe(0);

    const batch: readonly Transaction[] = [
      {
        id: 'tx-import-1',
        date: '2026-12-21',
        kind: 'expense',
        amount: { minorUnits: 42000, currency: 'COP' },
        accountId: 'acc-cash',
        categoryId: 'food',
        description: 'Panadería',
      },
      {
        id: 'tx-import-2',
        date: '2026-12-22',
        kind: 'income',
        amount: { minorUnits: 150000, currency: 'COP' },
        accountId: 'acc-bank-main',
        categoryId: 'other',
        description: 'Reembolso',
      },
    ];

    const inserted = await repo.importTransactions(batch);
    expect(inserted).toBe(2);

    const after = await repo.loadSnapshot();
    expect(after.transactions).toHaveLength(initial.transactions.length + 2);
    expect(after.transactions.find((tx) => tx.id === 'tx-import-1')).toEqual(batch[0]);
    expect(after.transactions.find((tx) => tx.id === 'tx-import-2')).toEqual(batch[1]);

    expect(await repo.getOutboxCount()).toBe(2);
    const outbox = await repo.listOutbox();
    expect(outbox.map((item) => item.id).sort()).toEqual([
      'transactions:tx-import-1',
      'transactions:tx-import-2',
    ]);
    expect(outbox.every((item) => item.op === 'upsert' && item.entity === 'transactions')).toBe(
      true,
    );
  });

  it('lists cloned outbox items and selectively removes specified ids via clearOutbox', async () => {
    const repo = createDexieRepository(openDb());
    await repo.upsertTransaction({
      id: 'tx-outbox-a',
      date: '2026-12-20',
      kind: 'expense',
      amount: { minorUnits: 10000, currency: 'COP' },
      accountId: 'acc-cash',
      description: 'A',
    });
    await repo.upsertTransaction({
      id: 'tx-outbox-b',
      date: '2026-12-21',
      kind: 'expense',
      amount: { minorUnits: 20000, currency: 'COP' },
      accountId: 'acc-cash',
      description: 'B',
    });

    const firstList = await repo.listOutbox();
    expect(firstList).toHaveLength(2);

    await repo.clearOutbox([]);
    expect(await repo.getOutboxCount()).toBe(2);

    await repo.clearOutbox(['transactions:tx-outbox-a']);
    const remaining = await repo.listOutbox();
    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.id).toBe('transactions:tx-outbox-b');
    expect(await repo.getOutboxCount()).toBe(1);
  });

  it('replaces the entire snapshot atomically via replaceSnapshot', async () => {
    const repo = createDexieRepository(openDb());
    const replacement = createEmptySnapshot('USD', {
      finish: 'fresh',
      theme: 'dark',
      locale: 'en',
      hiddenModules: ['debts'],
      tourCompleted: true,
    });
    const nextSnapshot = {
      ...replacement,
      accounts: [
        {
          id: 'acc-usd-main',
          name: 'Checking',
          kind: 'bank' as const,
          currency: 'USD' as const,
          initialBalanceMinor: 250000,
        },
      ],
      transactions: [
        {
          id: 'tx-usd-1',
          date: '2026-12-25',
          kind: 'income' as const,
          amount: { minorUnits: 100000, currency: 'USD' as const },
          accountId: 'acc-usd-main',
          categoryId: 'salary',
          description: 'Bonus',
        },
      ],
    };

    await repo.replaceSnapshot(nextSnapshot);

    const loaded = await repo.loadSnapshot();
    expect(loaded.accounts).toEqual(nextSnapshot.accounts);
    expect(loaded.transactions).toEqual(nextSnapshot.transactions);
    expect(loaded.goals).toEqual([]);
    expect(loaded.recurrences).toEqual([]);
    expect(loaded.debts).toEqual([]);
    expect(loaded.rateTable).toEqual(nextSnapshot.rateTable);
    expect(loaded.preferences).toEqual(nextSnapshot.preferences);
  });

  it('deletes accounts and goals while recording delete outbox items', async () => {
    const repo = createDexieRepository(openDb());
    const initial = await repo.loadSnapshot();
    expect(initial.accounts.some((acc) => acc.id === 'acc-cash')).toBe(true);
    expect(initial.goals.some((goal) => goal.id === 'goal-trip')).toBe(true);

    await repo.deleteAccount('acc-cash');
    await repo.deleteGoal('goal-trip');

    const after = await repo.loadSnapshot();
    expect(after.accounts.some((acc) => acc.id === 'acc-cash')).toBe(false);
    expect(after.accounts).toHaveLength(initial.accounts.length - 1);
    expect(after.goals.some((goal) => goal.id === 'goal-trip')).toBe(false);
    expect(after.goals).toHaveLength(initial.goals.length - 1);

    const outbox = await repo.listOutbox();
    expect(outbox).toHaveLength(2);
    const byId = new Map(outbox.map((item) => [item.id, item]));
    expect(byId.get('accounts:acc-cash')).toMatchObject({
      id: 'accounts:acc-cash',
      entity: 'accounts',
      entityId: 'acc-cash',
      op: 'delete',
    });
    expect(byId.get('goals:goal-trip')).toMatchObject({
      id: 'goals:goal-trip',
      entity: 'goals',
      entityId: 'goal-trip',
      op: 'delete',
    });
  });

  it('preserves visual preferences when clearing sample data', async () => {
    const repo = createDexieRepository(openDb());
    await repo.savePreferences({
      finish: 'fresh',
      theme: 'dark',
      locale: 'en',
      baseCurrency: 'COP',
      hiddenModules: ['charts', 'goals'],
      tourCompleted: false,
      isSampleData: true,
    });

    const cleared = await repo.clearSampleData();
    expect(cleared.accounts).toEqual([]);
    expect(cleared.transactions).toEqual([]);
    expect(cleared.goals).toEqual([]);
    expect(cleared.recurrences).toEqual([]);
    expect(cleared.debts).toEqual([]);
    expect(cleared.preferences).toEqual({
      finish: 'fresh',
      theme: 'dark',
      locale: 'en',
      baseCurrency: 'COP',
      hiddenModules: ['charts', 'goals'],
      tourCompleted: true,
      isSampleData: false,
    });

    const persisted = await repo.loadSnapshot();
    expect(persisted.preferences).toEqual(cleared.preferences);
  });

  it('upserts and deletes debts in IndexedDB while recording outbox entries', async () => {
    const repo = createDexieRepository(openDb());
    const initial = await repo.loadSnapshot();
    expect(initial.debts.length).toBeGreaterThanOrEqual(2);

    await repo.upsertDebt({
      id: 'debt-test-1',
      name: 'Préstamo hogar',
      balanceMinor: 5000000,
      currency: 'COP',
      annualRateBps: 1600,
      minimumPaymentMinor: 250000,
    });

    const afterInsert = await repo.loadSnapshot();
    expect(afterInsert.debts.some((d) => d.id === 'debt-test-1')).toBe(true);
    let outbox = await repo.listOutbox();
    expect(outbox.find((o) => o.id === 'debts:debt-test-1')).toMatchObject({
      entity: 'debts',
      entityId: 'debt-test-1',
      op: 'upsert',
    });

    await repo.deleteDebt('debt-test-1');
    const afterDelete = await repo.loadSnapshot();
    expect(afterDelete.debts.some((d) => d.id === 'debt-test-1')).toBe(false);
    outbox = await repo.listOutbox();
    expect(outbox.find((o) => o.id === 'debts:debt-test-1')).toMatchObject({
      entity: 'debts',
      entityId: 'debt-test-1',
      op: 'delete',
    });
  });

  it('creates, updates, and deletes categories in IndexedDB while recording outbox entries', async () => {
    const repo = createDexieRepository(openDb());
    const initial = await repo.loadSnapshot();

    await repo.upsertCategory({
      id: 'cat-pets-dx',
      customName: 'Mascotas',
      kind: 'expense',
      colorKey: 'fun',
      budgetMinor: 120000,
    });

    const afterInsert = await repo.loadSnapshot();
    expect(afterInsert.categories.some((c) => c.id === 'cat-pets-dx')).toBe(true);
    let outbox = await repo.listOutbox();
    expect(outbox.find((o) => o.id === 'categories:cat-pets-dx')).toMatchObject({
      entity: 'categories',
      entityId: 'cat-pets-dx',
      op: 'upsert',
    });

    await repo.deleteCategory('cat-pets-dx');
    const afterDelete = await repo.loadSnapshot();
    expect(afterDelete.categories.length).toBe(initial.categories.length);
    expect(afterDelete.categories.some((c) => c.id === 'cat-pets-dx')).toBe(false);
    outbox = await repo.listOutbox();
    expect(outbox.find((o) => o.id === 'categories:cat-pets-dx')).toMatchObject({
      entity: 'categories',
      entityId: 'cat-pets-dx',
      op: 'delete',
    });
  });
});

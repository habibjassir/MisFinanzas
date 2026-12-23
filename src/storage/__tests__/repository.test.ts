import { describe, expect, it } from 'vitest';
import { computeAccountBalances, type CurrencyDef, type Transaction } from '../../domain/index.js';
import { translations } from '../../i18n/index.js';
import { clearSampleData, createMemoryRepository } from '../repository.js';
import { createDefaultCategories, createEmptySnapshot, createSampleSnapshot } from '../seed.js';

describe('seed data integrity', () => {
  it('creates a valid COP + USD sample snapshot anchored to December 2026', () => {
    const snapshot = createSampleSnapshot();

    expect(snapshot.preferences.baseCurrency).toBe('COP');
    expect(snapshot.preferences.isSampleData).toBe(true);
    expect(snapshot.rateTable.baseCurrency).toBe('COP');
    expect(snapshot.rateTable.ratesToBase.COP).toBe(1);
    expect(snapshot.rateTable.ratesToBase.USD).toBe(4100);

    const expenseCats = snapshot.categories.filter((cat) => cat.kind === 'expense');
    const incomeCats = snapshot.categories.filter((cat) => cat.kind === 'income');
    expect(expenseCats).toHaveLength(8);
    expect(incomeCats).toHaveLength(3);

    expect(snapshot.accounts).toHaveLength(6);
    expect(snapshot.accounts.some((acc) => acc.currency === 'COP')).toBe(true);
    expect(snapshot.accounts.some((acc) => acc.currency === 'USD')).toBe(true);
    expect(snapshot.goals).toHaveLength(2);
    expect(snapshot.recurrences).toHaveLength(3);
    expect(snapshot.debts).toHaveLength(2);
    expect(snapshot.transactions.length).toBeGreaterThanOrEqual(10);
    expect(snapshot.transactions.every((tx) => tx.date.startsWith('2026-12-'))).toBe(true);

    for (const acc of snapshot.accounts) {
      expect(Number.isSafeInteger(acc.initialBalanceMinor)).toBe(true);
      if (acc.creditLimitMinor !== undefined) {
        expect(Number.isSafeInteger(acc.creditLimitMinor)).toBe(true);
      }
    }

    for (const tx of snapshot.transactions) {
      expect(Number.isSafeInteger(tx.amount.minorUnits)).toBe(true);
      if (tx.destinationAmount !== undefined) {
        expect(Number.isSafeInteger(tx.destinationAmount.minorUnits)).toBe(true);
      }
    }

    for (const cat of snapshot.categories) {
      if (cat.budgetMinor !== undefined) {
        expect(Number.isSafeInteger(cat.budgetMinor)).toBe(true);
      }
    }

    for (const goal of snapshot.goals) {
      expect(Number.isSafeInteger(goal.targetMinor)).toBe(true);
      expect(Number.isSafeInteger(goal.currentMinor)).toBe(true);
      expect(Number.isSafeInteger(goal.monthlyContributionMinor)).toBe(true);
    }

    for (const rule of snapshot.recurrences) {
      expect(Number.isSafeInteger(rule.template.amount.minorUnits)).toBe(true);
    }

    for (const debt of snapshot.debts) {
      expect(Number.isSafeInteger(debt.balanceMinor)).toBe(true);
      expect(Number.isSafeInteger(debt.minimumPaymentMinor)).toBe(true);
    }

    const balances = computeAccountBalances(snapshot.accounts, snapshot.transactions);
    for (const money of Object.values(balances)) {
      expect(Number.isSafeInteger(money.minorUnits)).toBe(true);
    }
    expect(balances['acc-broker-usd']).toEqual({ minorUnits: 355000, currency: 'USD' });
    expect(balances['acc-hy-savings']).toEqual({ minorUnits: 19700000, currency: 'COP' });
  });

  it('creates an empty snapshot preserving default structure', () => {
    const empty = createEmptySnapshot('USD', { finish: 'fresh', theme: 'dark', locale: 'en' });
    expect(empty.accounts).toEqual([]);
    expect(empty.transactions).toEqual([]);
    expect(empty.goals).toEqual([]);
    expect(empty.recurrences).toEqual([]);
    expect(empty.debts).toEqual([]);
    expect(empty.categories).toHaveLength(createDefaultCategories(false).length);
    expect(empty.categories.every((cat) => cat.budgetMinor === undefined)).toBe(true);
    expect(empty.rateTable.baseCurrency).toBe('USD');
    expect(empty.rateTable.ratesToBase.USD).toBe(1);
    expect(empty.preferences.isSampleData).toBe(false);
    expect(empty.preferences.finish).toBe('fresh');
    expect(empty.preferences.theme).toBe('dark');
    expect(empty.preferences.locale).toBe('en');
  });

  it('uses cat.* nameKeys that exist in both es and en translations for every sample category', () => {
    const snapshot = createSampleSnapshot();
    expect(snapshot.categories.length).toBeGreaterThan(0);

    for (const cat of snapshot.categories) {
      expect(typeof cat.nameKey).toBe('string');
      expect(cat.nameKey?.startsWith('cat.')).toBe(true);
      expect(Object.prototype.hasOwnProperty.call(translations.es, cat.nameKey!)).toBe(true);
      expect(Object.prototype.hasOwnProperty.call(translations.en, cat.nameKey!)).toBe(true);
    }
  });
});

describe('createMemoryRepository', () => {
  it('loads cloned snapshots so external mutations do not affect stored state', async () => {
    const repo = createMemoryRepository(createSampleSnapshot());
    const snapA = await repo.loadSnapshot();
    const initialCount = snapA.transactions.length;

    (snapA.transactions as Transaction[]).push({
      id: 'tx-mutated',
      date: '2026-12-20',
      kind: 'expense',
      amount: { minorUnits: 5000, currency: 'COP' },
      accountId: 'acc-cash',
      description: 'External mutation',
    });

    const snapB = await repo.loadSnapshot();
    expect(snapB.transactions).toHaveLength(initialCount);
  });

  it('upserts and deletes transactions and tracks outbox entries', async () => {
    const repo = createMemoryRepository(createSampleSnapshot());
    const initial = await repo.loadSnapshot();
    const baseCount = initial.transactions.length;
    expect(await repo.getOutboxCount()).toBe(0);

    const created: Transaction = {
      id: 'tx-new-coffee',
      date: '2026-12-19',
      kind: 'expense',
      amount: { minorUnits: 18000, currency: 'COP' },
      accountId: 'acc-cash',
      categoryId: 'food',
      description: 'Café',
    };

    await repo.upsertTransaction(created);
    expect(await repo.getOutboxCount()).toBe(1);

    const afterInsert = await repo.loadSnapshot();
    expect(afterInsert.transactions).toHaveLength(baseCount + 1);
    expect(afterInsert.transactions.find((tx) => tx.id === 'tx-new-coffee')?.amount.minorUnits).toBe(
      18000,
    );

    await repo.upsertTransaction({
      ...created,
      amount: { minorUnits: 22000, currency: 'COP' },
    });
    expect(await repo.getOutboxCount()).toBe(1);
    const afterUpdate = await repo.loadSnapshot();
    expect(afterUpdate.transactions.find((tx) => tx.id === 'tx-new-coffee')?.amount.minorUnits).toBe(
      22000,
    );

    await repo.deleteTransaction('tx-new-coffee');
    expect(await repo.getOutboxCount()).toBe(1);
    const afterDelete = await repo.loadSnapshot();
    expect(afterDelete.transactions).toHaveLength(baseCount);
    expect(afterDelete.transactions.find((tx) => tx.id === 'tx-new-coffee')).toBeUndefined();
  });

  it('updates category budgets', async () => {
    const repo = createMemoryRepository(createSampleSnapshot());
    const snap = await repo.loadSnapshot();
    const food = snap.categories.find((cat) => cat.id === 'food');
    expect(food).toBeDefined();

    await repo.upsertCategory({ ...food!, budgetMinor: 1500000 });

    const updated = await repo.loadSnapshot();
    expect(updated.categories.find((cat) => cat.id === 'food')?.budgetMinor).toBe(1500000);
    expect(await repo.getOutboxCount()).toBe(1);
  });

  it('validates and registers custom currencies alongside exchange rate', async () => {
    const repo = createMemoryRepository(createSampleSnapshot());
    const brl: CurrencyDef = {
      code: 'BRL',
      symbol: 'R$',
      name: 'Real brasileño',
      decimals: 2,
      isCustom: true,
    };

    await repo.addCurrency(brl, 740);

    const updated = await repo.loadSnapshot();
    expect(updated.currencies.some((c) => c.code === 'BRL')).toBe(true);
    expect(updated.rateTable.ratesToBase.BRL).toBe(740);
    expect(await repo.getOutboxCount()).toBe(2);

    await expect(repo.addCurrency(brl, 750)).rejects.toThrow(/Duplicate currency code/);
    await expect(
      repo.addCurrency(
        { code: 'bad', symbol: '!', name: 'Bad', decimals: 2, isCustom: true },
        100,
      ),
    ).rejects.toThrow(/Invalid currency code/);
    await expect(
      repo.addCurrency(
        { code: 'PEN', symbol: 'S/', name: 'Sol peruano', decimals: 2, isCustom: true },
        0,
      ),
    ).rejects.toThrow(/Invalid rateToBase/);
  });

  it('persists preferences, clears sample data keeping visual prefs, and restores sample data', async () => {
    const repo = createMemoryRepository(createSampleSnapshot());
    await repo.savePreferences({
      finish: 'fresh',
      theme: 'dark',
      locale: 'en',
      baseCurrency: 'COP',
      hiddenModules: ['charts', 'debts'],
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
      hiddenModules: ['charts', 'debts'],
      tourCompleted: true,
      isSampleData: false,
    });

    const pureCleared = clearSampleData({
      ...createSampleSnapshot(),
      preferences: {
        finish: 'paper',
        theme: 'dark',
        locale: 'es',
        baseCurrency: 'COP',
        hiddenModules: ['goals'],
        tourCompleted: false,
        isSampleData: true,
      },
    });
    expect(pureCleared.preferences.tourCompleted).toBe(true);
    expect(pureCleared.preferences.isSampleData).toBe(false);
    expect(pureCleared.preferences.hiddenModules).toEqual(['goals']);

    const restored = await repo.restoreSampleData();
    expect(restored.accounts).toHaveLength(6);
    expect(restored.transactions.length).toBeGreaterThanOrEqual(10);
    expect(restored.preferences.isSampleData).toBe(true);
    expect(restored.preferences.finish).toBe('fresh');
    expect(restored.preferences.theme).toBe('dark');
    expect(restored.preferences.locale).toBe('en');
    expect(restored.preferences.hiddenModules).toEqual(['charts', 'debts']);
    expect(await repo.getOutboxCount()).toBe(3);
  });

  it('upserts and deletes debts while recording outbox entries', async () => {
    const repo = createMemoryRepository(createSampleSnapshot());
    const initial = await repo.loadSnapshot();
    const baseCount = initial.debts.length;

    await repo.upsertDebt({
      id: 'debt-car',
      name: 'Crédito vehículo',
      balanceMinor: 18000000,
      currency: 'COP',
      annualRateBps: 1750,
      minimumPaymentMinor: 650000,
    });
    expect(await repo.getOutboxCount()).toBe(1);
    const afterInsert = await repo.loadSnapshot();
    expect(afterInsert.debts).toHaveLength(baseCount + 1);
    expect(afterInsert.debts.find((d) => d.id === 'debt-car')?.annualRateBps).toBe(1750);

    await repo.deleteDebt('debt-car');
    const afterDelete = await repo.loadSnapshot();
    expect(afterDelete.debts).toHaveLength(baseCount);
    expect((await repo.listOutbox()).find((o) => o.id === 'debts:debt-car')?.op).toBe('delete');
  });

  it('creates, updates, and deletes categories while tracking outbox entries', async () => {
    const repo = createMemoryRepository(createSampleSnapshot());
    const initial = await repo.loadSnapshot();
    const baseCount = initial.categories.length;

    await repo.upsertCategory({
      id: 'cat-pets',
      customName: 'Mascotas',
      kind: 'expense',
      colorKey: 'home',
      budgetMinor: 150000,
    });
    const afterInsert = await repo.loadSnapshot();
    expect(afterInsert.categories).toHaveLength(baseCount + 1);
    expect(afterInsert.categories.find((c) => c.id === 'cat-pets')?.customName).toBe('Mascotas');

    await repo.upsertCategory({
      id: 'cat-pets',
      customName: 'Veterinario y mascotas',
      kind: 'expense',
      colorKey: 'health',
      budgetMinor: 200000,
    });
    const afterUpdate = await repo.loadSnapshot();
    expect(afterUpdate.categories.find((c) => c.id === 'cat-pets')?.customName).toBe(
      'Veterinario y mascotas',
    );
    expect(afterUpdate.categories.find((c) => c.id === 'cat-pets')?.colorKey).toBe('health');

    await repo.deleteCategory('cat-pets');
    const afterDelete = await repo.loadSnapshot();
    expect(afterDelete.categories).toHaveLength(baseCount);
    expect((await repo.listOutbox()).find((o) => o.id === 'categories:cat-pets')?.op).toBe('delete');
  });
});

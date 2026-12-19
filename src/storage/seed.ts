import {
  DEFAULT_CURRENCIES,
  type Account,
  type CurrencyCode,
  type DebtItem,
  type ExchangeRateTable,
  type RecurrenceRule,
  type SavingsGoal,
  type Transaction,
} from '../domain/index.js';
import type { AppPreferences, CategoryDef, FinanceSnapshot } from './types.js';

export const DEFAULT_PREFERENCES: AppPreferences = {
  finish: 'paper',
  theme: 'light',
  locale: 'es',
  baseCurrency: 'COP',
  hiddenModules: [],
  tourCompleted: false,
  isSampleData: true,
};

export const DEFAULT_RATE_TABLE: ExchangeRateTable = {
  baseCurrency: 'COP',
  ratesToBase: {
    COP: 1,
    USD: 4100,
    EUR: 4450,
    MXN: 205,
  },
};

export function createDefaultCategories(includeBudgets = true): readonly CategoryDef[] {
  const expenseCategories: readonly CategoryDef[] = [
    {
      id: 'food',
      nameKey: 'cat.food',
      kind: 'expense',
      colorKey: 'food',
      ...(includeBudgets ? { budgetMinor: 1200000 } : {}),
    },
    {
      id: 'traffic',
      nameKey: 'cat.traffic',
      kind: 'expense',
      colorKey: 'traffic',
      ...(includeBudgets ? { budgetMinor: 450000 } : {}),
    },
    {
      id: 'housing',
      nameKey: 'cat.housing',
      kind: 'expense',
      colorKey: 'housing',
      ...(includeBudgets ? { budgetMinor: 2200000 } : {}),
    },
    {
      id: 'home',
      nameKey: 'cat.home',
      kind: 'expense',
      colorKey: 'home',
      ...(includeBudgets ? { budgetMinor: 500000 } : {}),
    },
    {
      id: 'shopping',
      nameKey: 'cat.shopping',
      kind: 'expense',
      colorKey: 'shopping',
      ...(includeBudgets ? { budgetMinor: 600000 } : {}),
    },
    {
      id: 'health',
      nameKey: 'cat.health',
      kind: 'expense',
      colorKey: 'health',
      ...(includeBudgets ? { budgetMinor: 350000 } : {}),
    },
    {
      id: 'fun',
      nameKey: 'cat.fun',
      kind: 'expense',
      colorKey: 'fun',
      ...(includeBudgets ? { budgetMinor: 400000 } : {}),
    },
    {
      id: 'subs',
      nameKey: 'cat.subs',
      kind: 'expense',
      colorKey: 'subs',
      ...(includeBudgets ? { budgetMinor: 180000 } : {}),
    },
  ];

  const incomeCategories: readonly CategoryDef[] = [
    { id: 'salary', nameKey: 'cat.salary', kind: 'income', colorKey: 'salary' },
    { id: 'invest', nameKey: 'cat.invest', kind: 'income', colorKey: 'invest' },
    { id: 'other', nameKey: 'cat.other', kind: 'income', colorKey: 'other' },
  ];

  return [...expenseCategories, ...incomeCategories];
}

function buildRateTableForBase(baseCurrency: CurrencyCode): ExchangeRateTable {
  if (baseCurrency === DEFAULT_RATE_TABLE.baseCurrency) {
    return {
      baseCurrency: DEFAULT_RATE_TABLE.baseCurrency,
      ratesToBase: { ...DEFAULT_RATE_TABLE.ratesToBase },
    };
  }
  const baseFactor = DEFAULT_RATE_TABLE.ratesToBase[baseCurrency];
  if (baseFactor === undefined || !Number.isFinite(baseFactor) || baseFactor <= 0) {
    return {
      baseCurrency,
      ratesToBase: { [baseCurrency]: 1 },
    };
  }
  const ratesToBase: Record<CurrencyCode, number> = {};
  for (const [code, rate] of Object.entries(DEFAULT_RATE_TABLE.ratesToBase)) {
    ratesToBase[code] = code === baseCurrency ? 1 : rate / baseFactor;
  }
  return { baseCurrency, ratesToBase };
}

/** Creates a realistic COP + USD sample dataset anchored to December 2026. */
export function createSampleSnapshot(): FinanceSnapshot {
  const accounts: readonly Account[] = [
    {
      id: 'acc-bank-main',
      name: 'Cuenta nómina',
      kind: 'bank',
      currency: 'COP',
      initialBalanceMinor: 4850000,
    },
    {
      id: 'acc-cash',
      name: 'Efectivo',
      kind: 'cash',
      currency: 'COP',
      initialBalanceMinor: 380000,
    },
    {
      id: 'acc-hy-savings',
      name: 'Cuenta alto rendimiento',
      kind: 'high_yield',
      currency: 'COP',
      initialBalanceMinor: 18500000,
      annualRateBps: 1200,
    },
    {
      id: 'acc-broker-usd',
      name: 'Broker ETF',
      kind: 'investment',
      currency: 'USD',
      initialBalanceMinor: 325000,
    },
    {
      id: 'acc-cc-main',
      name: 'Tarjeta de crédito',
      kind: 'credit_card',
      currency: 'COP',
      initialBalanceMinor: 0,
      creditLimitMinor: 12000000,
      cutoffDay: 14,
      paymentDueDay: 22,
    },
    {
      id: 'acc-debt-edu',
      name: 'Crédito educativo',
      kind: 'debt',
      currency: 'COP',
      initialBalanceMinor: -14500000,
    },
  ];

  const transactions: readonly Transaction[] = [
    {
      id: 'tx-2026-12-01-rent',
      date: '2026-12-01',
      kind: 'expense',
      amount: { minorUnits: 2200000, currency: 'COP' },
      accountId: 'acc-bank-main',
      categoryId: 'housing',
      description: 'Arriendo apartamento',
      recurrenceRuleId: 'rec-rent',
    },
    {
      id: 'tx-2026-12-02-salary-1',
      date: '2026-12-02',
      kind: 'income',
      amount: { minorUnits: 5200000, currency: 'COP' },
      accountId: 'acc-bank-main',
      categoryId: 'salary',
      description: 'Nómina quincena 1',
      recurrenceRuleId: 'rec-salary',
    },
    {
      id: 'tx-2026-12-04-groceries',
      date: '2026-12-04',
      kind: 'expense',
      amount: { minorUnits: 485000, currency: 'COP' },
      accountId: 'acc-cc-main',
      categoryId: 'food',
      description: 'Mercado mensual',
    },
    {
      id: 'tx-2026-12-05-utilities',
      date: '2026-12-05',
      kind: 'expense',
      amount: { minorUnits: 265000, currency: 'COP' },
      accountId: 'acc-bank-main',
      categoryId: 'home',
      description: 'Servicios públicos',
    },
    {
      id: 'tx-2026-12-07-transfer-hy',
      date: '2026-12-07',
      kind: 'transfer',
      amount: { minorUnits: 1200000, currency: 'COP' },
      accountId: 'acc-bank-main',
      destinationAccountId: 'acc-hy-savings',
      description: 'Aporte fondo alto rendimiento',
    },
    {
      id: 'tx-2026-12-09-streaming',
      date: '2026-12-09',
      kind: 'expense',
      amount: { minorUnits: 45900, currency: 'COP' },
      accountId: 'acc-cc-main',
      categoryId: 'subs',
      description: 'Suscripción streaming',
      recurrenceRuleId: 'rec-streaming',
    },
    {
      id: 'tx-2026-12-10-transport',
      date: '2026-12-10',
      kind: 'expense',
      amount: { minorUnits: 140000, currency: 'COP' },
      accountId: 'acc-cash',
      categoryId: 'traffic',
      description: 'Gasolina y peajes',
    },
    {
      id: 'tx-2026-12-11-health',
      date: '2026-12-11',
      kind: 'expense',
      amount: { minorUnits: 185000, currency: 'COP' },
      accountId: 'acc-cc-main',
      categoryId: 'health',
      description: 'Farmacia y consulta',
    },
    {
      id: 'tx-2026-12-12-transfer-etf',
      date: '2026-12-12',
      kind: 'transfer',
      amount: { minorUnits: 1230000, currency: 'COP' },
      accountId: 'acc-bank-main',
      destinationAccountId: 'acc-broker-usd',
      destinationAmount: { minorUnits: 30000, currency: 'USD' },
      description: 'Compra mensual ETF',
    },
    {
      id: 'tx-2026-12-13-dinner',
      date: '2026-12-13',
      kind: 'expense',
      amount: { minorUnits: 165000, currency: 'COP' },
      accountId: 'acc-cc-main',
      categoryId: 'fun',
      description: 'Cena familiar',
    },
    {
      id: 'tx-2026-12-16-shopping',
      date: '2026-12-16',
      kind: 'expense',
      amount: { minorUnits: 320000, currency: 'COP' },
      accountId: 'acc-cc-main',
      categoryId: 'shopping',
      description: 'Regalos de fin de año',
    },
    {
      id: 'tx-2026-12-18-salary-2',
      date: '2026-12-18',
      kind: 'income',
      amount: { minorUnits: 5200000, currency: 'COP' },
      accountId: 'acc-bank-main',
      categoryId: 'salary',
      description: 'Nómina quincena 2',
    },
  ];

  const goals: readonly SavingsGoal[] = [
    {
      id: 'goal-emergency',
      name: 'Fondo 6 meses',
      targetMinor: 24000000,
      currentMinor: 19700000,
      monthlyContributionMinor: 1200000,
      currency: 'COP',
    },
    {
      id: 'goal-trip',
      name: 'Viaje familiar',
      targetMinor: 8500000,
      currentMinor: 3100000,
      monthlyContributionMinor: 600000,
      currency: 'COP',
    },
  ];

  const recurrences: readonly RecurrenceRule[] = [
    {
      id: 'rec-salary',
      frequency: 'monthly',
      startDate: '2026-01-01',
      dayOfMonth: 1,
      active: true,
      template: {
        kind: 'income',
        amount: { minorUnits: 5200000, currency: 'COP' },
        accountId: 'acc-bank-main',
        categoryId: 'salary',
        description: 'Nómina mensual',
      },
    },
    {
      id: 'rec-rent',
      frequency: 'monthly',
      startDate: '2026-01-01',
      dayOfMonth: 1,
      active: true,
      template: {
        kind: 'expense',
        amount: { minorUnits: 2200000, currency: 'COP' },
        accountId: 'acc-bank-main',
        categoryId: 'housing',
        description: 'Arriendo apartamento',
      },
    },
    {
      id: 'rec-streaming',
      frequency: 'monthly',
      startDate: '2026-06-09',
      dayOfMonth: 9,
      active: true,
      template: {
        kind: 'expense',
        amount: { minorUnits: 45900, currency: 'COP' },
        accountId: 'acc-cc-main',
        categoryId: 'subs',
        description: 'Suscripción streaming',
      },
    },
  ];

  const debts: readonly DebtItem[] = [
    {
      id: 'debt-edu',
      name: 'Crédito educativo',
      balanceMinor: 14500000,
      currency: 'COP',
      annualRateBps: 1450,
      minimumPaymentMinor: 520000,
    },
    {
      id: 'debt-card-installments',
      name: 'Tarjeta cuotas',
      balanceMinor: 3200000,
      currency: 'COP',
      annualRateBps: 2890,
      minimumPaymentMinor: 240000,
    },
  ];

  return {
    accounts,
    transactions,
    categories: createDefaultCategories(true),
    goals,
    recurrences,
    debts,
    currencies: DEFAULT_CURRENCIES.map((currency) => ({ ...currency })),
    rateTable: {
      baseCurrency: DEFAULT_RATE_TABLE.baseCurrency,
      ratesToBase: { ...DEFAULT_RATE_TABLE.ratesToBase },
    },
    preferences: {
      ...DEFAULT_PREFERENCES,
      hiddenModules: [...DEFAULT_PREFERENCES.hiddenModules],
    },
  };
}

/** Creates an empty workspace snapshot keeping default categories, currencies, and rate table. */
export function createEmptySnapshot(
  baseCurrency?: CurrencyCode,
  prevPrefs?: Partial<AppPreferences>,
): FinanceSnapshot {
  const resolvedBase = baseCurrency ?? prevPrefs?.baseCurrency ?? DEFAULT_PREFERENCES.baseCurrency;
  const preferences: AppPreferences = {
    finish: prevPrefs?.finish ?? DEFAULT_PREFERENCES.finish,
    theme: prevPrefs?.theme ?? DEFAULT_PREFERENCES.theme,
    locale: prevPrefs?.locale ?? DEFAULT_PREFERENCES.locale,
    baseCurrency: resolvedBase,
    hiddenModules: prevPrefs?.hiddenModules ? [...prevPrefs.hiddenModules] : [],
    tourCompleted: prevPrefs?.tourCompleted ?? DEFAULT_PREFERENCES.tourCompleted,
    isSampleData: false,
  };

  return {
    accounts: [],
    transactions: [],
    categories: createDefaultCategories(false),
    goals: [],
    recurrences: [],
    debts: [],
    currencies: DEFAULT_CURRENCIES.map((currency) => ({ ...currency })),
    rateTable: buildRateTableForBase(resolvedBase),
    preferences,
  };
}

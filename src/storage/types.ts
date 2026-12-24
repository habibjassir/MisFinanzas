import type {
  Account,
  CurrencyCode,
  CurrencyDef,
  DebtItem,
  ExchangeRateTable,
  RecurrenceRule,
  SavingsGoal,
  Transaction,
} from '../domain/index.js';

export type FinishMode = 'paper' | 'fresh';

export type ThemeMode = 'light' | 'dark';

export type AppLocale = 'es' | 'en';

export type OptionalModuleId = 'investments' | 'debts' | 'goals' | 'charts';

export type CategoryColorKey =
  | 'food'
  | 'traffic'
  | 'housing'
  | 'home'
  | 'shopping'
  | 'health'
  | 'fun'
  | 'subs'
  | 'salary'
  | 'invest'
  | 'other';

export interface CategoryDef {
  readonly id: string;
  readonly nameKey?: string;
  readonly customName?: string;
  readonly kind: 'expense' | 'income';
  readonly colorKey: CategoryColorKey;
  readonly iconKey?: string;
  readonly budgetMinor?: number;
}

export interface AppPreferences {
  readonly finish: FinishMode;
  readonly theme: ThemeMode;
  readonly locale: AppLocale;
  readonly baseCurrency: CurrencyCode;
  readonly hiddenModules: readonly OptionalModuleId[];
  readonly tourCompleted: boolean;
  readonly isSampleData: boolean;
}

export interface SyncOutboxItem {
  readonly id: string;
  readonly entity: string;
  readonly entityId: string;
  readonly op: 'upsert' | 'delete';
  readonly updatedAt: string;
}

export interface FinanceSnapshot {
  readonly accounts: readonly Account[];
  readonly transactions: readonly Transaction[];
  readonly categories: readonly CategoryDef[];
  readonly goals: readonly SavingsGoal[];
  readonly recurrences: readonly RecurrenceRule[];
  readonly debts: readonly DebtItem[];
  readonly currencies: readonly CurrencyDef[];
  readonly rateTable: ExchangeRateTable;
  readonly preferences: AppPreferences;
}

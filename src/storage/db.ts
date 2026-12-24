import Dexie, { type Table } from 'dexie';
import type {
  Account,
  CurrencyDef,
  DebtItem,
  RecurrenceRule,
  SavingsGoal,
  Transaction,
} from '../domain/index.js';
import type { CategoryDef, SyncOutboxItem } from './types.js';

export interface MetaRecord {
  readonly key: string;
  readonly value: unknown;
}

export class MisFinanzasDB extends Dexie {
  accounts!: Table<Account, string>;
  transactions!: Table<Transaction, string>;
  categories!: Table<CategoryDef, string>;
  goals!: Table<SavingsGoal, string>;
  recurrences!: Table<RecurrenceRule, string>;
  debts!: Table<DebtItem, string>;
  currencies!: Table<CurrencyDef, string>;
  meta!: Table<MetaRecord, string>;
  syncOutbox!: Table<SyncOutboxItem, string>;

  constructor(name = 'misfinanzas') {
    super(name);
    this.version(1).stores({
      accounts: 'id, kind, currency',
      transactions: 'id, date, kind, accountId, categoryId',
      categories: 'id, kind',
      goals: 'id, currency',
      recurrences: 'id, frequency, active',
      debts: 'id, currency',
      currencies: 'code',
      meta: 'key',
      syncOutbox: 'id, entity, updatedAt',
    });
  }
}

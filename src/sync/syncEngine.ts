import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  Account,
  AccountKind,
  CurrencyDecimals,
  CurrencyDef,
  DebtItem,
  ExchangeRateTable,
  InstallmentInfo,
  RecurrenceFrequency,
  RecurrenceRule,
  RecurrenceRuleTemplate,
  SavingsGoal,
  Transaction,
  TransactionKind,
} from '../domain/index.js';
import type { FinanceRepository } from '../storage/repository.js';
import type {
  AppLocale,
  AppPreferences,
  CategoryColorKey,
  CategoryDef,
  FinanceSnapshot,
  FinishMode,
  OptionalModuleId,
  SyncOutboxItem,
  ThemeMode,
} from '../storage/types.js';
import { mergeEntityCollections } from './conflict.js';
import type { CollectionMergeResult, VersionedEntity } from './contracts.js';

const BASELINE_TIMESTAMP = '1970-01-01T00:00:00.000Z';
const SINGLETON_ID = 'default';
const PAGE_SIZE = 1000;

export interface CloudDataset {
  readonly accounts: readonly VersionedEntity<Account>[];
  readonly transactions: readonly VersionedEntity<Transaction>[];
  readonly categories: readonly VersionedEntity<CategoryDef>[];
  readonly goals: readonly VersionedEntity<SavingsGoal>[];
  readonly recurrences: readonly VersionedEntity<RecurrenceRule>[];
  readonly debts: readonly VersionedEntity<DebtItem>[];
  readonly currencies: readonly VersionedEntity<CurrencyDef>[];
  readonly preferences: VersionedEntity<AppPreferences> | null;
  readonly rateTable: VersionedEntity<ExchangeRateTable> | null;
}

export interface RemoteSyncTransport {
  pullAll(ownerId: string): Promise<CloudDataset>;
  pushChanges(ownerId: string, dataset: CloudDataset): Promise<void>;
}

export type CloudSyncResult =
  | {
      readonly ok: true;
      readonly pushedCount: number;
      readonly pulledCount: number;
      readonly conflictsResolved: number;
      readonly syncedAt: string;
    }
  | { readonly ok: false; readonly error: string };

interface BaseRow {
  readonly owner_id: string;
  readonly updated_at: string;
  readonly deleted_at: string | null;
}

interface CurrencyRow extends BaseRow {
  readonly code: string;
  readonly symbol: string;
  readonly name: string;
  readonly decimals: number;
  readonly is_custom: boolean;
}

interface AccountRow extends BaseRow {
  readonly id: string;
  readonly name: string;
  readonly kind: AccountKind;
  readonly currency: string;
  readonly initial_balance_minor: number | string;
  readonly credit_limit_minor: number | string | null;
  readonly cutoff_day: number | null;
  readonly payment_due_day: number | null;
  readonly annual_rate_bps: number | null;
  readonly logo_url?: string | null;
}

interface CategoryRow extends BaseRow {
  readonly id: string;
  readonly name_key: string | null;
  readonly custom_name: string | null;
  readonly kind: 'expense' | 'income';
  readonly color_key: CategoryColorKey;
  readonly icon_key?: string | null;
  readonly budget_minor: number | string | null;
}

interface TransactionRow extends BaseRow {
  readonly id: string;
  readonly date: string;
  readonly kind: TransactionKind;
  readonly minor_units: number | string;
  readonly currency: string;
  readonly account_id: string;
  readonly destination_account_id: string | null;
  readonly destination_minor_units: number | string | null;
  readonly destination_currency: string | null;
  readonly category_id: string | null;
  readonly description: string;
  readonly installment: InstallmentInfo | null;
  readonly recurrence_rule_id: string | null;
}

interface GoalRow extends BaseRow {
  readonly id: string;
  readonly name: string;
  readonly target_minor: number | string;
  readonly current_minor: number | string;
  readonly monthly_contribution_minor: number | string;
  readonly currency: string;
}

interface RecurrenceRow extends BaseRow {
  readonly id: string;
  readonly frequency: RecurrenceFrequency;
  readonly start_date: string;
  readonly end_date: string | null;
  readonly day_of_month: number | null;
  readonly active: boolean;
  readonly template: RecurrenceRuleTemplate;
}

interface DebtRow extends BaseRow {
  readonly id: string;
  readonly name: string;
  readonly balance_minor: number | string;
  readonly currency: string;
  readonly annual_rate_bps: number;
  readonly minimum_payment_minor: number | string;
}

interface PreferencesRow extends BaseRow {
  readonly finish: FinishMode;
  readonly theme: ThemeMode;
  readonly locale: AppLocale;
  readonly base_currency: string;
  readonly hidden_modules: readonly OptionalModuleId[];
  readonly tour_completed: boolean;
  readonly is_sample_data: boolean;
}

interface RateTableRow extends BaseRow {
  readonly base_currency: string;
  readonly rates_to_base: Readonly<Record<string, number>>;
}

function toSafeInt(value: number | string, field: string): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isSafeInteger(numeric)) {
    throw new Error(`Invalid integer value for ${field}: ${String(value)}`);
  }
  return numeric;
}

function toOptionalSafeInt(value: number | string | null, field: string): number | undefined {
  if (value === null) {
    return undefined;
  }
  return toSafeInt(value, field);
}

function toCurrencyDecimals(value: number): CurrencyDecimals {
  if (value === 0 || value === 1 || value === 2 || value === 3 || value === 4) {
    return value;
  }
  throw new Error(`Invalid currency decimals: ${String(value)}`);
}

function toVersioned<T>(id: string, row: BaseRow, payload: T): VersionedEntity<T> {
  return {
    id,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    payload,
  };
}

function currencyFromRow(row: CurrencyRow): VersionedEntity<CurrencyDef> {
  return toVersioned(row.code, row, {
    code: row.code,
    symbol: row.symbol,
    name: row.name,
    decimals: toCurrencyDecimals(row.decimals),
    isCustom: row.is_custom,
  });
}

function currencyToRow(ownerId: string, entity: VersionedEntity<CurrencyDef>): CurrencyRow {
  return {
    owner_id: ownerId,
    code: entity.payload.code,
    symbol: entity.payload.symbol,
    name: entity.payload.name,
    decimals: entity.payload.decimals,
    is_custom: entity.payload.isCustom,
    updated_at: entity.updatedAt,
    deleted_at: entity.deletedAt ?? null,
  };
}

function accountFromRow(row: AccountRow): VersionedEntity<Account> {
  const creditLimitMinor = toOptionalSafeInt(row.credit_limit_minor, 'accounts.credit_limit_minor');
  return toVersioned(row.id, row, {
    id: row.id,
    name: row.name,
    kind: row.kind,
    currency: row.currency,
    initialBalanceMinor: toSafeInt(row.initial_balance_minor, 'accounts.initial_balance_minor'),
    ...(creditLimitMinor !== undefined ? { creditLimitMinor } : {}),
    ...(row.cutoff_day !== null ? { cutoffDay: row.cutoff_day } : {}),
    ...(row.payment_due_day !== null ? { paymentDueDay: row.payment_due_day } : {}),
    ...(row.annual_rate_bps !== null ? { annualRateBps: row.annual_rate_bps } : {}),
    ...(typeof row.logo_url === 'string' && row.logo_url.length > 0 ? { logo: row.logo_url } : {}),
  });
}

function accountToRow(ownerId: string, entity: VersionedEntity<Account>): AccountRow {
  return {
    owner_id: ownerId,
    id: entity.payload.id,
    name: entity.payload.name,
    kind: entity.payload.kind,
    currency: entity.payload.currency,
    initial_balance_minor: entity.payload.initialBalanceMinor,
    credit_limit_minor: entity.payload.creditLimitMinor ?? null,
    cutoff_day: entity.payload.cutoffDay ?? null,
    payment_due_day: entity.payload.paymentDueDay ?? null,
    annual_rate_bps: entity.payload.annualRateBps ?? null,
    ...(entity.payload.logo !== undefined ? { logo_url: entity.payload.logo } : {}),
    updated_at: entity.updatedAt,
    deleted_at: entity.deletedAt ?? null,
  };
}

function categoryFromRow(row: CategoryRow): VersionedEntity<CategoryDef> {
  const budgetMinor = toOptionalSafeInt(row.budget_minor, 'categories.budget_minor');
  return toVersioned(row.id, row, {
    id: row.id,
    ...(row.name_key !== null ? { nameKey: row.name_key } : {}),
    ...(row.custom_name !== null ? { customName: row.custom_name } : {}),
    kind: row.kind,
    colorKey: row.color_key,
    ...(typeof row.icon_key === 'string' && row.icon_key.length > 0 ? { iconKey: row.icon_key } : {}),
    ...(budgetMinor !== undefined ? { budgetMinor } : {}),
  });
}

function categoryToRow(ownerId: string, entity: VersionedEntity<CategoryDef>): CategoryRow {
  return {
    owner_id: ownerId,
    id: entity.payload.id,
    name_key: entity.payload.nameKey ?? null,
    custom_name: entity.payload.customName ?? null,
    kind: entity.payload.kind,
    color_key: entity.payload.colorKey,
    ...(entity.payload.iconKey !== undefined ? { icon_key: entity.payload.iconKey } : {}),
    budget_minor: entity.payload.budgetMinor ?? null,
    updated_at: entity.updatedAt,
    deleted_at: entity.deletedAt ?? null,
  };
}

function transactionFromRow(row: TransactionRow): VersionedEntity<Transaction> {
  const destMinor = toOptionalSafeInt(
    row.destination_minor_units,
    'transactions.destination_minor_units',
  );
  const destinationAmount =
    destMinor !== undefined && row.destination_currency !== null
      ? { minorUnits: destMinor, currency: row.destination_currency }
      : undefined;

  return toVersioned(row.id, row, {
    id: row.id,
    date: row.date,
    kind: row.kind,
    amount: {
      minorUnits: toSafeInt(row.minor_units, 'transactions.minor_units'),
      currency: row.currency,
    },
    accountId: row.account_id,
    ...(row.destination_account_id !== null
      ? { destinationAccountId: row.destination_account_id }
      : {}),
    ...(destinationAmount !== undefined ? { destinationAmount } : {}),
    ...(row.category_id !== null ? { categoryId: row.category_id } : {}),
    description: row.description,
    ...(row.installment !== null ? { installment: row.installment } : {}),
    ...(row.recurrence_rule_id !== null ? { recurrenceRuleId: row.recurrence_rule_id } : {}),
  });
}

function transactionToRow(
  ownerId: string,
  entity: VersionedEntity<Transaction>,
): TransactionRow {
  return {
    owner_id: ownerId,
    id: entity.payload.id,
    date: entity.payload.date,
    kind: entity.payload.kind,
    minor_units: entity.payload.amount.minorUnits,
    currency: entity.payload.amount.currency,
    account_id: entity.payload.accountId,
    destination_account_id: entity.payload.destinationAccountId ?? null,
    destination_minor_units: entity.payload.destinationAmount?.minorUnits ?? null,
    destination_currency: entity.payload.destinationAmount?.currency ?? null,
    category_id: entity.payload.categoryId ?? null,
    description: entity.payload.description,
    installment: entity.payload.installment ?? null,
    recurrence_rule_id: entity.payload.recurrenceRuleId ?? null,
    updated_at: entity.updatedAt,
    deleted_at: entity.deletedAt ?? null,
  };
}

function goalFromRow(row: GoalRow): VersionedEntity<SavingsGoal> {
  return toVersioned(row.id, row, {
    id: row.id,
    name: row.name,
    targetMinor: toSafeInt(row.target_minor, 'goals.target_minor'),
    currentMinor: toSafeInt(row.current_minor, 'goals.current_minor'),
    monthlyContributionMinor: toSafeInt(
      row.monthly_contribution_minor,
      'goals.monthly_contribution_minor',
    ),
    currency: row.currency,
  });
}

function goalToRow(ownerId: string, entity: VersionedEntity<SavingsGoal>): GoalRow {
  return {
    owner_id: ownerId,
    id: entity.payload.id,
    name: entity.payload.name,
    target_minor: entity.payload.targetMinor,
    current_minor: entity.payload.currentMinor,
    monthly_contribution_minor: entity.payload.monthlyContributionMinor,
    currency: entity.payload.currency,
    updated_at: entity.updatedAt,
    deleted_at: entity.deletedAt ?? null,
  };
}

function recurrenceFromRow(row: RecurrenceRow): VersionedEntity<RecurrenceRule> {
  return toVersioned(row.id, row, {
    id: row.id,
    frequency: row.frequency,
    startDate: row.start_date,
    ...(row.end_date !== null ? { endDate: row.end_date } : {}),
    ...(row.day_of_month !== null ? { dayOfMonth: row.day_of_month } : {}),
    active: row.active,
    template: row.template,
  });
}

function recurrenceToRow(
  ownerId: string,
  entity: VersionedEntity<RecurrenceRule>,
): RecurrenceRow {
  return {
    owner_id: ownerId,
    id: entity.payload.id,
    frequency: entity.payload.frequency,
    start_date: entity.payload.startDate,
    end_date: entity.payload.endDate ?? null,
    day_of_month: entity.payload.dayOfMonth ?? null,
    active: entity.payload.active,
    template: entity.payload.template,
    updated_at: entity.updatedAt,
    deleted_at: entity.deletedAt ?? null,
  };
}

function debtFromRow(row: DebtRow): VersionedEntity<DebtItem> {
  return toVersioned(row.id, row, {
    id: row.id,
    name: row.name,
    balanceMinor: toSafeInt(row.balance_minor, 'debts.balance_minor'),
    currency: row.currency,
    annualRateBps: row.annual_rate_bps,
    minimumPaymentMinor: toSafeInt(row.minimum_payment_minor, 'debts.minimum_payment_minor'),
  });
}

function debtToRow(ownerId: string, entity: VersionedEntity<DebtItem>): DebtRow {
  return {
    owner_id: ownerId,
    id: entity.payload.id,
    name: entity.payload.name,
    balance_minor: entity.payload.balanceMinor,
    currency: entity.payload.currency,
    annual_rate_bps: entity.payload.annualRateBps,
    minimum_payment_minor: entity.payload.minimumPaymentMinor,
    updated_at: entity.updatedAt,
    deleted_at: entity.deletedAt ?? null,
  };
}

function preferencesFromRow(row: PreferencesRow): VersionedEntity<AppPreferences> {
  return toVersioned(SINGLETON_ID, row, {
    finish: row.finish,
    theme: row.theme,
    locale: row.locale,
    baseCurrency: row.base_currency,
    hiddenModules: [...row.hidden_modules],
    tourCompleted: row.tour_completed,
    isSampleData: row.is_sample_data,
  });
}

function preferencesToRow(
  ownerId: string,
  entity: VersionedEntity<AppPreferences>,
): PreferencesRow {
  return {
    owner_id: ownerId,
    finish: entity.payload.finish,
    theme: entity.payload.theme,
    locale: entity.payload.locale,
    base_currency: entity.payload.baseCurrency,
    hidden_modules: [...entity.payload.hiddenModules],
    tour_completed: entity.payload.tourCompleted,
    is_sample_data: entity.payload.isSampleData,
    updated_at: entity.updatedAt,
    deleted_at: entity.deletedAt ?? null,
  };
}

function rateTableFromRow(row: RateTableRow): VersionedEntity<ExchangeRateTable> {
  return toVersioned(SINGLETON_ID, row, {
    baseCurrency: row.base_currency,
    ratesToBase: { ...row.rates_to_base },
  });
}

function rateTableToRow(
  ownerId: string,
  entity: VersionedEntity<ExchangeRateTable>,
): RateTableRow {
  return {
    owner_id: ownerId,
    base_currency: entity.payload.baseCurrency,
    rates_to_base: { ...entity.payload.ratesToBase },
    updated_at: entity.updatedAt,
    deleted_at: entity.deletedAt ?? null,
  };
}

function assertNoError(table: string, error: { readonly message: string } | null): void {
  if (error !== null) {
    throw new Error(`Cloud sync error on "${table}": ${error.message}`);
  }
}

async function selectTableRows<TRow>(
  client: SupabaseClient,
  table: string,
  ownerId: string,
  orderColumn: string = 'id',
): Promise<readonly TRow[]> {
  const rows: TRow[] = [];
  let from = 0;

  while (true) {
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await client
      .from(table)
      .select('*')
      .eq('owner_id', ownerId)
      .order('owner_id', { ascending: true })
      .order(orderColumn, { ascending: true })
      .range(from, to);
    assertNoError(table, error);
    const page = (data ?? []) as readonly TRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) {
      break;
    }
    from += PAGE_SIZE;
  }

  return rows;
}

async function selectSingletonRow<TRow>(
  client: SupabaseClient,
  table: string,
  ownerId: string,
): Promise<TRow | null> {
  const { data, error } = await client
    .from(table)
    .select('*')
    .eq('owner_id', ownerId)
    .maybeSingle();
  assertNoError(table, error);
  return (data ?? null) as TRow | null;
}

async function upsertTableRows<TRow extends object>(
  client: SupabaseClient,
  table: string,
  rows: readonly TRow[],
  onConflict: string,
): Promise<void> {
  if (rows.length === 0) {
    return;
  }
  const { error } = await client.from(table).upsert([...rows], { onConflict });
  assertNoError(table, error);
}

/** Creates a Supabase-backed RemoteSyncTransport mapped to the Postgres RLS schema. */
export function createSupabaseTransport(client: SupabaseClient): RemoteSyncTransport {
  return {
    async pullAll(ownerId: string): Promise<CloudDataset> {
      const [
        accountRows,
        transactionRows,
        categoryRows,
        goalRows,
        recurrenceRows,
        debtRows,
        currencyRows,
        preferencesRow,
        rateTableRow,
      ] = await Promise.all([
        selectTableRows<AccountRow>(client, 'accounts', ownerId),
        selectTableRows<TransactionRow>(client, 'transactions', ownerId),
        selectTableRows<CategoryRow>(client, 'categories', ownerId),
        selectTableRows<GoalRow>(client, 'goals', ownerId),
        selectTableRows<RecurrenceRow>(client, 'recurrences', ownerId),
        selectTableRows<DebtRow>(client, 'debts', ownerId),
        selectTableRows<CurrencyRow>(client, 'currencies', ownerId, 'code'),
        selectSingletonRow<PreferencesRow>(client, 'preferences', ownerId),
        selectSingletonRow<RateTableRow>(client, 'rate_tables', ownerId),
      ]);

      return {
        accounts: accountRows.map(accountFromRow),
        transactions: transactionRows.map(transactionFromRow),
        categories: categoryRows.map(categoryFromRow),
        goals: goalRows.map(goalFromRow),
        recurrences: recurrenceRows.map(recurrenceFromRow),
        debts: debtRows.map(debtFromRow),
        currencies: currencyRows.map(currencyFromRow),
        preferences: preferencesRow !== null ? preferencesFromRow(preferencesRow) : null,
        rateTable: rateTableRow !== null ? rateTableFromRow(rateTableRow) : null,
      };
    },

    async pushChanges(ownerId: string, dataset: CloudDataset): Promise<void> {
      await Promise.all([
        upsertTableRows(
          client,
          'currencies',
          dataset.currencies.map((item) => currencyToRow(ownerId, item)),
          'owner_id,code',
        ),
        upsertTableRows(
          client,
          'accounts',
          dataset.accounts.map((item) => accountToRow(ownerId, item)),
          'owner_id,id',
        ),
        upsertTableRows(
          client,
          'categories',
          dataset.categories.map((item) => categoryToRow(ownerId, item)),
          'owner_id,id',
        ),
        upsertTableRows(
          client,
          'transactions',
          dataset.transactions.map((item) => transactionToRow(ownerId, item)),
          'owner_id,id',
        ),
        upsertTableRows(
          client,
          'goals',
          dataset.goals.map((item) => goalToRow(ownerId, item)),
          'owner_id,id',
        ),
        upsertTableRows(
          client,
          'recurrences',
          dataset.recurrences.map((item) => recurrenceToRow(ownerId, item)),
          'owner_id,id',
        ),
        upsertTableRows(
          client,
          'debts',
          dataset.debts.map((item) => debtToRow(ownerId, item)),
          'owner_id,id',
        ),
        upsertTableRows(
          client,
          'preferences',
          dataset.preferences !== null ? [preferencesToRow(ownerId, dataset.preferences)] : [],
          'owner_id',
        ),
        upsertTableRows(
          client,
          'rate_tables',
          dataset.rateTable !== null ? [rateTableToRow(ownerId, dataset.rateTable)] : [],
          'owner_id',
        ),
      ]);
    },
  };
}

function canonicalPayloadKey(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? 'null' : canonicalPayloadKey(item))).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const entries: string[] = [];
  for (const key of keys) {
    const entry = record[key];
    if (entry !== undefined) {
      entries.push(`${JSON.stringify(key)}:${canonicalPayloadKey(entry)}`);
    }
  }
  return `{${entries.join(',')}}`;
}

function indexOutboxByEntity(
  outbox: readonly SyncOutboxItem[],
): Map<string, Map<string, SyncOutboxItem>> {
  const grouped = new Map<string, Map<string, SyncOutboxItem>>();
  for (const item of outbox) {
    let byId = grouped.get(item.entity);
    if (byId === undefined) {
      byId = new Map<string, SyncOutboxItem>();
      grouped.set(item.entity, byId);
    }
    const prev = byId.get(item.entityId);
    if (prev === undefined || Date.parse(item.updatedAt) >= Date.parse(prev.updatedAt)) {
      byId.set(item.entityId, item);
    }
  }
  return grouped;
}

function buildLocalVersionedCollection<T>(
  activeItems: readonly T[],
  getId: (item: T) => string,
  entityOutbox: ReadonlyMap<string, SyncOutboxItem> | undefined,
  remoteItems: readonly VersionedEntity<T>[],
): readonly VersionedEntity<T>[] {
  const remoteById = new Map<string, VersionedEntity<T>>(
    remoteItems.map((entry) => [entry.id, entry]),
  );
  const activeIds = new Set<string>();
  const result: VersionedEntity<T>[] = [];

  for (const payload of activeItems) {
    const id = getId(payload);
    activeIds.add(id);
    const outboxEntry = entityOutbox?.get(id);
    const remoteEntry = remoteById.get(id);

    if (outboxEntry !== undefined && outboxEntry.op === 'upsert') {
      result.push({ id, updatedAt: outboxEntry.updatedAt, deletedAt: null, payload });
      continue;
    }

    if (
      remoteEntry !== undefined &&
      (remoteEntry.deletedAt === undefined || remoteEntry.deletedAt === null) &&
      canonicalPayloadKey(payload) === canonicalPayloadKey(remoteEntry.payload)
    ) {
      result.push({ id, updatedAt: remoteEntry.updatedAt, deletedAt: null, payload });
      continue;
    }

    result.push({ id, updatedAt: BASELINE_TIMESTAMP, deletedAt: null, payload });
  }

  if (entityOutbox !== undefined) {
    for (const [id, outboxEntry] of entityOutbox.entries()) {
      if (outboxEntry.op !== 'delete' || activeIds.has(id)) {
        continue;
      }
      const remoteEntry = remoteById.get(id);
      if (remoteEntry !== undefined) {
        result.push({
          id,
          updatedAt: outboxEntry.updatedAt,
          deletedAt: outboxEntry.updatedAt,
          payload: remoteEntry.payload,
        });
      }
    }
  }

  return result;
}

function activePayloads<T>(entries: readonly VersionedEntity<T>[]): T[] {
  return entries
    .filter((entry) => entry.deletedAt === undefined || entry.deletedAt === null)
    .map((entry) => entry.payload);
}

function hasDelta(dataset: CloudDataset): boolean {
  return (
    dataset.accounts.length > 0 ||
    dataset.transactions.length > 0 ||
    dataset.categories.length > 0 ||
    dataset.goals.length > 0 ||
    dataset.recurrences.length > 0 ||
    dataset.debts.length > 0 ||
    dataset.currencies.length > 0 ||
    dataset.preferences !== null ||
    dataset.rateTable !== null
  );
}

function summarizeResults(
  results: readonly CollectionMergeResult<unknown>[],
): { readonly pushedCount: number; readonly pulledCount: number; readonly conflictsResolved: number } {
  let pushedCount = 0;
  let pulledCount = 0;
  let conflictsResolved = 0;

  for (const res of results) {
    pushedCount += res.toPush.length;
    pulledCount += res.toPull.length;
    conflictsResolved += res.conflictsResolved;
  }

  return { pushedCount, pulledCount, conflictsResolved };
}

function reconcileConcurrentCollection<T>(params: {
  readonly mergedItems: readonly T[];
  readonly initialLocalItems: readonly T[];
  readonly latestLocalItems: readonly T[];
  readonly getId: (item: T) => string;
  readonly initialOutboxMap: ReadonlyMap<string, string>;
  readonly latestEntityOutbox: ReadonlyMap<string, SyncOutboxItem> | undefined;
  readonly dirtyOutboxIds: Set<string>;
}): T[] {
  const {
    mergedItems,
    initialLocalItems,
    latestLocalItems,
    getId,
    initialOutboxMap,
    latestEntityOutbox,
    dirtyOutboxIds,
  } = params;

  const initialById = new Map<string, T>(initialLocalItems.map((item) => [getId(item), item]));
  const latestById = new Map<string, T>(latestLocalItems.map((item) => [getId(item), item]));
  const resultById = new Map<string, T>(mergedItems.map((item) => [getId(item), item]));

  const candidateIds = new Set<string>([
    ...initialById.keys(),
    ...latestById.keys(),
    ...(latestEntityOutbox !== undefined ? latestEntityOutbox.keys() : []),
  ]);

  for (const id of candidateIds) {
    const initialItem = initialById.get(id);
    const latestItem = latestById.get(id);
    const latestOutboxEntry = latestEntityOutbox?.get(id);
    const initialUpdatedAt =
      latestOutboxEntry !== undefined ? initialOutboxMap.get(latestOutboxEntry.id) : undefined;
    const outboxChanged =
      latestOutboxEntry !== undefined &&
      (initialUpdatedAt === undefined || latestOutboxEntry.updatedAt !== initialUpdatedAt);
    const payloadChanged =
      initialItem === undefined
        ? latestItem !== undefined
        : latestItem === undefined ||
          canonicalPayloadKey(latestItem) !== canonicalPayloadKey(initialItem);

    if (!outboxChanged && !payloadChanged) {
      continue;
    }

    if (latestOutboxEntry !== undefined) {
      dirtyOutboxIds.add(latestOutboxEntry.id);
    }

    if (latestItem !== undefined) {
      resultById.set(id, latestItem);
    } else if (initialItem !== undefined) {
      resultById.delete(id);
    } else if (outboxChanged && latestOutboxEntry?.op === 'delete') {
      resultById.delete(id);
    }
  }

  return [...resultById.values()];
}

function reconcileConcurrentSingleton<T>(params: {
  readonly mergedValue: T;
  readonly initialLocalValue: T;
  readonly latestLocalValue: T;
  readonly initialOutboxMap: ReadonlyMap<string, string>;
  readonly latestEntityOutbox: ReadonlyMap<string, SyncOutboxItem> | undefined;
  readonly dirtyOutboxIds: Set<string>;
}): T {
  const {
    mergedValue,
    initialLocalValue,
    latestLocalValue,
    initialOutboxMap,
    latestEntityOutbox,
    dirtyOutboxIds,
  } = params;

  const latestOutboxEntry = latestEntityOutbox?.get(SINGLETON_ID);
  const initialUpdatedAt =
    latestOutboxEntry !== undefined ? initialOutboxMap.get(latestOutboxEntry.id) : undefined;
  const outboxChanged =
    latestOutboxEntry !== undefined &&
    (initialUpdatedAt === undefined || latestOutboxEntry.updatedAt !== initialUpdatedAt);
  const payloadChanged =
    canonicalPayloadKey(latestLocalValue) !== canonicalPayloadKey(initialLocalValue);

  if (!outboxChanged && !payloadChanged) {
    return mergedValue;
  }

  if (latestOutboxEntry !== undefined) {
    dirtyOutboxIds.add(latestOutboxEntry.id);
  }

  return latestLocalValue;
}

/**
 * Executes a bidirectional offline-first sync cycle using LWW + tombstone resolution.
 * Never throws when offline or when the transport rejects; preserves outbox on failure.
 */
export async function runCloudSync(
  repo: FinanceRepository,
  transport: RemoteSyncTransport,
  ownerId: string,
): Promise<CloudSyncResult> {
  if (ownerId.trim().length === 0) {
    return { ok: false, error: 'Missing active owner identifier.' };
  }

  try {
    const [localSnapshot, initialOutbox, remoteDataset] = await Promise.all([
      repo.loadSnapshot(),
      repo.listOutbox(),
      transport.pullAll(ownerId),
    ]);

    const initialOutboxMap = new Map<string, string>(
      initialOutbox.map((item) => [item.id, item.updatedAt]),
    );
    const outboxByEntity = indexOutboxByEntity(initialOutbox);

    const accountsMerge = mergeEntityCollections(
      buildLocalVersionedCollection(
        localSnapshot.accounts,
        (item) => item.id,
        outboxByEntity.get('accounts'),
        remoteDataset.accounts,
      ),
      remoteDataset.accounts,
    );
    const transactionsMerge = mergeEntityCollections(
      buildLocalVersionedCollection(
        localSnapshot.transactions,
        (item) => item.id,
        outboxByEntity.get('transactions'),
        remoteDataset.transactions,
      ),
      remoteDataset.transactions,
    );
    const categoriesMerge = mergeEntityCollections(
      buildLocalVersionedCollection(
        localSnapshot.categories,
        (item) => item.id,
        outboxByEntity.get('categories'),
        remoteDataset.categories,
      ),
      remoteDataset.categories,
    );
    const goalsMerge = mergeEntityCollections(
      buildLocalVersionedCollection(
        localSnapshot.goals,
        (item) => item.id,
        outboxByEntity.get('goals'),
        remoteDataset.goals,
      ),
      remoteDataset.goals,
    );
    const recurrencesMerge = mergeEntityCollections(
      buildLocalVersionedCollection(
        localSnapshot.recurrences,
        (item) => item.id,
        outboxByEntity.get('recurrences'),
        remoteDataset.recurrences,
      ),
      remoteDataset.recurrences,
    );
    const debtsMerge = mergeEntityCollections(
      buildLocalVersionedCollection(
        localSnapshot.debts,
        (item) => item.id,
        outboxByEntity.get('debts'),
        remoteDataset.debts,
      ),
      remoteDataset.debts,
    );
    const currenciesMerge = mergeEntityCollections(
      buildLocalVersionedCollection(
        localSnapshot.currencies,
        (item) => item.code,
        outboxByEntity.get('currencies'),
        remoteDataset.currencies,
      ),
      remoteDataset.currencies,
    );

    const remotePrefsList = remoteDataset.preferences !== null ? [remoteDataset.preferences] : [];
    const preferencesMerge = mergeEntityCollections(
      buildLocalVersionedCollection(
        [localSnapshot.preferences],
        () => SINGLETON_ID,
        outboxByEntity.get('preferences'),
        remotePrefsList,
      ),
      remotePrefsList,
    );

    const remoteRateList = remoteDataset.rateTable !== null ? [remoteDataset.rateTable] : [];
    const rateTableMerge = mergeEntityCollections(
      buildLocalVersionedCollection(
        [localSnapshot.rateTable],
        () => SINGLETON_ID,
        outboxByEntity.get('rateTable'),
        remoteRateList,
      ),
      remoteRateList,
    );

    const toPush: CloudDataset = {
      accounts: accountsMerge.toPush,
      transactions: transactionsMerge.toPush,
      categories: categoriesMerge.toPush,
      goals: goalsMerge.toPush,
      recurrences: recurrencesMerge.toPush,
      debts: debtsMerge.toPush,
      currencies: currenciesMerge.toPush,
      preferences: preferencesMerge.toPush[0] ?? null,
      rateTable: rateTableMerge.toPush[0] ?? null,
    };

    if (hasDelta(toPush)) {
      await transport.pushChanges(ownerId, toPush);
    }

    const [latestSnapshot, latestOutbox] = await Promise.all([
      repo.loadSnapshot(),
      repo.listOutbox(),
    ]);

    const latestOutboxByEntity = indexOutboxByEntity(latestOutbox);
    const latestOutboxMap = new Map<string, string>(
      latestOutbox.map((item) => [item.id, item.updatedAt]),
    );
    const dirtyOutboxIds = new Set<string>();

    const mergedPreferences =
      activePayloads(preferencesMerge.merged)[0] ?? localSnapshot.preferences;
    const mergedRateTable = activePayloads(rateTableMerge.merged)[0] ?? localSnapshot.rateTable;

    const finalSnapshot: FinanceSnapshot = {
      accounts: reconcileConcurrentCollection({
        mergedItems: activePayloads(accountsMerge.merged),
        initialLocalItems: localSnapshot.accounts,
        latestLocalItems: latestSnapshot.accounts,
        getId: (item) => item.id,
        initialOutboxMap,
        latestEntityOutbox: latestOutboxByEntity.get('accounts'),
        dirtyOutboxIds,
      }),
      transactions: reconcileConcurrentCollection({
        mergedItems: activePayloads(transactionsMerge.merged),
        initialLocalItems: localSnapshot.transactions,
        latestLocalItems: latestSnapshot.transactions,
        getId: (item) => item.id,
        initialOutboxMap,
        latestEntityOutbox: latestOutboxByEntity.get('transactions'),
        dirtyOutboxIds,
      }),
      categories: reconcileConcurrentCollection({
        mergedItems: activePayloads(categoriesMerge.merged),
        initialLocalItems: localSnapshot.categories,
        latestLocalItems: latestSnapshot.categories,
        getId: (item) => item.id,
        initialOutboxMap,
        latestEntityOutbox: latestOutboxByEntity.get('categories'),
        dirtyOutboxIds,
      }),
      goals: reconcileConcurrentCollection({
        mergedItems: activePayloads(goalsMerge.merged),
        initialLocalItems: localSnapshot.goals,
        latestLocalItems: latestSnapshot.goals,
        getId: (item) => item.id,
        initialOutboxMap,
        latestEntityOutbox: latestOutboxByEntity.get('goals'),
        dirtyOutboxIds,
      }),
      recurrences: reconcileConcurrentCollection({
        mergedItems: activePayloads(recurrencesMerge.merged),
        initialLocalItems: localSnapshot.recurrences,
        latestLocalItems: latestSnapshot.recurrences,
        getId: (item) => item.id,
        initialOutboxMap,
        latestEntityOutbox: latestOutboxByEntity.get('recurrences'),
        dirtyOutboxIds,
      }),
      debts: reconcileConcurrentCollection({
        mergedItems: activePayloads(debtsMerge.merged),
        initialLocalItems: localSnapshot.debts,
        latestLocalItems: latestSnapshot.debts,
        getId: (item) => item.id,
        initialOutboxMap,
        latestEntityOutbox: latestOutboxByEntity.get('debts'),
        dirtyOutboxIds,
      }),
      currencies: reconcileConcurrentCollection({
        mergedItems: activePayloads(currenciesMerge.merged),
        initialLocalItems: localSnapshot.currencies,
        latestLocalItems: latestSnapshot.currencies,
        getId: (item) => item.code,
        initialOutboxMap,
        latestEntityOutbox: latestOutboxByEntity.get('currencies'),
        dirtyOutboxIds,
      }),
      preferences: reconcileConcurrentSingleton({
        mergedValue: mergedPreferences,
        initialLocalValue: localSnapshot.preferences,
        latestLocalValue: latestSnapshot.preferences,
        initialOutboxMap,
        latestEntityOutbox: latestOutboxByEntity.get('preferences'),
        dirtyOutboxIds,
      }),
      rateTable: reconcileConcurrentSingleton({
        mergedValue: mergedRateTable,
        initialLocalValue: localSnapshot.rateTable,
        latestLocalValue: latestSnapshot.rateTable,
        initialOutboxMap,
        latestEntityOutbox: latestOutboxByEntity.get('rateTable'),
        dirtyOutboxIds,
      }),
    };

    await repo.replaceSnapshot(finalSnapshot);

    const syncedOutboxIds = initialOutbox
      .filter((item) => {
        if (dirtyOutboxIds.has(item.id)) {
          return false;
        }
        const latestUpdatedAt = latestOutboxMap.get(item.id);
        return latestUpdatedAt !== undefined && latestUpdatedAt === item.updatedAt;
      })
      .map((item) => item.id);
    if (syncedOutboxIds.length > 0) {
      await repo.clearOutbox(syncedOutboxIds);
    }

    const counts = summarizeResults([
      accountsMerge,
      transactionsMerge,
      categoriesMerge,
      goalsMerge,
      recurrencesMerge,
      debtsMerge,
      currenciesMerge,
      preferencesMerge,
      rateTableMerge,
    ]);

    return {
      ok: true,
      pushedCount: counts.pushedCount,
      pulledCount: counts.pulledCount,
      conflictsResolved: counts.conflictsResolved,
      syncedAt: new Date().toISOString(),
    };
  } catch (error: unknown) {
    const message =
      error instanceof Error && error.message.trim().length > 0
        ? error.message
        : 'Cloud sync failed.';
    return { ok: false, error: message };
  }
}

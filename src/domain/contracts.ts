/**
 * Shared domain contracts for MisFinanzas core financial logic.
 *
 * All monetary amounts are represented as safe integer minor units paired with
 * a currency code. Floating-point money storage is forbidden by domain law.
 */

export type CurrencyCode = string;

export type CurrencyDecimals = 0 | 1 | 2 | 3 | 4;

export interface CurrencyDef {
  readonly code: CurrencyCode;
  readonly symbol: string;
  readonly name: string;
  readonly decimals: CurrencyDecimals;
  readonly isCustom: boolean;
}

export interface Money {
  /** Exact safe integer in the smallest unit of `currency`. */
  readonly minorUnits: number;
  readonly currency: CurrencyCode;
}

export type ValueBasis = 'actual' | 'estimated';

export interface MeasuredValue<T> {
  readonly value: T;
  readonly basis: ValueBasis;
  readonly note?: string;
}

/**
 * Exchange rate map where `ratesToBase[code]` is the number of major units of
 * `baseCurrency` equal to 1 major unit of `code`.
 *
 * Example: `{ baseCurrency: 'COP', ratesToBase: { COP: 1, USD: 4100 } }`.
 */
export interface ExchangeRateTable {
  readonly baseCurrency: CurrencyCode;
  readonly ratesToBase: Readonly<Record<CurrencyCode, number>>;
}

export type AccountKind =
  | 'cash'
  | 'bank'
  | 'high_yield'
  | 'investment'
  | 'credit_card'
  | 'debt';

export interface Account {
  readonly id: string;
  readonly name: string;
  readonly kind: AccountKind;
  readonly currency: CurrencyCode;
  readonly initialBalanceMinor: number;
  readonly creditLimitMinor?: number;
  readonly cutoffDay?: number;
  readonly paymentDueDay?: number;
  readonly annualRateBps?: number;
  /** Optional quick preset (`preset:<key>`) or compressed raster data URL (`webp`/`jpeg`/`png`). */
  readonly logo?: string;
}

export type TransactionKind = 'income' | 'expense' | 'transfer' | 'adjustment';

export interface InstallmentInfo {
  readonly planId: string;
  readonly totalInstallments: number;
  readonly installmentIndex: number;
}

export interface Transaction {
  readonly id: string;
  /** ISO calendar date `YYYY-MM-DD`. */
  readonly date: string;
  readonly kind: TransactionKind;
  readonly amount: Money;
  readonly accountId: string;
  readonly destinationAccountId?: string;
  readonly destinationAmount?: Money;
  readonly categoryId?: string;
  readonly description: string;
  readonly installment?: InstallmentInfo;
  readonly recurrenceRuleId?: string;
}

export type RecurrenceFrequency = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface RecurrenceRuleTemplate {
  readonly kind: Exclude<TransactionKind, 'adjustment'>;
  readonly amount: Money;
  readonly accountId: string;
  readonly destinationAccountId?: string;
  readonly categoryId?: string;
  readonly description: string;
}

export interface RecurrenceRule {
  readonly id: string;
  readonly frequency: RecurrenceFrequency;
  /** ISO calendar date `YYYY-MM-DD`. */
  readonly startDate: string;
  /** Optional inclusive ISO end date `YYYY-MM-DD`. */
  readonly endDate?: string;
  /** Optional target day of month (`1..31`) for monthly recurrences. */
  readonly dayOfMonth?: number;
  readonly active: boolean;
  readonly template: RecurrenceRuleTemplate;
}

export interface DebtItem {
  readonly id: string;
  readonly name: string;
  readonly balanceMinor: number;
  readonly currency: CurrencyCode;
  /** Annual nominal interest rate in basis points (e.g. `2400` = 24.00%). */
  readonly annualRateBps: number;
  readonly minimumPaymentMinor: number;
}

export interface SavingsGoal {
  readonly id: string;
  readonly name: string;
  readonly targetMinor: number;
  readonly currentMinor: number;
  readonly monthlyContributionMinor: number;
  readonly currency: CurrencyCode;
}

export type CalculatorResult =
  | { readonly ok: true; readonly value: number }
  | { readonly ok: false; readonly error: string };

export type QuickEntryParseResult =
  | {
      readonly ok: true;
      readonly kind: 'income' | 'expense' | 'transfer';
      readonly amount: Money;
      readonly description: string;
      readonly accountHint?: string;
      readonly categoryHint?: string;
    }
  | { readonly ok: false; readonly error: string };

export interface MonthlyFlowResult {
  readonly income: MeasuredValue<Money>;
  readonly expense: MeasuredValue<Money>;
  readonly net: MeasuredValue<Money>;
  readonly transferVolume: MeasuredValue<Money>;
}

/**
 * Billing cycle semantics for `computeCreditCardStatement(account, transactions, statementYearMonth)`:
 * - `account.kind` must be `'credit_card'`.
 * - `cutoffDay` defaults to the last day of `statementYearMonth` when omitted;
 *   explicit values must be integers in `1..31` and are clamped to each month's length.
 * - `periodEnd` is the clamped `cutoffDay` in `statementYearMonth`.
 * - `periodStart` is the calendar day immediately after the previous month's clamped `cutoffDay`,
 *   ensuring adjacent statement periods partition calendar dates with no gaps or overlaps.
 * - `paymentDueDay` defaults to `cutoffDay` when omitted. If `paymentDueDay > cutoffDay`,
 *   `paymentDueDate` falls in `statementYearMonth`; if `paymentDueDay <= cutoffDay`,
 *   `paymentDueDate` falls in the following calendar month (clamped to its length).
 * - `chargesMinor`: sum of `expense` amounts on `account.id` within `[periodStart, periodEnd]`.
 * - `paymentsMinor`: sum of incoming `transfer` amounts (`destinationAccountId === account.id`,
 *   using `destinationAmount ?? amount`) within `[periodStart, periodEnd]`.
 * - `statementBalanceMinor`: `chargesMinor - paymentsMinor`.
 * - `availableCreditMinor`: `account.creditLimitMinor - statementBalanceMinor`, or `null` when
 *   `account.creditLimitMinor` is omitted.
 */
export interface CreditCardStatementResult {
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly paymentDueDate: string;
  readonly chargesMinor: number;
  readonly paymentsMinor: number;
  readonly statementBalanceMinor: number;
  readonly availableCreditMinor: number | null;
}

export interface AccountBalanceEntry {
  readonly account: Account;
  readonly balance: Money;
}

/**
 * Consolidation semantics for `computeNetWorth(balances, currencies, rateTable)`:
 * - Every balance is converted into `rateTable.baseCurrency`.
 * - Positive balances contribute to `assets`.
 * - Negative balances contribute `abs(balance)` to `liabilities`.
 *   (This covers both owed `credit_card`/`debt` balances produced by expenses and
 *   overdrawn asset accounts, while treating overpaid cards as assets.)
 * - `assets >= 0`, `liabilities >= 0`, and `netWorth = assets - liabilities`.
 * - `basis` is `'actual'` if and only if every input balance is already denominated in
 *   `rateTable.baseCurrency`; otherwise all three values degrade to `basis: 'estimated'`.
 */
export interface NetWorthResult {
  readonly assets: MeasuredValue<Money>;
  readonly liabilities: MeasuredValue<Money>;
  readonly netWorth: MeasuredValue<Money>;
}

export interface DueOccurrence {
  readonly ruleId: string;
  /** ISO calendar date `YYYY-MM-DD`. */
  readonly date: string;
  readonly kind: Exclude<TransactionKind, 'adjustment'>;
  readonly amount: Money;
  readonly accountId: string;
  readonly destinationAccountId?: string;
  readonly categoryId?: string;
  readonly description: string;
  readonly basis: 'estimated';
}

export interface FinancialMetricsInput {
  readonly monthlyIncomeMinor: number;
  readonly monthlyExpenseMinor: number;
  readonly liquidEmergencySavingsMinor: number;
  readonly averageEssentialExpenseMinor: number;
  readonly currency: CurrencyCode;
}

export interface FinancialMetricsResult {
  /** `(monthlyIncomeMinor - monthlyExpenseMinor) / monthlyIncomeMinor * 100`, `basis: 'actual'`, or `null` when income <= 0. */
  readonly savingsRatePct: MeasuredValue<number> | null;
  /** `liquidEmergencySavingsMinor / averageEssentialExpenseMinor`, `basis: 'estimated'`, or `null` when average essential expense <= 0. */
  readonly emergencyFundMonths: MeasuredValue<number> | null;
}

export interface GoalProjectionResult {
  readonly remainingMinor: number;
  /** Progress percentage clamped to `[0, 100]`. */
  readonly progressPct: number;
  /** Always `basis: 'estimated'`. `0` if already reached; `null` if unreachable (`remainingMinor > 0` and `monthlyContributionMinor <= 0`). */
  readonly monthsToGoal: MeasuredValue<number | null>;
  /** Always `basis: 'estimated'`. `referenceYearMonth` if already reached; `null` if unreachable. */
  readonly estimatedYearMonth: MeasuredValue<string | null>;
}

export type DebtPayoffStrategy = 'avalanche' | 'snowball';

export interface DebtPayoffDebtSummary {
  readonly id: string;
  readonly name: string;
  readonly payoffMonth: number | null;
  readonly totalInterestMinor: number;
  readonly totalPaidMinor: number;
  readonly remainingBalanceMinor: number;
}

/**
 * Deterministic monthly debt payoff simulation (`avalanche` vs `snowball`):
 * - All debts must share the same currency.
 * - Monthly rate = `annualRateBps / 10000 / 12`.
 * - Each month accrues rounded integer interest `Math.round(balance * monthlyRate)`.
 * - Total monthly budget = `sum(initial minimumPaymentMinor) + extraMonthlyBudgetMinor`.
 *   Each active debt receives its minimum payment (capped at its balance with interest),
 *   and freed/extra budget rolls over greedily to active debts ordered by strategy:
 *   - `'avalanche'`: highest `annualRateBps`, tie-break lowest balance, then ascending `id`.
 *   - `'snowball'`: lowest balance, tie-break highest `annualRateBps`, then ascending `id`.
 * - Simulation stops when all debts reach `0` or after `maxMonths` (default `600`).
 * - All summary figures carry `basis: 'estimated'`.
 */
export interface DebtPayoffPlanResult {
  readonly strategy: DebtPayoffStrategy;
  readonly currency: CurrencyCode;
  readonly monthsToPayoff: MeasuredValue<number | null>;
  readonly totalInterestPaid: MeasuredValue<Money>;
  readonly totalPaid: MeasuredValue<Money>;
  readonly remainingBalance: MeasuredValue<Money>;
  readonly paidOffAll: boolean;
  readonly payoffOrder: readonly string[];
  readonly debts: readonly DebtPayoffDebtSummary[];
}

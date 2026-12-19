/**
 * Domain contracts for investment analytics, net worth history, and debt strategy comparison.
 *
 * All monetary amounts use exact safe-integer minor units paired with a currency code.
 * Derived metrics, projections, and FX-converted aggregates are explicitly marked as `'estimated'`.
 *
 * Expected pure function signatures in `src/domain/analytics.ts`:
 *
 * ```ts
 * export function computeInvestmentSummary(
 *   accounts: readonly Account[],
 *   transactions: readonly Transaction[],
 *   currencies: readonly CurrencyDef[],
 *   rateTable: ExchangeRateTable,
 * ): InvestmentPortfolioSummary;
 *
 * export function computeNetWorthHistory(
 *   accounts: readonly Account[],
 *   transactions: readonly Transaction[],
 *   months: readonly string[],
 *   currencies: readonly CurrencyDef[],
 *   rateTable: ExchangeRateTable,
 * ): readonly NetWorthHistoryPoint[];
 *
 * export function compareDebtPayoffStrategies(
 *   debts: readonly DebtItem[],
 *   extraMonthlyBudgetMinor: number,
 *   maxMonths?: number,
 * ): DebtStrategyComparisonResult;
 * ```
 */

import type {
  Account,
  CurrencyCode,
  DebtPayoffPlanResult,
  DebtPayoffStrategy,
  MeasuredValue,
  Money,
  NetWorthResult,
} from './contracts.js';

/**
 * Per-account investment and high-yield savings performance metrics.
 *
 * Semantics for `computeInvestmentSummary`:
 * - Only accounts with `kind === 'high_yield'` or `kind === 'investment'` are included.
 * - `currentBalance` comes from `computeAccountBalances(accounts, transactions)` and always
 *   carries `basis: 'actual'` in `account.currency`.
 * - `netContributionsMinor` starts at `account.initialBalanceMinor`, adds `income` and incoming
 *   `transfer` (`destinationAmount ?? amount`), subtracts `expense` and outgoing `transfer`,
 *   and **excludes** `adjustment` so market reconciliations count as gain or loss.
 * - For a self-transfer (`accountId === destinationAccountId`), outgoing and incoming legs are
 *   both applied independently to mirror `computeAccountBalances`.
 * - `netGainMinor` equals `currentBalance.value.minorUnits - netContributionsMinor`.
 * - `returnPct` always carries `basis: 'estimated'`; it equals
 *   `(netGainMinor / netContributionsMinor) * 100` when `netContributionsMinor > 0`, else `null`.
 * - `projectedAnnualYieldMinor` always carries `basis: 'estimated'`; it equals
 *   `Math.round((currentBalance.value.minorUnits * account.annualRateBps) / 10000)` when
 *   `account.annualRateBps !== undefined && account.annualRateBps > 0 && currentBalance.value.minorUnits > 0`,
 *   else `null`.
 */
export interface InvestmentAccountMetrics {
  readonly account: Account;
  readonly currentBalance: MeasuredValue<Money>;
  readonly netContributionsMinor: number;
  readonly netGainMinor: number;
  readonly returnPct: MeasuredValue<number | null>;
  readonly projectedAnnualYieldMinor: MeasuredValue<number | null>;
}

/**
 * Consolidated portfolio summary across all `'high_yield'` and `'investment'` accounts.
 *
 * Semantics for `computeInvestmentSummary`:
 * - Validates that `rateTable.baseCurrency` and every included account's currency exist in
 *   `currencies`, and delegates balance calculation to `computeAccountBalances(accounts, transactions)`.
 * - Converts each included account's `currentBalance` and `netContributionsMinor` into
 *   `rateTable.baseCurrency` via `convertMoney` and sums them to form `totalCurrentBalance`
 *   and `totalNetContributions`.
 * - `totalNetGain` is the exact difference `subtractMoney(totalCurrentBalance.value, totalNetContributions.value)`.
 * - `totalCurrentBalance`, `totalNetContributions`, and `totalNetGain` carry `basis: 'actual'`
 *   if and only if every included account is already denominated in `rateTable.baseCurrency`
 *   (including an empty portfolio); otherwise all three degrade to `basis: 'estimated'`.
 * - `totalReturnPct` always carries `basis: 'estimated'`; it equals
 *   `(totalNetGain.value.minorUnits / totalNetContributions.value.minorUnits) * 100` when
 *   `totalNetContributions.value.minorUnits > 0`, else `null`.
 * - `totalProjectedAnnualYield` always carries `basis: 'estimated'` and equals the sum of
 *   FX-converted positive `projectedAnnualYieldMinor` values across included accounts.
 * - An empty portfolio returns zero-valued money totals in `rateTable.baseCurrency` and
 *   `totalReturnPct: { value: null, basis: 'estimated' }`.
 */
export interface InvestmentPortfolioSummary {
  readonly accounts: readonly InvestmentAccountMetrics[];
  readonly totalCurrentBalance: MeasuredValue<Money>;
  readonly totalNetContributions: MeasuredValue<Money>;
  readonly totalNetGain: MeasuredValue<Money>;
  readonly totalReturnPct: MeasuredValue<number | null>;
  readonly totalProjectedAnnualYield: MeasuredValue<Money>;
}

/**
 * End-of-month net worth snapshot for `computeNetWorthHistory`.
 *
 * Semantics:
 * - Each `yearMonth` in `months` must strictly match `YYYY-MM` with month in `01..12`;
 *   invalid values throw an `Error`.
 * - `asOfDate` is the exact last calendar day of `yearMonth` (`YYYY-MM-DD`), handling
 *   month lengths and Gregorian leap years (e.g. `'2024-02-29'`, `'2026-02-28'`, `'2026-12-31'`).
 * - Includes only transactions with `tx.date <= asOfDate`.
 * - Preserves input order of `months` and delegates balance and consolidation logic to
 *   `computeAccountBalances` and `computeNetWorth`, preserving `actual` vs `estimated`.
 */
export interface NetWorthHistoryPoint {
  readonly yearMonth: string;
  readonly asOfDate: string;
  readonly netWorth: NetWorthResult;
}

/**
 * Side-by-side comparison of `'avalanche'` and `'snowball'` debt payoff strategies.
 *
 * Semantics for `compareDebtPayoffStrategies`:
 * - Throws an `Error` if `debts` is empty, contains duplicate `debt.id` values, or mixes
 *   currencies (and forwards `extraMonthlyBudgetMinor` / `maxMonths` validation to
 *   `computeDebtPayoffPlan`).
 * - `interestSavedByAvalanche` always carries `basis: 'estimated'` with
 *   `minorUnits = Math.max(0, snowball.totalInterestPaid.value.minorUnits - avalanche.totalInterestPaid.value.minorUnits)`.
 * - `monthsSavedByAvalanche` always carries `basis: 'estimated'` with
 *   `value = snowball.monthsToPayoff.value - avalanche.monthsToPayoff.value` when both
 *   are non-null, else `null`.
 * - `recommendedStrategy`:
 *   - `'avalanche'` if avalanche pays strictly less total interest, or equal interest and
 *     finishes in fewer months (or pays off while snowball does not).
 *   - `'snowball'` if snowball pays strictly less total interest, or equal interest and
 *     finishes in fewer months (or pays off while avalanche does not).
 *   - `'tie'` otherwise.
 */
export interface DebtStrategyComparisonResult {
  readonly currency: CurrencyCode;
  readonly avalanche: DebtPayoffPlanResult;
  readonly snowball: DebtPayoffPlanResult;
  readonly interestSavedByAvalanche: MeasuredValue<Money>;
  readonly monthsSavedByAvalanche: MeasuredValue<number | null>;
  readonly recommendedStrategy: DebtPayoffStrategy | 'tie';
}

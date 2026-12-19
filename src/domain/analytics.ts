import type {
  Account,
  AccountBalanceEntry,
  CurrencyDef,
  DebtItem,
  DebtPayoffStrategy,
  ExchangeRateTable,
  Transaction,
  ValueBasis,
} from './contracts.js';
import type {
  DebtStrategyComparisonResult,
  InvestmentAccountMetrics,
  InvestmentPortfolioSummary,
  NetWorthHistoryPoint,
} from './analyticsContracts.js';
import { computeAccountBalances, computeNetWorth } from './ledger.js';
import { addMoney, convertMoney, createMoney, subtractMoney } from './money.js';
import { computeDebtPayoffPlan } from './planning.js';

const YEAR_MONTH_RE = /^(\d{4})-(\d{2})$/;

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
  }
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

function parseMonthEndDate(yearMonth: string): string {
  const match = YEAR_MONTH_RE.exec(yearMonth);
  if (match === null) {
    throw new Error(`Invalid yearMonth "${yearMonth}". Expected YYYY-MM.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isInteger(year) || month < 1 || month > 12) {
    throw new Error(`Invalid yearMonth "${yearMonth}".`);
  }
  const lastDay = daysInMonth(year, month);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

function isInvestmentAccount(account: Account): boolean {
  return account.kind === 'high_yield' || account.kind === 'investment';
}

function computeNetContributionsById(
  includedAccounts: readonly Account[],
  transactions: readonly Transaction[],
): Map<string, number> {
  const includedIds = new Set(includedAccounts.map((account) => account.id));
  const netContributionsById = new Map<string, number>(
    includedAccounts.map((account) => [account.id, normalizeZero(account.initialBalanceMinor)]),
  );

  for (const tx of transactions) {
    switch (tx.kind) {
      case 'income':
        if (includedIds.has(tx.accountId)) {
          const prev = netContributionsById.get(tx.accountId) ?? 0;
          netContributionsById.set(tx.accountId, prev + tx.amount.minorUnits);
        }
        break;
      case 'expense':
        if (includedIds.has(tx.accountId)) {
          const prev = netContributionsById.get(tx.accountId) ?? 0;
          netContributionsById.set(tx.accountId, prev - tx.amount.minorUnits);
        }
        break;
      case 'transfer':
        if (includedIds.has(tx.accountId)) {
          const prev = netContributionsById.get(tx.accountId) ?? 0;
          netContributionsById.set(tx.accountId, prev - tx.amount.minorUnits);
        }
        if (tx.destinationAccountId !== undefined && includedIds.has(tx.destinationAccountId)) {
          const incoming = tx.destinationAmount ?? tx.amount;
          const prev = netContributionsById.get(tx.destinationAccountId) ?? 0;
          netContributionsById.set(tx.destinationAccountId, prev + incoming.minorUnits);
        }
        break;
      case 'adjustment':
        break;
    }
  }

  return netContributionsById;
}

/**
 * Computes per-account performance metrics and FX-consolidated portfolio totals
 * across all `'high_yield'` and `'investment'` accounts.
 */
export function computeInvestmentSummary(
  accounts: readonly Account[],
  transactions: readonly Transaction[],
  currencies: readonly CurrencyDef[],
  rateTable: ExchangeRateTable,
): InvestmentPortfolioSummary {
  createMoney(0, rateTable.baseCurrency);
  const currencyByCode = new Map(currencies.map((def) => [def.code, def]));
  const baseDef = currencyByCode.get(rateTable.baseCurrency);
  if (baseDef === undefined) {
    throw new Error(`Base currency "${rateTable.baseCurrency}" not found in currency catalog.`);
  }

  const balancesById = computeAccountBalances(accounts, transactions);
  const includedAccounts = accounts.filter(isInvestmentAccount);
  const netContributionsById = computeNetContributionsById(includedAccounts, transactions);

  const accountMetrics: InvestmentAccountMetrics[] = [];
  let totalCurrentBalance = createMoney(0, baseDef.code);
  let totalNetContributions = createMoney(0, baseDef.code);
  let totalProjectedAnnualYield = createMoney(0, baseDef.code);
  let allActual = true;

  for (const account of includedAccounts) {
    const fromDef = currencyByCode.get(account.currency);
    if (fromDef === undefined) {
      throw new Error(`Unknown currency "${account.currency}" for account "${account.id}".`);
    }
    const balance = balancesById[account.id];
    if (balance === undefined) {
      throw new Error(`Missing balance for account "${account.id}".`);
    }

    const netContributionsMinor = normalizeZero(netContributionsById.get(account.id) ?? 0);
    const netGainMinor = normalizeZero(balance.minorUnits - netContributionsMinor);
    const returnPctValue =
      netContributionsMinor > 0 ? normalizeZero((netGainMinor / netContributionsMinor) * 100) : null;
    const projectedAnnualYieldValue =
      account.annualRateBps !== undefined && account.annualRateBps > 0 && balance.minorUnits > 0
        ? normalizeZero(Math.round((balance.minorUnits * account.annualRateBps) / 10000))
        : null;

    const convertedBalance = convertMoney(balance, baseDef, fromDef, rateTable);
    if (convertedBalance.basis === 'estimated') {
      allActual = false;
    }
    totalCurrentBalance = addMoney(totalCurrentBalance, convertedBalance.value);

    const convertedContrib = convertMoney(
      createMoney(netContributionsMinor, account.currency),
      baseDef,
      fromDef,
      rateTable,
    );
    if (convertedContrib.basis === 'estimated') {
      allActual = false;
    }
    totalNetContributions = addMoney(totalNetContributions, convertedContrib.value);

    if (projectedAnnualYieldValue !== null && projectedAnnualYieldValue > 0) {
      const convertedYield = convertMoney(
        createMoney(projectedAnnualYieldValue, account.currency),
        baseDef,
        fromDef,
        rateTable,
      );
      totalProjectedAnnualYield = addMoney(totalProjectedAnnualYield, convertedYield.value);
    }

    accountMetrics.push({
      account,
      currentBalance: { value: balance, basis: 'actual' },
      netContributionsMinor,
      netGainMinor,
      returnPct: { value: returnPctValue, basis: 'estimated' },
      projectedAnnualYieldMinor: { value: projectedAnnualYieldValue, basis: 'estimated' },
    });
  }

  const totalNetGain = subtractMoney(totalCurrentBalance, totalNetContributions);
  const basis: ValueBasis = allActual ? 'actual' : 'estimated';
  const totalReturnPctValue =
    totalNetContributions.minorUnits > 0
      ? normalizeZero((totalNetGain.minorUnits / totalNetContributions.minorUnits) * 100)
      : null;

  return {
    accounts: accountMetrics,
    totalCurrentBalance: { value: totalCurrentBalance, basis },
    totalNetContributions: { value: totalNetContributions, basis },
    totalNetGain: { value: totalNetGain, basis },
    totalReturnPct: { value: totalReturnPctValue, basis: 'estimated' },
    totalProjectedAnnualYield: { value: totalProjectedAnnualYield, basis: 'estimated' },
  };
}

/**
 * Computes end-of-month net worth snapshots for each `YYYY-MM` period in `months`,
 * preserving input order and currency-conversion basis semantics.
 */
export function computeNetWorthHistory(
  accounts: readonly Account[],
  transactions: readonly Transaction[],
  months: readonly string[],
  currencies: readonly CurrencyDef[],
  rateTable: ExchangeRateTable,
): readonly NetWorthHistoryPoint[] {
  if (months.length === 0) {
    return [];
  }

  const points: NetWorthHistoryPoint[] = [];
  for (const yearMonth of months) {
    const asOfDate = parseMonthEndDate(yearMonth);
    const filteredTransactions = transactions.filter((tx) => tx.date <= asOfDate);
    const balancesById = computeAccountBalances(accounts, filteredTransactions);
    const entries: AccountBalanceEntry[] = accounts.map((account) => {
      const balance = balancesById[account.id];
      if (balance === undefined) {
        throw new Error(`Missing balance for account "${account.id}".`);
      }
      return { account, balance };
    });
    const netWorth = computeNetWorth(entries, currencies, rateTable);
    points.push({ yearMonth, asOfDate, netWorth });
  }

  return points;
}

function selectRecommendedStrategy(
  avInterest: number,
  snInterest: number,
  avMonths: number | null,
  snMonths: number | null,
): DebtPayoffStrategy | 'tie' {
  if (avInterest < snInterest) return 'avalanche';
  if (snInterest < avInterest) return 'snowball';
  if (avMonths !== null && snMonths !== null) {
    if (avMonths < snMonths) return 'avalanche';
    if (snMonths < avMonths) return 'snowball';
    return 'tie';
  }
  if (avMonths !== null) return 'avalanche';
  if (snMonths !== null) return 'snowball';
  return 'tie';
}

/**
 * Compares `'avalanche'` and `'snowball'` debt payoff strategies side by side,
 * reporting estimated interest and months saved along with the recommended strategy.
 */
export function compareDebtPayoffStrategies(
  debts: readonly DebtItem[],
  extraMonthlyBudgetMinor: number,
  maxMonths?: number,
): DebtStrategyComparisonResult {
  if (debts.length === 0) {
    throw new Error('At least one debt item is required.');
  }

  const seenIds = new Set<string>();
  for (const debt of debts) {
    if (seenIds.has(debt.id)) {
      throw new Error(`Duplicate debt id "${debt.id}".`);
    }
    seenIds.add(debt.id);
  }

  const avalanche =
    maxMonths !== undefined
      ? computeDebtPayoffPlan(debts, extraMonthlyBudgetMinor, 'avalanche', maxMonths)
      : computeDebtPayoffPlan(debts, extraMonthlyBudgetMinor, 'avalanche');
  const snowball =
    maxMonths !== undefined
      ? computeDebtPayoffPlan(debts, extraMonthlyBudgetMinor, 'snowball', maxMonths)
      : computeDebtPayoffPlan(debts, extraMonthlyBudgetMinor, 'snowball');

  const avInterest = avalanche.totalInterestPaid.value.minorUnits;
  const snInterest = snowball.totalInterestPaid.value.minorUnits;
  const avMonths = avalanche.monthsToPayoff.value;
  const snMonths = snowball.monthsToPayoff.value;

  return {
    currency: avalanche.currency,
    avalanche,
    snowball,
    interestSavedByAvalanche: {
      value: createMoney(Math.max(0, snInterest - avInterest), avalanche.currency),
      basis: 'estimated',
    },
    monthsSavedByAvalanche: {
      value: avMonths !== null && snMonths !== null ? normalizeZero(snMonths - avMonths) : null,
      basis: 'estimated',
    },
    recommendedStrategy: selectRecommendedStrategy(avInterest, snInterest, avMonths, snMonths),
  };
}

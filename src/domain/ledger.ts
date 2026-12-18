import type {
  Account,
  AccountBalanceEntry,
  CreditCardStatementResult,
  CurrencyCode,
  CurrencyDef,
  ExchangeRateTable,
  Money,
  MonthlyFlowResult,
  NetWorthResult,
  Transaction,
  ValueBasis,
} from './contracts.js';
import { addMoney, convertMoney, createMoney, subtractMoney } from './money.js';

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const YEAR_MONTH_RE = /^(\d{4})-(\d{2})$/;

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
  }
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

function parseYearMonth(yearMonth: string): { year: number; month: number } {
  const match = YEAR_MONTH_RE.exec(yearMonth);
  if (match === null) {
    throw new Error(`Invalid yearMonth "${yearMonth}". Expected YYYY-MM.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isInteger(year) || month < 1 || month > 12) {
    throw new Error(`Invalid yearMonth "${yearMonth}".`);
  }
  return { year, month };
}

function parseIsoDate(date: string): { year: number; month: number; day: number } {
  const match = ISO_DATE_RE.exec(date);
  if (match === null) {
    throw new Error(`Invalid ISO date "${date}". Expected YYYY-MM-DD.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    throw new Error(`Invalid calendar date "${date}".`);
  }
  return { year, month, day };
}

function formatIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function shiftYearMonth(year: number, month: number, deltaMonths: number): { year: number; month: number } {
  const total = year * 12 + (month - 1) + deltaMonths;
  return { year: Math.floor(total / 12), month: (((total % 12) + 12) % 12) + 1 };
}

function addOneCalendarDay(year: number, month: number, day: number): string {
  if (day < daysInMonth(year, month)) {
    return formatIsoDate(year, month, day + 1);
  }
  const next = shiftYearMonth(year, month, 1);
  return formatIsoDate(next.year, next.month, 1);
}

function assertDayOfMonth(day: number, label: string): number {
  if (!Number.isInteger(day) || day < 1 || day > 31) {
    throw new Error(`${label} must be an integer in 1..31.`);
  }
  return day;
}

/**
 * Computes current balances for all accounts by applying transactions in order
 * on top of each account's initial balance.
 */
export function computeAccountBalances(
  accounts: readonly Account[],
  transactions: readonly Transaction[],
): Record<string, Money> {
  const accountById = new Map<string, Account>();
  const balanceById = new Map<string, Money>();

  for (const account of accounts) {
    if (accountById.has(account.id)) {
      throw new Error(`Duplicate account id "${account.id}".`);
    }
    accountById.set(account.id, account);
    balanceById.set(account.id, createMoney(account.initialBalanceMinor, account.currency));
  }

  for (const tx of transactions) {
    parseIsoDate(tx.date);
    const sourceAccount = accountById.get(tx.accountId);
    const sourceBalance = balanceById.get(tx.accountId);
    if (sourceAccount === undefined || sourceBalance === undefined) {
      throw new Error(`Unknown source account "${tx.accountId}" in transaction "${tx.id}".`);
    }
    const txAmount = createMoney(tx.amount.minorUnits, tx.amount.currency);
    if (txAmount.currency !== sourceAccount.currency) {
      throw new Error(`Transaction "${tx.id}" currency mismatch for account "${sourceAccount.id}".`);
    }

    switch (tx.kind) {
      case 'income':
      case 'adjustment':
        balanceById.set(tx.accountId, addMoney(sourceBalance, txAmount));
        break;
      case 'expense':
        balanceById.set(tx.accountId, subtractMoney(sourceBalance, txAmount));
        break;
      case 'transfer': {
        if (tx.destinationAccountId === undefined || tx.destinationAccountId.length === 0) {
          throw new Error(`Transfer "${tx.id}" requires destinationAccountId.`);
        }
        const destAccount = accountById.get(tx.destinationAccountId);
        const destBalance = balanceById.get(tx.destinationAccountId);
        if (destAccount === undefined || destBalance === undefined) {
          throw new Error(`Unknown destination account "${tx.destinationAccountId}" in transfer "${tx.id}".`);
        }
        const rawDest = tx.destinationAmount ?? txAmount;
        const destAmount = createMoney(rawDest.minorUnits, rawDest.currency);
        if (destAmount.currency !== destAccount.currency) {
          throw new Error(`Transfer "${tx.id}" destination currency mismatch for "${destAccount.id}".`);
        }
        balanceById.set(tx.accountId, subtractMoney(sourceBalance, txAmount));
        balanceById.set(
          tx.destinationAccountId,
          addMoney(balanceById.get(tx.destinationAccountId) ?? destBalance, destAmount),
        );
        break;
      }
    }
  }

  return Object.fromEntries(balanceById);
}

/**
 * Computes monthly income, expense, net cash flow, and transfer volume for a
 * given `YYYY-MM` period and currency, excluding transfers and adjustments from income/expense.
 */
export function computeMonthlyFlow(
  transactions: readonly Transaction[],
  yearMonth: string,
  currency: CurrencyCode,
): MonthlyFlowResult {
  parseYearMonth(yearMonth);
  let income = createMoney(0, currency);
  let expense = createMoney(0, currency);
  let transferVolume = createMoney(0, currency);

  for (const tx of transactions) {
    parseIsoDate(tx.date);
    const amount = createMoney(tx.amount.minorUnits, tx.amount.currency);
    if (!tx.date.startsWith(`${yearMonth}-`) || amount.currency !== currency) {
      continue;
    }
    if (tx.kind === 'income') {
      income = addMoney(income, amount);
    } else if (tx.kind === 'expense') {
      expense = addMoney(expense, amount);
    } else if (tx.kind === 'transfer') {
      transferVolume = addMoney(transferVolume, amount);
    }
  }

  return {
    income: { value: income, basis: 'actual' },
    expense: { value: expense, basis: 'actual' },
    net: { value: subtractMoney(income, expense), basis: 'actual' },
    transferVolume: { value: transferVolume, basis: 'actual' },
  };
}

/**
 * Produces an adjustment transaction that reconciles `currentBalance` to
 * `observedBalance`, or returns `null` when balances already match.
 */
export function computeReconciliationAdjustment(
  account: Account,
  currentBalance: Money,
  observedBalance: Money,
  date: string,
): Transaction | null {
  parseIsoDate(date);
  createMoney(0, account.currency);
  if (currentBalance.currency !== account.currency || observedBalance.currency !== account.currency) {
    throw new Error(`Reconciliation balances must match account currency "${account.currency}".`);
  }

  const delta = subtractMoney(observedBalance, currentBalance);
  if (delta.minorUnits === 0) {
    return null;
  }

  return {
    id: `reconcile-${account.id}-${date}`,
    date,
    kind: 'adjustment',
    amount: delta,
    accountId: account.id,
    description: 'Reconciliation adjustment',
  };
}

/**
 * Computes credit card billing cycle dates, charges, payments, statement balance,
 * and remaining available credit for `statementYearMonth`.
 */
export function computeCreditCardStatement(
  account: Account,
  transactions: readonly Transaction[],
  statementYearMonth: string,
): CreditCardStatementResult {
  if (account.kind !== 'credit_card') {
    throw new Error(`Account "${account.id}" must have kind "credit_card".`);
  }
  createMoney(0, account.currency);

  const { year, month } = parseYearMonth(statementYearMonth);
  const currentMonthDays = daysInMonth(year, month);
  const prev = shiftYearMonth(year, month, -1);
  const prevMonthDays = daysInMonth(prev.year, prev.month);

  const explicitCutoff =
    account.cutoffDay !== undefined
      ? assertDayOfMonth(account.cutoffDay, 'account.cutoffDay')
      : undefined;
  const cutoffDay = explicitCutoff ?? currentMonthDays;
  const periodEnd = formatIsoDate(year, month, Math.min(cutoffDay, currentMonthDays));
  const prevCutoff = explicitCutoff !== undefined ? Math.min(explicitCutoff, prevMonthDays) : prevMonthDays;
  const periodStart = addOneCalendarDay(prev.year, prev.month, prevCutoff);

  const dueDay =
    account.paymentDueDay !== undefined
      ? assertDayOfMonth(account.paymentDueDay, 'account.paymentDueDay')
      : cutoffDay;
  const dueTarget = dueDay > cutoffDay ? { year, month } : shiftYearMonth(year, month, 1);
  const paymentDueDate = formatIsoDate(
    dueTarget.year,
    dueTarget.month,
    Math.min(dueDay, daysInMonth(dueTarget.year, dueTarget.month)),
  );

  let charges = createMoney(0, account.currency);
  let payments = createMoney(0, account.currency);

  for (const tx of transactions) {
    parseIsoDate(tx.date);
    if (tx.date < periodStart || tx.date > periodEnd) {
      continue;
    }
    if (tx.kind === 'expense' && tx.accountId === account.id) {
      charges = addMoney(charges, createMoney(tx.amount.minorUnits, tx.amount.currency));
    } else if (tx.kind === 'transfer' && tx.destinationAccountId === account.id) {
      const payment = tx.destinationAmount ?? tx.amount;
      payments = addMoney(payments, createMoney(payment.minorUnits, payment.currency));
    }
  }

  const statementBalance = subtractMoney(charges, payments);
  const availableCreditMinor =
    account.creditLimitMinor !== undefined
      ? subtractMoney(createMoney(account.creditLimitMinor, account.currency), statementBalance)
          .minorUnits
      : null;

  return {
    periodStart,
    periodEnd,
    paymentDueDate,
    chargesMinor: charges.minorUnits,
    paymentsMinor: payments.minorUnits,
    statementBalanceMinor: statementBalance.minorUnits,
    availableCreditMinor,
  };
}

/**
 * Consolidates multi-currency account balances into assets, liabilities, and net worth
 * in `rateTable.baseCurrency`, marking all outputs `'estimated'` if any conversion occurs.
 */
export function computeNetWorth(
  balances: readonly AccountBalanceEntry[],
  currencies: readonly CurrencyDef[],
  rateTable: ExchangeRateTable,
): NetWorthResult {
  createMoney(0, rateTable.baseCurrency);
  const currencyByCode = new Map(currencies.map((def) => [def.code, def]));
  const baseDef = currencyByCode.get(rateTable.baseCurrency);
  if (baseDef === undefined) {
    throw new Error(`Base currency "${rateTable.baseCurrency}" not found in currency catalog.`);
  }

  let assets = createMoney(0, rateTable.baseCurrency);
  let liabilities = createMoney(0, rateTable.baseCurrency);
  let allActual = true;

  for (const entry of balances) {
    if (entry.balance.currency !== entry.account.currency) {
      throw new Error(`Balance currency mismatch for account "${entry.account.id}".`);
    }
    const fromDef = currencyByCode.get(entry.balance.currency);
    if (fromDef === undefined) {
      throw new Error(`Unknown currency "${entry.balance.currency}" in net worth calculation.`);
    }
    const converted = convertMoney(entry.balance, baseDef, fromDef, rateTable);
    if (converted.basis === 'estimated') {
      allActual = false;
    }
    if (converted.value.minorUnits > 0) {
      assets = addMoney(assets, converted.value);
    } else if (converted.value.minorUnits < 0) {
      const absLiability = createMoney(Math.abs(converted.value.minorUnits), rateTable.baseCurrency);
      liabilities = addMoney(liabilities, absLiability);
    }
  }

  const basis: ValueBasis = allActual ? 'actual' : 'estimated';
  return {
    assets: { value: assets, basis },
    liabilities: { value: liabilities, basis },
    netWorth: { value: subtractMoney(assets, liabilities), basis },
  };
}

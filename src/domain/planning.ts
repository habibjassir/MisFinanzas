import type {
  CurrencyCode,
  DebtItem,
  DebtPayoffDebtSummary,
  DebtPayoffPlanResult,
  DebtPayoffStrategy,
  DueOccurrence,
  FinancialMetricsInput,
  FinancialMetricsResult,
  GoalProjectionResult,
  MeasuredValue,
  Money,
  RecurrenceRule,
  SavingsGoal,
} from './contracts.js';

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const YEAR_MONTH_RE = /^(\d{4})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

interface YearMonth {
  readonly year: number;
  readonly month: number;
}

interface CalendarDate extends YearMonth {
  readonly day: number;
}

function assertInt(value: number, label: string, min = Number.MIN_SAFE_INTEGER): void {
  if (!Number.isSafeInteger(value) || value < min) {
    throw new Error(`${label} must be a safe integer${min >= 0 ? ' >= 0' : ''}`);
  }
}

function assertCurrency(currency: CurrencyCode): void {
  if (currency.trim().length === 0) {
    throw new Error('Currency code must be a non-empty string');
  }
}

function makeMoney(minorUnits: number, currency: CurrencyCode): Money {
  assertInt(minorUnits, 'minorUnits');
  assertCurrency(currency);
  return { minorUnits: minorUnits === 0 ? 0 : minorUnits, currency };
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
  }
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

function parseIsoDate(isoDate: string, label: string): CalendarDate {
  const m = ISO_DATE_RE.exec(isoDate);
  if (m === null) throw new Error(`${label} must be a valid YYYY-MM-DD date`);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    throw new Error(`${label} has out-of-range month or day`);
  }
  return { year, month, day };
}

function parseYearMonth(yearMonth: string, label: string): YearMonth {
  const m = YEAR_MONTH_RE.exec(yearMonth);
  if (m === null) throw new Error(`${label} must be a valid YYYY-MM string`);
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12) throw new Error(`${label} has out-of-range month`);
  return { year, month };
}

function formatYearMonth(year: number, month: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

function formatIsoDate(year: number, month: number, day: number): string {
  return `${formatYearMonth(year, month)}-${String(day).padStart(2, '0')}`;
}

function utcDate(year: number, month: number, day: number): Date {
  const d = new Date(0);
  d.setUTCFullYear(year, month - 1, day);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

function addDays(date: CalendarDate, deltaDays: number): CalendarDate {
  const d = utcDate(date.year, date.month, date.day + deltaDays);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

function diffDays(from: CalendarDate, to: CalendarDate): number {
  const fromMs = utcDate(from.year, from.month, from.day).getTime();
  const toMs = utcDate(to.year, to.month, to.day).getTime();
  return Math.round((toMs - fromMs) / MS_PER_DAY);
}

function compareCalendarDates(a: CalendarDate, b: CalendarDate): number {
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== b.month) return a.month - b.month;
  return a.day - b.day;
}

function addMonths(year: number, month: number, offset: number): YearMonth {
  const total = year * 12 + (month - 1) + offset;
  return { year: Math.floor(total / 12), month: ((total % 12) + 12) % 12 + 1 };
}

function buildOccurrence(rule: RecurrenceRule, date: string): DueOccurrence {
  const t = rule.template;
  return {
    ruleId: rule.id,
    date,
    kind: t.kind,
    amount: makeMoney(t.amount.minorUnits, t.amount.currency),
    accountId: t.accountId,
    ...(t.destinationAccountId !== undefined ? { destinationAccountId: t.destinationAccountId } : {}),
    ...(t.categoryId !== undefined ? { categoryId: t.categoryId } : {}),
    description: t.description,
    basis: 'estimated',
  };
}

/** Generates sorted due occurrences within `[windowStart, windowEnd]`, clamping month-end and leap-year dates. */
export function generateDueOccurrences(
  rule: RecurrenceRule,
  windowStart: string,
  windowEnd: string,
): DueOccurrence[] {
  parseIsoDate(windowStart, 'windowStart');
  parseIsoDate(windowEnd, 'windowEnd');
  const start = parseIsoDate(rule.startDate, 'rule.startDate');
  if (rule.endDate !== undefined) parseIsoDate(rule.endDate, 'rule.endDate');
  if (rule.dayOfMonth !== undefined) {
    assertInt(rule.dayOfMonth, 'rule.dayOfMonth', 1);
    if (rule.dayOfMonth > 31) throw new Error('rule.dayOfMonth must be between 1 and 31');
  }
  makeMoney(rule.template.amount.minorUnits, rule.template.amount.currency);

  if (!rule.active || windowEnd < windowStart) return [];

  const effectiveStart = windowStart > rule.startDate ? windowStart : rule.startDate;
  const effectiveEnd =
    rule.endDate !== undefined && rule.endDate < windowEnd ? rule.endDate : windowEnd;
  if (effectiveEnd < effectiveStart) return [];

  const effStartCal = parseIsoDate(effectiveStart, 'effectiveStart');
  const effEndCal = parseIsoDate(effectiveEnd, 'effectiveEnd');
  const occurrences: DueOccurrence[] = [];
  const pushInRange = (iso: string): void => {
    if (iso >= effectiveStart && iso <= effectiveEnd) {
      occurrences.push(buildOccurrence(rule, iso));
    }
  };

  switch (rule.frequency) {
    case 'daily': {
      let cur = effStartCal;
      while (compareCalendarDates(cur, effEndCal) <= 0) {
        occurrences.push(buildOccurrence(rule, formatIsoDate(cur.year, cur.month, cur.day)));
        cur = addDays(cur, 1);
      }
      return occurrences;
    }
    case 'weekly': {
      const daysSinceStart = diffDays(start, effStartCal);
      const firstStep = daysSinceStart <= 0 ? 0 : Math.ceil(daysSinceStart / 7);
      let cur = addDays(start, firstStep * 7);
      while (compareCalendarDates(cur, effEndCal) <= 0) {
        pushInRange(formatIsoDate(cur.year, cur.month, cur.day));
        cur = addDays(cur, 7);
      }
      return occurrences;
    }
    case 'monthly': {
      const targetDay = rule.dayOfMonth ?? start.day;
      const startIdx = start.year * 12 + (start.month - 1);
      const firstOffset = Math.max(0, effStartCal.year * 12 + (effStartCal.month - 1) - startIdx);
      const lastOffset = effEndCal.year * 12 + (effEndCal.month - 1) - startIdx;
      for (let offset = firstOffset; offset <= lastOffset; offset += 1) {
        const ym = addMonths(start.year, start.month, offset);
        pushInRange(formatIsoDate(ym.year, ym.month, Math.min(targetDay, daysInMonth(ym.year, ym.month))));
      }
      return occurrences;
    }
    case 'yearly': {
      const firstYear = Math.max(start.year, effStartCal.year);
      for (let year = firstYear; year <= effEndCal.year; year += 1) {
        pushInRange(formatIsoDate(year, start.month, Math.min(start.day, daysInMonth(year, start.month))));
      }
      return occurrences;
    }
  }
}

/** Computes estimated safe-to-spend balance using exact integer minor-unit arithmetic. */
export function computeSafeToSpend(
  liquidMinor: number,
  upcomingBillsMinor: number,
  reservedGoalsMinor: number,
  currency: CurrencyCode,
): MeasuredValue<Money> {
  assertInt(liquidMinor, 'liquidMinor');
  assertInt(upcomingBillsMinor, 'upcomingBillsMinor');
  assertInt(reservedGoalsMinor, 'reservedGoalsMinor');
  return {
    value: makeMoney(liquidMinor - upcomingBillsMinor - reservedGoalsMinor, currency),
    basis: 'estimated',
  };
}

/** Computes savings rate (`actual`) and emergency fund months (`estimated`) with zero guards. */
export function computeFinancialMetrics(input: FinancialMetricsInput): FinancialMetricsResult {
  assertInt(input.monthlyIncomeMinor, 'monthlyIncomeMinor');
  assertInt(input.monthlyExpenseMinor, 'monthlyExpenseMinor');
  assertInt(input.liquidEmergencySavingsMinor, 'liquidEmergencySavingsMinor');
  assertInt(input.averageEssentialExpenseMinor, 'averageEssentialExpenseMinor');
  assertCurrency(input.currency);

  const savingsRatePct: MeasuredValue<number> | null =
    input.monthlyIncomeMinor <= 0
      ? null
      : {
          value: ((input.monthlyIncomeMinor - input.monthlyExpenseMinor) / input.monthlyIncomeMinor) * 100,
          basis: 'actual',
        };
  const emergencyFundMonths: MeasuredValue<number> | null =
    input.averageEssentialExpenseMinor <= 0
      ? null
      : {
          value: input.liquidEmergencySavingsMinor / input.averageEssentialExpenseMinor,
          basis: 'estimated',
        };
  return { savingsRatePct, emergencyFundMonths };
}

/** Projects savings goal completion from a reference `YYYY-MM` period. */
export function projectGoalCompletion(goal: SavingsGoal, referenceYearMonth: string): GoalProjectionResult {
  const ref = parseYearMonth(referenceYearMonth, 'referenceYearMonth');
  assertInt(goal.targetMinor, 'goal.targetMinor', 0);
  assertInt(goal.currentMinor, 'goal.currentMinor');
  assertInt(goal.monthlyContributionMinor, 'goal.monthlyContributionMinor');
  assertCurrency(goal.currency);

  const remainingMinor = Math.max(0, goal.targetMinor - goal.currentMinor);
  const rawPct =
    goal.targetMinor === 0 ? (goal.currentMinor >= 0 ? 100 : 0) : (goal.currentMinor / goal.targetMinor) * 100;
  const progressPct = Math.min(100, Math.max(0, rawPct));

  if (remainingMinor === 0) {
    return {
      remainingMinor: 0,
      progressPct,
      monthsToGoal: { value: 0, basis: 'estimated' },
      estimatedYearMonth: { value: referenceYearMonth, basis: 'estimated' },
    };
  }
  if (goal.monthlyContributionMinor <= 0) {
    return {
      remainingMinor,
      progressPct,
      monthsToGoal: { value: null, basis: 'estimated' },
      estimatedYearMonth: { value: null, basis: 'estimated' },
    };
  }

  const months = Math.ceil(remainingMinor / goal.monthlyContributionMinor);
  const projected = addMonths(ref.year, ref.month, months);
  return {
    remainingMinor,
    progressPct,
    monthsToGoal: { value: months, basis: 'estimated' },
    estimatedYearMonth: { value: formatYearMonth(projected.year, projected.month), basis: 'estimated' },
  };
}

interface MutableDebtState {
  readonly debt: DebtItem;
  balance: number;
  totalInterest: number;
  totalPaid: number;
  payoffMonth: number | null;
}

function compareDebts(a: MutableDebtState, b: MutableDebtState, strategy: DebtPayoffStrategy): number {
  const rateDiff = b.debt.annualRateBps - a.debt.annualRateBps;
  const balDiff = a.balance - b.balance;
  const primary = strategy === 'avalanche' ? (rateDiff !== 0 ? rateDiff : balDiff) : (balDiff !== 0 ? balDiff : rateDiff);
  if (primary !== 0) return primary;
  return a.debt.id < b.debt.id ? -1 : a.debt.id > b.debt.id ? 1 : 0;
}

function applyDebtPayment(
  state: MutableDebtState,
  payment: number,
  month: number,
  payoffOrder: string[],
): number {
  if (payment <= 0) return 0;
  state.balance -= payment;
  state.totalPaid += payment;
  if (state.balance === 0 && state.payoffMonth === null) {
    state.payoffMonth = month;
    payoffOrder.push(state.debt.id);
  }
  return payment;
}

/** Simulates deterministic monthly debt payoff (`avalanche` vs `snowball`) with rollover. */
export function computeDebtPayoffPlan(
  debts: readonly DebtItem[],
  extraMonthlyBudgetMinor: number,
  strategy: DebtPayoffStrategy,
  maxMonths = 600,
): DebtPayoffPlanResult {
  const firstDebt = debts[0];
  if (firstDebt === undefined) throw new Error('At least one debt item is required');
  assertInt(extraMonthlyBudgetMinor, 'extraMonthlyBudgetMinor', 0);
  assertInt(maxMonths, 'maxMonths', 1);

  const currency = firstDebt.currency;
  assertCurrency(currency);

  let initialMinimumSum = 0;
  const states: MutableDebtState[] = debts.map((debt) => {
    if (debt.currency !== currency) {
      throw new Error(`Mixed currencies in debt payoff plan: ${debt.currency} !== ${currency}`);
    }
    assertInt(debt.balanceMinor, `debt(${debt.id}).balanceMinor`, 0);
    assertInt(debt.minimumPaymentMinor, `debt(${debt.id}).minimumPaymentMinor`, 0);
    assertInt(debt.annualRateBps, `debt(${debt.id}).annualRateBps`, 0);
    initialMinimumSum += debt.minimumPaymentMinor;
    return {
      debt,
      balance: debt.balanceMinor,
      totalInterest: 0,
      totalPaid: 0,
      payoffMonth: debt.balanceMinor === 0 ? 0 : null,
    };
  });

  const totalMonthlyBudget = initialMinimumSum + extraMonthlyBudgetMinor;
  assertInt(totalMonthlyBudget, 'totalMonthlyBudget');

  const payoffOrder: string[] = [];
  let monthsElapsed = 0;

  if (!states.every((s) => s.balance === 0)) {
    for (let month = 1; month <= maxMonths; month += 1) {
      monthsElapsed = month;
      for (const state of states) {
        if (state.balance <= 0) continue;
        const interest = Math.round(state.balance * (state.debt.annualRateBps / 10000 / 12));
        assertInt(state.balance + interest, 'debt balance after interest');
        state.balance += interest;
        state.totalInterest += interest;
      }

      let remainingBudget = totalMonthlyBudget;
      for (const state of states) {
        if (state.balance <= 0 || remainingBudget <= 0) continue;
        const minPay = Math.min(state.debt.minimumPaymentMinor, state.balance, remainingBudget);
        remainingBudget -= applyDebtPayment(state, minPay, month, payoffOrder);
      }

      if (remainingBudget > 0) {
        const prioritized = states
          .filter((s) => s.balance > 0)
          .sort((a, b) => compareDebts(a, b, strategy));
        for (const state of prioritized) {
          if (remainingBudget <= 0) break;
          remainingBudget -= applyDebtPayment(state, Math.min(remainingBudget, state.balance), month, payoffOrder);
        }
      }

      if (states.every((s) => s.balance === 0)) break;
    }
  }

  const paidOffAll = states.every((s) => s.balance === 0);
  let totalInterestMinor = 0;
  let totalPaidMinor = 0;
  let remainingBalanceMinor = 0;

  const debtSummaries: DebtPayoffDebtSummary[] = states.map((s) => {
    totalInterestMinor += s.totalInterest;
    totalPaidMinor += s.totalPaid;
    remainingBalanceMinor += s.balance;
    return {
      id: s.debt.id,
      name: s.debt.name,
      payoffMonth: s.payoffMonth,
      totalInterestMinor: s.totalInterest,
      totalPaidMinor: s.totalPaid,
      remainingBalanceMinor: s.balance,
    };
  });

  return {
    strategy,
    currency,
    monthsToPayoff: { value: paidOffAll ? monthsElapsed : null, basis: 'estimated' },
    totalInterestPaid: { value: makeMoney(totalInterestMinor, currency), basis: 'estimated' },
    totalPaid: { value: makeMoney(totalPaidMinor, currency), basis: 'estimated' },
    remainingBalance: { value: makeMoney(remainingBalanceMinor, currency), basis: 'estimated' },
    paidOffAll,
    payoffOrder,
    debts: debtSummaries,
  };
}

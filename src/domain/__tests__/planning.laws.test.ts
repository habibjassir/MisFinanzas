import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { DebtItem, RecurrenceRule, SavingsGoal } from '../contracts.js';
import { createMoney } from '../money.js';
import {
  computeDebtPayoffPlan,
  computeFinancialMetrics,
  computeSafeToSpend,
  generateDueOccurrences,
  projectGoalCompletion,
} from '../planning.js';

describe('planning laws', () => {
  it('LAW-10: generateDueOccurrences is deterministic, sorted, idempotent, and clamps month-end & leap-year dates', () => {
    const monthly31: RecurrenceRule = {
      id: 'rule-rent',
      frequency: 'monthly',
      startDate: '2026-01-31',
      dayOfMonth: 31,
      active: true,
      template: {
        kind: 'expense',
        amount: createMoney(1_500_000, 'COP'),
        accountId: 'bank-cop',
        description: 'Renta',
      },
    };

    const firstRun = generateDueOccurrences(monthly31, '2026-01-01', '2026-05-31');
    const secondRun = generateDueOccurrences(monthly31, '2026-01-01', '2026-05-31');
    expect(firstRun).toEqual(secondRun);
    expect(firstRun.map((o) => o.date)).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
    ]);
    expect(firstRun.every((o) => o.basis === 'estimated')).toBe(true);

    const leapYearly: RecurrenceRule = {
      id: 'rule-leap',
      frequency: 'yearly',
      startDate: '2024-02-29',
      active: true,
      template: {
        kind: 'expense',
        amount: createMoney(50_00, 'USD'),
        accountId: 'bank-usd',
        description: 'Dominio',
      },
    };
    const leapRun = generateDueOccurrences(leapYearly, '2024-01-01', '2028-12-31');
    expect(leapRun.map((o) => o.date)).toEqual([
      '2024-02-29',
      '2025-02-28',
      '2026-02-28',
      '2027-02-28',
      '2028-02-29',
    ]);

    const inactiveRule: RecurrenceRule = { ...monthly31, active: false };
    expect(generateDueOccurrences(inactiveRule, '2026-01-01', '2026-12-31')).toEqual([]);

    const boundedRule: RecurrenceRule = { ...monthly31, endDate: '2026-03-15' };
    expect(
      generateDueOccurrences(boundedRule, '2026-01-01', '2026-12-31').map((o) => o.date),
    ).toEqual(['2026-01-31', '2026-02-28']);

    const weeklyRule: RecurrenceRule = {
      id: 'rule-week',
      frequency: 'weekly',
      startDate: '2026-03-01',
      active: true,
      template: {
        kind: 'expense',
        amount: createMoney(40_000, 'COP'),
        accountId: 'bank-cop',
        description: 'Transporte',
      },
    };
    expect(
      generateDueOccurrences(weeklyRule, '2026-03-01', '2026-03-22').map((o) => o.date),
    ).toEqual(['2026-03-01', '2026-03-08', '2026-03-15', '2026-03-22']);

    expect(generateDueOccurrences(weeklyRule, '2026-03-31', '2026-03-01')).toEqual([]);
  });

  it('LAW-11: computeSafeToSpend always marks result as estimated and preserves exact integer arithmetic', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 50_000_000 }),
        fc.integer({ min: 0, max: 50_000_000 }),
        fc.integer({ min: 0, max: 50_000_000 }),
        fc.constantFrom('COP', 'USD'),
        (liquid, bills, reserves, currency) => {
          const result = computeSafeToSpend(liquid, bills, reserves, currency);
          expect(result.basis).toBe('estimated');
          expect(result.value.currency).toBe(currency);
          expect(result.value.minorUnits).toBe(liquid - bills - reserves);
          expect(Number.isSafeInteger(result.value.minorUnits)).toBe(true);
        },
      ),
    );
  });

  it('LAW-11: computeFinancialMetrics distinguishes actual savingsRatePct and estimated emergencyFundMonths with zero guards', () => {
    const metrics = computeFinancialMetrics({
      monthlyIncomeMinor: 4_000_000,
      monthlyExpenseMinor: 3_000_000,
      liquidEmergencySavingsMinor: 12_000_000,
      averageEssentialExpenseMinor: 2_000_000,
      currency: 'COP',
    });
    expect(metrics.savingsRatePct?.basis).toBe('actual');
    expect(metrics.savingsRatePct?.value).toBeCloseTo(25, 6);
    expect(metrics.emergencyFundMonths?.basis).toBe('estimated');
    expect(metrics.emergencyFundMonths?.value).toBeCloseTo(6, 6);

    const zeroed = computeFinancialMetrics({
      monthlyIncomeMinor: 0,
      monthlyExpenseMinor: 500_000,
      liquidEmergencySavingsMinor: 1_000_000,
      averageEssentialExpenseMinor: 0,
      currency: 'COP',
    });
    expect(zeroed.savingsRatePct).toBeNull();
    expect(zeroed.emergencyFundMonths).toBeNull();
  });

  it('LAW-11: projectGoalCompletion marks projections as estimated and handles reached & unreachable goals', () => {
    const goal: SavingsGoal = {
      id: 'g1',
      name: 'Fondo viaje',
      targetMinor: 1000_00,
      currentMinor: 250_00,
      monthlyContributionMinor: 250_00,
      currency: 'USD',
    };
    const p1 = projectGoalCompletion(goal, '2026-03');
    expect(p1.remainingMinor).toBe(750_00);
    expect(p1.progressPct).toBeCloseTo(25, 6);
    expect(p1.monthsToGoal).toEqual({ value: 3, basis: 'estimated' });
    expect(p1.estimatedYearMonth).toEqual({ value: '2026-06', basis: 'estimated' });

    const reached = projectGoalCompletion({ ...goal, currentMinor: 1200_00 }, '2026-03');
    expect(reached.remainingMinor).toBe(0);
    expect(reached.progressPct).toBe(100);
    expect(reached.monthsToGoal).toEqual({ value: 0, basis: 'estimated' });
    expect(reached.estimatedYearMonth).toEqual({ value: '2026-03', basis: 'estimated' });

    const stalled = projectGoalCompletion(
      { ...goal, monthlyContributionMinor: 0 },
      '2026-03',
    );
    expect(stalled.monthsToGoal).toEqual({ value: null, basis: 'estimated' });
    expect(stalled.estimatedYearMonth).toEqual({ value: null, basis: 'estimated' });
  });

  it('LAW-12: computeDebtPayoffPlan avalanche never pays more total interest than snowball and all summaries are estimated', () => {
    const debts: readonly DebtItem[] = [
      {
        id: 'd-card',
        name: 'Tarjeta',
        balanceMinor: 4_000_00,
        currency: 'USD',
        annualRateBps: 2400,
        minimumPaymentMinor: 120_00,
      },
      {
        id: 'd-loan',
        name: 'Prestamo',
        balanceMinor: 1_500_00,
        currency: 'USD',
        annualRateBps: 1000,
        minimumPaymentMinor: 80_00,
      },
      {
        id: 'd-auto',
        name: 'Auto',
        balanceMinor: 6_000_00,
        currency: 'USD',
        annualRateBps: 1400,
        minimumPaymentMinor: 180_00,
      },
    ];

    const avalanche = computeDebtPayoffPlan(debts, 200_00, 'avalanche');
    const snowball = computeDebtPayoffPlan(debts, 200_00, 'snowball');

    expect(avalanche.paidOffAll).toBe(true);
    expect(snowball.paidOffAll).toBe(true);
    expect(avalanche.monthsToPayoff.basis).toBe('estimated');
    expect(avalanche.totalInterestPaid.basis).toBe('estimated');
    expect(avalanche.totalPaid.basis).toBe('estimated');
    expect(avalanche.remainingBalance.basis).toBe('estimated');
    expect(snowball.totalInterestPaid.basis).toBe('estimated');
    expect(avalanche.totalInterestPaid.value.minorUnits).toBeLessThanOrEqual(
      snowball.totalInterestPaid.value.minorUnits,
    );
    expect(snowball.payoffOrder[0]).toBe('d-loan');

    fc.assert(
      fc.property(
        fc.integer({ min: 100_00, max: 500_00 }),
        fc.integer({ min: 100_00, max: 500_00 }),
        fc.integer({ min: 1200, max: 3600 }),
        fc.integer({ min: 100, max: 900 }),
        fc.integer({ min: 50_00, max: 200_00 }),
        (balHigh, balLow, highRate, lowRate, extra) => {
          const pair: readonly DebtItem[] = [
            {
              id: 'high-apr',
              name: 'High APR',
              balanceMinor: balHigh,
              currency: 'USD',
              annualRateBps: highRate,
              minimumPaymentMinor: Math.max(20_00, Math.ceil(balHigh * 0.05)),
            },
            {
              id: 'low-apr',
              name: 'Low APR',
              balanceMinor: balLow,
              currency: 'USD',
              annualRateBps: lowRate,
              minimumPaymentMinor: Math.max(20_00, Math.ceil(balLow * 0.05)),
            },
          ];
          const av = computeDebtPayoffPlan(pair, extra, 'avalanche');
          const sn = computeDebtPayoffPlan(pair, extra, 'snowball');
          expect(av.totalInterestPaid.basis).toBe('estimated');
          expect(sn.totalInterestPaid.basis).toBe('estimated');
          if (av.paidOffAll && sn.paidOffAll) {
            expect(av.totalInterestPaid.value.minorUnits).toBeLessThanOrEqual(
              sn.totalInterestPaid.value.minorUnits,
            );
          }
        },
      ),
    );
  });

  it('LAW-12: computeDebtPayoffPlan respects maxMonths for unpayable debt and rejects mixed currencies', () => {
    const unpayable: readonly DebtItem[] = [
      {
        id: 'trap',
        name: 'Interes mayor a cuota',
        balanceMinor: 10_000_00,
        currency: 'USD',
        annualRateBps: 3600,
        minimumPaymentMinor: 100_00,
      },
    ];
    const result = computeDebtPayoffPlan(unpayable, 0, 'avalanche', 12);
    expect(result.paidOffAll).toBe(false);
    expect(result.monthsToPayoff).toEqual({ value: null, basis: 'estimated' });
    expect(result.remainingBalance.value.minorUnits).toBeGreaterThan(0);

    const mixed: readonly DebtItem[] = [
      {
        id: 'm1',
        name: 'COP Debt',
        balanceMinor: 100_000,
        currency: 'COP',
        annualRateBps: 1800,
        minimumPaymentMinor: 10_000,
      },
      {
        id: 'm2',
        name: 'USD Debt',
        balanceMinor: 100_00,
        currency: 'USD',
        annualRateBps: 1200,
        minimumPaymentMinor: 10_00,
      },
    ];
    expect(() => computeDebtPayoffPlan(mixed, 0, 'avalanche')).toThrow();
  });
});

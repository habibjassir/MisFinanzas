import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CURRENCIES,
  computeAccountBalances,
  createMoney,
  evaluateCalculatorExpression,
  generateDueOccurrences,
  type Account,
  type RecurrenceRule,
} from '../index.js';

function makeDailyRule(startDate: string, endDate?: string): RecurrenceRule {
  return {
    id: 'rule-daily',
    frequency: 'daily',
    startDate,
    ...(endDate !== undefined ? { endDate } : {}),
    active: true,
    template: {
      kind: 'expense',
      amount: createMoney(5000, 'COP'),
      accountId: 'acc-cash',
      description: 'Transporte diario',
    },
  };
}

describe('domain edge cases and barrel exports', () => {
  it('generates consecutive daily occurrences inside the requested window', () => {
    const rule = makeDailyRule('2026-12-10');
    const occurrences = generateDueOccurrences(rule, '2026-12-12', '2026-12-15');
    expect(occurrences.map((o) => o.date)).toEqual([
      '2026-12-12',
      '2026-12-13',
      '2026-12-14',
      '2026-12-15',
    ]);
  });

  it('terminates cleanly for daily and weekly rules ending on 9999-12-31', () => {
    const daily = makeDailyRule('9999-12-29', '9999-12-31');
    const dailyOccurrences = generateDueOccurrences(daily, '9999-12-29', '9999-12-31');
    expect(dailyOccurrences.map((o) => o.date)).toEqual([
      '9999-12-29',
      '9999-12-30',
      '9999-12-31',
    ]);

    const weekly: RecurrenceRule = {
      ...makeDailyRule('9999-12-24', '9999-12-31'),
      id: 'rule-weekly-max',
      frequency: 'weekly',
    };
    const weeklyOccurrences = generateDueOccurrences(weekly, '9999-12-24', '9999-12-31');
    expect(weeklyOccurrences.map((o) => o.date)).toEqual(['9999-12-24', '9999-12-31']);
  });

  it('guards calculator nesting depth and handles long unary chains iteratively', () => {
    const deeplyNested = `${'('.repeat(80)}1${')'.repeat(80)}`;
    const nestedResult = evaluateCalculatorExpression(deeplyNested);
    expect(nestedResult.ok).toBe(false);
    if (!nestedResult.ok) {
      expect(nestedResult.error).toMatch(/nesting/i);
    }

    const longUnary = `${'-'.repeat(100)}5`;
    const unaryResult = evaluateCalculatorExpression(longUnary);
    expect(unaryResult).toEqual({ ok: true, value: 5 });
  });

  it('exposes the public domain API through src/domain/index.ts', () => {
    expect(DEFAULT_CURRENCIES.some((c) => c.code === 'COP' && c.decimals === 0)).toBe(true);
    expect(DEFAULT_CURRENCIES.some((c) => c.code === 'USD' && c.decimals === 2)).toBe(true);

    const accounts: readonly Account[] = [
      {
        id: 'acc-cash',
        name: 'Efectivo',
        kind: 'cash',
        currency: 'COP',
        initialBalanceMinor: 100000,
      },
    ];
    const balances = computeAccountBalances(accounts, []);
    expect(balances['acc-cash']).toEqual(createMoney(100000, 'COP'));
  });
});

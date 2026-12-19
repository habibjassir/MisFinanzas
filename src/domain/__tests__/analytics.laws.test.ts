import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type {
  Account,
  CurrencyDef,
  DebtItem,
  ExchangeRateTable,
  Transaction,
} from '../contracts.js';
import {
  compareDebtPayoffStrategies,
  computeInvestmentSummary,
  computeNetWorthHistory,
} from '../analytics.js';
import { createMoney } from '../money.js';

const COP: CurrencyDef = {
  code: 'COP',
  symbol: '$',
  name: 'Peso colombiano',
  decimals: 0,
  isCustom: false,
};

const USD: CurrencyDef = {
  code: 'USD',
  symbol: '$',
  name: 'US Dollar',
  decimals: 2,
  isCustom: false,
};

const CURRENCIES: readonly CurrencyDef[] = [COP, USD];

const RATES: ExchangeRateTable = {
  baseCurrency: 'COP',
  ratesToBase: {
    COP: 1,
    USD: 4000,
  },
};

const bankCop: Account = {
  id: 'bank-cop',
  name: 'Banco Principal',
  kind: 'bank',
  currency: 'COP',
  initialBalanceMinor: 2_000_000,
};

const cashCop: Account = {
  id: 'cash-cop',
  name: 'Efectivo',
  kind: 'cash',
  currency: 'COP',
  initialBalanceMinor: 300_000,
};

const cardCop: Account = {
  id: 'card-cop',
  name: 'Tarjeta Credito',
  kind: 'credit_card',
  currency: 'COP',
  initialBalanceMinor: 0,
  creditLimitMinor: 5_000_000,
};

const debtCop: Account = {
  id: 'debt-cop',
  name: 'Prestamo',
  kind: 'debt',
  currency: 'COP',
  initialBalanceMinor: -500_000,
};

const highYieldCop: Account = {
  id: 'hy-cop',
  name: 'Bolsillo Alto Rendimiento',
  kind: 'high_yield',
  currency: 'COP',
  initialBalanceMinor: 1_000_000,
  annualRateBps: 1050,
};

const brokerCop: Account = {
  id: 'inv-cop',
  name: 'Inversion COP',
  kind: 'investment',
  currency: 'COP',
  initialBalanceMinor: 500_000,
  annualRateBps: 800,
};

const brokerUsd: Account = {
  id: 'inv-usd',
  name: 'Broker USD',
  kind: 'investment',
  currency: 'USD',
  initialBalanceMinor: 100_00,
  annualRateBps: 500,
};

describe('analytics laws', () => {
  it('LAW-01: computeInvestmentSummary includes only high_yield and investment accounts and returns zero totals for empty portfolio', () => {
    const emptySummary = computeInvestmentSummary(
      [bankCop, cashCop, cardCop, debtCop],
      [],
      CURRENCIES,
      RATES,
    );

    expect(emptySummary.accounts).toEqual([]);
    expect(emptySummary.totalCurrentBalance).toEqual({
      value: createMoney(0, 'COP'),
      basis: 'actual',
    });
    expect(emptySummary.totalNetContributions).toEqual({
      value: createMoney(0, 'COP'),
      basis: 'actual',
    });
    expect(emptySummary.totalNetGain).toEqual({
      value: createMoney(0, 'COP'),
      basis: 'actual',
    });
    expect(emptySummary.totalReturnPct).toEqual({
      value: null,
      basis: 'estimated',
    });
    expect(emptySummary.totalProjectedAnnualYield).toEqual({
      value: createMoney(0, 'COP'),
      basis: 'estimated',
    });

    const mixedAccountsSummary = computeInvestmentSummary(
      [bankCop, cashCop, cardCop, debtCop, highYieldCop, brokerUsd],
      [],
      CURRENCIES,
      RATES,
    );
    expect(mixedAccountsSummary.accounts.map((item) => item.account.id)).toEqual([
      highYieldCop.id,
      brokerUsd.id,
    ]);
  });

  it('LAW-02: adjustment transactions change currentBalance and netGainMinor identically while leaving netContributionsMinor unchanged', () => {
    const txs: readonly Transaction[] = [
      {
        id: 'adj-gain',
        date: '2026-03-10',
        kind: 'adjustment',
        amount: createMoney(250_000, 'COP'),
        accountId: highYieldCop.id,
        description: 'Valorizacion mercado',
      },
      {
        id: 'adj-loss',
        date: '2026-04-10',
        kind: 'adjustment',
        amount: createMoney(-120_000, 'COP'),
        accountId: brokerCop.id,
        description: 'Correccion mercado',
      },
    ];

    const summary = computeInvestmentSummary(
      [highYieldCop, brokerCop],
      txs,
      CURRENCIES,
      RATES,
    );

    const hy = summary.accounts.find((m) => m.account.id === highYieldCop.id);
    const inv = summary.accounts.find((m) => m.account.id === brokerCop.id);

    expect(hy).toBeDefined();
    expect(inv).toBeDefined();
    if (hy === undefined || inv === undefined) return;

    expect(hy.currentBalance).toEqual({
      value: createMoney(1_250_000, 'COP'),
      basis: 'actual',
    });
    expect(hy.netContributionsMinor).toBe(1_000_000);
    expect(hy.netGainMinor).toBe(250_000);
    expect(hy.returnPct.basis).toBe('estimated');
    expect(hy.returnPct.value).toBeCloseTo(25, 6);

    expect(inv.currentBalance).toEqual({
      value: createMoney(380_000, 'COP'),
      basis: 'actual',
    });
    expect(inv.netContributionsMinor).toBe(500_000);
    expect(inv.netGainMinor).toBe(-120_000);
    expect(inv.returnPct.basis).toBe('estimated');
    expect(inv.returnPct.value).toBeCloseTo(-24, 6);

    fc.assert(
      fc.property(
        fc.integer({ min: 100_000, max: 5_000_000 }),
        fc.integer({ min: -500_000, max: 500_000 }),
        (initial, adjDelta) => {
          const acc: Account = { ...highYieldCop, id: 'prop-hy', initialBalanceMinor: initial };
          const propTxs: readonly Transaction[] =
            adjDelta === 0
              ? []
              : [
                  {
                    id: 'prop-adj',
                    date: '2026-05-01',
                    kind: 'adjustment',
                    amount: createMoney(adjDelta, 'COP'),
                    accountId: acc.id,
                    description: 'Revaluacion',
                  },
                ];
          const res = computeInvestmentSummary([acc], propTxs, CURRENCIES, RATES);
          const metrics = res.accounts[0];
          expect(metrics).toBeDefined();
          if (metrics === undefined) return;
          expect(metrics.netContributionsMinor).toBe(initial);
          expect(metrics.currentBalance.value.minorUnits).toBe(initial + adjDelta);
          expect(metrics.netGainMinor).toBe(adjDelta);
          expect(metrics.returnPct.basis).toBe('estimated');
        },
      ),
    );
  });

  it('LAW-03: income, expense, and incoming/outgoing transfers update netContributionsMinor accurately including destinationAmount', () => {
    const txs: readonly Transaction[] = [
      {
        id: 't-fund-usd',
        date: '2026-03-01',
        kind: 'transfer',
        amount: createMoney(800_000, 'COP'),
        accountId: bankCop.id,
        destinationAccountId: brokerUsd.id,
        destinationAmount: createMoney(200_00, 'USD'),
        description: 'Fondeo broker USD',
      },
      {
        id: 't-income-usd',
        date: '2026-03-05',
        kind: 'income',
        amount: createMoney(25_00, 'USD'),
        accountId: brokerUsd.id,
        description: 'Dividendo',
      },
      {
        id: 't-expense-usd',
        date: '2026-03-06',
        kind: 'expense',
        amount: createMoney(5_00, 'USD'),
        accountId: brokerUsd.id,
        description: 'Comision',
      },
      {
        id: 't-withdraw-usd',
        date: '2026-03-10',
        kind: 'transfer',
        amount: createMoney(50_00, 'USD'),
        accountId: brokerUsd.id,
        destinationAccountId: bankCop.id,
        destinationAmount: createMoney(200_000, 'COP'),
        description: 'Retiro parcial',
      },
      {
        id: 't-in-cop',
        date: '2026-03-12',
        kind: 'transfer',
        amount: createMoney(300_000, 'COP'),
        accountId: bankCop.id,
        destinationAccountId: highYieldCop.id,
        description: 'Aporte ahorro',
      },
      {
        id: 't-out-cop',
        date: '2026-03-15',
        kind: 'transfer',
        amount: createMoney(100_000, 'COP'),
        accountId: highYieldCop.id,
        destinationAccountId: bankCop.id,
        description: 'Retiro ahorro',
      },
      {
        id: 't-adj-usd',
        date: '2026-03-20',
        kind: 'adjustment',
        amount: createMoney(30_00, 'USD'),
        accountId: brokerUsd.id,
        description: 'Ganancia mercado',
      },
    ];

    const summary = computeInvestmentSummary(
      [bankCop, highYieldCop, brokerUsd],
      txs,
      CURRENCIES,
      RATES,
    );

    const usdMetrics = summary.accounts.find((m) => m.account.id === brokerUsd.id);
    const hyMetrics = summary.accounts.find((m) => m.account.id === highYieldCop.id);

    expect(usdMetrics).toBeDefined();
    expect(hyMetrics).toBeDefined();
    if (usdMetrics === undefined || hyMetrics === undefined) return;

    // 100.00 + 200.00 (dest) + 25.00 (income) - 5.00 (expense) - 50.00 (out) = 270.00
    expect(usdMetrics.netContributionsMinor).toBe(270_00);
    expect(usdMetrics.currentBalance).toEqual({
      value: createMoney(300_00, 'USD'),
      basis: 'actual',
    });
    expect(usdMetrics.netGainMinor).toBe(30_00);

    // 1_000_000 + 300_000 - 100_000 = 1_200_000
    expect(hyMetrics.netContributionsMinor).toBe(1_200_000);
    expect(hyMetrics.currentBalance).toEqual({
      value: createMoney(1_200_000, 'COP'),
      basis: 'actual',
    });
    expect(hyMetrics.netGainMinor).toBe(0);

    // Self-transfers apply both legs independently (with and without destinationAmount)
    const selfSummary = computeInvestmentSummary(
      [highYieldCop],
      [
        {
          id: 't-self-same',
          date: '2026-03-21',
          kind: 'transfer',
          amount: createMoney(50_000, 'COP'),
          accountId: highYieldCop.id,
          destinationAccountId: highYieldCop.id,
          description: 'Self transfer',
        },
        {
          id: 't-self-diff',
          date: '2026-03-22',
          kind: 'transfer',
          amount: createMoney(50_000, 'COP'),
          destinationAmount: createMoney(60_000, 'COP'),
          accountId: highYieldCop.id,
          destinationAccountId: highYieldCop.id,
          description: 'Self transfer with destinationAmount',
        },
      ],
      CURRENCIES,
      RATES,
    );
    expect(selfSummary.accounts[0]?.netContributionsMinor).toBe(1_010_000);
    expect(selfSummary.accounts[0]?.currentBalance.value.minorUnits).toBe(1_010_000);
    expect(selfSummary.accounts[0]?.netGainMinor).toBe(0);
  });

  it('LAW-04: projectedAnnualYieldMinor computes rounded positive annual yield as estimated and returns null otherwise', () => {
    const noRate: Account = {
      id: 'inv-no-rate',
      name: 'Sin tasa',
      kind: 'investment',
      currency: 'COP',
      initialBalanceMinor: 1_000_000,
    };
    const zeroRate: Account = {
      id: 'inv-zero-rate',
      name: 'Tasa cero',
      kind: 'high_yield',
      currency: 'COP',
      initialBalanceMinor: 1_000_000,
      annualRateBps: 0,
    };
    const zeroBalance: Account = {
      id: 'inv-zero-bal',
      name: 'Saldo cero',
      kind: 'high_yield',
      currency: 'COP',
      initialBalanceMinor: 0,
      annualRateBps: 1200,
    };
    const negativeBalance: Account = {
      id: 'inv-neg-bal',
      name: 'Saldo negativo',
      kind: 'investment',
      currency: 'COP',
      initialBalanceMinor: -50_000,
      annualRateBps: 1200,
    };
    const roundingAccount: Account = {
      id: 'inv-round',
      name: 'Redondeo',
      kind: 'high_yield',
      currency: 'COP',
      initialBalanceMinor: 123_456,
      annualRateBps: 777,
    };

    const summary = computeInvestmentSummary(
      [noRate, zeroRate, zeroBalance, negativeBalance, roundingAccount],
      [],
      CURRENCIES,
      RATES,
    );

    const byId = new Map(summary.accounts.map((m) => [m.account.id, m]));

    expect(byId.get(noRate.id)?.projectedAnnualYieldMinor).toEqual({
      value: null,
      basis: 'estimated',
    });
    expect(byId.get(zeroRate.id)?.projectedAnnualYieldMinor).toEqual({
      value: null,
      basis: 'estimated',
    });
    expect(byId.get(zeroBalance.id)?.projectedAnnualYieldMinor).toEqual({
      value: null,
      basis: 'estimated',
    });
    expect(byId.get(negativeBalance.id)?.projectedAnnualYieldMinor).toEqual({
      value: null,
      basis: 'estimated',
    });

    const expectedYield = Math.round((123_456 * 777) / 10000);
    expect(byId.get(roundingAccount.id)?.projectedAnnualYieldMinor).toEqual({
      value: expectedYield,
      basis: 'estimated',
    });
    expect(summary.totalProjectedAnnualYield).toEqual({
      value: createMoney(expectedYield, 'COP'),
      basis: 'estimated',
    });
  });

  it('LAW-05: base-currency-only portfolio stays actual for monetary totals while multi-currency degrades to estimated', () => {
    const baseOnly = computeInvestmentSummary(
      [highYieldCop, brokerCop],
      [
        {
          id: 'gain-cop',
          date: '2026-03-01',
          kind: 'adjustment',
          amount: createMoney(150_000, 'COP'),
          accountId: highYieldCop.id,
          description: 'Interes',
        },
      ],
      CURRENCIES,
      RATES,
    );

    expect(baseOnly.totalCurrentBalance).toEqual({
      value: createMoney(1_650_000, 'COP'),
      basis: 'actual',
    });
    expect(baseOnly.totalNetContributions).toEqual({
      value: createMoney(1_500_000, 'COP'),
      basis: 'actual',
    });
    expect(baseOnly.totalNetGain).toEqual({
      value: createMoney(150_000, 'COP'),
      basis: 'actual',
    });
    expect(baseOnly.totalReturnPct.basis).toBe('estimated');
    expect(baseOnly.totalReturnPct.value).toBeCloseTo(10, 6);
    expect(baseOnly.totalProjectedAnnualYield.basis).toBe('estimated');
    expect(baseOnly.totalProjectedAnnualYield.value.minorUnits).toBe(
      Math.round((1_150_000 * 1050) / 10000) + Math.round((500_000 * 800) / 10000),
    );

    const multiCurrency = computeInvestmentSummary(
      [highYieldCop, brokerUsd],
      [
        {
          id: 'gain-usd',
          date: '2026-03-01',
          kind: 'adjustment',
          amount: createMoney(25_00, 'USD'),
          accountId: brokerUsd.id,
          description: 'Apreciacion',
        },
      ],
      CURRENCIES,
      RATES,
    );

    // 1_000_000 COP + 125.00 USD * 4000 = 1_500_000 COP
    expect(multiCurrency.totalCurrentBalance).toEqual({
      value: createMoney(1_500_000, 'COP'),
      basis: 'estimated',
    });
    // 1_000_000 COP + 100.00 USD * 4000 = 1_400_000 COP
    expect(multiCurrency.totalNetContributions).toEqual({
      value: createMoney(1_400_000, 'COP'),
      basis: 'estimated',
    });
    expect(multiCurrency.totalNetGain).toEqual({
      value: createMoney(100_000, 'COP'),
      basis: 'estimated',
    });
    expect(multiCurrency.totalReturnPct.basis).toBe('estimated');
    expect(multiCurrency.totalReturnPct.value).toBeCloseTo((100_000 / 1_400_000) * 100, 6);
    expect(multiCurrency.totalProjectedAnnualYield.basis).toBe('estimated');
    // hyCop: Math.round(1_000_000 * 1050 / 10000) = 105_000 COP
    // brokerUsd: Math.round(125_00 * 500 / 10000) = 6_25 (USD) -> 6.25 * 4000 = 25_000 COP
    expect(multiCurrency.totalProjectedAnnualYield.value).toEqual(createMoney(130_000, 'COP'));
  });

  it('LAW-06: computeNetWorthHistory computes exact leap-year and month-end dates, filters tx.date <= asOfDate, preserves net worth identity, and rejects invalid yearMonth', () => {
    const txs: readonly Transaction[] = [
      {
        id: 'nw-1',
        date: '2024-02-29',
        kind: 'income',
        amount: createMoney(500_000, 'COP'),
        accountId: bankCop.id,
        description: 'Ingreso bisiesto',
      },
      {
        id: 'nw-2',
        date: '2024-03-01',
        kind: 'expense',
        amount: createMoney(200_000, 'COP'),
        accountId: bankCop.id,
        description: 'Gasto marzo 2024',
      },
      {
        id: 'nw-3',
        date: '2026-02-28',
        kind: 'expense',
        amount: createMoney(400_000, 'COP'),
        accountId: cardCop.id,
        description: 'Compra febrero 2026',
      },
      {
        id: 'nw-4',
        date: '2026-12-31',
        kind: 'income',
        amount: createMoney(1_000_000, 'COP'),
        accountId: bankCop.id,
        description: 'Bono fin de anio',
      },
      {
        id: 'nw-5',
        date: '2027-01-01',
        kind: 'income',
        amount: createMoney(9_000_000, 'COP'),
        accountId: bankCop.id,
        description: 'Fuera de rango',
      },
    ];

    const history = computeNetWorthHistory(
      [bankCop, cardCop, debtCop],
      txs,
      ['2024-02', '2026-02', '2026-12'],
      CURRENCIES,
      RATES,
    );

    expect(history).toHaveLength(3);
    expect(history.map((p) => p.asOfDate)).toEqual([
      '2024-02-29',
      '2026-02-28',
      '2026-12-31',
    ]);

    const [p2024, p2026Feb, p2026Dec] = history;
    expect(p2024).toBeDefined();
    expect(p2026Feb).toBeDefined();
    expect(p2026Dec).toBeDefined();
    if (p2024 === undefined || p2026Feb === undefined || p2026Dec === undefined) return;

    // 2024-02-29: bank = 2_500_000, card = 0, debt = -500_000
    expect(p2024.netWorth.assets.value.minorUnits).toBe(2_500_000);
    expect(p2024.netWorth.liabilities.value.minorUnits).toBe(500_000);
    expect(p2024.netWorth.netWorth.value.minorUnits).toBe(2_000_000);
    expect(p2024.netWorth.netWorth.basis).toBe('actual');

    // 2026-02-28: bank = 2_300_000, card = -400_000, debt = -500_000
    expect(p2026Feb.netWorth.assets.value.minorUnits).toBe(2_300_000);
    expect(p2026Feb.netWorth.liabilities.value.minorUnits).toBe(900_000);
    expect(p2026Feb.netWorth.netWorth.value.minorUnits).toBe(1_400_000);

    // 2026-12-31: bank = 3_300_000, card = -400_000, debt = -500_000 (excludes 2027-01-01)
    expect(p2026Dec.netWorth.assets.value.minorUnits).toBe(3_300_000);
    expect(p2026Dec.netWorth.liabilities.value.minorUnits).toBe(900_000);
    expect(p2026Dec.netWorth.netWorth.value.minorUnits).toBe(2_400_000);

    for (const point of history) {
      expect(
        point.netWorth.assets.value.minorUnits - point.netWorth.liabilities.value.minorUnits,
      ).toBe(point.netWorth.netWorth.value.minorUnits);
    }

    const fxHistory = computeNetWorthHistory(
      [bankCop, brokerUsd],
      [],
      ['2026-02'],
      CURRENCIES,
      RATES,
    );
    expect(fxHistory[0]?.netWorth.assets.basis).toBe('estimated');
    expect(fxHistory[0]?.netWorth.liabilities.basis).toBe('estimated');
    expect(fxHistory[0]?.netWorth.netWorth.basis).toBe('estimated');

    expect(() =>
      computeNetWorthHistory([bankCop], [], ['2026-13'], CURRENCIES, RATES),
    ).toThrow();
    expect(() =>
      computeNetWorthHistory([bankCop], [], ['2026-00'], CURRENCIES, RATES),
    ).toThrow();
    expect(() =>
      computeNetWorthHistory([bankCop], [], ['2026-2'], CURRENCIES, RATES),
    ).toThrow();
    expect(() =>
      computeNetWorthHistory([bankCop], [], ['2026-02-28'], CURRENCIES, RATES),
    ).toThrow();
    expect(() =>
      computeNetWorthHistory([bankCop], [], ['invalid'], CURRENCIES, RATES),
    ).toThrow();
  });

  it('LAW-07: compareDebtPayoffStrategies rejects empty debts, duplicate debt.id, and mixed currencies', () => {
    expect(() => compareDebtPayoffStrategies([], 100_00)).toThrow();

    const duplicateIds: readonly DebtItem[] = [
      {
        id: 'dup-1',
        name: 'Debt A',
        balanceMinor: 1_000_00,
        currency: 'USD',
        annualRateBps: 1800,
        minimumPaymentMinor: 50_00,
      },
      {
        id: 'dup-1',
        name: 'Debt B',
        balanceMinor: 2_000_00,
        currency: 'USD',
        annualRateBps: 1200,
        minimumPaymentMinor: 80_00,
      },
    ];
    expect(() => compareDebtPayoffStrategies(duplicateIds, 50_00)).toThrow();

    const mixedCurrencies: readonly DebtItem[] = [
      {
        id: 'cur-1',
        name: 'COP Debt',
        balanceMinor: 500_000,
        currency: 'COP',
        annualRateBps: 2400,
        minimumPaymentMinor: 50_000,
      },
      {
        id: 'cur-2',
        name: 'USD Debt',
        balanceMinor: 500_00,
        currency: 'USD',
        annualRateBps: 1200,
        minimumPaymentMinor: 50_00,
      },
    ];
    expect(() => compareDebtPayoffStrategies(mixedCurrencies, 100_00)).toThrow();
  });

  it('LAW-08: compareDebtPayoffStrategies preserves avalanche optimality, estimated basis, and deterministic recommendation across valid 2-debt sets', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 100_00, max: 500_00 }),
        fc.integer({ min: 100_00, max: 500_00 }),
        fc.integer({ min: 1200, max: 3600 }),
        fc.integer({ min: 100, max: 900 }),
        fc.integer({ min: 0, max: 200_00 }),
        (balHigh, balLow, highRate, lowRate, extra) => {
          const debts: readonly DebtItem[] = [
            {
              id: 'debt-high-apr',
              name: 'High APR',
              balanceMinor: balHigh,
              currency: 'USD',
              annualRateBps: highRate,
              minimumPaymentMinor: Math.max(20_00, Math.ceil(balHigh * 0.05)),
            },
            {
              id: 'debt-low-apr',
              name: 'Low APR',
              balanceMinor: balLow,
              currency: 'USD',
              annualRateBps: lowRate,
              minimumPaymentMinor: Math.max(20_00, Math.ceil(balLow * 0.05)),
            },
          ];

          const result = compareDebtPayoffStrategies(debts, extra);
          expect(result.currency).toBe('USD');
          expect(result.interestSavedByAvalanche.basis).toBe('estimated');
          expect(result.interestSavedByAvalanche.value.currency).toBe('USD');
          expect(result.interestSavedByAvalanche.value.minorUnits).toBeGreaterThanOrEqual(0);
          expect(result.monthsSavedByAvalanche.basis).toBe('estimated');

          const avInt = result.avalanche.totalInterestPaid.value.minorUnits;
          const snInt = result.snowball.totalInterestPaid.value.minorUnits;
          const avMonths = result.avalanche.monthsToPayoff.value;
          const snMonths = result.snowball.monthsToPayoff.value;

          if (result.avalanche.paidOffAll && result.snowball.paidOffAll) {
            const roundingSlack = Math.max(avMonths ?? 0, snMonths ?? 0);
            expect(avInt).toBeLessThanOrEqual(snInt + roundingSlack);
            expect(result.interestSavedByAvalanche.value.minorUnits).toBe(Math.max(0, snInt - avInt));
          }

          if (avMonths !== null && snMonths !== null) {
            expect(result.monthsSavedByAvalanche.value).toBe(snMonths - avMonths);
          } else {
            expect(result.monthsSavedByAvalanche.value).toBeNull();
          }

          if (avInt < snInt) {
            expect(result.recommendedStrategy).toBe('avalanche');
          } else if (snInt < avInt) {
            expect(result.recommendedStrategy).toBe('snowball');
          } else if (avMonths !== null && snMonths !== null) {
            if (avMonths < snMonths) {
              expect(result.recommendedStrategy).toBe('avalanche');
            } else if (snMonths < avMonths) {
              expect(result.recommendedStrategy).toBe('snowball');
            } else {
              expect(result.recommendedStrategy).toBe('tie');
            }
          } else if (avMonths !== null) {
            expect(result.recommendedStrategy).toBe('avalanche');
          } else if (snMonths !== null) {
            expect(result.recommendedStrategy).toBe('snowball');
          } else {
            expect(result.recommendedStrategy).toBe('tie');
          }
        },
      ),
    );
  });
});

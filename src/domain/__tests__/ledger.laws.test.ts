import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type {
  Account,
  CurrencyDef,
  ExchangeRateTable,
  Transaction,
} from '../contracts.js';
import {
  computeAccountBalances,
  computeCreditCardStatement,
  computeMonthlyFlow,
  computeNetWorth,
  computeReconciliationAdjustment,
} from '../ledger.js';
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

const XCU: CurrencyDef = {
  code: 'XCU',
  symbol: 'C',
  name: 'Custom Unit',
  decimals: 3,
  isCustom: true,
};

const CURRENCIES: readonly CurrencyDef[] = [COP, USD, XCU];

const RATES: ExchangeRateTable = {
  baseCurrency: 'COP',
  ratesToBase: {
    COP: 1,
    USD: 4000,
    XCU: 1000,
  },
};

const bankCop: Account = {
  id: 'bank-cop',
  name: 'Banco Principal',
  kind: 'bank',
  currency: 'COP',
  initialBalanceMinor: 1_000_000,
};

const savingsCop: Account = {
  id: 'savings-cop',
  name: 'Ahorro',
  kind: 'high_yield',
  currency: 'COP',
  initialBalanceMinor: 500_000,
};

const cardCop: Account = {
  id: 'card-cop',
  name: 'Tarjeta Credito',
  kind: 'credit_card',
  currency: 'COP',
  initialBalanceMinor: 0,
  creditLimitMinor: 5_000_000,
  cutoffDay: 15,
  paymentDueDay: 25,
};

const brokerUsd: Account = {
  id: 'broker-usd',
  name: 'Broker USD',
  kind: 'investment',
  currency: 'USD',
  initialBalanceMinor: 100_00,
};

describe('ledger laws', () => {
  it('LAW-07: computeAccountBalances applies income, expense, transfer, cross-currency transfer, and adjustment accurately', () => {
    const txs: readonly Transaction[] = [
      {
        id: 't1',
        date: '2026-03-01',
        kind: 'income',
        amount: createMoney(2_000_000, 'COP'),
        accountId: bankCop.id,
        description: 'Nomina',
      },
      {
        id: 't2',
        date: '2026-03-05',
        kind: 'expense',
        amount: createMoney(200_000, 'COP'),
        accountId: bankCop.id,
        description: 'Mercado',
      },
      {
        id: 't3',
        date: '2026-03-06',
        kind: 'transfer',
        amount: createMoney(300_000, 'COP'),
        accountId: bankCop.id,
        destinationAccountId: savingsCop.id,
        description: 'Ahorro mensual',
      },
      {
        id: 't4',
        date: '2026-03-07',
        kind: 'transfer',
        amount: createMoney(400_000, 'COP'),
        accountId: bankCop.id,
        destinationAccountId: brokerUsd.id,
        destinationAmount: createMoney(100_00, 'USD'),
        description: 'Fondeo broker',
      },
      {
        id: 't5',
        date: '2026-03-08',
        kind: 'adjustment',
        amount: createMoney(-15_000, 'COP'),
        accountId: savingsCop.id,
        description: 'Cuadre',
      },
    ];

    const balances = computeAccountBalances([bankCop, savingsCop, brokerUsd], txs);
    expect(balances[bankCop.id]).toEqual({ minorUnits: 2_100_000, currency: 'COP' });
    expect(balances[savingsCop.id]).toEqual({ minorUnits: 785_000, currency: 'COP' });
    expect(balances[brokerUsd.id]).toEqual({ minorUnits: 200_00, currency: 'USD' });
  });

  it('LAW-07: computeAccountBalances conserves total balance across same-currency internal transfers', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10_000_000 }),
        fc.integer({ min: 0, max: 10_000_000 }),
        fc.array(
          fc.record({
            amount: fc.integer({ min: 1, max: 500_000 }),
            reverse: fc.boolean(),
          }),
          { maxLength: 30 },
        ),
        (initA, initB, transfers) => {
          const a: Account = { ...bankCop, id: 'a', initialBalanceMinor: initA };
          const b: Account = { ...savingsCop, id: 'b', initialBalanceMinor: initB };
          const txs: Transaction[] = transfers.map((tr, i) => ({
            id: `tr-${i}`,
            date: '2026-03-10',
            kind: 'transfer',
            amount: createMoney(tr.amount, 'COP'),
            accountId: tr.reverse ? 'b' : 'a',
            destinationAccountId: tr.reverse ? 'a' : 'b',
            description: 'Transferencia interna',
          }));
          const balances = computeAccountBalances([a, b], txs);
          const totalAfter = (balances['a']?.minorUnits ?? 0) + (balances['b']?.minorUnits ?? 0);
          expect(totalAfter).toBe(initA + initB);
        },
      ),
    );
  });

  it('LAW-07: computeAccountBalances rejects invalid transfers without destination or with mismatched currency', () => {
    const missingDest: Transaction = {
      id: 'bad-1',
      date: '2026-03-01',
      kind: 'transfer',
      amount: createMoney(1000, 'COP'),
      accountId: bankCop.id,
      description: 'Sin destino',
    };
    expect(() => computeAccountBalances([bankCop, savingsCop], [missingDest])).toThrow();

    const mismatchCurrency: Transaction = {
      id: 'bad-2',
      date: '2026-03-01',
      kind: 'transfer',
      amount: createMoney(1000, 'COP'),
      accountId: bankCop.id,
      destinationAccountId: brokerUsd.id,
      description: 'Sin monto destino en USD',
    };
    expect(() => computeAccountBalances([bankCop, brokerUsd], [mismatchCurrency])).toThrow();
  });

  it('LAW-08: computeMonthlyFlow excludes transfers from income/expense and filters by yearMonth and currency', () => {
    const txs: readonly Transaction[] = [
      {
        id: 'f1',
        date: '2026-03-01',
        kind: 'income',
        amount: createMoney(3_000_000, 'COP'),
        accountId: bankCop.id,
        description: 'Salario',
      },
      {
        id: 'f2',
        date: '2026-03-10',
        kind: 'expense',
        amount: createMoney(800_000, 'COP'),
        accountId: bankCop.id,
        description: 'Renta',
      },
      {
        id: 'f3',
        date: '2026-03-12',
        kind: 'transfer',
        amount: createMoney(500_000, 'COP'),
        accountId: bankCop.id,
        destinationAccountId: savingsCop.id,
        description: 'Ahorro',
      },
      {
        id: 'f4',
        date: '2026-03-15',
        kind: 'income',
        amount: createMoney(100_00, 'USD'),
        accountId: brokerUsd.id,
        description: 'Dividendo USD',
      },
      {
        id: 'f5',
        date: '2026-02-28',
        kind: 'expense',
        amount: createMoney(999_999, 'COP'),
        accountId: bankCop.id,
        description: 'Mes anterior',
      },
    ];

    const flow = computeMonthlyFlow(txs, '2026-03', 'COP');
    expect(flow.income).toEqual({
      value: { minorUnits: 3_000_000, currency: 'COP' },
      basis: 'actual',
    });
    expect(flow.expense).toEqual({
      value: { minorUnits: 800_000, currency: 'COP' },
      basis: 'actual',
    });
    expect(flow.net).toEqual({
      value: { minorUnits: 2_200_000, currency: 'COP' },
      basis: 'actual',
    });
    expect(flow.transferVolume).toEqual({
      value: { minorUnits: 500_000, currency: 'COP' },
      basis: 'actual',
    });
  });

  it('LAW-09: computeReconciliationAdjustment returns null when matched and exact signed adjustment otherwise', () => {
    expect(
      computeReconciliationAdjustment(
        bankCop,
        createMoney(1_000_000, 'COP'),
        createMoney(1_000_000, 'COP'),
        '2026-03-20',
      ),
    ).toBeNull();

    fc.assert(
      fc.property(
        fc.integer({ min: -10_000_000, max: 10_000_000 }),
        fc.integer({ min: -10_000_000, max: 10_000_000 }),
        (current, observed) => {
          const adj = computeReconciliationAdjustment(
            bankCop,
            createMoney(current, 'COP'),
            createMoney(observed, 'COP'),
            '2026-03-20',
          );
          if (current === observed) {
            expect(adj).toBeNull();
          } else {
            expect(adj).not.toBeNull();
            if (adj !== null) {
              expect(adj.kind).toBe('adjustment');
              expect(adj.accountId).toBe(bankCop.id);
              expect(current + adj.amount.minorUnits).toBe(observed);
            }
          }
        },
      ),
    );

    expect(() =>
      computeReconciliationAdjustment(
        bankCop,
        createMoney(100, 'COP'),
        createMoney(100, 'USD'),
        '2026-03-20',
      ),
    ).toThrow();
    expect(() =>
      computeReconciliationAdjustment(
        bankCop,
        createMoney(100, 'USD'),
        createMoney(100, 'USD'),
        '2026-03-20',
      ),
    ).toThrow();
  });

  it('LAW-07/LAW-08: computeCreditCardStatement computes period bounds, clamped due dates, balance, and available credit', () => {
    const txs: readonly Transaction[] = [
      {
        id: 'cc1',
        date: '2026-02-15',
        kind: 'expense',
        amount: createMoney(500_000, 'COP'),
        accountId: cardCop.id,
        description: 'Ciclo anterior',
      },
      {
        id: 'cc2',
        date: '2026-02-16',
        kind: 'expense',
        amount: createMoney(1_200_000, 'COP'),
        accountId: cardCop.id,
        description: 'Compra inicio ciclo',
      },
      {
        id: 'cc3',
        date: '2026-03-15',
        kind: 'expense',
        amount: createMoney(300_000, 'COP'),
        accountId: cardCop.id,
        description: 'Compra fecha corte',
      },
      {
        id: 'cc4',
        date: '2026-03-10',
        kind: 'transfer',
        amount: createMoney(500_000, 'COP'),
        accountId: bankCop.id,
        destinationAccountId: cardCop.id,
        description: 'Abono tarjeta',
      },
      {
        id: 'cc5',
        date: '2026-03-16',
        kind: 'expense',
        amount: createMoney(900_000, 'COP'),
        accountId: cardCop.id,
        description: 'Siguiente ciclo',
      },
    ];

    const stmt = computeCreditCardStatement(cardCop, txs, '2026-03');
    expect(stmt.periodStart).toBe('2026-02-16');
    expect(stmt.periodEnd).toBe('2026-03-15');
    expect(stmt.paymentDueDate).toBe('2026-03-25');
    expect(stmt.chargesMinor).toBe(1_500_000);
    expect(stmt.paymentsMinor).toBe(500_000);
    expect(stmt.statementBalanceMinor).toBe(1_000_000);
    expect(stmt.availableCreditMinor).toBe(4_000_000);

    // Cutoff day 31 clamps cleanly in February (non-leap 2026) and wraps due day <= cutoff to March
    const clampedCard: Account = {
      ...cardCop,
      cutoffDay: 31,
      paymentDueDay: 10,
    };
    const febStmt = computeCreditCardStatement(clampedCard, [], '2026-02');
    expect(febStmt.periodStart).toBe('2026-02-01');
    expect(febStmt.periodEnd).toBe('2026-02-28');
    expect(febStmt.paymentDueDate).toBe('2026-03-10');

    expect(() => computeCreditCardStatement(bankCop, [], '2026-03')).toThrow();
  });

  it('LAW-03/LAW-07: computeNetWorth keeps basis actual for single-currency and degrades to estimated when converting', () => {
    const singleCurrency = computeNetWorth(
      [
        { account: bankCop, balance: createMoney(1_000_000, 'COP') },
        { account: cardCop, balance: createMoney(-250_000, 'COP') },
      ],
      CURRENCIES,
      RATES,
    );
    expect(singleCurrency.assets).toEqual({
      value: { minorUnits: 1_000_000, currency: 'COP' },
      basis: 'actual',
    });
    expect(singleCurrency.liabilities).toEqual({
      value: { minorUnits: 250_000, currency: 'COP' },
      basis: 'actual',
    });
    expect(singleCurrency.netWorth).toEqual({
      value: { minorUnits: 750_000, currency: 'COP' },
      basis: 'actual',
    });

    const multiCurrency = computeNetWorth(
      [
        { account: bankCop, balance: createMoney(1_000_000, 'COP') },
        { account: brokerUsd, balance: createMoney(100_00, 'USD') },
        { account: cardCop, balance: createMoney(-200_000, 'COP') },
      ],
      CURRENCIES,
      RATES,
    );
    expect(multiCurrency.assets.basis).toBe('estimated');
    expect(multiCurrency.liabilities.basis).toBe('estimated');
    expect(multiCurrency.netWorth.basis).toBe('estimated');
    expect(multiCurrency.assets.value.minorUnits).toBe(1_400_000);
    expect(multiCurrency.liabilities.value.minorUnits).toBe(200_000);
    expect(multiCurrency.netWorth.value.minorUnits).toBe(1_200_000);
  });
});

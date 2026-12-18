import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { CurrencyDef, ExchangeRateTable } from '../contracts.js';
import {
  DEFAULT_CURRENCIES,
  addMoney,
  convertMoney,
  createMoney,
  evaluateCalculatorExpression,
  formatMoney,
  fromMinorUnits,
  parseQuickEntry,
  registerCustomCurrency,
  splitInstallments,
  subtractMoney,
  toMinorUnits,
} from '../money.js';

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

const SAMPLE_RATES: ExchangeRateTable = {
  baseCurrency: 'COP',
  ratesToBase: {
    COP: 1,
    USD: 4100,
    XCU: 8200,
  },
};

describe('money laws', () => {
  it('LAW-01: DEFAULT_CURRENCIES includes COP (0), USD (2), EUR, and MXN with valid metadata', () => {
    const byCode = new Map(DEFAULT_CURRENCIES.map((c) => [c.code, c]));
    expect(byCode.get('COP')?.decimals).toBe(0);
    expect(byCode.get('USD')?.decimals).toBe(2);
    expect(byCode.get('EUR')).toBeDefined();
    expect(byCode.get('MXN')).toBeDefined();
    for (const def of DEFAULT_CURRENCIES) {
      expect(def.code).toMatch(/^[A-Z0-9]{2,10}$/);
      expect(Number.isInteger(def.decimals)).toBe(true);
      expect(def.decimals).toBeGreaterThanOrEqual(0);
      expect(def.decimals).toBeLessThanOrEqual(4);
      expect(def.symbol.trim().length).toBeGreaterThan(0);
      expect(def.name.trim().length).toBeGreaterThan(0);
    }
  });

  it('LAW-01: registerCustomCurrency accepts valid 3-decimal currency without mutating catalog', () => {
    const before = DEFAULT_CURRENCIES.length;
    const updated = registerCustomCurrency(DEFAULT_CURRENCIES, XCU);
    expect(DEFAULT_CURRENCIES.length).toBe(before);
    expect(updated.length).toBe(before + 1);
    expect(updated.find((c) => c.code === 'XCU')).toEqual(XCU);
  });

  it('LAW-01: registerCustomCurrency rejects invalid code, invalid decimals, empty metadata, and duplicates', () => {
    expect(() =>
      registerCustomCurrency(DEFAULT_CURRENCIES, { ...XCU, code: 'usd' }),
    ).toThrow();
    expect(() =>
      registerCustomCurrency(DEFAULT_CURRENCIES, { ...XCU, code: 'A' }),
    ).toThrow();
    expect(() =>
      registerCustomCurrency(DEFAULT_CURRENCIES, { ...XCU, code: 'TOOLONGCODE' }),
    ).toThrow();
    expect(() =>
      registerCustomCurrency(DEFAULT_CURRENCIES, { ...XCU, code: 'AB-C' }),
    ).toThrow();
    expect(() =>
      registerCustomCurrency(DEFAULT_CURRENCIES, {
        ...XCU,
        decimals: 5 as unknown as CurrencyDef['decimals'],
      }),
    ).toThrow();
    expect(() =>
      registerCustomCurrency(DEFAULT_CURRENCIES, {
        ...XCU,
        decimals: -1 as unknown as CurrencyDef['decimals'],
      }),
    ).toThrow();
    expect(() =>
      registerCustomCurrency(DEFAULT_CURRENCIES, {
        ...XCU,
        decimals: 1.5 as unknown as CurrencyDef['decimals'],
      }),
    ).toThrow();
    expect(() =>
      registerCustomCurrency(DEFAULT_CURRENCIES, { ...XCU, symbol: '   ' }),
    ).toThrow();
    expect(() =>
      registerCustomCurrency(DEFAULT_CURRENCIES, { ...XCU, name: '' }),
    ).toThrow();
    expect(() =>
      registerCustomCurrency(DEFAULT_CURRENCIES, { ...XCU, code: 'COP' }),
    ).toThrow();
  });

  it('LAW-02: createMoney enforces safe integer minorUnits', () => {
    expect(createMoney(0, 'COP')).toEqual({ minorUnits: 0, currency: 'COP' });
    expect(createMoney(-0, 'USD').minorUnits).toBe(0);
    expect(Object.is(createMoney(-0, 'USD').minorUnits, -0)).toBe(false);
    expect(createMoney(48500, 'COP')).toEqual({ minorUnits: 48500, currency: 'COP' });
    expect(createMoney(-1250, 'USD')).toEqual({ minorUnits: -1250, currency: 'USD' });

    expect(() => createMoney(Number.NaN, 'COP')).toThrow();
    expect(() => createMoney(Number.POSITIVE_INFINITY, 'COP')).toThrow();
    expect(() => createMoney(Number.NEGATIVE_INFINITY, 'COP')).toThrow();
    expect(() => createMoney(12.34, 'USD')).toThrow();
    expect(() => createMoney(Number.MAX_SAFE_INTEGER + 1, 'COP')).toThrow();
  });

  it('LAW-02: toMinorUnits and fromMinorUnits round-trip safely across 0, 2, and 3 decimal currencies', () => {
    expect(toMinorUnits(48500, COP)).toEqual({ minorUnits: 48500, currency: 'COP' });
    expect(fromMinorUnits(createMoney(48500, 'COP'), COP)).toBe(48500);

    expect(toMinorUnits(19.99, USD)).toEqual({ minorUnits: 1999, currency: 'USD' });
    expect(fromMinorUnits(createMoney(1999, 'USD'), USD)).toBe(19.99);

    expect(toMinorUnits(1.234, XCU)).toEqual({ minorUnits: 1234, currency: 'XCU' });
    expect(fromMinorUnits(createMoney(1234, 'XCU'), XCU)).toBe(1.234);

    expect(() => toMinorUnits(Number.NaN, USD)).toThrow();
    expect(() => toMinorUnits(Number.POSITIVE_INFINITY, USD)).toThrow();
  });

  it('LAW-02: addMoney and subtractMoney obey group laws and reject currency mismatches', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -1_000_000_000, max: 1_000_000_000 }),
        fc.integer({ min: -1_000_000_000, max: 1_000_000_000 }),
        fc.constantFrom('COP', 'USD', 'XCU'),
        (a, b, currency) => {
          const ma = createMoney(a, currency);
          const mb = createMoney(b, currency);
          expect(addMoney(ma, mb)).toEqual(addMoney(mb, ma));
          expect(subtractMoney(addMoney(ma, mb), mb)).toEqual(ma);
          expect(Number.isSafeInteger(addMoney(ma, mb).minorUnits)).toBe(true);
        },
      ),
    );

    expect(() => addMoney(createMoney(100, 'COP'), createMoney(100, 'USD'))).toThrow();
    expect(() => subtractMoney(createMoney(100, 'COP'), createMoney(100, 'USD'))).toThrow();
  });

  it('LAW-02: formatMoney renders COP (0 decimals), USD (2 decimals), and custom (3 decimals)', () => {
    const copText = formatMoney(createMoney(48500, 'COP'), COP, 'es-CO');
    expect(copText).toContain('48');
    expect(copText).toContain('500');

    const usdText = formatMoney(createMoney(12345, 'USD'), USD, 'en-US');
    expect(usdText).toContain('123.45');

    const xcuText = formatMoney(createMoney(1250, 'XCU'), XCU, 'en-US');
    expect(xcuText).toContain('1.250');
  });

  it('LAW-03: convertMoney preserves basis actual on same currency and degrades to estimated cross-currency', () => {
    const same = convertMoney(createMoney(48500, 'COP'), COP, COP, SAMPLE_RATES);
    expect(same.basis).toBe('actual');
    expect(same.value).toEqual({ minorUnits: 48500, currency: 'COP' });

    const usdToCop = convertMoney(createMoney(10000, 'USD'), COP, USD, SAMPLE_RATES);
    expect(usdToCop.basis).toBe('estimated');
    expect(usdToCop.value).toEqual({ minorUnits: 410000, currency: 'COP' });

    const copToUsd = convertMoney(createMoney(410000, 'COP'), USD, COP, SAMPLE_RATES);
    expect(copToUsd.basis).toBe('estimated');
    expect(copToUsd.value).toEqual({ minorUnits: 10000, currency: 'USD' });

    const xcuToUsd = convertMoney(createMoney(1500, 'XCU'), USD, XCU, SAMPLE_RATES);
    expect(xcuToUsd.basis).toBe('estimated');
    expect(xcuToUsd.value).toEqual({ minorUnits: 300, currency: 'USD' });
  });

  it('LAW-03: convertMoney throws on missing, zero, negative, or non-finite exchange rates', () => {
    expect(() =>
      convertMoney(createMoney(100, 'USD'), COP, USD, {
        baseCurrency: 'COP',
        ratesToBase: { COP: 1 },
      }),
    ).toThrow();
    expect(() =>
      convertMoney(createMoney(100, 'USD'), COP, USD, {
        baseCurrency: 'COP',
        ratesToBase: { COP: 1, USD: 0 },
      }),
    ).toThrow();
    expect(() =>
      convertMoney(createMoney(100, 'USD'), COP, USD, {
        baseCurrency: 'COP',
        ratesToBase: { COP: 1, USD: -4100 },
      }),
    ).toThrow();
    expect(() =>
      convertMoney(createMoney(100, 'USD'), COP, USD, {
        baseCurrency: 'COP',
        ratesToBase: { COP: 1, USD: Number.POSITIVE_INFINITY },
      }),
    ).toThrow();
    expect(() =>
      convertMoney(createMoney(100, 'USD'), COP, USD, {
        baseCurrency: 'COP',
        ratesToBase: { COP: 1, USD: Number.NaN },
      }),
    ).toThrow();
  });

  it('LAW-04: splitInstallments conserves exact minorUnits sum and distributes remainder deterministically to earliest installments', () => {
    expect(splitInstallments(createMoney(10000, 'USD'), 3).map((m) => m.minorUnits)).toEqual([
      3334, 3333, 3333,
    ]);
    expect(splitInstallments(createMoney(10001, 'COP'), 3).map((m) => m.minorUnits)).toEqual([
      3334, 3334, 3333,
    ]);
    expect(splitInstallments(createMoney(5000, 'COP'), 1)).toEqual([
      { minorUnits: 5000, currency: 'COP' },
    ]);
    expect(splitInstallments(createMoney(0, 'USD'), 4).map((m) => m.minorUnits)).toEqual([
      0, 0, 0, 0,
    ]);

    fc.assert(
      fc.property(
        fc.integer({ min: -10_000_000, max: 10_000_000 }),
        fc.integer({ min: 1, max: 48 }),
        fc.constantFrom('COP', 'USD', 'XCU'),
        (minor, count, currency) => {
          const parts = splitInstallments(createMoney(minor, currency), count);
          expect(parts.length).toBe(count);
          expect(parts.every((p) => p.currency === currency)).toBe(true);
          expect(parts.every((p) => Number.isSafeInteger(p.minorUnits))).toBe(true);
          const sum = parts.reduce((acc, p) => acc + p.minorUnits, 0);
          expect(sum).toBe(minor);

          const values = parts.map((p) => p.minorUnits);
          const minVal = Math.min(...values);
          const maxVal = Math.max(...values);
          expect(maxVal - minVal).toBeLessThanOrEqual(1);

          for (let i = 1; i < values.length; i += 1) {
            const prev = values[i - 1];
            const curr = values[i];
            if (prev !== undefined && curr !== undefined) {
              expect(prev).toBeGreaterThanOrEqual(curr);
            }
          }
        },
      ),
    );

    expect(() => splitInstallments(createMoney(1000, 'COP'), 0)).toThrow();
    expect(() => splitInstallments(createMoney(1000, 'COP'), -3)).toThrow();
    expect(() => splitInstallments(createMoney(1000, 'COP'), 2.5)).toThrow();
    expect(() => splitInstallments(createMoney(1000, 'COP'), Number.NaN)).toThrow();
  });

  it('LAW-05: evaluateCalculatorExpression obeys arithmetic precedence, unicode operators, parentheses, and rejects unsafe input', () => {
    expect(evaluateCalculatorExpression('20+15')).toEqual({ ok: true, value: 35 });
    expect(evaluateCalculatorExpression('2 + 3 * 4')).toEqual({ ok: true, value: 14 });
    expect(evaluateCalculatorExpression('(2 + 3) × 4')).toEqual({ ok: true, value: 20 });
    expect(evaluateCalculatorExpression('100 ÷ 4 - 5')).toEqual({ ok: true, value: 20 });
    expect(evaluateCalculatorExpression('-(2 + 3) * 2')).toEqual({ ok: true, value: -10 });
    expect(evaluateCalculatorExpression('12.5 + 0.5')).toEqual({ ok: true, value: 13 });

    expect(evaluateCalculatorExpression('').ok).toBe(false);
    expect(evaluateCalculatorExpression('   ').ok).toBe(false);
    expect(evaluateCalculatorExpression('10 / 0').ok).toBe(false);
    expect(evaluateCalculatorExpression('10 / (2 - 2)').ok).toBe(false);
    expect(evaluateCalculatorExpression('2++').ok).toBe(false);
    expect(evaluateCalculatorExpression('(1 + 2').ok).toBe(false);
    expect(evaluateCalculatorExpression('1 + 2)').ok).toBe(false);
    expect(evaluateCalculatorExpression('process.exit(1)').ok).toBe(false);
    expect(evaluateCalculatorExpression('1 + 2; 3').ok).toBe(false);
    expect(evaluateCalculatorExpression('Math.random()').ok).toBe(false);
  });

  it('LAW-06: parseQuickEntry parses Spanish and English entries deterministically', () => {
    const catalog = registerCustomCurrency(DEFAULT_CURRENCIES, XCU);

    const r1 = parseQuickEntry('48500 supermercado tarjeta', COP, catalog);
    expect(r1.ok).toBe(true);
    if (r1.ok) {
      expect(r1.kind).toBe('expense');
      expect(r1.amount).toEqual({ minorUnits: 48500, currency: 'COP' });
      expect(r1.description.toLowerCase()).toContain('supermercado');
    }

    const r2 = parseQuickEntry('250 usd aporte broker', COP, catalog);
    expect(r2.ok).toBe(true);
    if (r2.ok) {
      expect(r2.kind).toBe('expense');
      expect(r2.amount).toEqual({ minorUnits: 25000, currency: 'USD' });
      expect(r2.description.toLowerCase()).toContain('aporte');
    }

    const r3 = parseQuickEntry('+18500 nomina bbva', COP, catalog);
    expect(r3.ok).toBe(true);
    if (r3.ok) {
      expect(r3.kind).toBe('income');
      expect(r3.amount).toEqual({ minorUnits: 18500, currency: 'COP' });
      expect(r3.description.toLowerCase()).toContain('nomina');
    }

    const r4 = parseQuickEntry('12.50 usd cafe', COP, catalog);
    expect(r4.ok).toBe(true);
    if (r4.ok) {
      expect(r4.kind).toBe('expense');
      expect(r4.amount).toEqual({ minorUnits: 1250, currency: 'USD' });
    }

    const r5 = parseQuickEntry('transferencia 100000 ahorro', COP, catalog);
    expect(r5.ok).toBe(true);
    if (r5.ok) {
      expect(r5.kind).toBe('transfer');
      expect(r5.amount).toEqual({ minorUnits: 100000, currency: 'COP' });
    }

    expect(parseQuickEntry('', COP, catalog).ok).toBe(false);
    expect(parseQuickEntry('   ', COP, catalog).ok).toBe(false);
    expect(parseQuickEntry('sin monto aqui', COP, catalog).ok).toBe(false);
  });
});

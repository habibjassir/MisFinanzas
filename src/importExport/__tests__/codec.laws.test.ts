import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Account, CurrencyDef, Transaction } from '../../domain/index.js';
import { createDefaultCategories, createSampleSnapshot } from '../../storage/seed.js';
import type { StatementRow } from '../contracts.js';
import {
  autoCategorizeDescription,
  computeTransactionFingerprint,
  exportSnapshotToJson,
  exportTransactionsToCsv,
  importSnapshotFromJson,
  normalizeStatementRows,
  parseCsv,
  parsePdfTextLines,
} from '../codec.js';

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

const BANK_COP: Account = {
  id: 'acc-bank-cop',
  name: 'Cuenta Principal',
  kind: 'bank',
  currency: 'COP',
  initialBalanceMinor: 0,
};

const BANK_USD: Account = {
  id: 'acc-bank-usd',
  name: 'USD Checking',
  kind: 'bank',
  currency: 'USD',
  initialBalanceMinor: 0,
};

const DEFAULT_CATEGORIES = createDefaultCategories(false);

describe('importExport codec laws', () => {
  it('LAW-05: parseCsv handles BOM, CRLF/LF, blank rows, escaped quotes, embedded newlines, and delimiter auto-detection', () => {
    expect(parseCsv('')).toEqual([]);
    expect(parseCsv('   \r\n\n  ')).toEqual([]);

    const commaCsv =
      '\uFEFFdate,"description;note",amount\r\n\r\n2026-12-01,"Cafe, ""especial""\ncon leche",-12500\r\n   \r\n2026-12-02,Nomina,5200000\n';
    expect(parseCsv(commaCsv)).toEqual([
      ['date', 'description;note', 'amount'],
      ['2026-12-01', 'Cafe, "especial"\ncon leche', '-12500'],
      ['2026-12-02', 'Nomina', '5200000'],
    ]);

    const semicolonCsv =
      'fecha;descripcion;valor\r\n01/12/2026;"Mercado, frutas y verduras";-48.500,00\n02/12/2026;Salario;5.200.000,00\n';
    expect(parseCsv(semicolonCsv)).toEqual([
      ['fecha', 'descripcion', 'valor'],
      ['01/12/2026', 'Mercado, frutas y verduras', '-48.500,00'],
      ['02/12/2026', 'Salario', '5.200.000,00'],
    ]);
  });

  it('LAW-06: computeTransactionFingerprint is deterministic, normalizes description, and detects all field changes', () => {
    const baseTx: Pick<Transaction, 'date' | 'accountId' | 'kind' | 'amount' | 'description'> = {
      date: '2026-12-04',
      accountId: 'acc-bank-cop',
      kind: 'expense',
      amount: { minorUnits: 48500, currency: 'COP' },
      description: '  Mercado   Mensual  ',
    };

    const fpBase = computeTransactionFingerprint(baseTx);
    expect(fpBase.length).toBeGreaterThan(0);
    expect(computeTransactionFingerprint(baseTx)).toBe(fpBase);
    expect(
      computeTransactionFingerprint({ ...baseTx, description: 'mercado\t\nmensual' }),
    ).toBe(fpBase);

    expect(computeTransactionFingerprint({ ...baseTx, date: '2026-12-05' })).not.toBe(fpBase);
    expect(computeTransactionFingerprint({ ...baseTx, accountId: 'acc-other' })).not.toBe(fpBase);
    expect(computeTransactionFingerprint({ ...baseTx, kind: 'income' })).not.toBe(fpBase);
    expect(
      computeTransactionFingerprint({
        ...baseTx,
        amount: { minorUnits: 48501, currency: 'COP' },
      }),
    ).not.toBe(fpBase);
    expect(
      computeTransactionFingerprint({
        ...baseTx,
        amount: { minorUnits: 48500, currency: 'USD' },
      }),
    ).not.toBe(fpBase);
    expect(
      computeTransactionFingerprint({ ...baseTx, description: 'mercado semanal' }),
    ).not.toBe(fpBase);

    const boundaryA = computeTransactionFingerprint({
      ...baseTx,
      accountId: 'a|b',
      description: 'c',
    });
    const boundaryB = computeTransactionFingerprint({
      ...baseTx,
      accountId: 'a',
      description: 'b|c',
    });
    expect(boundaryA).not.toBe(boundaryB);
  });

  it('LAW-07: autoCategorizeDescription applies accent- and case-insensitive ES/EN rules respecting kind and available categories', () => {
    expect(autoCategorizeDescription('Supermercado Éxito', 'expense', DEFAULT_CATEGORIES)).toBe('food');
    expect(autoCategorizeDescription('Café de la tarde', 'expense', DEFAULT_CATEGORIES)).toBe('food');
    expect(autoCategorizeDescription('Uber aeropuerto', 'expense', DEFAULT_CATEGORIES)).toBe('traffic');
    expect(autoCategorizeDescription('Gasolina y peajes', 'expense', DEFAULT_CATEGORIES)).toBe('traffic');
    expect(autoCategorizeDescription('Arriendo apartamento', 'expense', DEFAULT_CATEGORIES)).toBe('housing');
    expect(autoCategorizeDescription('Factura de gas natural', 'expense', DEFAULT_CATEGORIES)).toBe('home');
    expect(autoCategorizeDescription('Energía eléctrica', 'expense', DEFAULT_CATEGORIES)).toBe('home');
    expect(autoCategorizeDescription('Farmacia central', 'expense', DEFAULT_CATEGORIES)).toBe('health');
    expect(autoCategorizeDescription('Suscripción Netflix', 'expense', DEFAULT_CATEGORIES)).toBe('subs');
    expect(autoCategorizeDescription('Nómina quincena 1', 'income', DEFAULT_CATEGORIES)).toBe('salary');
    expect(autoCategorizeDescription('Monthly Payroll', 'income', DEFAULT_CATEGORIES)).toBe('salary');
    expect(autoCategorizeDescription('Dividendos ETF', 'income', DEFAULT_CATEGORIES)).toBe('invest');

    expect(autoCategorizeDescription('Supermercado Éxito', 'transfer', DEFAULT_CATEGORIES)).toBeUndefined();
    expect(autoCategorizeDescription('Nómina quincena 1', 'expense', DEFAULT_CATEGORIES)).toBeUndefined();
    expect(autoCategorizeDescription('Supermercado Éxito', 'income', DEFAULT_CATEGORIES)).toBeUndefined();
    expect(autoCategorizeDescription('Movimiento genérico XYZ', 'expense', DEFAULT_CATEGORIES)).toBeUndefined();

    const withoutSubs = DEFAULT_CATEGORIES.filter((c) => c.id !== 'subs');
    expect(autoCategorizeDescription('Spotify Premium', 'expense', withoutSubs)).toBeUndefined();
  });

  it('LAW-08: normalizeStatementRows validates dates, parses Latin/US amounts, rejects mismatches, and detects existing + intra-file duplicates', () => {
    const existing: readonly Transaction[] = [
      {
        id: 'tx-existing-1',
        date: '2026-12-01',
        kind: 'expense',
        amount: { minorUnits: 48500, currency: 'COP' },
        accountId: BANK_COP.id,
        description: 'Supermercado Central',
      },
    ];

    const rows: readonly StatementRow[] = [
      { date: '01/12/2026', description: '  supermercado   central ', amountRaw: '-48.500,00' },
      { date: '2026-12-02', description: 'Nómina empresa', amountRaw: '5,200,000.00' },
      { date: '03-12-2026', description: 'Cafe oficina', amountRaw: -12500 },
      { date: '03/12/2026', description: 'cafe  oficina', amountRaw: '-12.500' },
      { date: '32/01/2026', description: 'Fecha inválida', amountRaw: '-1000' },
      { date: '29/02/2025', description: 'No bisiesto', amountRaw: '-1000' },
      { date: '2026-12-04', description: 'Monto cero', amountRaw: '0,00' },
      { date: '2026-12-05', description: 'Monto vacío', amountRaw: '   ' },
      { date: '2026-12-06', description: 'Moneda distinta', amountRaw: '-50.00', currencyCode: 'USD' },
      { date: '29/02/2024', description: 'Uber bisiesto', amountRaw: '-18500', kindHint: 'transfer' },
    ];

    const preview = normalizeStatementRows(rows, {
      account: BANK_COP,
      currencyDef: COP,
      categories: DEFAULT_CATEGORIES,
      existingTransactions: existing,
      idPrefix: 'csv',
    });

    expect(preview.items.length + preview.skippedRows.length).toBe(rows.length);
    expect(preview.items.length).toBe(preview.newCount + preview.duplicateCount);
    expect(preview.newCount).toBe(3);
    expect(preview.duplicateCount).toBe(2);
    expect(preview.skippedRows.map((s) => s.rowNumber)).toEqual([5, 6, 7, 8, 9]);

    const [dupExisting, salary, coffeeFirst, coffeeDup, leapTransfer] = preview.items;
    expect(dupExisting?.isDuplicate).toBe(true);
    expect(dupExisting?.transaction.date).toBe('2026-12-01');
    expect(dupExisting?.transaction.amount).toEqual({ minorUnits: 48500, currency: 'COP' });
    expect(dupExisting?.transaction.kind).toBe('expense');

    expect(salary?.isDuplicate).toBe(false);
    expect(salary?.transaction.kind).toBe('income');
    expect(salary?.transaction.amount).toEqual({ minorUnits: 5200000, currency: 'COP' });
    expect(salary?.autoCategoryId).toBe('salary');

    expect(coffeeFirst?.isDuplicate).toBe(false);
    expect(coffeeFirst?.transaction.date).toBe('2026-12-03');
    expect(coffeeFirst?.transaction.amount).toEqual({ minorUnits: 12500, currency: 'COP' });
    expect(coffeeFirst?.autoCategoryId).toBe('food');

    expect(coffeeDup?.isDuplicate).toBe(true);
    expect(coffeeDup?.fingerprint).toBe(coffeeFirst?.fingerprint);

    expect(leapTransfer?.isDuplicate).toBe(false);
    expect(leapTransfer?.transaction.date).toBe('2024-02-29');
    expect(leapTransfer?.transaction.kind).toBe('transfer');
    expect(leapTransfer?.autoCategoryId).toBeUndefined();
  });

  it('LAW-08: normalizeStatementRows parses USD Latin and US decimal amounts accurately', () => {
    const preview = normalizeStatementRows(
      [
        { date: '2026-12-10', description: 'Netflix', amountRaw: '-15.99' },
        { date: '2026-12-11', description: 'Refund', amountRaw: '1.250,5' },
        { date: '2026-12-12', description: 'Bonus', amountRaw: '48,500.25' },
      ],
      {
        account: BANK_USD,
        currencyDef: USD,
        categories: DEFAULT_CATEGORIES,
        existingTransactions: [],
      },
    );

    expect(preview.skippedRows).toEqual([]);
    expect(preview.items.map((item) => item.transaction.amount.minorUnits)).toEqual([
      1599,
      125050,
      4850025,
    ]);
    expect(preview.items.map((item) => item.transaction.kind)).toEqual([
      'expense',
      'income',
      'income',
    ]);
  });

  it('LAW-09: parsePdfTextLines extracts statement rows and ignores header/footer noise', () => {
    const lines = [
      'EXTRACTO BANCARIO DICIEMBRE 2026',
      'Fecha       Descripción                   Valor',
      '2026-12-01  Arriendo apartamento          -2.200.000,00',
      '04/12/2026  Mercado mensual               -$485,000.00',
      '09-12-2026  Suscripción streaming         -45.900',
      '18/12/2026  Nómina quincena 2             +5.200.000,00',
      'Página 1 de 2',
      'Saldo final: 4.500.000,00',
      '   ',
    ];

    const parsed = parsePdfTextLines(lines);
    expect(parsed.length).toBe(4);
    expect(parsed[0]).toMatchObject({ date: '2026-12-01', description: 'Arriendo apartamento' });
    expect(String(parsed[0]?.amountRaw)).toContain('-2.200.000,00');
    expect(parsed[1]).toMatchObject({ date: '04/12/2026', description: 'Mercado mensual' });
    expect(parsed[2]).toMatchObject({ date: '09-12-2026', description: 'Suscripción streaming' });
    expect(parsed[3]).toMatchObject({ date: '18/12/2026', description: 'Nómina quincena 2' });
  });

  it('LAW-10: exportSnapshotToJson and importSnapshotFromJson round-trip BackupPayloadV1 and reject corrupt inputs safely', () => {
    const snapshot = createSampleSnapshot();
    const json = exportSnapshotToJson(snapshot, '2026-12-18T12:00:00.000Z');
    const raw = JSON.parse(json) as { schemaVersion?: number; exportedAt?: string; snapshot?: unknown };

    expect(raw.schemaVersion).toBe(1);
    expect(raw.exportedAt).toBe('2026-12-18T12:00:00.000Z');

    const imported = importSnapshotFromJson(json);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.snapshot).toEqual(snapshot);
    }

    const badMinor = structuredClone(raw) as {
      schemaVersion: number;
      exportedAt: string;
      snapshot: { transactions: { amount: { minorUnits: number } }[] };
    };
    const firstTx = badMinor.snapshot.transactions[0];
    if (firstTx !== undefined) {
      firstTx.amount.minorUnits = 12.34;
    }

    const invalidInputs = [
      '',
      '{not-json',
      'null',
      '[]',
      '"hello"',
      JSON.stringify({ schemaVersion: 2, exportedAt: '2026-12-18T12:00:00.000Z', snapshot }),
      JSON.stringify({ schemaVersion: 1, exportedAt: '', snapshot }),
      JSON.stringify({ schemaVersion: 1, exportedAt: '2026-12-18T12:00:00.000Z', snapshot: {} }),
      JSON.stringify({
        schemaVersion: 1,
        exportedAt: '2026-12-18T12:00:00.000Z',
        snapshot: { ...snapshot, accounts: 'not-an-array' },
      }),
      JSON.stringify(badMinor),
    ];

    for (const bad of invalidInputs) {
      const result = importSnapshotFromJson(bad);
      expect(result.ok).toBe(false);
    }
  });

  it('LAW-10: exportTransactionsToCsv emits RFC-4180 CSV with stable header and neutralizes formula injection', () => {
    const accounts: readonly Account[] = [BANK_COP, BANK_USD];
    const transactions: readonly Transaction[] = [
      {
        id: 'tx-1',
        date: '2026-12-01',
        kind: 'expense',
        amount: { minorUnits: 48500, currency: 'COP' },
        accountId: BANK_COP.id,
        categoryId: 'food',
        description: 'Cafe, "especial"\ncon leche',
      },
      {
        id: 'tx-2',
        date: '2026-12-02',
        kind: 'income',
        amount: { minorUnits: 1599, currency: 'USD' },
        accountId: BANK_USD.id,
        description: '=SUM(A1:A2)',
      },
      {
        id: 'tx-3',
        date: '2026-12-03',
        kind: 'expense',
        amount: { minorUnits: 500, currency: 'USD' },
        accountId: BANK_USD.id,
        description: '+cmd',
      },
      {
        id: 'tx-4',
        date: '2026-12-04',
        kind: 'expense',
        amount: { minorUnits: 500, currency: 'USD' },
        accountId: BANK_USD.id,
        description: '-1+1',
      },
      {
        id: 'tx-5',
        date: '2026-12-05',
        kind: 'expense',
        amount: { minorUnits: 500, currency: 'USD' },
        accountId: BANK_USD.id,
        description: '@mention',
      },
    ];

    const csv = exportTransactionsToCsv(transactions, accounts, [COP, USD]);
    const rows = parseCsv(csv);

    expect(rows[0]).toEqual(['date', 'account', 'kind', 'amount', 'currency', 'categoryId', 'description']);
    expect(rows.length).toBe(6);
    expect(rows[1]).toEqual([
      '2026-12-01',
      'Cuenta Principal',
      'expense',
      '48500',
      'COP',
      'food',
      'Cafe, "especial"\ncon leche',
    ]);
    expect(rows[2]?.[3]).toBe('15.99');
    expect(rows[2]?.[6]).toBe("'=SUM(A1:A2)");
    expect(rows[3]?.[6]).toBe("'+cmd");
    expect(rows[4]?.[6]).toBe("'-1+1");
    expect(rows[5]?.[6]).toBe("'@mention");
  });

  it('LAW-05: parseCsv round-trips arbitrary non-blank cell matrices exported as RFC-4180 CSV', () => {
    const cellArb = fc
      .string({ maxLength: 16 })
      .filter((s) => s.trim().length > 0 && !s.includes('\0') && !s.includes('\r'));
    const matrixArb = fc.array(fc.tuple(cellArb, cellArb, cellArb), { minLength: 1, maxLength: 8 });

    fc.assert(
      fc.property(matrixArb, (rows) => {
        const csv = rows
          .map((row) =>
            row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(','),
          )
          .join('\r\n');
        const parsed = parseCsv(csv);
        expect(parsed).toEqual(rows);
      }),
    );
  });
});

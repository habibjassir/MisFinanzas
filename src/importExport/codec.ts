import type { Account, CurrencyCode, CurrencyDecimals, CurrencyDef, Money, Transaction, TransactionKind } from '../domain/index.js';
import type { CategoryDef, FinanceSnapshot } from '../storage/types.js';
import type {
  BackupImportResult, BackupPayloadV1, NormalizedImportItem, NormalizeStatementOptions,
  SkippedRow, StatementImportPreview, StatementRow,
} from './contracts.js';

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DMY_SLASH_RE = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const DMY_DASH_RE = /^(\d{2})-(\d{2})-(\d{4})$/;
const PDF_LINE_RE =
  /^(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4}|\d{2}-\d{2}-\d{4})\s+(.+?)\s+([+-]?(?:[$€£])?\s*[+-]?\d[\d.,]*)$/;
const FORMULA_PREFIX_RE = /^[=+\-@]/;

function detectCsvDelimiter(text: string): ',' | ';' {
  let i = 0;
  while (i < text.length) {
    let lineEnd = i;
    let hasNonSpace = false;
    let inQuotes = false;
    let commas = 0;
    let semicolons = 0;

    while (lineEnd < text.length) {
      const ch = text[lineEnd];
      if (ch === undefined) break;
      if (inQuotes) {
        if (ch === '"' && text[lineEnd + 1] === '"') {
          lineEnd += 2;
          continue;
        }
        if (ch === '"') inQuotes = false;
        hasNonSpace = true;
      } else if (ch === '"') {
        inQuotes = true;
        hasNonSpace = true;
      } else if (ch === '\r' || ch === '\n') {
        break;
      } else {
        if (ch !== ' ' && ch !== '\t') hasNonSpace = true;
        if (ch === ',') commas += 1;
        else if (ch === ';') semicolons += 1;
      }
      lineEnd += 1;
    }

    if (hasNonSpace) return semicolons > commas ? ';' : ',';
    i = lineEnd + (text[lineEnd] === '\r' && text[lineEnd + 1] === '\n' ? 2 : 1);
  }
  return ',';
}

/** Parses RFC-4180 CSV text with BOM stripping, delimiter auto-detection, and blank-row skipping. */
export function parseCsv(text: string): readonly (readonly string[])[] {
  const clean = text.startsWith('\uFEFF') ? text.slice(1) : text;
  if (clean.trim().length === 0) return [];

  const delimiter = detectCsvDelimiter(clean);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let atFieldStart = true;

  const pushRow = (): void => {
    row.push(field);
    field = '';
    if (row.some((cell) => cell.trim().length > 0)) rows.push(row);
    row = [];
    atFieldStart = true;
  };

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (ch === undefined) break;

    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (atFieldStart && ch === '"') {
      inQuotes = true;
      atFieldStart = false;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
      atFieldStart = true;
    } else if (ch === '\r' || ch === '\n') {
      pushRow();
      if (ch === '\r' && clean[i + 1] === '\n') i += 1;
    } else {
      field += ch;
      atFieldStart = false;
    }
  }

  if (field.length > 0 || row.length > 0 || !atFieldStart) pushRow();
  return rows;
}

/** Computes a deterministic, collision-free fingerprint for duplicate detection. */
export function computeTransactionFingerprint(
  tx: Pick<Transaction, 'date' | 'accountId' | 'kind' | 'amount' | 'description'>,
): string {
  const normalizedDesc = tx.description.trim().replace(/\s+/g, ' ').toLowerCase();
  const minorUnits = tx.amount.minorUnits === 0 ? 0 : tx.amount.minorUnits;
  return JSON.stringify([tx.date, tx.accountId, tx.kind, minorUnits, tx.amount.currency, normalizedDesc]);
}

type CategoryRule = readonly [key: string, kind: 'expense' | 'income', keywords: readonly string[]];

const CATEGORY_RULES: readonly CategoryRule[] = [
  ['traffic', 'expense', [
    'gasolina', 'gasoline', 'peaje', 'peajes', 'uber', 'didi', 'cabify', 'taxi', 'transporte',
    'transport', 'metro', 'bus', 'combustible', 'fuel', 'parqueadero', 'parking', 'aeropuerto', 'airport',
  ]],
  ['subs', 'expense', [
    'netflix', 'spotify', 'suscripcion', 'suscripciones', 'subscription', 'subscriptions',
    'streaming', 'disney', 'hbo', 'prime video', 'youtube', 'icloud',
  ]],
  ['food', 'expense', [
    'supermercado', 'supermercados', 'mercado', 'mercados', 'grocery', 'groceries', 'supermarket',
    'restaurante', 'restaurantes', 'restaurant', 'cafe', 'cafeteria', 'coffee', 'comida', 'food',
    'almuerzo', 'cena', 'desayuno', 'panaderia', 'rappi',
  ]],
  ['housing', 'expense', ['arriendo', 'alquiler', 'rent', 'hipoteca', 'mortgage', 'apartamento', 'apartment', 'vivienda', 'housing', 'condominio']],
  ['home', 'expense', [
    'energia', 'electricidad', 'electrica', 'electricity', 'agua', 'acueducto', 'water',
    'gas', 'servicios publicos', 'utilities', 'internet', 'telefonia', 'hogar', 'home',
  ]],
  ['health', 'expense', [
    'farmacia', 'pharmacy', 'drogueria', 'medico', 'medica', 'doctor', 'clinica',
    'hospital', 'salud', 'health', 'consulta', 'odontologia', 'dentist',
  ]],
  ['shopping', 'expense', ['compras', 'shopping', 'tienda', 'store', 'amazon', 'mercadolibre', 'ropa', 'clothes', 'regalo', 'regalos', 'gift']],
  ['fun', 'expense', ['cine', 'cinema', 'movie', 'teatro', 'concierto', 'entretenimiento', 'entertainment', 'juego', 'juegos', 'gaming', 'bar', 'fiesta']],
  ['salary', 'income', ['nomina', 'salario', 'sueldo', 'salary', 'payroll', 'quincena', 'honorarios', 'bonus', 'bono']],
  ['invest', 'income', [
    'dividendo', 'dividendos', 'dividend', 'dividends', 'rendimiento', 'rendimientos',
    'interes', 'intereses', 'interest', 'etf', 'inversion', 'investment', 'acciones', 'stocks',
  ]],
];

function containsKeyword(normalizedText: string, keyword: string): boolean {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`).test(normalizedText);
}

/** Matches a transaction description to an available category id using ES/EN keyword rules. */
export function autoCategorizeDescription(
  description: string,
  kind: TransactionKind,
  categories: readonly CategoryDef[],
): string | undefined {
  if (kind !== 'expense' && kind !== 'income') return undefined;
  const normalized = description.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  if (normalized.length === 0) return undefined;

  for (const [ruleKey, ruleKind, keywords] of CATEGORY_RULES) {
    if (ruleKind !== kind) continue;
    if (!keywords.some((kw) => containsKeyword(normalized, kw))) continue;
    const matched =
      categories.find((c) => c.kind === kind && c.id === ruleKey) ??
      categories.find((c) => c.kind === kind && c.colorKey === ruleKey);
    return matched?.id;
  }
  return undefined;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

function normalizeStatementDate(rawDate: string): string | null {
  const trimmed = rawDate.trim();
  let year: number;
  let month: number;
  let day: number;

  const iso = ISO_DATE_RE.exec(trimmed);
  if (iso !== null) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else {
    const dmy = DMY_SLASH_RE.exec(trimmed) ?? DMY_DASH_RE.exec(trimmed);
    if (dmy === null) return null;
    day = Number(dmy[1]);
    month = Number(dmy[2]);
    year = Number(dmy[3]);
  }

  if (!Number.isInteger(year) || year < 1900 || year > 9999) return null;
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  if (!Number.isInteger(day) || day < 1 || day > daysInMonth(year, month)) return null;

  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function isValidGroupedThousands(integerPart: string, sep: string): boolean {
  const parts = integerPart.split(sep);
  const first = parts[0];
  if (parts.length < 2 || first === undefined || !/^\d{1,3}$/.test(first)) return false;
  return parts.slice(1).every((part) => /^\d{3}$/.test(part));
}

function splitIntAndFrac(s: string, decimals: CurrencyDecimals): { intStr: string; fracStr: string } | null {
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');

  if (lastDot !== -1 && lastComma !== -1) {
    const decimalSep = lastComma > lastDot ? ',' : '.';
    const thousandSep = decimalSep === ',' ? '.' : ',';
    const decPos = Math.max(lastDot, lastComma);
    const before = s.slice(0, decPos);
    const fracStr = s.slice(decPos + 1);
    if (fracStr.length === 0 || !/^\d+$/.test(fracStr) || !isValidGroupedThousands(before, thousandSep)) {
      return null;
    }
    return { intStr: before.replaceAll(thousandSep, ''), fracStr };
  }

  const sep = lastDot !== -1 ? '.' : lastComma !== -1 ? ',' : null;
  if (sep === null) return { intStr: s, fracStr: '' };

  const count = s.split(sep).length - 1;
  if (count > 1) {
    return isValidGroupedThousands(s, sep) ? { intStr: s.replaceAll(sep, ''), fracStr: '' } : null;
  }
  if (sep === '.' && decimals === 0 && /^\d{1,3}\.\d{3}$/.test(s)) {
    return { intStr: s.replace('.', ''), fracStr: '' };
  }
  const pos = s.indexOf(sep);
  const intStr = s.slice(0, pos);
  const fracStr = s.slice(pos + 1);
  return intStr.length > 0 && fracStr.length > 0 ? { intStr, fracStr } : null;
}

function parseAmountRaw(
  amountRaw: string | number,
  decimals: CurrencyDecimals,
): { readonly isNegative: boolean; readonly minorUnits: number } | null {
  const scale = 10 ** decimals;
  if (typeof amountRaw === 'number') {
    if (!Number.isFinite(amountRaw) || amountRaw === 0) return null;
    const minorUnits = Math.round(Math.abs(amountRaw) * scale);
    return Number.isSafeInteger(minorUnits) && minorUnits > 0
      ? { isNegative: amountRaw < 0, minorUnits }
      : null;
  }

  let s = amountRaw.trim();
  let sign = '';
  if (s.startsWith('+') || s.startsWith('-')) {
    sign = s[0] ?? '';
    s = s.slice(1).trim();
  }
  if (s.startsWith('$') || s.startsWith('€') || s.startsWith('£')) s = s.slice(1).trim();
  if (sign === '' && (s.startsWith('+') || s.startsWith('-'))) {
    sign = s[0] ?? '';
    s = s.slice(1).trim();
  }
  if (s.length === 0 || !/^[\d.,]+$/.test(s)) return null;

  const parts = splitIntAndFrac(s, decimals);
  if (parts === null || !/^\d+$/.test(parts.intStr)) return null;
  if (parts.fracStr.length > 0 && !/^\d+$/.test(parts.fracStr)) return null;

  const intMinor = Number(parts.intStr) * scale;
  const fracMinor = parts.fracStr.length > 0 ? Math.round(Number(`0.${parts.fracStr}`) * scale) : 0;
  const minorUnits = intMinor + fracMinor;
  if (!Number.isSafeInteger(minorUnits) || minorUnits <= 0) return null;

  return { isNegative: sign === '-', minorUnits };
}

/** Normalizes statement rows into categorized, deduplicated transaction items plus skipped rows. */
export function normalizeStatementRows(
  rows: readonly StatementRow[],
  options: NormalizeStatementOptions,
): StatementImportPreview {
  const prefix = options.idPrefix !== undefined && options.idPrefix.trim().length > 0 ? options.idPrefix.trim() : 'import';
  const seenFingerprints = new Set(options.existingTransactions.map(computeTransactionFingerprint));
  const items: NormalizedImportItem[] = [];
  const skippedRows: SkippedRow[] = [];
  let newCount = 0;
  let duplicateCount = 0;

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (row === undefined) continue;
    const rowNumber = i + 1;

    if (
      row.currencyCode !== undefined &&
      (row.currencyCode !== options.account.currency || row.currencyCode !== options.currencyDef.code)
    ) {
      skippedRows.push({ rowNumber, reason: `Currency mismatch: ${row.currencyCode}` });
      continue;
    }

    const isoDate = normalizeStatementDate(row.date);
    if (isoDate === null) {
      skippedRows.push({ rowNumber, reason: `Invalid date: ${row.date}` });
      continue;
    }

    const parsedAmount = parseAmountRaw(row.amountRaw, options.currencyDef.decimals);
    if (parsedAmount === null) {
      skippedRows.push({ rowNumber, reason: `Invalid or zero amount: ${String(row.amountRaw)}` });
      continue;
    }

    const kind: TransactionKind = row.kindHint ?? (parsedAmount.isNegative ? 'expense' : 'income');
    const description = row.description.trim();
    const autoCategoryId = autoCategorizeDescription(description, kind, options.categories);

    const transaction: Transaction = {
      id: `${prefix}-${rowNumber}`,
      date: isoDate,
      kind,
      amount: { minorUnits: parsedAmount.minorUnits, currency: options.currencyDef.code },
      accountId: options.account.id,
      ...(autoCategoryId !== undefined ? { categoryId: autoCategoryId } : {}),
      description,
    };

    const fingerprint = computeTransactionFingerprint(transaction);
    const isDuplicate = seenFingerprints.has(fingerprint);
    if (isDuplicate) duplicateCount += 1;
    else {
      seenFingerprints.add(fingerprint);
      newCount += 1;
    }

    items.push({
      fingerprint,
      transaction,
      isDuplicate,
      ...(autoCategoryId !== undefined ? { autoCategoryId } : {}),
    });
  }

  return { items, newCount, duplicateCount, skippedRows };
}

/** Extracts candidate statement rows from PDF text lines while ignoring noise lines. */
export function parsePdfTextLines(lines: readonly string[]): readonly StatementRow[] {
  const result: StatementRow[] = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.length === 0) continue;
    const match = PDF_LINE_RE.exec(line);
    if (match === null) continue;
    const date = match[1];
    const description = match[2]?.trim();
    const amountRaw = match[3]?.trim();
    if (date !== undefined && description !== undefined && description.length > 0 && amountRaw !== undefined) {
      result.push({ date, description, amountRaw });
    }
  }
  return result;
}

/** Serializes a snapshot into a deterministic pretty-printed BackupPayloadV1 JSON string. */
export function exportSnapshotToJson(snapshot: FinanceSnapshot, exportedAt: string): string {
  const payload: BackupPayloadV1 = { schemaVersion: 1, exportedAt, snapshot };
  return JSON.stringify(payload, null, 2);
}

const ACCOUNT_KINDS = new Set(['cash', 'bank', 'high_yield', 'investment', 'credit_card', 'debt']);
const TX_KINDS = new Set(['income', 'expense', 'transfer', 'adjustment']);
const FREQUENCIES = new Set(['daily', 'weekly', 'monthly', 'yearly']);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function hasNonEmptyStrings(rec: Record<string, unknown>, keys: readonly string[]): boolean {
  return keys.every((k) => isNonEmptyString(rec[k]));
}

function hasStrings(rec: Record<string, unknown>, keys: readonly string[]): boolean {
  return keys.every((k) => typeof rec[k] === 'string');
}

function hasSafeInts(rec: Record<string, unknown>, keys: readonly string[]): boolean {
  return keys.every((k) => isSafeInt(rec[k]));
}

function hasOptionalSafeInts(rec: Record<string, unknown>, keys: readonly string[]): boolean {
  return keys.every((k) => rec[k] === undefined || isSafeInt(rec[k]));
}

function isValidMoney(value: unknown): value is Money {
  return isPlainRecord(value) && isSafeInt(value.minorUnits) && isNonEmptyString(value.currency);
}

function isValidAccount(v: unknown): boolean {
  return isPlainRecord(v) && hasNonEmptyStrings(v, ['id', 'currency']) && hasStrings(v, ['name', 'kind']) &&
    ACCOUNT_KINDS.has(v.kind as string) && hasSafeInts(v, ['initialBalanceMinor']) &&
    hasOptionalSafeInts(v, ['creditLimitMinor', 'cutoffDay', 'paymentDueDay', 'annualRateBps']);
}

function isValidTransaction(v: unknown): boolean {
  return isPlainRecord(v) && hasNonEmptyStrings(v, ['id', 'date', 'accountId']) &&
    hasStrings(v, ['kind', 'description']) && TX_KINDS.has(v.kind as string) &&
    isValidMoney(v.amount) && (v.destinationAmount === undefined || isValidMoney(v.destinationAmount));
}

function isValidCategory(v: unknown): boolean {
  return isPlainRecord(v) && hasNonEmptyStrings(v, ['id', 'colorKey']) &&
    (v.kind === 'expense' || v.kind === 'income') && hasOptionalSafeInts(v, ['budgetMinor']);
}

function isValidGoal(v: unknown): boolean {
  return isPlainRecord(v) && hasNonEmptyStrings(v, ['id', 'currency']) && hasStrings(v, ['name']) &&
    hasSafeInts(v, ['targetMinor', 'currentMinor', 'monthlyContributionMinor']);
}

function isValidRecurrence(v: unknown): boolean {
  return isPlainRecord(v) && isPlainRecord(v.template) && hasNonEmptyStrings(v, ['id', 'startDate']) &&
    typeof v.frequency === 'string' && FREQUENCIES.has(v.frequency) && typeof v.active === 'boolean' &&
    (v.template.kind === 'income' || v.template.kind === 'expense' || v.template.kind === 'transfer') &&
    isValidMoney(v.template.amount) && hasNonEmptyStrings(v.template, ['accountId']) &&
    hasStrings(v.template, ['description']);
}

function isValidDebt(v: unknown): boolean {
  return isPlainRecord(v) && hasNonEmptyStrings(v, ['id', 'currency']) && hasStrings(v, ['name']) &&
    hasSafeInts(v, ['balanceMinor', 'annualRateBps', 'minimumPaymentMinor']);
}

function isValidCurrency(v: unknown): boolean {
  return isPlainRecord(v) && hasNonEmptyStrings(v, ['code']) && hasStrings(v, ['symbol', 'name']) &&
    isSafeInt(v.decimals) && v.decimals >= 0 && v.decimals <= 4 && typeof v.isCustom === 'boolean';
}

function isValidRateTable(v: unknown): boolean {
  return isPlainRecord(v) && isNonEmptyString(v.baseCurrency) && isPlainRecord(v.ratesToBase) &&
    Object.values(v.ratesToBase).every((r) => typeof r === 'number' && Number.isFinite(r) && r > 0);
}

function isValidPreferences(v: unknown): boolean {
  return isPlainRecord(v) && (v.finish === 'paper' || v.finish === 'fresh') &&
    (v.theme === 'light' || v.theme === 'dark') && (v.locale === 'es' || v.locale === 'en') &&
    isNonEmptyString(v.baseCurrency) && Array.isArray(v.hiddenModules) &&
    v.hiddenModules.every((m) => typeof m === 'string') &&
    typeof v.tourCompleted === 'boolean' && typeof v.isSampleData === 'boolean';
}

function isValidSnapshot(v: unknown): v is FinanceSnapshot {
  return (
    isPlainRecord(v) &&
    Array.isArray(v.accounts) && v.accounts.every(isValidAccount) &&
    Array.isArray(v.transactions) && v.transactions.every(isValidTransaction) &&
    Array.isArray(v.categories) && v.categories.every(isValidCategory) &&
    Array.isArray(v.goals) && v.goals.every(isValidGoal) &&
    Array.isArray(v.recurrences) && v.recurrences.every(isValidRecurrence) &&
    Array.isArray(v.debts) && v.debts.every(isValidDebt) &&
    Array.isArray(v.currencies) && v.currencies.every(isValidCurrency) &&
    isValidRateTable(v.rateTable) &&
    isValidPreferences(v.preferences)
  );
}

/** Validates and parses a BackupPayloadV1 JSON string without throwing. */
export function importSnapshotFromJson(jsonText: string): BackupImportResult {
  if (typeof jsonText !== 'string' || jsonText.trim().length === 0) {
    return { ok: false, error: 'Backup JSON cannot be empty' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Malformed JSON' };
  }
  if (!isPlainRecord(parsed)) return { ok: false, error: 'Backup root must be an object' };
  if (parsed.schemaVersion !== 1) return { ok: false, error: 'Unsupported backup schemaVersion' };
  if (!isNonEmptyString(parsed.exportedAt)) return { ok: false, error: 'Backup exportedAt must be a non-empty string' };
  if (!isValidSnapshot(parsed.snapshot)) return { ok: false, error: 'Invalid snapshot schema or minor-unit values' };
  return { ok: true, snapshot: parsed.snapshot };
}

function sanitizeFormulaCell(value: string): string {
  return FORMULA_PREFIX_RE.test(value) ? `'${value}` : value;
}

function escapeCsvCell(value: string): string {
  if (value.includes('"') || value.includes(',') || value.includes('\n') || value.includes('\r')) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

function formatMinorUnitsDecimal(minorUnits: number, decimals: CurrencyDecimals): string {
  const sign = minorUnits < 0 ? '-' : '';
  const abs = Math.abs(minorUnits);
  if (decimals === 0) return `${sign}${String(abs)}`;
  const factor = 10 ** decimals;
  const whole = Math.floor(abs / factor);
  const frac = String(abs % factor).padStart(decimals, '0');
  return `${sign}${String(whole)}.${frac}`;
}

/** Exports transactions as RFC-4180 CSV with formula-injection neutralization on text cells. */
export function exportTransactionsToCsv(
  transactions: readonly Transaction[],
  accounts: readonly Account[],
  currencies: readonly CurrencyDef[],
): string {
  const accountById = new Map<string, string>(accounts.map((acc) => [acc.id, acc.name]));
  const decimalsByCode = new Map<CurrencyCode, CurrencyDecimals>(
    currencies.map((cur) => [cur.code, cur.decimals]),
  );

  const lines: string[] = ['date,account,kind,amount,currency,categoryId,description'];
  for (const tx of transactions) {
    const accountName = accountById.get(tx.accountId) ?? tx.accountId;
    const decimals = decimalsByCode.get(tx.amount.currency);
    const amountText =
      decimals !== undefined
        ? formatMinorUnitsDecimal(tx.amount.minorUnits, decimals)
        : String(tx.amount.minorUnits);

    const cells = [
      sanitizeFormulaCell(tx.date),
      sanitizeFormulaCell(accountName),
      sanitizeFormulaCell(tx.kind),
      amountText,
      sanitizeFormulaCell(tx.amount.currency),
      sanitizeFormulaCell(tx.categoryId ?? ''),
      sanitizeFormulaCell(tx.description),
    ];
    lines.push(cells.map(escapeCsvCell).join(','));
  }
  return lines.join('\r\n');
}

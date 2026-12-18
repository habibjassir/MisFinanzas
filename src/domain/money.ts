import type {
  CalculatorResult,
  CurrencyCode,
  CurrencyDecimals,
  CurrencyDef,
  ExchangeRateTable,
  MeasuredValue,
  Money,
  QuickEntryParseResult,
} from './contracts.js';

const CURRENCY_CODE_PATTERN = /^[A-Z0-9]{2,10}$/;
const AMOUNT_TOKEN_PATTERN = /^([+-]?)(?:\d+(?:[.,]\d+)?|\.\d+)$/;

/** Built-in currency catalog including COP (0), USD (2), EUR (2), and MXN (2). */
export const DEFAULT_CURRENCIES: readonly CurrencyDef[] = [
  { code: 'COP', symbol: '$', name: 'Peso colombiano', decimals: 0, isCustom: false },
  { code: 'USD', symbol: '$', name: 'US Dollar', decimals: 2, isCustom: false },
  { code: 'EUR', symbol: '€', name: 'Euro', decimals: 2, isCustom: false },
  { code: 'MXN', symbol: '$', name: 'Peso mexicano', decimals: 2, isCustom: false },
];

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

function assertValidDecimals(decimals: number): asserts decimals is CurrencyDecimals {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 4) {
    throw new Error(`Invalid currency decimals: ${String(decimals)}`);
  }
}

function assertSafeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} must be a safe integer, received: ${String(value)}`);
  }
}

function assertSameCurrency(actual: CurrencyCode, expected: CurrencyCode): void {
  if (actual !== expected) {
    throw new Error(`Currency mismatch: expected ${expected}, received ${actual}`);
  }
}

/** Registers a custom currency into a catalog without mutating the input array. */
export function registerCustomCurrency(
  catalog: readonly CurrencyDef[],
  custom: CurrencyDef,
): readonly CurrencyDef[] {
  if (typeof custom.code !== 'string' || !CURRENCY_CODE_PATTERN.test(custom.code)) {
    throw new Error(`Invalid currency code: ${String(custom.code)}`);
  }
  assertValidDecimals(custom.decimals);
  if (typeof custom.symbol !== 'string' || custom.symbol.trim().length === 0) {
    throw new Error('Currency symbol must be a non-empty string');
  }
  if (typeof custom.name !== 'string' || custom.name.trim().length === 0) {
    throw new Error('Currency name must be a non-empty string');
  }
  if (catalog.some((entry) => entry.code === custom.code)) {
    throw new Error(`Duplicate currency code: ${custom.code}`);
  }
  return [...catalog, custom];
}

/** Creates a Money value enforcing safe integer minor units and normalizing `-0` to `0`. */
export function createMoney(minorUnits: number, currency: CurrencyCode): Money {
  assertSafeInteger(minorUnits, 'minorUnits');
  if (typeof currency !== 'string' || currency.trim().length === 0) {
    throw new Error('currency must be a non-empty string');
  }
  return { minorUnits: normalizeZero(minorUnits), currency };
}

/** Converts a major-unit numeric amount into exact minor-unit Money. */
export function toMinorUnits(majorAmount: number, currencyDef: CurrencyDef): Money {
  if (!Number.isFinite(majorAmount)) {
    throw new Error(`majorAmount must be finite, received: ${String(majorAmount)}`);
  }
  assertValidDecimals(currencyDef.decimals);
  return createMoney(Math.round(majorAmount * 10 ** currencyDef.decimals), currencyDef.code);
}

/** Converts Money minor units back into major units for display or rate calculations. */
export function fromMinorUnits(money: Money, currencyDef: CurrencyDef): number {
  assertSameCurrency(money.currency, currencyDef.code);
  assertSafeInteger(money.minorUnits, 'minorUnits');
  assertValidDecimals(currencyDef.decimals);
  return normalizeZero(money.minorUnits / 10 ** currencyDef.decimals);
}

/** Adds two Money values of the same currency. */
export function addMoney(a: Money, b: Money): Money {
  assertSameCurrency(b.currency, a.currency);
  return createMoney(a.minorUnits + b.minorUnits, a.currency);
}

/** Subtracts `b` from `a` in the same currency. */
export function subtractMoney(a: Money, b: Money): Money {
  assertSameCurrency(b.currency, a.currency);
  return createMoney(a.minorUnits - b.minorUnits, a.currency);
}

/** Formats a Money amount using the currency definition's decimal precision and symbol. */
export function formatMoney(money: Money, currencyDef: CurrencyDef, locale = 'es-CO'): string {
  const absMajor = Math.abs(fromMinorUnits(money, currencyDef));
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: currencyDef.decimals,
    maximumFractionDigits: currencyDef.decimals,
  }).format(absMajor);
  return `${money.minorUnits < 0 ? '-' : ''}${currencyDef.symbol}${formatted}`;
}

function assertValidRate(rate: number | undefined, code: CurrencyCode): number {
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) {
    throw new Error(`Invalid or missing exchange rate for currency: ${code}`);
  }
  return rate;
}

/** Converts Money from `sourceCurrency` to `targetCurrency` using `rateTable`. */
export function convertMoney(
  amount: Money,
  targetCurrency: CurrencyDef,
  sourceCurrency: CurrencyDef,
  rateTable: ExchangeRateTable,
): MeasuredValue<Money> {
  assertSameCurrency(amount.currency, sourceCurrency.code);
  assertSafeInteger(amount.minorUnits, 'minorUnits');
  assertValidDecimals(sourceCurrency.decimals);
  assertValidDecimals(targetCurrency.decimals);

  if (sourceCurrency.code === targetCurrency.code) {
    return { value: createMoney(amount.minorUnits, targetCurrency.code), basis: 'actual' };
  }

  const rateSrc = assertValidRate(rateTable.ratesToBase[sourceCurrency.code], sourceCurrency.code);
  const rateDst = assertValidRate(rateTable.ratesToBase[targetCurrency.code], targetCurrency.code);
  const sourceMajor = amount.minorUnits / 10 ** sourceCurrency.decimals;
  const targetMinor = Math.round(((sourceMajor * rateSrc) / rateDst) * 10 ** targetCurrency.decimals);

  return { value: createMoney(targetMinor, targetCurrency.code), basis: 'estimated' };
}

/** Splits a Money total across `count` installments, conserving exact minor-unit sum. */
export function splitInstallments(total: Money, count: number): readonly Money[] {
  assertSafeInteger(total.minorUnits, 'total.minorUnits');
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new Error(`Installment count must be a positive integer, received: ${String(count)}`);
  }

  const quotient = Math.floor(total.minorUnits / count);
  const remainder = total.minorUnits - quotient * count;
  const parts: Money[] = [];

  for (let i = 0; i < count; i += 1) {
    parts.push(createMoney(i < remainder ? quotient + 1 : quotient, total.currency));
  }
  return parts;
}

type CalcOp = '+' | '-' | '*' | '/';
type CalcToken =
  | { readonly type: 'number'; readonly value: number }
  | { readonly type: 'op'; readonly value: CalcOp }
  | { readonly type: 'lparen' }
  | { readonly type: 'rparen' };

const OP_MAP: Readonly<Record<string, CalcOp>> = {
  '+': '+',
  '-': '-',
  '*': '*',
  '×': '*',
  '/': '/',
  '÷': '/',
};

function tokenizeExpression(input: string): CalcToken[] | null {
  const tokens: CalcToken[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (ch === undefined) break;
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      i += 1;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: ch === '(' ? 'lparen' : 'rparen' });
      i += 1;
      continue;
    }
    const mappedOp = OP_MAP[ch];
    if (mappedOp !== undefined) {
      tokens.push({ type: 'op', value: mappedOp });
      i += 1;
      continue;
    }
    if ((ch >= '0' && ch <= '9') || ch === '.') {
      const start = i;
      let dots = 0;
      let digits = 0;
      while (i < input.length) {
        const cur = input[i];
        if (cur !== undefined && cur >= '0' && cur <= '9') {
          digits += 1;
          i += 1;
        } else if (cur === '.') {
          dots += 1;
          if (dots > 1) return null;
          i += 1;
        } else {
          break;
        }
      }
      const parsed = digits > 0 ? Number(input.slice(start, i)) : Number.NaN;
      if (!Number.isFinite(parsed)) return null;
      tokens.push({ type: 'number', value: parsed });
      continue;
    }
    return null;
  }

  return tokens;
}

/** Evaluates an arithmetic expression safely using a recursive-descent parser. */
export function evaluateCalculatorExpression(expression: string): CalculatorResult {
  if (typeof expression !== 'string' || expression.trim().length === 0) {
    return { ok: false, error: 'Expression cannot be empty' };
  }
  const tokens = tokenizeExpression(expression);
  if (tokens === null || tokens.length === 0) {
    return { ok: false, error: 'Invalid characters or number literal in expression' };
  }

  const MAX_PAREN_DEPTH = 64;
  let tokenIndex = 0;
  let parenDepth = 0;
  let errorMessage: string | null = null;
  const peek = (): CalcToken | undefined => tokens[tokenIndex];
  const consume = (): CalcToken | undefined => {
    const token = tokens[tokenIndex];
    tokenIndex += 1;
    return token;
  };
  const fail = (msg: string): number => {
    errorMessage = msg;
    return Number.NaN;
  };

  function parseExpression(): number {
    let left = parseTerm();
    while (errorMessage === null) {
      const next = peek();
      if (next?.type !== 'op' || (next.value !== '+' && next.value !== '-')) break;
      consume();
      const right = parseTerm();
      left = next.value === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseUnary();
    while (errorMessage === null) {
      const next = peek();
      if (next?.type !== 'op' || (next.value !== '*' && next.value !== '/')) break;
      consume();
      const right = parseUnary();
      if (errorMessage !== null) break;
      if (next.value === '/') {
        if (right === 0) return fail('Division by zero');
        left /= right;
      } else {
        left *= right;
      }
    }
    return left;
  }

  function parseUnary(): number {
    let sign = 1;
    while (true) {
      const next = peek();
      if (next?.type !== 'op' || (next.value !== '+' && next.value !== '-')) break;
      consume();
      if (next.value === '-') sign = -sign;
    }
    const operand = parsePrimary();
    return sign < 0 ? -operand : operand;
  }

  function parsePrimary(): number {
    const token = consume();
    if (token === undefined) return fail('Unexpected end of expression');
    if (token.type === 'number') return token.value;
    if (token.type === 'lparen') {
      parenDepth += 1;
      if (parenDepth > MAX_PAREN_DEPTH) return fail('Expression nesting too deep');
      const value = parseExpression();
      parenDepth -= 1;
      if (errorMessage !== null) return Number.NaN;
      if (consume()?.type !== 'rparen') return fail('Unbalanced parentheses');
      return value;
    }
    return fail('Unexpected token in expression');
  }

  const value = parseExpression();
  if (errorMessage !== null) return { ok: false, error: errorMessage };
  if (tokenIndex !== tokens.length) return { ok: false, error: 'Unexpected trailing tokens' };
  if (!Number.isFinite(value)) return { ok: false, error: 'Non-finite calculation result' };
  return { ok: true, value: normalizeZero(value) };
}

const KIND_KEYWORDS: Readonly<Record<string, 'income' | 'expense' | 'transfer'>> = {
  transferencia: 'transfer',
  transfer: 'transfer',
  traslado: 'transfer',
  ingreso: 'income',
  income: 'income',
  gasto: 'expense',
  expense: 'expense',
};

function parseAmountToken(token: string): { sign: '+' | '-' | ''; major: number } | null {
  const match = AMOUNT_TOKEN_PATTERN.exec(token);
  if (!match) return null;
  const sign = (match[1] ?? '') as '+' | '-' | '';
  const major = Number(token.slice(sign.length).replace(',', '.'));
  return Number.isFinite(major) && major > 0 ? { sign, major } : null;
}

/** Parses a quick-entry string in Spanish or English into a structured transaction preview. */
export function parseQuickEntry(
  input: string,
  defaultCurrency: CurrencyDef,
  catalog: readonly CurrencyDef[],
): QuickEntryParseResult {
  if (typeof input !== 'string' || input.trim().length === 0) {
    return { ok: false, error: 'Quick entry cannot be empty' };
  }

  const tokens = input.trim().split(/\s+/);
  const currencyByCode = new Map(catalog.map((c) => [c.code.toUpperCase(), c]));

  let amountIndex = -1;
  let parsedAmount: { sign: '+' | '-' | ''; major: number } | null = null;
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    const candidate = token !== undefined ? parseAmountToken(token) : null;
    if (candidate !== null) {
      amountIndex = i;
      parsedAmount = candidate;
      break;
    }
  }
  if (amountIndex === -1 || parsedAmount === null) {
    return { ok: false, error: 'No valid positive amount found in quick entry' };
  }

  let resolvedCurrency = defaultCurrency;
  let consumedCurrencyIndex = -1;
  for (const candidateIndex of [amountIndex + 1, amountIndex - 1]) {
    const candidateToken = candidateIndex >= 0 ? tokens[candidateIndex] : undefined;
    const matched = candidateToken !== undefined ? currencyByCode.get(candidateToken.toUpperCase()) : undefined;
    if (matched !== undefined) {
      resolvedCurrency = matched;
      consumedCurrencyIndex = candidateIndex;
      break;
    }
  }

  let kind: 'income' | 'expense' | 'transfer' = parsedAmount.sign === '+' ? 'income' : 'expense';
  let accountHint: string | undefined;
  let categoryHint: string | undefined;
  const descriptionTokens: string[] = [];

  for (let i = 0; i < tokens.length; i += 1) {
    if (i === amountIndex || i === consumedCurrencyIndex) continue;
    const token = tokens[i];
    if (token === undefined) continue;

    const mappedKind = KIND_KEYWORDS[token.toLowerCase()];
    if (mappedKind !== undefined) {
      if (mappedKind === 'transfer' || kind !== 'transfer') kind = mappedKind;
      continue;
    }
    if (token.startsWith('@') && token.length > 1 && accountHint === undefined) {
      accountHint = token.slice(1);
      continue;
    }
    if (token.startsWith('#') && token.length > 1 && categoryHint === undefined) {
      categoryHint = token.slice(1);
      continue;
    }
    descriptionTokens.push(token);
  }

  let money: Money;
  try {
    money = toMinorUnits(parsedAmount.major, resolvedCurrency);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid amount for currency' };
  }

  return {
    ok: true,
    kind,
    amount: money,
    description: descriptionTokens.length > 0 ? descriptionTokens.join(' ') : kind,
    ...(accountHint !== undefined ? { accountHint } : {}),
    ...(categoryHint !== undefined ? { categoryHint } : {}),
  };
}

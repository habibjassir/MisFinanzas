/**
 * Shared contracts for CSV/PDF statement import, deduplication,
 * auto-categorization, JSON backup export/import, and CSV export.
 */

import type { Account, CurrencyCode, CurrencyDef, Transaction } from '../domain/index.js';
import type { CategoryDef, FinanceSnapshot } from '../storage/types.js';

export interface StatementRow {
  readonly date: string;
  readonly description: string;
  readonly amountRaw: string | number;
  readonly currencyCode?: CurrencyCode;
  readonly kindHint?: 'income' | 'expense' | 'transfer';
}

export interface NormalizedImportItem {
  readonly fingerprint: string;
  readonly transaction: Transaction;
  readonly isDuplicate: boolean;
  readonly autoCategoryId?: string;
}

export interface SkippedRow {
  /** 1-based row index in the input `rows` array. */
  readonly rowNumber: number;
  readonly reason: string;
}

export interface StatementImportPreview {
  readonly items: readonly NormalizedImportItem[];
  readonly newCount: number;
  readonly duplicateCount: number;
  readonly skippedRows: readonly SkippedRow[];
}

export interface BackupPayloadV1 {
  readonly schemaVersion: 1;
  readonly exportedAt: string;
  readonly snapshot: FinanceSnapshot;
}

export type BackupImportResult =
  | { readonly ok: true; readonly snapshot: FinanceSnapshot }
  | { readonly ok: false; readonly error: string };

export interface NormalizeStatementOptions {
  readonly account: Account;
  readonly currencyDef: CurrencyDef;
  readonly categories: readonly CategoryDef[];
  readonly existingTransactions: readonly Transaction[];
  readonly idPrefix?: string;
}

/**
 * Function contracts implemented by `src/importExport/codec.ts`:
 *
 * - `parseCsv(text: string): readonly (readonly string[])[]`
 *   RFC-4180 parser stripping optional leading UTF-8 BOM, handling CRLF/LF,
 *   quoted fields with embedded commas/semicolons/newlines and escaped `""`.
 *   Auto-detects `,` vs `;` from the first non-empty logical line outside quotes.
 *   Skips completely blank rows.
 *
 * - `computeTransactionFingerprint(tx): string`
 *   Deterministic string key derived from `date`, `accountId`, `kind`,
 *   `amount.minorUnits`, `amount.currency`, and normalized `description`
 *   (trimmed, collapsed whitespace, lowercased). Collision-free across fields.
 *
 * - `autoCategorizeDescription(description, kind, categories): string | undefined`
 *   Case- and accent-insensitive ES/EN keyword matching against `categories`
 *   (matching `id` or `colorKey` with matching `kind`). Returns `undefined` for
 *   `transfer`, when no rule matches, or when the target category is absent.
 *
 * - `normalizeStatementRows(rows, options): StatementImportPreview`
 *   Validates calendar dates (`YYYY-MM-DD`, `DD/MM/YYYY`, `DD-MM-YYYY`),
 *   parses Latin (`48.500,00`, `-1.250,5`, `48.500` when `decimals === 0`) and
 *   US (`48,500.00`, `-12.50`) amounts plus raw numbers, stores positive
 *   `minorUnits` via `currencyDef.decimals`, maps negative -> `expense` and
 *   positive -> `income` unless `kindHint` overrides, rejects invalid dates,
 *   zero/empty/invalid amounts, and explicit `currencyCode` mismatches into
 *   `skippedRows`, and flags duplicates against both `existingTransactions`
 *   and earlier valid rows in the same batch.
 *
 * - `parsePdfTextLines(lines: readonly string[]): readonly StatementRow[]`
 *   Extracts `<date> <description> <signed or formatted amount>` rows where
 *   `<date>` is `YYYY-MM-DD`, `DD/MM/YYYY`, or `DD-MM-YYYY`, ignoring blank
 *   lines and header/footer noise.
 *
 * - `exportSnapshotToJson(snapshot: FinanceSnapshot, exportedAt: string): string`
 *   Emits pretty-printed deterministic JSON conforming to `BackupPayloadV1`.
 *
 * - `importSnapshotFromJson(jsonText: string): BackupImportResult`
 *   Never throws on malformed JSON or invalid schema; validates
 *   `schemaVersion === 1`, array/object shapes, required fields, and safe
 *   integer minor-unit values.
 *
 * - `exportTransactionsToCsv(transactions, accounts, currencies): string`
 *   Emits RFC-4180 CSV with stable header row
 *   `date,account,kind,amount,currency,categoryId,description` and neutralizes
 *   formula-injection prefixes (`=`, `+`, `-`, `@`) in text cells by prefixing `'`.
 */

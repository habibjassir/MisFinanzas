import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { AlertCircle, Upload, X } from 'lucide-react';
import { formatMoney } from '../../domain/index.js';
import type { Account, CurrencyDef, Transaction } from '../../domain/index.js';
import { getTranslator } from '../../i18n/index.js';
import { normalizeStatementRows, parseCsv } from '../../importExport/codec.js';
import type { StatementImportPreview, StatementRow } from '../../importExport/contracts.js';
import { readStatementFile } from '../../importExport/fileReaders.js';
import type { AppLocale, CategoryDef } from '../../storage/types.js';
import { useFocusTrap } from '../hooks/useFocusTrap.js';

export interface ImportStatementModalProps {
  open: boolean;
  accounts: readonly Account[];
  currencies: readonly CurrencyDef[];
  categories: readonly CategoryDef[];
  existingTransactions: readonly Transaction[];
  locale: AppLocale;
  onClose: () => void;
  onImport: (txs: readonly Transaction[]) => Promise<void>;
}

const DATE_HEADERS = new Set(['fecha', 'date', 'dia', 'day', 'transaction date']);
const DESC_HEADERS = new Set([
  'descripcion',
  'description',
  'concepto',
  'detalle',
  'detail',
  'memo',
  'comercio',
  'merchant',
  'referencia',
]);
const AMOUNT_HEADERS = new Set(['importe', 'amount', 'monto', 'valor', 'value', 'total']);
const CURRENCY_HEADERS = new Set(['moneda', 'currency', 'divisa']);

function normalizeHeader(cell: string): string {
  return cell
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function rowsFromParsedCsv(grid: readonly (readonly string[])[]): readonly StatementRow[] {
  if (grid.length === 0) return [];
  const firstRow = grid[0] ?? [];
  const normalizedHeaders = firstRow.map(normalizeHeader);

  let dateIdx = normalizedHeaders.findIndex((h) => DATE_HEADERS.has(h));
  let descIdx = normalizedHeaders.findIndex((h) => DESC_HEADERS.has(h));
  let amountIdx = normalizedHeaders.findIndex((h) => AMOUNT_HEADERS.has(h));
  const currencyIdx = normalizedHeaders.findIndex((h) => CURRENCY_HEADERS.has(h));

  const hasHeader = dateIdx !== -1 || amountIdx !== -1;
  const startRow = hasHeader ? 1 : 0;
  if (dateIdx === -1) dateIdx = 0;
  if (descIdx === -1) descIdx = 1;
  if (amountIdx === -1) amountIdx = 2;

  const result: StatementRow[] = [];
  for (let i = startRow; i < grid.length; i += 1) {
    const row = grid[i];
    if (row === undefined) continue;
    const date = (row[dateIdx] ?? '').trim();
    const description = (row[descIdx] ?? '').trim();
    const amountRaw = (row[amountIdx] ?? '').trim();
    const currencyRaw = currencyIdx !== -1 ? (row[currencyIdx] ?? '').trim().toUpperCase() : '';
    result.push({
      date,
      description,
      amountRaw,
      ...(currencyRaw.length > 0 ? { currencyCode: currencyRaw } : {}),
    });
  }
  return result;
}

export function ImportStatementModal({
  open,
  accounts,
  currencies,
  categories,
  existingTransactions,
  locale,
  onClose,
  onImport,
}: ImportStatementModalProps) {
  const t = useMemo(() => getTranslator(locale), [locale]);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);
  const titleId = useId();
  const accountIdField = useId();
  const fileId = useId();
  const pasteId = useId();

  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsedRows, setParsedRows] = useState<readonly StatementRow[] | null>(null);
  const [reading, setReading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedAccountId(accounts[0]?.id ?? '');
    setPasteText('');
    setFileName(null);
    setParsedRows(null);
    setReading(false);
    setImporting(false);
    setError(null);
  }, [open, accounts]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !importing && !reading) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, importing, reading, onClose]);

  const selectedAccount = accounts.find((acc) => acc.id === selectedAccountId);
  const selectedCurrency =
    selectedAccount !== undefined
      ? currencies.find((cur) => cur.code === selectedAccount.currency)
      : undefined;

  const preview: StatementImportPreview | null = useMemo(() => {
    if (parsedRows === null || selectedAccount === undefined || selectedCurrency === undefined) {
      return null;
    }
    return normalizeStatementRows(parsedRows, {
      account: selectedAccount,
      currencyDef: selectedCurrency,
      categories,
      existingTransactions,
      idPrefix: `imp-${Date.now()}`,
    });
  }, [parsedRows, selectedAccount, selectedCurrency, categories, existingTransactions]);

  if (!open) {
    return null;
  }

  const numberLocale = locale === 'es' ? 'es-CO' : 'en-US';
  const busy = reading || importing;

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file === undefined) return;
    setReading(true);
    setError(null);
    setFileName(file.name);
    try {
      const rows = await readStatementFile(file);
      setParsedRows(rows);
    } catch {
      setParsedRows(null);
      setError(t('imp.errorRead'));
    } finally {
      setReading(false);
      event.target.value = '';
    }
  };

  const handlePreviewCsv = () => {
    setError(null);
    setFileName(null);
    if (pasteText.trim().length === 0) {
      setParsedRows(null);
      setError(t('imp.errorRead'));
      return;
    }
    try {
      const grid = parseCsv(pasteText);
      const rows = rowsFromParsedCsv(grid);
      setParsedRows(rows);
    } catch {
      setParsedRows(null);
      setError(t('imp.errorRead'));
    }
  };

  const handleImport = async () => {
    if (preview === null || preview.newCount === 0 || busy) return;
    const toImport = preview.items
      .filter((item) => !item.isDuplicate)
      .map((item) => item.transaction);

    if (toImport.length === 0) return;

    setImporting(true);
    setError(null);
    try {
      await onImport(toImport);
      onClose();
    } catch {
      setError(t('imp.errorRead'));
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="bubble-card flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden"
      >
        <div
          className="flex shrink-0 items-center justify-between border-b px-5 py-4"
          style={{ borderColor: 'var(--app-border)' }}
        >
          <h2 id={titleId} className="text-base font-semibold" style={{ color: 'var(--app-text)' }}>
            {t('imp.title')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label={t('app.close')}
            className="app-focus ease-craft inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl"
            style={{ color: 'var(--app-sec)' }}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {accounts.length === 0 ? (
          <div className="space-y-4 p-5">
            <p className="text-sm" style={{ color: 'var(--app-sec)' }}>
              {t('imp.noAccounts')}
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="app-focus ease-craft min-h-[44px] rounded-xl border px-4 py-2 text-sm font-medium"
                style={{
                  backgroundColor: 'var(--app-card)',
                  borderColor: 'var(--app-border)',
                  color: 'var(--app-text)',
                }}
              >
                {t('app.close')}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 overflow-y-auto p-5">
            <div className="space-y-1.5">
              <label
                htmlFor={accountIdField}
                className="block text-sm font-medium"
                style={{ color: 'var(--app-text)' }}
              >
                {t('imp.accountLabel')}
              </label>
              <select
                id={accountIdField}
                value={selectedAccountId}
                disabled={busy}
                onChange={(event) => {
                  setSelectedAccountId(event.target.value);
                  setError(null);
                }}
                className="app-focus min-h-[44px] w-full rounded-xl border px-3.5 py-2.5 text-sm"
                style={{
                  backgroundColor: 'var(--app-bg)',
                  borderColor: 'var(--app-border)',
                  color: 'var(--app-text)',
                }}
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.currency})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={fileId}
                className="block text-sm font-medium"
                style={{ color: 'var(--app-text)' }}
              >
                {t('imp.fileLabel')}
              </label>
              <div
                className="flex min-h-[44px] flex-wrap items-center gap-2 rounded-xl border px-3 py-2"
                style={{
                  backgroundColor: 'var(--app-bg)',
                  borderColor: 'var(--app-border)',
                }}
              >
                <Upload className="h-4 w-4 shrink-0" style={{ color: 'var(--app-sec)' }} aria-hidden="true" />
                <input
                  id={fileId}
                  type="file"
                  accept=".csv,.txt,.xlsx,.pdf"
                  disabled={busy}
                  onChange={(event) => {
                    void handleFileChange(event);
                  }}
                  className="app-focus min-w-0 flex-1 text-sm"
                  style={{ color: 'var(--app-text)' }}
                />
              </div>
              <p className="text-xs" style={{ color: 'var(--app-muted)' }}>
                {fileName !== null ? `${t('imp.fileHint')} (${fileName})` : t('imp.fileHint')}
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={pasteId}
                className="block text-sm font-medium"
                style={{ color: 'var(--app-text)' }}
              >
                {t('imp.pasteLabel')}
              </label>
              <textarea
                id={pasteId}
                rows={4}
                disabled={busy}
                placeholder={t('imp.pastePlaceholder')}
                value={pasteText}
                onChange={(event) => {
                  setPasteText(event.target.value);
                  setError(null);
                }}
                className="app-focus w-full rounded-xl border px-3.5 py-2.5 font-mono text-xs"
                style={{
                  backgroundColor: 'var(--app-bg)',
                  borderColor: 'var(--app-border)',
                  color: 'var(--app-text)',
                }}
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handlePreviewCsv}
                  disabled={busy || pasteText.trim().length === 0}
                  className="app-focus ease-craft min-h-[44px] rounded-xl border px-4 py-2 text-sm font-medium disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--app-card)',
                    borderColor: 'var(--app-border)',
                    color: 'var(--app-text)',
                  }}
                >
                  {t('imp.previewBtn')}
                </button>
              </div>
            </div>

            {error !== null && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium"
                style={{
                  backgroundColor: 'var(--app-elevated)',
                  borderColor: 'var(--app-border)',
                  color: 'var(--app-neg)',
                }}
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {preview !== null && (
              <div className="space-y-3 rounded-xl border p-3.5" style={{ borderColor: 'var(--app-border)', backgroundColor: 'var(--app-elevated)' }}>
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
                  <span
                    className="tab-nums rounded-full border px-2.5 py-1"
                    style={{
                      backgroundColor: 'var(--app-card)',
                      borderColor: 'var(--app-border)',
                      color: 'var(--app-pos)',
                    }}
                  >
                    {t('imp.newCount', { count: preview.newCount })}
                  </span>
                  <span
                    className="tab-nums rounded-full border px-2.5 py-1"
                    style={{
                      backgroundColor: 'var(--app-card)',
                      borderColor: 'var(--app-border)',
                      color: 'var(--app-sec)',
                    }}
                  >
                    {t('imp.dupCount', { count: preview.duplicateCount })}
                  </span>
                  <span
                    className="tab-nums rounded-full border px-2.5 py-1"
                    style={{
                      backgroundColor: 'var(--app-card)',
                      borderColor: 'var(--app-border)',
                      color: 'var(--app-muted)',
                    }}
                  >
                    {t('imp.skippedCount', { count: preview.skippedRows.length })}
                  </span>
                </div>

                {preview.items.length === 0 ? (
                  <p className="text-sm" style={{ color: 'var(--app-sec)' }}>
                    {t('imp.emptyPreview')}
                  </p>
                ) : (
                  <ul className="max-h-56 divide-y overflow-y-auto rounded-lg border" style={{ borderColor: 'var(--app-border)', backgroundColor: 'var(--app-card)' }}>
                    {preview.items.map((item) => {
                      const signedMinor =
                        item.transaction.kind === 'expense'
                          ? -item.transaction.amount.minorUnits
                          : item.transaction.amount.minorUnits;
                      const formattedAmount =
                        selectedCurrency !== undefined
                          ? formatMoney(
                              { minorUnits: signedMinor, currency: selectedCurrency.code },
                              selectedCurrency,
                              numberLocale,
                            )
                          : String(signedMinor);

                      return (
                        <li
                          key={`${item.transaction.id}-${item.fingerprint}`}
                          className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                          style={{
                            borderColor: 'var(--app-border)',
                            opacity: item.isDuplicate ? 0.65 : 1,
                          }}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium" style={{ color: 'var(--app-text)' }}>
                              {item.transaction.description || item.transaction.kind}
                            </p>
                            <p className="tab-nums" style={{ color: 'var(--app-muted)' }}>
                              {item.transaction.date}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span
                              className="rounded-full border px-2 py-0.5 text-[11px] font-medium"
                              style={{
                                borderColor: 'var(--app-border)',
                                color: item.isDuplicate ? 'var(--app-muted)' : 'var(--app-pos)',
                              }}
                            >
                              {item.isDuplicate ? t('imp.duplicateTag') : t('imp.newTag')}
                            </span>
                            <span
                              className="tab-nums font-semibold"
                              style={{
                                color: item.transaction.kind === 'expense' ? 'var(--app-neg)' : 'var(--app-pos)',
                              }}
                            >
                              {formattedAmount}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="app-focus ease-craft min-h-[44px] rounded-xl border px-4 py-2 text-sm font-medium"
                style={{
                  backgroundColor: 'var(--app-card)',
                  borderColor: 'var(--app-border)',
                  color: 'var(--app-text)',
                }}
              >
                {t('app.cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleImport();
                }}
                disabled={busy || preview === null || preview.newCount === 0}
                className="app-focus btn-accent min-h-[44px] rounded-xl px-5 py-2 text-sm font-semibold"
              >
                {t('imp.importBtn', { count: preview?.newCount ?? 0 })}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

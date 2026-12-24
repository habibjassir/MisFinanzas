import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { toMinorUnits } from '../../domain/index.js';
import type { Account, CurrencyDecimals, CurrencyDef, Transaction } from '../../domain/index.js';
import { getTranslator } from '../../i18n/index.js';
import type { AppLocale } from '../../storage/types.js';
import { useFocusTrap } from '../hooks/useFocusTrap.js';

export interface TransferModalProps {
  open: boolean;
  accounts: readonly Account[];
  currencies: readonly CurrencyDef[];
  defaultDate: string;
  locale: AppLocale;
  onClose: () => void;
  onSave: (tx: Transaction) => Promise<void>;
}

function parsePositiveMajor(raw: string, decimals: CurrencyDecimals): number | null {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (cleaned.length === 0) return null;
  const lastDot = cleaned.lastIndexOf('.');
  const lastComma = cleaned.lastIndexOf(',');
  let normalized = cleaned;
  if (lastDot !== -1 && lastComma !== -1) {
    normalized = lastComma > lastDot
      ? cleaned.replaceAll('.', '').replace(',', '.')
      : cleaned.replaceAll(',', '');
  } else if (lastComma !== -1) {
    const count = cleaned.split(',').length - 1;
    normalized = count > 1 ? cleaned.replaceAll(',', '') : cleaned.replace(',', '.');
  } else if (lastDot !== -1 && decimals === 0 && /^\d{1,3}(?:\.\d{3})+$/.test(cleaned)) {
    normalized = cleaned.replaceAll('.', '');
  }
  const value = Number(normalized);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function TransferModal({
  open,
  accounts,
  currencies,
  defaultDate,
  locale,
  onClose,
  onSave,
}: TransferModalProps) {
  const t = useMemo(() => getTranslator(locale), [locale]);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);
  const titleId = useId();
  const fromId = useId();
  const toId = useId();
  const amountId = useId();
  const destAmountId = useId();
  const dateId = useId();
  const noteId = useId();

  const [fromAccountId, setFromAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [destAmountInput, setDestAmountInput] = useState('');
  const [date, setDate] = useState(defaultDate);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFromAccountId(accounts[0]?.id ?? '');
    setToAccountId(accounts[1]?.id ?? accounts[0]?.id ?? '');
    setAmountInput('');
    setDestAmountInput('');
    setDate(defaultDate);
    setNote('');
    setError(null);
    setSaving(false);
  }, [open, accounts, defaultDate]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, saving, onClose]);

  if (!open) {
    return null;
  }

  const fromAccount = accounts.find((acc) => acc.id === fromAccountId);
  const toAccount = accounts.find((acc) => acc.id === toAccountId);
  const fromCurrency = fromAccount !== undefined ? currencies.find((c) => c.code === fromAccount.currency) : undefined;
  const toCurrency = toAccount !== undefined ? currencies.find((c) => c.code === toAccount.currency) : undefined;
  const isCrossCurrency =
    fromAccount !== undefined && toAccount !== undefined && fromAccount.currency !== toAccount.currency;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;

    if (accounts.length < 2 || fromAccount === undefined || toAccount === undefined) {
      setError(t('tr.needTwoAccounts'));
      return;
    }

    if (fromAccount.id === toAccount.id) {
      setError(t('tr.errorSameAccount'));
      return;
    }

    if (fromCurrency === undefined || toCurrency === undefined) {
      setError(t('tr.errorAmount'));
      return;
    }

    const parsedSource = parsePositiveMajor(amountInput, fromCurrency.decimals);
    if (parsedSource === null) {
      setError(t('tr.errorAmount'));
      return;
    }
    const sourceMoney = toMinorUnits(parsedSource, fromCurrency);
    if (sourceMoney.minorUnits <= 0) {
      setError(t('tr.errorAmount'));
      return;
    }

    let destinationAmount = undefined;
    if (isCrossCurrency) {
      const parsedDest = parsePositiveMajor(destAmountInput, toCurrency.decimals);
      if (parsedDest === null) {
        setError(t('tr.errorAmount'));
        return;
      }
      const destMoney = toMinorUnits(parsedDest, toCurrency);
      if (destMoney.minorUnits <= 0) {
        setError(t('tr.errorAmount'));
        return;
      }
      destinationAmount = destMoney;
    }

    const txDate = date.trim().length > 0 ? date.trim() : defaultDate;
    const tx: Transaction = {
      id: `tr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      date: txDate,
      kind: 'transfer',
      amount: sourceMoney,
      accountId: fromAccount.id,
      destinationAccountId: toAccount.id,
      ...(destinationAmount !== undefined ? { destinationAmount } : {}),
      description: note.trim(),
    };

    setSaving(true);
    setError(null);
    try {
      await onSave(tx);
      onClose();
    } catch {
      setError(t('tr.errorAmount'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) {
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
        className="bubble-card flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden"
      >
        <div
          className="flex shrink-0 items-center justify-between border-b px-5 py-4"
          style={{ borderColor: 'var(--app-border)' }}
        >
          <h2 id={titleId} className="text-base font-semibold" style={{ color: 'var(--app-text)' }}>
            {t('tr.title')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label={t('app.close')}
            className="app-focus ease-craft inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl"
            style={{ color: 'var(--app-sec)' }}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {accounts.length < 2 ? (
          <div className="space-y-4 p-5">
            <p className="text-sm" style={{ color: 'var(--app-sec)' }}>
              {t('tr.needTwoAccounts')}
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
          <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto p-5" noValidate>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor={fromId}
                  className="block text-sm font-medium"
                  style={{ color: 'var(--app-text)' }}
                >
                  {t('tr.fromLabel')}
                </label>
                <select
                  id={fromId}
                  value={fromAccountId}
                  onChange={(event) => {
                    setFromAccountId(event.target.value);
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
                  htmlFor={toId}
                  className="block text-sm font-medium"
                  style={{ color: 'var(--app-text)' }}
                >
                  {t('tr.toLabel')}
                </label>
                <select
                  id={toId}
                  value={toAccountId}
                  onChange={(event) => {
                    setToAccountId(event.target.value);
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
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={amountId}
                className="block text-sm font-medium"
                style={{ color: 'var(--app-text)' }}
              >
                {t('tr.amountLabel')}
                {fromAccount !== undefined ? ` (${fromAccount.currency})` : ''}
              </label>
              <input
                id={amountId}
                type="text"
                inputMode="decimal"
                placeholder="0"
                value={amountInput}
                onChange={(event) => {
                  setAmountInput(event.target.value);
                  setError(null);
                }}
                className="app-focus tab-nums min-h-[44px] w-full rounded-xl border px-3.5 py-2.5 text-sm"
                style={{
                  backgroundColor: 'var(--app-bg)',
                  borderColor: 'var(--app-border)',
                  color: 'var(--app-text)',
                }}
              />
            </div>

            {isCrossCurrency && toAccount !== undefined && (
              <div className="space-y-1.5">
                <label
                  htmlFor={destAmountId}
                  className="block text-sm font-medium"
                  style={{ color: 'var(--app-text)' }}
                >
                  {t('tr.destAmountLabel')} ({toAccount.currency})
                </label>
                <input
                  id={destAmountId}
                  type="text"
                  inputMode="decimal"
                  placeholder="0"
                  value={destAmountInput}
                  onChange={(event) => {
                    setDestAmountInput(event.target.value);
                    setError(null);
                  }}
                  className="app-focus tab-nums min-h-[44px] w-full rounded-xl border px-3.5 py-2.5 text-sm"
                  style={{
                    backgroundColor: 'var(--app-bg)',
                    borderColor: 'var(--app-border)',
                    color: 'var(--app-text)',
                  }}
                />
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor={dateId}
                  className="block text-sm font-medium"
                  style={{ color: 'var(--app-text)' }}
                >
                  {t('tr.dateLabel')}
                </label>
                <input
                  id={dateId}
                  type="date"
                  value={date}
                  onChange={(event) => {
                    setDate(event.target.value);
                    setError(null);
                  }}
                  className="app-focus tab-nums min-h-[44px] w-full rounded-xl border px-3.5 py-2.5 text-sm"
                  style={{
                    backgroundColor: 'var(--app-bg)',
                    borderColor: 'var(--app-border)',
                    color: 'var(--app-text)',
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor={noteId}
                  className="block text-sm font-medium"
                  style={{ color: 'var(--app-text)' }}
                >
                  {t('tr.noteLabel')}
                </label>
                <input
                  id={noteId}
                  type="text"
                  placeholder={t('calc.notePlaceholder')}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  className="app-focus min-h-[44px] w-full rounded-xl border px-3.5 py-2.5 text-sm"
                  style={{
                    backgroundColor: 'var(--app-bg)',
                    borderColor: 'var(--app-border)',
                    color: 'var(--app-text)',
                  }}
                />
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

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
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
                type="submit"
                disabled={saving}
                className="app-focus btn-accent min-h-[44px] rounded-xl px-5 py-2 text-sm font-semibold"
              >
                {t('tr.saveBtn')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

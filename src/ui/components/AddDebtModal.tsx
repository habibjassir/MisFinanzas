import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertCircle, Trash2, X } from 'lucide-react';
import { fromMinorUnits, toMinorUnits } from '../../domain/index.js';
import type { CurrencyCode, CurrencyDecimals, CurrencyDef, DebtItem } from '../../domain/index.js';
import { getTranslator } from '../../i18n/index.js';
import type { AppLocale } from '../../storage/types.js';
import { useFocusTrap } from '../hooks/useFocusTrap.js';

export interface AddDebtModalProps {
  open: boolean;
  currencies: readonly CurrencyDef[];
  defaultCurrency: CurrencyCode;
  locale: AppLocale;
  initialDebt?: DebtItem | null;
  onClose: () => void;
  onSave: (debt: DebtItem) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}

function parseMajorInput(raw: string, decimals: CurrencyDecimals): number | null {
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
  } else if (lastDot !== -1 && decimals === 0 && /^[+-]?\d{1,3}(?:\.\d{3})+$/.test(cleaned)) {
    normalized = cleaned.replaceAll('.', '');
  }
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

export function AddDebtModal({
  open,
  currencies,
  defaultCurrency,
  locale,
  initialDebt = null,
  onClose,
  onSave,
  onDelete,
}: AddDebtModalProps) {
  const t = useMemo(() => getTranslator(locale), [locale]);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);
  const titleId = useId();
  const nameId = useId();
  const currencyId = useId();
  const balanceId = useId();
  const rateId = useId();
  const minPaymentId = useId();

  const [name, setName] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>(defaultCurrency);
  const [balanceInput, setBalanceInput] = useState('');
  const [rateInput, setRateInput] = useState('');
  const [minPaymentInput, setMinPaymentInput] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isEditing = initialDebt !== null;

  useEffect(() => {
    if (!open) return;
    if (initialDebt !== null) {
      const def = currencies.find((c) => c.code === initialDebt.currency);
      const toStr = (minor: number) =>
        def !== undefined
          ? String(fromMinorUnits({ minorUnits: minor, currency: def.code }, def))
          : String(minor);
      setName(initialDebt.name);
      setCurrency(initialDebt.currency);
      setBalanceInput(toStr(initialDebt.balanceMinor));
      setRateInput(String(initialDebt.annualRateBps / 100));
      setMinPaymentInput(toStr(initialDebt.minimumPaymentMinor));
    } else {
      setName('');
      setCurrency(
        currencies.some((c) => c.code === defaultCurrency)
          ? defaultCurrency
          : (currencies[0]?.code ?? defaultCurrency),
      );
      setBalanceInput('');
      setRateInput('');
      setMinPaymentInput('');
    }
    setConfirmingDelete(false);
    setError(null);
    setSaving(false);
  }, [open, currencies, defaultCurrency, initialDebt]);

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

  const selectedCurrency = currencies.find((c) => c.code === currency) ?? currencies[0];

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;

    const trimmedName = name.trim();
    if (trimmedName.length === 0 || selectedCurrency === undefined) {
      setError(t('debt.errorInvalid'));
      return;
    }

    const parsedBalance = parseMajorInput(balanceInput, selectedCurrency.decimals);
    if (parsedBalance === null || parsedBalance <= 0) {
      setError(t('debt.errorInvalid'));
      return;
    }
    const balanceMinor = toMinorUnits(parsedBalance, selectedCurrency).minorUnits;

    const parsedRate = parseMajorInput(rateInput, 2);
    if (parsedRate === null || parsedRate < 0) {
      setError(t('debt.errorInvalid'));
      return;
    }
    const annualRateBps = Math.round(parsedRate * 100);

    const parsedMin = parseMajorInput(minPaymentInput, selectedCurrency.decimals);
    if (parsedMin === null || parsedMin <= 0) {
      setError(t('debt.errorInvalid'));
      return;
    }
    const minimumPaymentMinor = toMinorUnits(parsedMin, selectedCurrency).minorUnits;

    if (balanceMinor <= 0 || minimumPaymentMinor <= 0) {
      setError(t('debt.errorInvalid'));
      return;
    }

    const debt: DebtItem = {
      id: initialDebt?.id ?? `debt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: trimmedName,
      balanceMinor,
      currency: selectedCurrency.code,
      annualRateBps,
      minimumPaymentMinor,
    };

    setSaving(true);
    setError(null);
    try {
      await onSave(debt);
      onClose();
    } catch {
      setError(t('debt.errorInvalid'));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async (): Promise<void> => {
    if (saving || initialDebt === null || onDelete === undefined) return;
    setSaving(true);
    setError(null);
    try {
      await onDelete(initialDebt.id);
      onClose();
    } catch {
      setError(t('debt.deleteError'));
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
            {isEditing ? t('debt.editTitle') : t('debt.addTitle')}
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

        <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto p-5" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor={nameId}
              className="block text-sm font-medium"
              style={{ color: 'var(--app-text)' }}
            >
              {t('debt.nameLabel')}
            </label>
            <input
              id={nameId}
              type="text"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError(null);
              }}
              className="app-focus min-h-[44px] w-full rounded-xl border px-3.5 py-2.5 text-sm"
              style={{
                backgroundColor: 'var(--app-bg)',
                borderColor: 'var(--app-border)',
                color: 'var(--app-text)',
              }}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor={currencyId}
                className="block text-sm font-medium"
                style={{ color: 'var(--app-text)' }}
              >
                {t('debt.currencyLabel')}
              </label>
              <select
                id={currencyId}
                value={currency}
                onChange={(event) => {
                  setCurrency(event.target.value);
                  setError(null);
                }}
                className="app-focus min-h-[44px] w-full rounded-xl border px-3.5 py-2.5 text-sm"
                style={{
                  backgroundColor: 'var(--app-bg)',
                  borderColor: 'var(--app-border)',
                  color: 'var(--app-text)',
                }}
              >
                {currencies.map((cur) => (
                  <option key={cur.code} value={cur.code}>
                    {cur.code} ({cur.symbol})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={balanceId}
                className="block text-sm font-medium"
                style={{ color: 'var(--app-text)' }}
              >
                {t('debt.balanceLabel')}
              </label>
              <input
                id={balanceId}
                type="text"
                inputMode="decimal"
                placeholder="0"
                value={balanceInput}
                onChange={(event) => {
                  setBalanceInput(event.target.value);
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
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor={rateId}
                className="block text-sm font-medium"
                style={{ color: 'var(--app-text)' }}
              >
                {t('debt.rateLabel')}
              </label>
              <input
                id={rateId}
                type="text"
                inputMode="decimal"
                placeholder="18.5"
                value={rateInput}
                onChange={(event) => {
                  setRateInput(event.target.value);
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
                htmlFor={minPaymentId}
                className="block text-sm font-medium"
                style={{ color: 'var(--app-text)' }}
              >
                {t('debt.minPaymentLabel')}
              </label>
              <input
                id={minPaymentId}
                type="text"
                inputMode="decimal"
                placeholder="0"
                value={minPaymentInput}
                onChange={(event) => {
                  setMinPaymentInput(event.target.value);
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

          {isEditing && onDelete !== undefined && confirmingDelete ? (
            <div
              className="space-y-3 rounded-xl border p-3.5"
              style={{
                backgroundColor: 'var(--app-elevated)',
                borderColor: 'var(--app-neg)',
              }}
            >
              <p className="text-xs font-medium" style={{ color: 'var(--app-text)' }}>
                {t('debt.deleteConfirm')}
              </p>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setConfirmingDelete(false)}
                  className="app-focus min-h-[44px] rounded-xl border px-3.5 py-2 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--app-card)',
                    borderColor: 'var(--app-border)',
                    color: 'var(--app-text)',
                  }}
                >
                  {t('common.cancelDelete')}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    void handleConfirmDelete();
                  }}
                  className="app-focus min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-semibold text-white"
                  style={{ backgroundColor: 'var(--app-neg)' }}
                >
                  {t('common.confirmDelete')}
                </button>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
            {isEditing && onDelete !== undefined && !confirmingDelete ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmingDelete(true)}
                className="app-focus ease-craft inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-medium"
                style={{
                  backgroundColor: 'var(--app-card)',
                  borderColor: 'var(--app-border)',
                  color: 'var(--app-neg)',
                }}
              >
                <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t('common.delete')}
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2.5">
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
                {saving ? t('debt.saving') : t('debt.saveBtn')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

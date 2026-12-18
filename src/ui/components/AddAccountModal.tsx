import { useEffect, useId, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { toMinorUnits } from '../../domain/index.js';
import type { Account, AccountKind, CurrencyCode, CurrencyDecimals, CurrencyDef } from '../../domain/index.js';
import { getTranslator } from '../../i18n/index.js';
import type { AppLocale } from '../../storage/types.js';

export interface AddAccountModalProps {
  open: boolean;
  currencies: readonly CurrencyDef[];
  defaultCurrency: CurrencyCode;
  locale: AppLocale;
  onClose: () => void;
  onSave: (account: Account) => Promise<void>;
}

const ACCOUNT_KIND_OPTIONS: readonly { readonly value: AccountKind; readonly labelKey: 'acc.kindBank' | 'acc.kindCash' | 'acc.kindCreditCard' | 'acc.kindHighYield' | 'acc.kindInvestment' | 'acc.kindDebt' }[] = [
  { value: 'bank', labelKey: 'acc.kindBank' },
  { value: 'cash', labelKey: 'acc.kindCash' },
  { value: 'credit_card', labelKey: 'acc.kindCreditCard' },
  { value: 'high_yield', labelKey: 'acc.kindHighYield' },
  { value: 'investment', labelKey: 'acc.kindInvestment' },
  { value: 'debt', labelKey: 'acc.kindDebt' },
];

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

function parseOptionalDay(raw: string): number | null | undefined {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return undefined;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < 1 || num > 31) return null;
  return num;
}

export function AddAccountModal({
  open,
  currencies,
  defaultCurrency,
  locale,
  onClose,
  onSave,
}: AddAccountModalProps) {
  const t = useMemo(() => getTranslator(locale), [locale]);
  const titleId = useId();
  const nameId = useId();
  const kindId = useId();
  const currencyId = useId();
  const balanceId = useId();
  const limitId = useId();
  const cutoffId = useId();
  const dueId = useId();

  const [name, setName] = useState('');
  const [kind, setKind] = useState<AccountKind>('bank');
  const [currency, setCurrency] = useState<CurrencyCode>(defaultCurrency);
  const [initialBalanceInput, setInitialBalanceInput] = useState('');
  const [creditLimitInput, setCreditLimitInput] = useState('');
  const [cutoffDayInput, setCutoffDayInput] = useState('');
  const [dueDayInput, setDueDayInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName('');
    setKind('bank');
    setCurrency(
      currencies.some((c) => c.code === defaultCurrency)
        ? defaultCurrency
        : (currencies[0]?.code ?? defaultCurrency),
    );
    setInitialBalanceInput('');
    setCreditLimitInput('');
    setCutoffDayInput('');
    setDueDayInput('');
    setError(null);
    setSaving(false);
  }, [open, currencies, defaultCurrency]);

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
      setError(t('acc.nameRequired'));
      return;
    }

    let initialBalanceMinor = 0;
    if (initialBalanceInput.trim().length > 0) {
      const parsedBalance = parseMajorInput(initialBalanceInput, selectedCurrency.decimals);
      if (parsedBalance === null) {
        setError(t('acc.nameRequired'));
        return;
      }
      initialBalanceMinor = toMinorUnits(parsedBalance, selectedCurrency).minorUnits;
    }

    let creditLimitMinor: number | undefined;
    let cutoffDay: number | undefined;
    let paymentDueDay: number | undefined;

    if (kind === 'credit_card') {
      if (creditLimitInput.trim().length > 0) {
        const parsedLimit = parseMajorInput(creditLimitInput, selectedCurrency.decimals);
        if (parsedLimit === null || parsedLimit <= 0) {
          setError(t('acc.nameRequired'));
          return;
        }
        creditLimitMinor = toMinorUnits(parsedLimit, selectedCurrency).minorUnits;
      }

      const parsedCutoff = parseOptionalDay(cutoffDayInput);
      if (parsedCutoff === null) {
        setError(t('acc.nameRequired'));
        return;
      }
      cutoffDay = parsedCutoff;

      const parsedDue = parseOptionalDay(dueDayInput);
      if (parsedDue === null) {
        setError(t('acc.nameRequired'));
        return;
      }
      paymentDueDay = parsedDue;
    }

    const account: Account = {
      id: `acc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: trimmedName,
      kind,
      currency: selectedCurrency.code,
      initialBalanceMinor,
      ...(creditLimitMinor !== undefined ? { creditLimitMinor } : {}),
      ...(cutoffDay !== undefined ? { cutoffDay } : {}),
      ...(paymentDueDay !== undefined ? { paymentDueDay } : {}),
    };

    setSaving(true);
    setError(null);
    try {
      await onSave(account);
      onClose();
    } catch {
      setError(t('acc.nameRequired'));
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
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="bubble-card flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden"
      >
        <div
          className="flex shrink-0 items-center justify-between border-b px-5 py-4"
          style={{ borderColor: 'var(--app-border)' }}
        >
          <h2 id={titleId} className="text-base font-semibold" style={{ color: 'var(--app-text)' }}>
            {t('acc.newTitle')}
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
              {t('acc.nameLabel')}
            </label>
            <input
              id={nameId}
              type="text"
              autoFocus
              placeholder={t('acc.namePlaceholder')}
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
                htmlFor={kindId}
                className="block text-sm font-medium"
                style={{ color: 'var(--app-text)' }}
              >
                {t('acc.kindLabel')}
              </label>
              <select
                id={kindId}
                value={kind}
                onChange={(event) => {
                  setKind(event.target.value as AccountKind);
                  setError(null);
                }}
                className="app-focus min-h-[44px] w-full rounded-xl border px-3.5 py-2.5 text-sm"
                style={{
                  backgroundColor: 'var(--app-bg)',
                  borderColor: 'var(--app-border)',
                  color: 'var(--app-text)',
                }}
              >
                {ACCOUNT_KIND_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {t(opt.labelKey)}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={currencyId}
                className="block text-sm font-medium"
                style={{ color: 'var(--app-text)' }}
              >
                {t('set.currencyLabel')}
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
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={balanceId}
              className="block text-sm font-medium"
              style={{ color: 'var(--app-text)' }}
            >
              {t('acc.initialBalanceLabel')}
            </label>
            <input
              id={balanceId}
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={initialBalanceInput}
              onChange={(event) => {
                setInitialBalanceInput(event.target.value);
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

          {kind === 'credit_card' && (
            <div className="space-y-3 rounded-xl border p-3.5" style={{ borderColor: 'var(--app-border)', backgroundColor: 'var(--app-elevated)' }}>
              <div className="space-y-1.5">
                <label
                  htmlFor={limitId}
                  className="block text-sm font-medium"
                  style={{ color: 'var(--app-text)' }}
                >
                  {t('acc.creditLimitLabel')}
                </label>
                <input
                  id={limitId}
                  type="text"
                  inputMode="decimal"
                  placeholder="0"
                  value={creditLimitInput}
                  onChange={(event) => {
                    setCreditLimitInput(event.target.value);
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

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor={cutoffId}
                    className="block text-sm font-medium"
                    style={{ color: 'var(--app-text)' }}
                  >
                    {t('acc.cutoffDayLabel')}
                  </label>
                  <input
                    id={cutoffId}
                    type="number"
                    min={1}
                    max={31}
                    inputMode="numeric"
                    placeholder="15"
                    value={cutoffDayInput}
                    onChange={(event) => {
                      setCutoffDayInput(event.target.value);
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
                    htmlFor={dueId}
                    className="block text-sm font-medium"
                    style={{ color: 'var(--app-text)' }}
                  >
                    {t('acc.dueDayLabel')}
                  </label>
                  <input
                    id={dueId}
                    type="number"
                    min={1}
                    max={31}
                    inputMode="numeric"
                    placeholder="5"
                    value={dueDayInput}
                    onChange={(event) => {
                      setDueDayInput(event.target.value);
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
            </div>
          )}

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
              {t('acc.saveAccountBtn')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

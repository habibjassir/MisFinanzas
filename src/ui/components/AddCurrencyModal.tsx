import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { registerCustomCurrency } from '../../domain/index.js';
import type { CurrencyCode, CurrencyDecimals, CurrencyDef } from '../../domain/index.js';
import { getTranslator } from '../../i18n/index.js';
import type { AppLocale } from '../../storage/types.js';
import { useFocusTrap } from '../hooks/useFocusTrap.js';

export interface AddCurrencyModalProps {
  open: boolean;
  baseCurrency: CurrencyCode;
  existingCurrencies: readonly CurrencyDef[];
  locale: AppLocale;
  onClose: () => void;
  onSave: (currency: CurrencyDef, rateToBase: number) => Promise<void>;
}

const DECIMAL_OPTIONS: readonly CurrencyDecimals[] = [0, 1, 2, 3, 4];

function parsePositiveRate(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (cleaned.length === 0) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function AddCurrencyModal({
  open,
  baseCurrency,
  existingCurrencies,
  locale,
  onClose,
  onSave,
}: AddCurrencyModalProps) {
  const t = useMemo(() => getTranslator(locale), [locale]);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);
  const titleId = useId();
  const codeId = useId();
  const symbolId = useId();
  const nameId = useId();
  const decimalsId = useId();
  const rateId = useId();

  const [code, setCode] = useState('');
  const [symbol, setSymbol] = useState('');
  const [name, setName] = useState('');
  const [decimals, setDecimals] = useState<CurrencyDecimals>(2);
  const [rateInput, setRateInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCode('');
    setSymbol('');
    setName('');
    setDecimals(2);
    setRateInput('');
    setError(null);
    setSaving(false);
  }, [open]);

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

  const normalizedCode = code.trim().toUpperCase();

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;

    const rate = parsePositiveRate(rateInput);
    if (rate === null) {
      setError(t('cur.error'));
      return;
    }

    const candidate: CurrencyDef = {
      code: normalizedCode,
      symbol: symbol.trim(),
      name: name.trim(),
      decimals,
      isCustom: true,
    };

    try {
      registerCustomCurrency(existingCurrencies, candidate);
    } catch {
      setError(t('cur.error'));
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSave(candidate, rate);
      onClose();
    } catch {
      setError(t('cur.error'));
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
        className="bubble-card w-full max-w-md overflow-hidden"
      >
        <div
          className="flex items-center justify-between border-b px-5 py-4"
          style={{ borderColor: 'var(--app-border)' }}
        >
          <h2 id={titleId} className="text-base font-semibold" style={{ color: 'var(--app-text)' }}>
            {t('cur.title')}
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

        <form onSubmit={handleSubmit} className="space-y-4 p-5" noValidate>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor={codeId}
                className="block text-sm font-medium"
                style={{ color: 'var(--app-text)' }}
              >
                {t('cur.codeLabel')}
              </label>
              <input
                id={codeId}
                type="text"
                maxLength={10}
                placeholder="GBP"
                value={code}
                onChange={(event) => {
                  setCode(event.target.value.toUpperCase());
                  setError(null);
                }}
                className="app-focus min-h-[44px] w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm uppercase"
                style={{
                  backgroundColor: 'var(--app-bg)',
                  borderColor: 'var(--app-border)',
                  color: 'var(--app-text)',
                }}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={symbolId}
                className="block text-sm font-medium"
                style={{ color: 'var(--app-text)' }}
              >
                {t('cur.symbolLabel')}
              </label>
              <input
                id={symbolId}
                type="text"
                maxLength={6}
                placeholder="£"
                value={symbol}
                onChange={(event) => {
                  setSymbol(event.target.value);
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
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={nameId}
              className="block text-sm font-medium"
              style={{ color: 'var(--app-text)' }}
            >
              {t('cur.nameLabel')}
            </label>
            <input
              id={nameId}
              type="text"
              placeholder={locale === 'es' ? 'Libra esterlina' : 'British Pound'}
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

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor={decimalsId}
                className="block text-sm font-medium"
                style={{ color: 'var(--app-text)' }}
              >
                {t('cur.decimalsLabel')}
              </label>
              <select
                id={decimalsId}
                value={decimals}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  if (next === 0 || next === 1 || next === 2 || next === 3 || next === 4) {
                    setDecimals(next);
                  }
                }}
                className="app-focus tab-nums min-h-[44px] w-full rounded-xl border px-3.5 py-2.5 text-sm"
                style={{
                  backgroundColor: 'var(--app-bg)',
                  borderColor: 'var(--app-border)',
                  color: 'var(--app-text)',
                }}
              >
                {DECIMAL_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={rateId}
                className="block text-sm font-medium"
                style={{ color: 'var(--app-text)' }}
              >
                {t('cur.rateLabel', { base: baseCurrency })}
              </label>
              <input
                id={rateId}
                type="text"
                inputMode="decimal"
                placeholder="1"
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
          </div>

          <p className="text-xs" style={{ color: 'var(--app-muted)' }}>
            {t('cur.baseHint', {
              code: normalizedCode.length > 0 ? normalizedCode : 'CUR',
              base: baseCurrency,
            })}
          </p>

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
              {t('cur.saveBtn')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

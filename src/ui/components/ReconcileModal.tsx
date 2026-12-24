import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeftRight, CheckCircle2, X } from 'lucide-react';
import {
  computeReconciliationAdjustment,
  formatMoney,
  fromMinorUnits,
  toMinorUnits,
} from '../../domain/index.js';
import type { Account, CurrencyDef, Money, Transaction } from '../../domain/index.js';
import { getTranslator } from '../../i18n/index.js';
import type { AppLocale } from '../../storage/types.js';
import { useFocusTrap } from '../hooks/useFocusTrap.js';

export interface ReconcileModalProps {
  open: boolean;
  account: Account | null;
  currentBalance: Money | null;
  currencyDef: CurrencyDef | null;
  defaultDate: string;
  locale: AppLocale;
  onClose: () => void;
  onSave: (tx: Transaction) => Promise<void>;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseDecimalInput(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (cleaned.length === 0) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

export function ReconcileModal({
  open,
  account,
  currentBalance,
  currencyDef,
  defaultDate,
  locale,
  onClose,
  onSave,
}: ReconcileModalProps) {
  const t = useMemo(() => getTranslator(locale), [locale]);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);
  const intlLocale = locale === 'es' ? 'es-CO' : 'en-US';
  const titleId = useId();
  const observedInputId = useId();
  const dateInputId = useId();

  const [observedInput, setObservedInput] = useState('');
  const [date, setDate] = useState(defaultDate);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || account === null || currentBalance === null || currencyDef === null) {
      return;
    }
    try {
      setObservedInput(String(fromMinorUnits(currentBalance, currencyDef)));
    } catch {
      setObservedInput('0');
    }
    setDate(defaultDate);
    setError(null);
    setSaving(false);
  }, [open, account, currentBalance, currencyDef, defaultDate]);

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

  const preview = useMemo<{
    valid: boolean;
    adjustment: Transaction | null;
  }>(() => {
    if (account === null || currentBalance === null || currencyDef === null) {
      return { valid: false, adjustment: null };
    }
    const major = parseDecimalInput(observedInput);
    if (major === null || !ISO_DATE_RE.test(date)) {
      return { valid: false, adjustment: null };
    }
    try {
      const observedMoney = toMinorUnits(major, currencyDef);
      const adjustment = computeReconciliationAdjustment(
        account,
        currentBalance,
        observedMoney,
        date,
      );
      return { valid: true, adjustment };
    } catch {
      return { valid: false, adjustment: null };
    }
  }, [account, currentBalance, currencyDef, observedInput, date]);

  if (!open || account === null || currentBalance === null || currencyDef === null) {
    return null;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!preview.valid || preview.adjustment === null || saving) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(preview.adjustment);
      onClose();
    } catch {
      setError(t('calc.errorInvalid'));
    } finally {
      setSaving(false);
    }
  };

  const formattedCurrent = formatMoney(currentBalance, currencyDef, intlLocale);
  const diffMoney = preview.adjustment?.amount ?? null;
  const formattedDiff =
    diffMoney !== null
      ? `${diffMoney.minorUnits > 0 ? '+' : ''}${formatMoney(diffMoney, currencyDef, intlLocale)}`
      : '';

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
          <h2 id={titleId} className="truncate text-base font-semibold" style={{ color: 'var(--app-text)' }}>
            {t('rec.title', { account: account.name })}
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

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div
            className="flex items-center justify-between rounded-2xl px-4 py-3"
            style={{ backgroundColor: 'var(--app-elevated)' }}
          >
            <span className="text-xs font-medium" style={{ color: 'var(--app-sec)' }}>
              {t('rec.currentLabel')}
            </span>
            <span className="tab-nums text-base font-semibold" style={{ color: 'var(--app-text)' }}>
              {formattedCurrent}
            </span>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={observedInputId}
              className="block text-sm font-medium"
              style={{ color: 'var(--app-text)' }}
            >
              {t('rec.observedLabel')} ({currencyDef.code})
            </label>
            <input
              id={observedInputId}
              type="text"
              inputMode="decimal"
              value={observedInput}
              onChange={(event) => {
                setObservedInput(event.target.value);
                setError(null);
              }}
              className="app-focus tab-nums min-h-[44px] w-full rounded-xl border px-3.5 py-2.5 text-base font-medium"
              style={{
                backgroundColor: 'var(--app-bg)',
                borderColor: 'var(--app-border)',
                color: 'var(--app-text)',
              }}
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={dateInputId}
              className="block text-sm font-medium"
              style={{ color: 'var(--app-text)' }}
            >
              {t('calc.dateLabel')}
            </label>
            <input
              id={dateInputId}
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

          {preview.valid && preview.adjustment === null && (
            <div
              className="flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-medium"
              style={{
                backgroundColor: 'var(--app-elevated)',
                borderColor: 'var(--app-border)',
                color: 'var(--app-pos)',
              }}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('rec.alreadyBalanced')}</span>
            </div>
          )}

          {preview.valid && diffMoney !== null && (
            <div
              className="flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-medium"
              style={{
                backgroundColor: 'var(--app-elevated)',
                borderColor: 'var(--app-border)',
                color: diffMoney.minorUnits > 0 ? 'var(--app-pos)' : 'var(--app-neg)',
              }}
            >
              <ArrowLeftRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="tab-nums">{t('rec.previewDiff', { diff: formattedDiff })}</span>
            </div>
          )}

          {error !== null && (
            <p role="alert" className="text-sm font-medium" style={{ color: 'var(--app-neg)' }}>
              {error}
            </p>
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
              disabled={!preview.valid || preview.adjustment === null || saving}
              className="app-focus btn-accent min-h-[44px] rounded-xl px-5 py-2 text-sm font-semibold"
            >
              {t('rec.saveBtn')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

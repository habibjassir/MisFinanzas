import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertCircle, Trash2, X } from 'lucide-react';
import { fromMinorUnits, toMinorUnits } from '../../domain/index.js';
import type { CurrencyCode, CurrencyDecimals, CurrencyDef, SavingsGoal } from '../../domain/index.js';
import { getTranslator } from '../../i18n/index.js';
import type { AppLocale } from '../../storage/types.js';
import { useFocusTrap } from '../hooks/useFocusTrap.js';

export interface AddGoalModalProps {
  open: boolean;
  currencies: readonly CurrencyDef[];
  defaultCurrency: CurrencyCode;
  locale: AppLocale;
  initialGoal?: SavingsGoal | null;
  onClose: () => void;
  onSave: (goal: SavingsGoal) => Promise<void>;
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

export function AddGoalModal({
  open,
  currencies,
  defaultCurrency,
  locale,
  initialGoal = null,
  onClose,
  onSave,
  onDelete,
}: AddGoalModalProps) {
  const t = useMemo(() => getTranslator(locale), [locale]);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);
  const titleId = useId();
  const nameId = useId();
  const currencyId = useId();
  const targetId = useId();
  const currentId = useId();
  const monthlyId = useId();

  const [name, setName] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>(defaultCurrency);
  const [targetInput, setTargetInput] = useState('');
  const [currentInput, setCurrentInput] = useState('');
  const [monthlyInput, setMonthlyInput] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isEditing = initialGoal !== null;

  useEffect(() => {
    if (!open) return;
    if (initialGoal !== null) {
      const def = currencies.find((c) => c.code === initialGoal.currency);
      const toStr = (minor: number) =>
        def !== undefined
          ? String(fromMinorUnits({ minorUnits: minor, currency: def.code }, def))
          : String(minor);
      setName(initialGoal.name);
      setCurrency(initialGoal.currency);
      setTargetInput(toStr(initialGoal.targetMinor));
      setCurrentInput(toStr(initialGoal.currentMinor));
      setMonthlyInput(toStr(initialGoal.monthlyContributionMinor));
    } else {
      setName('');
      setCurrency(
        currencies.some((c) => c.code === defaultCurrency)
          ? defaultCurrency
          : (currencies[0]?.code ?? defaultCurrency),
      );
      setTargetInput('');
      setCurrentInput('');
      setMonthlyInput('');
    }
    setConfirmingDelete(false);
    setError(null);
    setSaving(false);
  }, [open, currencies, defaultCurrency, initialGoal]);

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
      setError(t('goal.errorInvalid'));
      return;
    }

    const parsedTarget = parseMajorInput(targetInput, selectedCurrency.decimals);
    if (parsedTarget === null || parsedTarget <= 0) {
      setError(t('goal.errorInvalid'));
      return;
    }
    const targetMinor = toMinorUnits(parsedTarget, selectedCurrency).minorUnits;
    if (targetMinor <= 0) {
      setError(t('goal.errorInvalid'));
      return;
    }

    let currentMinor = 0;
    if (currentInput.trim().length > 0) {
      const parsedCurrent = parseMajorInput(currentInput, selectedCurrency.decimals);
      if (parsedCurrent === null || parsedCurrent < 0) {
        setError(t('goal.errorInvalid'));
        return;
      }
      currentMinor = toMinorUnits(parsedCurrent, selectedCurrency).minorUnits;
    }

    let monthlyContributionMinor = 0;
    if (monthlyInput.trim().length > 0) {
      const parsedMonthly = parseMajorInput(monthlyInput, selectedCurrency.decimals);
      if (parsedMonthly === null || parsedMonthly < 0) {
        setError(t('goal.errorInvalid'));
        return;
      }
      monthlyContributionMinor = toMinorUnits(parsedMonthly, selectedCurrency).minorUnits;
    }

    const goal: SavingsGoal = {
      id: initialGoal?.id ?? `goal-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: trimmedName,
      targetMinor,
      currentMinor,
      monthlyContributionMinor,
      currency: selectedCurrency.code,
    };

    setSaving(true);
    setError(null);
    try {
      await onSave(goal);
      onClose();
    } catch {
      setError(t('goal.errorInvalid'));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async (): Promise<void> => {
    if (saving || initialGoal === null || onDelete === undefined) return;
    setSaving(true);
    setError(null);
    try {
      await onDelete(initialGoal.id);
      onClose();
    } catch {
      setError(t('goal.deleteError'));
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
            {isEditing ? t('goal.editTitle') : t('goal.newTitle')}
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
              {t('goal.nameLabel')}
            </label>
            <input
              id={nameId}
              type="text"
              placeholder={t('goal.namePlaceholder')}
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

            <div className="space-y-1.5">
              <label
                htmlFor={targetId}
                className="block text-sm font-medium"
                style={{ color: 'var(--app-text)' }}
              >
                {t('goal.targetLabel')}
              </label>
              <input
                id={targetId}
                type="text"
                inputMode="decimal"
                placeholder="0"
                value={targetInput}
                onChange={(event) => {
                  setTargetInput(event.target.value);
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
                htmlFor={currentId}
                className="block text-sm font-medium"
                style={{ color: 'var(--app-text)' }}
              >
                {t('goal.currentLabel')}
              </label>
              <input
                id={currentId}
                type="text"
                inputMode="decimal"
                placeholder="0"
                value={currentInput}
                onChange={(event) => {
                  setCurrentInput(event.target.value);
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
                htmlFor={monthlyId}
                className="block text-sm font-medium"
                style={{ color: 'var(--app-text)' }}
              >
                {t('goal.monthlyLabel')}
              </label>
              <input
                id={monthlyId}
                type="text"
                inputMode="decimal"
                placeholder="0"
                value={monthlyInput}
                onChange={(event) => {
                  setMonthlyInput(event.target.value);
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
                {t('goal.deleteConfirm')}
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
                {t('goal.saveBtn')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

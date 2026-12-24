import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Delete, X } from 'lucide-react';
import {
  evaluateCalculatorExpression,
  formatMoney,
  toMinorUnits,
  type Account,
  type CurrencyDef,
  type Transaction,
} from '../../domain/index.js';
import { getTranslator, type TranslationKey } from '../../i18n/index.js';
import type { AppLocale, CategoryDef } from '../../storage/types.js';
import { CategoryIcon } from './CategoryIcon.js';
import { useFocusTrap } from '../hooks/useFocusTrap.js';

export interface CalculatorModalProps {
  open: boolean;
  category: CategoryDef | null;
  accounts: readonly Account[];
  currencies: readonly CurrencyDef[];
  defaultDate: string;
  locale: AppLocale;
  onClose: () => void;
  onSave: (tx: Transaction) => Promise<void>;
}

const KEYPAD_KEYS = [
  '7', '8', '9', '÷',
  '4', '5', '6', '×',
  '1', '2', '3', '-',
  '.', '0', 'BACKSPACE', '+',
] as const;

function createTxId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tx-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function isOperatorKey(value: string): boolean {
  return value === '÷' || value === '×' || value === '-' || value === '+';
}

export function CalculatorModal({
  open,
  category,
  accounts,
  currencies,
  defaultDate,
  locale,
  onClose,
  onSave,
}: CalculatorModalProps) {
  const t = useMemo(() => getTranslator(locale), [locale]);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);
  const intlLocale = locale === 'es' ? 'es-CO' : 'en-US';

  const titleId = useId();
  const exprId = useId();
  const noteId = useId();
  const dateId = useId();
  const accountLabelId = useId();

  const [expression, setExpression] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(defaultDate);
  const [accountId, setAccountId] = useState<string>(accounts[0]?.id ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    setExpression('');
    setNote('');
    setDate(defaultDate);
    setAccountId(accounts[0]?.id ?? '');
    setError(null);
    setSaving(false);
  }, [open, category?.id, defaultDate, accounts]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const selectedAccount = accounts.find((acc) => acc.id === accountId) ?? accounts[0];
  const selectedCurrency =
    currencies.find((cur) => cur.code === selectedAccount?.currency) ?? currencies[0];

  const previewText = useMemo(() => {
    if (!selectedCurrency || expression.trim().length === 0) {
      return null;
    }
    const evaluated = evaluateCalculatorExpression(expression);
    if (!evaluated.ok || !Number.isFinite(evaluated.value)) {
      return null;
    }
    try {
      const money = toMinorUnits(evaluated.value, selectedCurrency);
      return formatMoney(money, selectedCurrency, intlLocale);
    } catch {
      return null;
    }
  }, [expression, selectedCurrency, intlLocale]);

  if (!open || !category) {
    return null;
  }

  const categoryLabel =
    category.customName ??
    (category.nameKey !== undefined ? t(category.nameKey as TranslationKey) : category.id);

  const subtitle = t(
    category.kind === 'expense' ? 'calc.expenseSubtitle' : 'calc.incomeSubtitle',
    { category: categoryLabel },
  );

  const handleKeyPress = (key: string) => {
    setError(null);
    if (key === 'BACKSPACE') {
      setExpression((prev) => prev.slice(0, -1));
      return;
    }
    setExpression((prev) => `${prev}${key}`);
  };

  const handleClear = () => {
    setExpression('');
    setError(null);
  };

  const handleSave = async () => {
    if (saving || !selectedAccount || !selectedCurrency) {
      return;
    }
    const evaluated = evaluateCalculatorExpression(expression);
    if (!evaluated.ok) {
      setError(t('calc.errorInvalid'));
      return;
    }
    if (evaluated.value <= 0) {
      setError(t('calc.errorZero'));
      return;
    }

    let amountMoney;
    try {
      amountMoney = toMinorUnits(evaluated.value, selectedCurrency);
    } catch {
      setError(t('calc.errorInvalid'));
      return;
    }

    if (amountMoney.minorUnits <= 0) {
      setError(t('calc.errorZero'));
      return;
    }

    const tx: Transaction = {
      id: createTxId(),
      date: date || defaultDate,
      kind: category.kind,
      amount: amountMoney,
      accountId: selectedAccount.id,
      categoryId: category.id,
      description: note.trim() || categoryLabel,
    };

    setSaving(true);
    setError(null);
    try {
      await onSave(tx);
      onClose();
    } catch {
      setError(t('calc.errorInvalid'));
    } finally {
      setSaving(false);
    }
  };

  const hasOperator = /[+\-*/×÷()]/.test(expression);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center p-3 sm:items-center sm:p-4"
      style={{ backgroundColor: 'rgba(15, 14, 12, 0.48)' }}
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="bubble-card w-full max-w-md max-h-[94dvh] overflow-y-auto p-5 sm:p-6"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-3 min-w-0">
            <CategoryIcon colorKey={category.colorKey} iconKey={category.iconKey} size="md" />
            <div className="min-w-0">
              <h2
                id={titleId}
                className="text-lg font-semibold leading-tight truncate"
                style={{ color: 'var(--app-text)' }}
              >
                {categoryLabel}
              </h2>
              <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--app-sec)' }}>
                {subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="app-focus ease-craft inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full shrink-0"
            style={{ backgroundColor: 'var(--app-elevated)', color: 'var(--app-text)' }}
            aria-label={t('app.close')}
            onClick={onClose}
          >
            <X size={18} strokeWidth={1.75} />
          </button>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void handleSave();
          }}
          className="space-y-3"
        >
          <div>
            <div className="flex items-baseline justify-between gap-2 mb-1">
              <label
                htmlFor={exprId}
                className="text-xs font-medium"
                style={{ color: 'var(--app-sec)' }}
              >
                {t('calc.totalLabel')}
                {selectedCurrency ? ` (${selectedCurrency.code})` : ''}
              </label>
              {hasOperator && previewText !== null && (
                <span className="text-xs font-medium tab-nums" style={{ color: 'var(--app-sec)' }}>
                  = {previewText}
                </span>
              )}
            </div>
            <input
              id={exprId}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              value={expression}
              onChange={(event) => {
                setExpression(event.target.value);
                setError(null);
              }}
              className="app-focus w-full min-h-[52px] rounded-2xl px-4 text-right text-2xl font-semibold tab-nums border"
              style={{
                backgroundColor: 'var(--app-elevated)',
                borderColor: 'var(--app-border)',
                color: 'var(--app-text)',
              }}
            />
          </div>

          <div>
            <span
              id={accountLabelId}
              className="block text-xs font-medium mb-1.5"
              style={{ color: 'var(--app-sec)' }}
            >
              {t('calc.accountLabel')}
            </span>
            {accounts.length === 0 ? (
              <p className="text-sm" style={{ color: 'var(--app-neg)' }}>
                {t('calc.noAccounts')}
              </p>
            ) : (
              <div
                role="group"
                aria-labelledby={accountLabelId}
                className="flex flex-nowrap gap-2 overflow-x-auto pb-1"
              >
                {accounts.map((acc) => {
                  const active = acc.id === selectedAccount?.id;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setAccountId(acc.id)}
                      className="app-focus ease-craft min-h-[44px] shrink-0 whitespace-nowrap px-3.5 rounded-full text-sm font-medium border"
                      style={{
                        backgroundColor: active ? 'var(--app-hero-bg)' : 'var(--app-elevated)',
                        color: active ? 'var(--app-hero-fg)' : 'var(--app-text)',
                        borderColor: active ? 'transparent' : 'var(--app-border)',
                      }}
                    >
                      <span>{acc.name}</span>
                      <span className="ml-1.5 text-xs opacity-80">{acc.currency}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor={noteId}
                className="block text-xs font-medium mb-1"
                style={{ color: 'var(--app-sec)' }}
              >
                {t('calc.noteLabel')}
              </label>
              <input
                id={noteId}
                type="text"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder={t('calc.notePlaceholder')}
                className="app-focus w-full min-h-[44px] rounded-xl px-3 text-sm border"
                style={{
                  backgroundColor: 'var(--app-elevated)',
                  borderColor: 'var(--app-border)',
                  color: 'var(--app-text)',
                }}
              />
            </div>
            <div>
              <label
                htmlFor={dateId}
                className="block text-xs font-medium mb-1"
                style={{ color: 'var(--app-sec)' }}
              >
                {t('calc.dateLabel')}
              </label>
              <input
                id={dateId}
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className="app-focus w-full min-h-[44px] rounded-xl px-3 text-sm tab-nums border"
                style={{
                  backgroundColor: 'var(--app-elevated)',
                  borderColor: 'var(--app-border)',
                  color: 'var(--app-text)',
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2" role="group" aria-label={t('calc.totalLabel')}>
            {KEYPAD_KEYS.map((key) => {
              const isBack = key === 'BACKSPACE';
              const isOp = isOperatorKey(key);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleKeyPress(key)}
                  aria-label={isBack ? t('calc.backspace') : key}
                  className="bubble-tile app-focus inline-flex items-center justify-center min-h-[44px] text-lg font-medium tab-nums"
                  style={{
                    backgroundColor: isOp ? 'var(--app-elevated)' : 'var(--app-card)',
                    color: isOp ? 'var(--app-hero-ink)' : 'var(--app-text)',
                  }}
                >
                  {isBack ? <Delete size={18} strokeWidth={1.75} /> : key}
                </button>
              );
            })}
          </div>

          <div className="min-h-[1.25rem]">
            {error && (
              <p role="alert" className="text-xs font-medium" style={{ color: 'var(--app-neg)' }}>
                {error}
              </p>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleClear}
              className="app-focus ease-craft min-h-[44px] px-4 rounded-xl text-sm font-medium border shrink-0"
              style={{
                backgroundColor: 'var(--app-elevated)',
                borderColor: 'var(--app-border)',
                color: 'var(--app-text)',
              }}
            >
              {t('calc.clear')}
            </button>
            <button
              type="submit"
              disabled={saving || !selectedAccount || !selectedCurrency}
              className="btn-accent app-focus flex-1 min-h-[44px] px-4 rounded-xl text-sm font-semibold"
            >
              {t('calc.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

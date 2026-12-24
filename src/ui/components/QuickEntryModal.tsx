import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import {
  formatMoney,
  parseQuickEntry,
  type Account,
  type CurrencyCode,
  type CurrencyDef,
  type Transaction,
} from '../../domain/index.js';
import { getTranslator, type TranslationKey } from '../../i18n/index.js';
import type { AppLocale, CategoryDef } from '../../storage/types.js';
import { CategoryIcon } from './CategoryIcon.js';
import { useFocusTrap } from '../hooks/useFocusTrap.js';

export interface QuickEntryModalProps {
  open: boolean;
  accounts: readonly Account[];
  categories: readonly CategoryDef[];
  currencies: readonly CurrencyDef[];
  baseCurrency: CurrencyCode;
  defaultDate: string;
  locale: AppLocale;
  onClose: () => void;
  onSave: (tx: Transaction) => Promise<void>;
}

function createTxId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tx-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function QuickEntryModal({
  open,
  accounts,
  categories,
  currencies,
  baseCurrency,
  defaultDate,
  locale,
  onClose,
  onSave,
}: QuickEntryModalProps) {
  const t = useMemo(() => getTranslator(locale), [locale]);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);
  const intlLocale = locale === 'es' ? 'es-CO' : 'en-US';

  const titleId = useId();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const [input, setInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    setInput('');
    setSaving(false);
    setSaveError(null);
  }, [open]);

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

  const defaultCurrency =
    currencies.find((cur) => cur.code === baseCurrency) ?? currencies[0];

  const getCategoryLabel = (cat: CategoryDef): string =>
    cat.customName ?? (cat.nameKey !== undefined ? t(cat.nameKey as TranslationKey) : cat.id);

  const parsed = useMemo(() => {
    if (!defaultCurrency || input.trim().length === 0) {
      return null;
    }
    return parseQuickEntry(input, defaultCurrency, currencies);
  }, [input, defaultCurrency, currencies]);

  const preview = useMemo(() => {
    if (!parsed || !parsed.ok) {
      return null;
    }

    const currencyDef =
      currencies.find((cur) => cur.code === parsed.amount.currency) ?? defaultCurrency;

    const matchCategory = (
      pool: readonly CategoryDef[],
      query: string,
    ): CategoryDef | undefined => {
      const target = normalizeText(query);
      if (target.length === 0) {
        return undefined;
      }
      return pool.find((cat) => {
        const label = normalizeText(getCategoryLabel(cat));
        const idNorm = normalizeText(cat.id);
        return (
          idNorm === target ||
          label === target ||
          label.includes(target) ||
          target.includes(label)
        );
      });
    };

    let matchedCategory: CategoryDef | undefined;
    let effectiveKind: 'income' | 'expense' | 'transfer' = parsed.kind;

    if (parsed.kind !== 'transfer') {
      const sameKindCats = categories.filter((c) => c.kind === parsed.kind);
      if (parsed.categoryHint !== undefined) {
        matchedCategory = matchCategory(sameKindCats, parsed.categoryHint);
        if (!matchedCategory) {
          matchedCategory = matchCategory(categories, parsed.categoryHint);
        }
      }
      if (!matchedCategory) {
        const tokens = input
          .split(/\s+/)
          .map(normalizeText)
          .filter((tok) => tok.length >= 3);
        for (const token of tokens) {
          const hit = matchCategory(sameKindCats, token);
          if (hit) {
            matchedCategory = hit;
            break;
          }
        }
        const hasExplicitExpense = tokens.some((tok) => tok === 'gasto' || tok === 'expense');
        if (!matchedCategory && parsed.kind === 'expense' && !hasExplicitExpense) {
          const incomeCats = categories.filter((c) => c.kind === 'income');
          for (const token of tokens) {
            const hit = matchCategory(incomeCats, token);
            if (hit) {
              matchedCategory = hit;
              effectiveKind = 'income';
              break;
            }
          }
        }
      }
    }

    const findAccountByHint = (hint: string): Account | undefined => {
      const target = normalizeText(hint);
      return accounts.find((acc) => {
        const nameNorm = normalizeText(acc.name);
        const idNorm = normalizeText(acc.id);
        return (
          idNorm === target ||
          nameNorm === target ||
          nameNorm.includes(target)
        );
      });
    };

    const hintedAccount =
      parsed.accountHint !== undefined ? findAccountByHint(parsed.accountHint) : undefined;
    const sameCurrencyAccount = accounts.find(
      (acc) => acc.currency === parsed.amount.currency,
    );
    const sourceAccount = hintedAccount ?? sameCurrencyAccount;

    let destinationAccount: Account | undefined;
    if (effectiveKind === 'transfer' && sourceAccount) {
      destinationAccount =
        accounts.find(
          (acc) => acc.id !== sourceAccount.id && acc.currency === sourceAccount.currency,
        ) ?? accounts.find((acc) => acc.id !== sourceAccount.id);
    }

    return {
      kind: effectiveKind,
      amount: parsed.amount,
      currencyDef,
      description: parsed.description,
      category: matchedCategory,
      sourceAccount,
      destinationAccount,
    };
  }, [parsed, input, categories, accounts, currencies, defaultCurrency]);

  if (!open) {
    return null;
  }

  const samples: readonly string[] = [
    t('quick.sample1'),
    t('quick.sample2'),
    t('quick.sample3'),
  ];

  const typeLabel = preview
    ? t(
        preview.kind === 'income'
          ? 'quick.typeIncome'
          : preview.kind === 'transfer'
            ? 'quick.typeTransfer'
            : 'quick.typeExpense',
      )
    : '';

  const hasCurrencyMismatch = Boolean(
    preview &&
      (!preview.sourceAccount || preview.amount.currency !== preview.sourceAccount.currency),
  );

  const currencyError =
    preview && hasCurrencyMismatch
      ? preview.sourceAccount
        ? `${t('quick.error')} (${preview.amount.currency} ≠ ${preview.sourceAccount.currency})`
        : `${t('quick.error')} (${preview.amount.currency})`
      : null;

  const canSubmit = Boolean(
    preview &&
      preview.sourceAccount &&
      !hasCurrencyMismatch &&
      !saving &&
      (preview.kind !== 'transfer' ||
        (preview.destinationAccount &&
          preview.destinationAccount.id !== preview.sourceAccount.id)),
  );

  const handleSubmit = async () => {
    if (
      !preview ||
      !preview.sourceAccount ||
      preview.amount.currency !== preview.sourceAccount.currency ||
      !canSubmit
    ) {
      return;
    }

    const tx: Transaction = {
      id: createTxId(),
      date: defaultDate,
      kind: preview.kind,
      amount: {
        minorUnits: preview.amount.minorUnits,
        currency: preview.amount.currency,
      },
      accountId: preview.sourceAccount.id,
      ...(preview.kind === 'transfer' && preview.destinationAccount
        ? { destinationAccountId: preview.destinationAccount.id }
        : {}),
      ...(preview.kind !== 'transfer' && preview.category
        ? { categoryId: preview.category.id }
        : {}),
      description: preview.description,
    };

    setSaving(true);
    setSaveError(null);
    try {
      await onSave(tx);
      onClose();
    } catch {
      setSaveError(t('quick.error'));
    } finally {
      setSaving(false);
    }
  };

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
        className="bubble-card w-full max-w-md max-h-[92dvh] overflow-y-auto p-5 sm:p-6"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2
            id={titleId}
            className="text-lg font-semibold leading-tight"
            style={{ color: 'var(--app-text)' }}
          >
            {t('quick.title')}
          </h2>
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
            void handleSubmit();
          }}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor={inputId}
              className="block text-xs font-medium mb-1.5"
              style={{ color: 'var(--app-sec)' }}
            >
              {t('quick.inputLabel')}
            </label>
            <input
              ref={inputRef}
              id={inputId}
              type="text"
              autoComplete="off"
              value={input}
              onChange={(event) => {
                setInput(event.target.value);
                setSaveError(null);
              }}
              placeholder={t('quick.placeholder')}
              className="app-focus w-full min-h-[48px] rounded-xl px-4 text-base border"
              style={{
                backgroundColor: 'var(--app-elevated)',
                borderColor: 'var(--app-border)',
                color: 'var(--app-text)',
              }}
            />
            <p className="text-xs mt-1.5" style={{ color: 'var(--app-muted)' }}>
              {t('quick.hint')}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {samples.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setInput(sample);
                  setSaveError(null);
                  inputRef.current?.focus();
                }}
                className="bubble-tile app-focus min-h-[44px] px-3.5 rounded-full text-xs font-medium"
                style={{
                  backgroundColor: 'var(--app-elevated)',
                  color: 'var(--app-text)',
                }}
              >
                {sample}
              </button>
            ))}
          </div>

          <div
            className="rounded-2xl p-4 space-y-2.5"
            style={{ backgroundColor: 'var(--app-elevated)' }}
          >
            {preview ? (
              <>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span style={{ color: 'var(--app-sec)' }}>{t('quick.type')}</span>
                  <span
                    className="font-medium"
                    style={{
                      color:
                        preview.kind === 'income'
                          ? 'var(--app-pos)'
                          : preview.kind === 'expense'
                            ? 'var(--app-neg)'
                            : 'var(--app-text)',
                    }}
                  >
                    {typeLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span style={{ color: 'var(--app-sec)' }}>{t('quick.amount')}</span>
                  <span className="font-semibold tab-nums" style={{ color: 'var(--app-text)' }}>
                    {preview.currencyDef
                      ? formatMoney(preview.amount, preview.currencyDef, intlLocale)
                      : `${preview.amount.minorUnits} ${preview.amount.currency}`}
                  </span>
                </div>
                {preview.kind !== 'transfer' && (
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span style={{ color: 'var(--app-sec)' }}>{t('quick.category')}</span>
                    <span className="inline-flex items-center gap-2 font-medium" style={{ color: 'var(--app-text)' }}>
                      {preview.category ? (
                        <>
                          <CategoryIcon colorKey={preview.category.colorKey} iconKey={preview.category.iconKey} size="sm" />
                          <span>{getCategoryLabel(preview.category)}</span>
                        </>
                      ) : (
                        <span>—</span>
                      )}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span style={{ color: 'var(--app-sec)' }}>{t('quick.account')}</span>
                  <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: 'var(--app-text)' }}>
                    <span>
                      {preview.sourceAccount
                        ? hasCurrencyMismatch
                          ? `${preview.sourceAccount.name} (${preview.sourceAccount.currency})`
                          : preview.sourceAccount.name
                        : '—'}
                    </span>
                    {preview.kind === 'transfer' && preview.destinationAccount && (
                      <>
                        <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
                        <span>{preview.destinationAccount.name}</span>
                      </>
                    )}
                  </span>
                </div>
                {(currencyError !== null || saveError !== null) && (
                  <p role="alert" className="text-xs font-medium pt-1" style={{ color: 'var(--app-neg)' }}>
                    {currencyError ?? saveError}
                  </p>
                )}
              </>
            ) : (
              <div className="min-h-[2.5rem] flex items-center">
                {parsed && !parsed.ok ? (
                  <p role="alert" className="text-xs font-medium" style={{ color: 'var(--app-neg)' }}>
                    {t('quick.error')}
                  </p>
                ) : saveError !== null ? (
                  <p role="alert" className="text-xs font-medium" style={{ color: 'var(--app-neg)' }}>
                    {saveError}
                  </p>
                ) : (
                  <p className="text-xs" style={{ color: 'var(--app-muted)' }}>
                    {t('quick.placeholder')}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="app-focus ease-craft min-h-[44px] px-4 rounded-xl text-sm font-medium border shrink-0"
              style={{
                backgroundColor: 'var(--app-elevated)',
                borderColor: 'var(--app-border)',
                color: 'var(--app-text)',
              }}
            >
              {t('app.cancel')}
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="btn-accent app-focus flex-1 min-h-[44px] px-4 rounded-xl text-sm font-semibold"
            >
              {t('quick.submit')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

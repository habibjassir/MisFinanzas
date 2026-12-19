import { useEffect, useId, useMemo, useState } from 'react';
import { Flame, Pencil, Plus, Snowflake, Sparkles } from 'lucide-react';
import {
  compareDebtPayoffStrategies,
  createMoney,
  formatMoney,
  toMinorUnits,
} from '../../domain/index.js';
import type {
  CurrencyCode,
  CurrencyDef,
  DebtItem,
  DebtPayoffPlanResult,
} from '../../domain/index.js';
import { getTranslator } from '../../i18n/index.js';
import type { AppLocale } from '../../storage/types.js';
import { EstimatedValue } from './EstimatedValue.js';

export interface DebtPlannerSectionProps {
  debts: readonly DebtItem[];
  currencies: readonly CurrencyDef[];
  baseCurrency: CurrencyCode;
  locale: AppLocale;
  onOpenAddDebt: () => void;
  onEditDebt: (debt: DebtItem) => void;
}

function parseExtraInput(raw: string, decimals: CurrencyDef['decimals']): number {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (cleaned.length === 0) return 0;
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
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

export function DebtPlannerSection({
  debts,
  currencies,
  baseCurrency,
  locale,
  onOpenAddDebt,
  onEditDebt,
}: DebtPlannerSectionProps) {
  const t = useMemo(() => getTranslator(locale), [locale]);
  const intlLocale = locale === 'es' ? 'es-CO' : 'en-US';
  const extraInputId = useId();
  const currencyMap = useMemo(() => new Map(currencies.map((c) => [c.code, c])), [currencies]);

  const availableCurrencies = useMemo(() => {
    const codes = Array.from(new Set(debts.map((debt) => debt.currency)));
    return codes;
  }, [debts]);

  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode>(baseCurrency);
  const [extraInput, setExtraInput] = useState('');

  useEffect(() => {
    if (availableCurrencies.length === 0) {
      setSelectedCurrency(baseCurrency);
      return;
    }
    if (!availableCurrencies.includes(selectedCurrency)) {
      setSelectedCurrency(
        availableCurrencies.includes(baseCurrency) ? baseCurrency : availableCurrencies[0]!,
      );
    }
  }, [availableCurrencies, baseCurrency, selectedCurrency]);

  const activeCurrencyDef =
    currencyMap.get(selectedCurrency) ?? currencyMap.get(baseCurrency) ?? currencies[0];

  const filteredDebts = useMemo(
    () => debts.filter((debt) => debt.currency === selectedCurrency),
    [debts, selectedCurrency],
  );

  const extraMonthlyMinor = useMemo(() => {
    if (activeCurrencyDef === undefined) return 0;
    const major = parseExtraInput(extraInput, activeCurrencyDef.decimals);
    if (major <= 0) return 0;
    return toMinorUnits(major, activeCurrencyDef).minorUnits;
  }, [extraInput, activeCurrencyDef]);

  const comparison = useMemo(() => {
    if (filteredDebts.length === 0 || activeCurrencyDef === undefined) return null;
    try {
      return compareDebtPayoffStrategies(filteredDebts, extraMonthlyMinor);
    } catch {
      return null;
    }
  }, [filteredDebts, extraMonthlyMinor, activeCurrencyDef]);

  const debtNameById = useMemo(
    () => new Map(filteredDebts.map((debt) => [debt.id, debt.name])),
    [filteredDebts],
  );

  const renderPlanCard = (
    plan: DebtPayoffPlanResult,
    kind: 'avalanche' | 'snowball',
    isSuggested: boolean,
  ) => {
    if (activeCurrencyDef === undefined) return null;
    const months = plan.monthsToPayoff.value;
    const interestLabel = formatMoney(plan.totalInterestPaid.value, activeCurrencyDef, intlLocale);
    const orderLabels = plan.payoffOrder.map((id) => debtNameById.get(id) ?? id);
    const isAvalanche = kind === 'avalanche';

    return (
      <div
        className="bubble-card flex flex-col justify-between gap-3 p-4"
        style={{
          border: isSuggested ? '1.5px solid var(--app-accent)' : '1px solid var(--app-border)',
        }}
      >
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span
                className="bubble-icon-badge h-9 w-9 shrink-0"
                style={{
                  backgroundColor: 'var(--app-elevated)',
                  color: isAvalanche ? 'var(--app-neg)' : 'var(--app-text)',
                }}
                aria-hidden="true"
              >
                {isAvalanche ? <Flame className="h-4 w-4" /> : <Snowflake className="h-4 w-4" />}
              </span>
              <div>
                <h4 className="text-sm font-semibold" style={{ color: 'var(--app-text)' }}>
                  {isAvalanche ? t('debt.avalanche') : t('debt.snowball')}
                </h4>
                <p className="text-xs" style={{ color: 'var(--app-sec)' }}>
                  {isAvalanche ? t('debt.avalancheDesc') : t('debt.snowballDesc')}
                </p>
              </div>
            </div>
            {isSuggested && (
              <span
                className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                style={{ backgroundColor: 'var(--app-accent)', color: 'var(--app-accent-fg)' }}
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                {t('debt.recommended')}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <p className="text-xs" style={{ color: 'var(--app-sec)' }}>
                {t('debt.monthsToPayoff')}
              </p>
              <p className="tab-nums text-base font-bold" style={{ color: 'var(--app-text)' }}>
                <EstimatedValue
                  text={months !== null ? `${months} ${t('debt.monthsUnit')}` : t('debt.unpaid')}
                  explanation={t('debt.estNote')}
                />
              </p>
            </div>
            <div>
              <p className="text-xs" style={{ color: 'var(--app-sec)' }}>
                {t('debt.totalInterest')}
              </p>
              <p className="tab-nums text-base font-bold" style={{ color: 'var(--app-text)' }}>
                <EstimatedValue text={interestLabel} explanation={t('debt.estNote')} />
              </p>
            </div>
          </div>
        </div>

        {orderLabels.length > 0 && (
          <div
            className="border-t pt-2.5 text-xs"
            style={{ borderColor: 'var(--app-border)', color: 'var(--app-sec)' }}
          >
            <span className="font-semibold" style={{ color: 'var(--app-text)' }}>
              {t('debt.payoffOrder')}:{' '}
            </span>
            <span>{orderLabels.join(' → ')}</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h3 className="text-base font-semibold" style={{ color: 'var(--app-text)' }}>
          {t('debt.title')}
        </h3>
        <button
          type="button"
          onClick={onOpenAddDebt}
          className="app-focus btn-accent inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold"
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t('debt.addBtn')}
        </button>
      </div>

      {debts.length === 0 ? (
        <div className="bubble-card flex flex-col items-center gap-3 p-6 text-center">
          <p className="text-sm" style={{ color: 'var(--app-sec)' }}>
            {t('debt.empty')}
          </p>
          <button
            type="button"
            onClick={onOpenAddDebt}
            className="app-focus inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold"
            style={{
              backgroundColor: 'var(--app-elevated)',
              borderColor: 'var(--app-border)',
              color: 'var(--app-text)',
            }}
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t('debt.addBtn')}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {availableCurrencies.length > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              {availableCurrencies.map((code) => {
                const active = code === selectedCurrency;
                return (
                  <button
                    key={code}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedCurrency(code)}
                    className="app-focus ease-craft min-h-[44px] rounded-full border px-4 py-1.5 text-sm font-semibold"
                    style={{
                      backgroundColor: active ? 'var(--app-hero-bg)' : 'var(--app-card)',
                      borderColor: active ? 'var(--app-hero-bg)' : 'var(--app-border)',
                      color: active ? 'var(--app-hero-fg)' : 'var(--app-text)',
                    }}
                  >
                    {code}
                  </button>
                );
              })}
            </div>
          )}

          {/* Debt list */}
          <div className="bubble-card divide-y" style={{ borderColor: 'var(--app-border)' }}>
            {filteredDebts.map((debt) => {
              const def = currencyMap.get(debt.currency) ?? activeCurrencyDef;
              const rateDisplay = (debt.annualRateBps / 100).toLocaleString(intlLocale, {
                maximumFractionDigits: 2,
              });
              return (
                <div
                  key={debt.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                  style={{ borderColor: 'var(--app-border)' }}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold" style={{ color: 'var(--app-text)' }}>
                        {debt.name}
                      </span>
                      <span
                        className="tab-nums shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium"
                        style={{ backgroundColor: 'var(--app-elevated)', color: 'var(--app-sec)' }}
                      >
                        {t('debt.rateChip', { rate: rateDisplay })}
                      </span>
                    </div>
                    <p className="tab-nums text-xs" style={{ color: 'var(--app-sec)' }}>
                      {def !== undefined
                        ? `${formatMoney(createMoney(debt.balanceMinor, debt.currency), def, intlLocale)} · ${t('debt.minPaymentLabel')}: ${formatMoney(createMoney(debt.minimumPaymentMinor, debt.currency), def, intlLocale)}`
                        : `${debt.balanceMinor} ${debt.currency}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onEditDebt(debt)}
                    aria-label={`${t('common.edit')} ${debt.name}`}
                    className="app-focus ease-craft inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--app-elevated)',
                      borderColor: 'var(--app-border)',
                      color: 'var(--app-text)',
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {t('common.edit')}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Extra monthly budget control */}
          <div className="bubble-card space-y-2 p-4">
            <label
              htmlFor={extraInputId}
              className="block text-sm font-medium"
              style={{ color: 'var(--app-text)' }}
            >
              {t('debt.extraBudgetLabel')} ({selectedCurrency})
            </label>
            <input
              id={extraInputId}
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={extraInput}
              onChange={(event) => setExtraInput(event.target.value)}
              className="app-focus tab-nums min-h-[44px] w-full max-w-xs rounded-xl border px-3.5 py-2 text-sm"
              style={{
                backgroundColor: 'var(--app-bg)',
                borderColor: 'var(--app-border)',
                color: 'var(--app-text)',
              }}
            />
          </div>

          {/* Side-by-side comparison */}
          {comparison !== null && activeCurrencyDef !== undefined && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {renderPlanCard(
                  comparison.avalanche,
                  'avalanche',
                  comparison.recommendedStrategy === 'avalanche',
                )}
                {renderPlanCard(
                  comparison.snowball,
                  'snowball',
                  comparison.recommendedStrategy === 'snowball',
                )}
              </div>

              <div
                className="bubble-card flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                style={{ backgroundColor: 'var(--app-elevated)' }}
              >
                <div className="space-y-0.5">
                  <span className="text-xs font-medium" style={{ color: 'var(--app-sec)' }}>
                    {t('debt.interestSaved')}
                  </span>
                  <p className="tab-nums font-semibold" style={{ color: 'var(--app-pos)' }}>
                    <EstimatedValue
                      text={formatMoney(comparison.interestSavedByAvalanche.value, activeCurrencyDef, intlLocale)}
                      explanation={t('debt.estNote')}
                    />
                  </p>
                </div>
                <div className="space-y-0.5 text-right">
                  <span className="text-xs font-medium" style={{ color: 'var(--app-sec)' }}>
                    {comparison.recommendedStrategy === 'tie'
                      ? t('debt.tie')
                      : t('debt.monthsSaved')}
                  </span>
                  <p className="tab-nums font-semibold" style={{ color: 'var(--app-text)' }}>
                    <EstimatedValue
                      text={
                        comparison.monthsSavedByAvalanche.value !== null
                          ? `${comparison.monthsSavedByAvalanche.value} ${t('debt.monthsUnit')}`
                          : '—'
                      }
                      explanation={t('debt.estNote')}
                    />
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Pencil, Plus, ShieldCheck, Target, X } from 'lucide-react';
import {
  computeAccountBalances,
  computeFinancialMetrics,
  convertMoney,
  createMoney,
  formatMoney,
  fromMinorUnits,
  projectGoalCompletion,
  toMinorUnits,
} from '../../domain/index.js';
import type { CurrencyCode, CurrencyDef, DebtItem, Money, SavingsGoal } from '../../domain/index.js';
import { getTranslator } from '../../i18n/index.js';
import type { Translator, TranslationKey } from '../../i18n/index.js';
import type { CategoryDef, FinanceSnapshot } from '../../storage/types.js';
import { CategoryIcon } from '../components/CategoryIcon.js';
import { DebtPlannerSection } from '../components/DebtPlannerSection.js';
import { EstimatedValue } from '../components/EstimatedValue.js';

export interface BudgetViewProps {
  snapshot: FinanceSnapshot;
  yearMonth: string;
  onUpdateCategoryBudget: (category: CategoryDef) => Promise<void>;
  onOpenAddGoal: () => void;
  onEditGoal: (goal: SavingsGoal) => void;
  onOpenAddDebt: () => void;
  onEditDebt: (debt: DebtItem) => void;
}

const KNOWN_CATEGORY_KEYS: Readonly<Record<string, TranslationKey>> = {
  'cat.food': 'cat.food',
  'cat.traffic': 'cat.traffic',
  'cat.housing': 'cat.housing',
  'cat.home': 'cat.home',
  'cat.shopping': 'cat.shopping',
  'cat.health': 'cat.health',
  'cat.fun': 'cat.fun',
  'cat.subs': 'cat.subs',
  'cat.salary': 'cat.salary',
  'cat.invest': 'cat.invest',
  'cat.other': 'cat.other',
};

function getCategoryLabel(category: CategoryDef, t: Translator): string {
  if (category.customName !== undefined && category.customName.trim().length > 0) {
    return category.customName;
  }
  if (category.nameKey !== undefined) {
    const key = KNOWN_CATEGORY_KEYS[category.nameKey];
    if (key !== undefined) {
      return t(key);
    }
  }
  return category.id;
}

function parseMajorInput(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (cleaned.length === 0) return 0;
  const value = Number(cleaned);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function formatYearMonthShort(yearMonth: string, intlLocale: string): string {
  const parts = yearMonth.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return yearMonth;
  }
  const date = new Date(Date.UTC(year, month - 1, 1));
  return new Intl.DateTimeFormat(intlLocale, {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

const RING_SIZE = 136;
const RING_STROKE = 12;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function BudgetView({
  snapshot,
  yearMonth,
  onUpdateCategoryBudget,
  onOpenAddGoal,
  onEditGoal,
  onOpenAddDebt,
  onEditDebt,
}: BudgetViewProps) {
  const t = useMemo(() => getTranslator(snapshot.preferences.locale), [snapshot.preferences.locale]);
  const intlLocale = snapshot.preferences.locale === 'es' ? 'es-CO' : 'en-US';
  const baseCurrency = snapshot.preferences.baseCurrency;
  const currencyMap = useMemo<Map<CurrencyCode, CurrencyDef>>(
    () => new Map(snapshot.currencies.map((c) => [c.code, c])),
    [snapshot.currencies],
  );
  const baseDef = currencyMap.get(baseCurrency);
  const showGoals = !snapshot.preferences.hiddenModules.includes('goals');
  const showDebts = !snapshot.preferences.hiddenModules.includes('debts');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [limitInput, setLimitInput] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  const convertToBaseMinor = useMemo(() => {
    return (money: Money): { minor: number; estimated: boolean } | null => {
      if (baseDef === undefined) return null;
      if (money.currency === baseDef.code) {
        return { minor: money.minorUnits, estimated: false };
      }
      const sourceDef = currencyMap.get(money.currency);
      if (sourceDef === undefined) return null;
      try {
        const res = convertMoney(money, baseDef, sourceDef, snapshot.rateTable);
        return { minor: res.value.minorUnits, estimated: res.basis === 'estimated' };
      } catch {
        return null;
      }
    };
  }, [baseDef, currencyMap, snapshot.rateTable]);

  const expenseCategories = useMemo(
    () => snapshot.categories.filter((c) => c.kind === 'expense'),
    [snapshot.categories],
  );

  const monthlySpend = useMemo(() => {
    const byCategory = new Map<string, number>();
    const estimatedCategories = new Set<string>();
    let hasEstimated = false;
    let totalMonthIncomeMinor = 0;
    let totalMonthExpenseMinor = 0;

    for (const tx of snapshot.transactions) {
      if (!tx.date.startsWith(`${yearMonth}-`)) continue;
      const converted = convertToBaseMinor(tx.amount);
      if (converted === null) continue;
      if (converted.estimated) hasEstimated = true;

      if (tx.kind === 'expense') {
        totalMonthExpenseMinor += converted.minor;
        if (tx.categoryId !== undefined) {
          byCategory.set(tx.categoryId, (byCategory.get(tx.categoryId) ?? 0) + converted.minor);
          if (converted.estimated) {
            estimatedCategories.add(tx.categoryId);
          }
        }
      } else if (tx.kind === 'income') {
        totalMonthIncomeMinor += converted.minor;
      }
    }

    return {
      byCategory,
      estimatedCategories,
      hasEstimated,
      totalMonthIncomeMinor,
      totalMonthExpenseMinor,
    };
  }, [snapshot.transactions, yearMonth, convertToBaseMinor]);

  const budgetSummary = useMemo(() => {
    let totalBudgetMinor = 0;
    let totalBudgetedSpentMinor = 0;
    let hasEstimated = false;

    for (const cat of expenseCategories) {
      const limit = cat.budgetMinor;
      if (limit !== undefined && limit > 0) {
        totalBudgetMinor += limit;
        totalBudgetedSpentMinor += monthlySpend.byCategory.get(cat.id) ?? 0;
        if (monthlySpend.estimatedCategories.has(cat.id)) {
          hasEstimated = true;
        }
      }
    }

    const remainingMinor = totalBudgetMinor - totalBudgetedSpentMinor;
    const rawPct = totalBudgetMinor > 0 ? (totalBudgetedSpentMinor / totalBudgetMinor) * 100 : 0;
    const clampedPct = Math.min(100, Math.max(0, rawPct));
    const isOver = totalBudgetMinor > 0 && totalBudgetedSpentMinor > totalBudgetMinor;

    return {
      totalBudgetMinor,
      totalBudgetedSpentMinor,
      remainingMinor,
      rawPct,
      clampedPct,
      isOver,
      hasEstimated,
    };
  }, [expenseCategories, monthlySpend.byCategory, monthlySpend.estimatedCategories]);

  const financialMetrics = useMemo(() => {
    if (!showGoals) return null;

    let liquidEmergencySavingsMinor = 0;
    try {
      const balances = computeAccountBalances(snapshot.accounts, snapshot.transactions);
      for (const account of snapshot.accounts) {
        if (
          account.kind !== 'cash' &&
          account.kind !== 'bank' &&
          account.kind !== 'high_yield'
        ) {
          continue;
        }
        const bal = balances[account.id];
        if (bal === undefined || bal.minorUnits <= 0) continue;
        const converted = convertToBaseMinor(bal);
        if (converted !== null) {
          liquidEmergencySavingsMinor += converted.minor;
        }
      }
    } catch {
      liquidEmergencySavingsMinor = 0;
    }

    const expenseByMonth = new Map<string, number>();
    for (const tx of snapshot.transactions) {
      if (tx.kind !== 'expense') continue;
      const converted = convertToBaseMinor(tx.amount);
      if (converted === null) continue;
      const ym = tx.date.slice(0, 7);
      expenseByMonth.set(ym, (expenseByMonth.get(ym) ?? 0) + converted.minor);
    }

    const monthValues = Array.from(expenseByMonth.values());
    const averageEssentialExpenseMinor =
      monthValues.length > 0
        ? Math.round(monthValues.reduce((sum, v) => sum + v, 0) / monthValues.length)
        : 0;

    try {
      return computeFinancialMetrics({
        monthlyIncomeMinor: monthlySpend.totalMonthIncomeMinor,
        monthlyExpenseMinor: monthlySpend.totalMonthExpenseMinor,
        liquidEmergencySavingsMinor,
        averageEssentialExpenseMinor,
        currency: baseCurrency,
      });
    } catch {
      return null;
    }
  }, [
    showGoals,
    snapshot.accounts,
    snapshot.transactions,
    convertToBaseMinor,
    monthlySpend.totalMonthIncomeMinor,
    monthlySpend.totalMonthExpenseMinor,
    baseCurrency,
  ]);

  const formatBase = (minorUnits: number): string => {
    const money = createMoney(minorUnits, baseCurrency);
    if (baseDef === undefined) return `${minorUnits} ${baseCurrency}`;
    return formatMoney(money, baseDef, intlLocale);
  };

  const formatGoalMoney = (minorUnits: number, currency: CurrencyCode): string => {
    const def = currencyMap.get(currency) ?? baseDef;
    if (def === undefined) return `${minorUnits} ${currency}`;
    return formatMoney(createMoney(minorUnits, def.code), def, intlLocale);
  };

  const startEdit = (cat: CategoryDef) => {
    setEditingId(cat.id);
    setEditError(null);
    if (cat.budgetMinor !== undefined && cat.budgetMinor > 0 && baseDef !== undefined) {
      try {
        setLimitInput(
          String(fromMinorUnits(createMoney(cat.budgetMinor, baseDef.code), baseDef)),
        );
      } catch {
        setLimitInput('');
      }
    } else {
      setLimitInput('');
    }
  };

  const cancelEdit = () => {
    setEditingId(null);
    setLimitInput('');
    setEditError(null);
  };

  const handleSaveLimit = async (event: FormEvent<HTMLFormElement>, cat: CategoryDef) => {
    event.preventDefault();
    if (baseDef === undefined || savingId !== null) return;

    const major = parseMajorInput(limitInput);
    if (major === null) {
      setEditError(t('calc.errorInvalid'));
      return;
    }

    let nextCategory: CategoryDef;
    if (major === 0) {
      const { budgetMinor: _removed, ...rest } = cat;
      nextCategory = rest;
    } else {
      try {
        const converted = toMinorUnits(major, baseDef);
        nextCategory = { ...cat, budgetMinor: converted.minorUnits };
      } catch {
        setEditError(t('calc.errorInvalid'));
        return;
      }
    }

    setSavingId(cat.id);
    setEditError(null);
    try {
      await onUpdateCategoryBudget(nextCategory);
      setEditingId(null);
      setLimitInput('');
    } catch {
      setEditError(t('calc.errorInvalid'));
    } finally {
      setSavingId(null);
    }
  };

  const ringOffset = RING_CIRCUMFERENCE * (1 - budgetSummary.clampedPct / 100);
  const ringStrokeColor = budgetSummary.isOver
    ? 'var(--app-neg)'
    : budgetSummary.rawPct >= 85
      ? 'var(--app-warn)'
      : 'var(--app-pos)';

  return (
    <div className="space-y-5">
      <h2 className="text-lg font-semibold tracking-tight" style={{ color: 'var(--app-text)' }}>
        {t('bud.title')}
      </h2>

      {/* Monthly budget overview card with SVG progress ring */}
      <section className="bubble-card p-5 sm:p-6">
        <div className="flex flex-col items-center gap-6 sm:flex-row">
          <div className="relative h-[136px] w-[136px] shrink-0">
            <svg
              viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
              width={RING_SIZE}
              height={RING_SIZE}
              className="-rotate-90"
              role="img"
              aria-label={`${Math.round(budgetSummary.rawPct)}% ${t('bud.usedLabel')}`}
            >
              <circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS}
                fill="none"
                stroke="var(--app-elevated)"
                strokeWidth={RING_STROKE}
              />
              <circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS}
                fill="none"
                stroke={ringStrokeColor}
                strokeWidth={RING_STROKE}
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={ringOffset}
                className="ease-craft"
              />
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span
                className="tab-nums text-2xl font-bold tracking-tight"
                style={{ color: budgetSummary.isOver ? 'var(--app-neg)' : 'var(--app-text)' }}
              >
                {Math.round(budgetSummary.rawPct)}%
              </span>
              <span className="text-[11px] font-medium" style={{ color: 'var(--app-muted)' }}>
                {t('bud.usedLabel')}
              </span>
            </div>
          </div>

          <div className="w-full min-w-0 flex-1 space-y-3 text-center sm:text-left">
            <div>
              <p className="text-xs font-medium" style={{ color: 'var(--app-muted)' }}>
                {t('bud.title')}
              </p>
              <p className="tab-nums mt-1 text-xl font-bold sm:text-2xl" style={{ color: 'var(--app-text)' }}>
                {budgetSummary.hasEstimated ? (
                  <EstimatedValue
                    text={t('bud.spentOf', {
                      spent: formatBase(budgetSummary.totalBudgetedSpentMinor),
                      limit: formatBase(budgetSummary.totalBudgetMinor),
                    })}
                    explanation={t('set.ratesHint')}
                  />
                ) : (
                  t('bud.spentOf', {
                    spent: formatBase(budgetSummary.totalBudgetedSpentMinor),
                    limit: formatBase(budgetSummary.totalBudgetMinor),
                  })
                )}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="rounded-2xl px-3.5 py-2.5" style={{ backgroundColor: 'var(--app-elevated)' }}>
                <p className="text-xs" style={{ color: 'var(--app-muted)' }}>
                  {t('bud.usedLabel')}
                </p>
                <p className="tab-nums mt-0.5 text-sm font-semibold" style={{ color: 'var(--app-text)' }}>
                  {budgetSummary.hasEstimated ? (
                    <EstimatedValue
                      text={formatBase(budgetSummary.totalBudgetedSpentMinor)}
                      explanation={t('set.ratesHint')}
                    />
                  ) : (
                    formatBase(budgetSummary.totalBudgetedSpentMinor)
                  )}
                </p>
              </div>
              <div className="rounded-2xl px-3.5 py-2.5" style={{ backgroundColor: 'var(--app-elevated)' }}>
                <p className="text-xs" style={{ color: 'var(--app-muted)' }}>
                  {t('bud.remainingLabel')}
                </p>
                <p
                  className="tab-nums mt-0.5 inline-flex items-center gap-1 text-sm font-semibold"
                  style={{ color: budgetSummary.isOver ? 'var(--app-neg)' : 'var(--app-pos)' }}
                >
                  {budgetSummary.isOver && (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  {budgetSummary.hasEstimated ? (
                    <EstimatedValue
                      text={
                        budgetSummary.isOver
                          ? t('bud.overBudget', {
                              amount: formatBase(Math.abs(budgetSummary.remainingMinor)),
                            })
                          : formatBase(Math.max(0, budgetSummary.remainingMinor))
                      }
                      explanation={t('set.ratesHint')}
                    />
                  ) : (
                    <span>
                      {budgetSummary.isOver
                        ? t('bud.overBudget', {
                            amount: formatBase(Math.abs(budgetSummary.remainingMinor)),
                          })
                        : formatBase(Math.max(0, budgetSummary.remainingMinor))}
                    </span>
                  )}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Category limit list */}
      <section aria-labelledby="bud-limits-heading" className="bubble-card overflow-hidden">
        <div
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: 'var(--app-border)' }}
        >
          <h3 id="bud-limits-heading" className="text-sm font-semibold" style={{ color: 'var(--app-text)' }}>
            {t('bud.limitsTitle')}
          </h3>
          <span className="tab-nums text-xs font-medium" style={{ color: 'var(--app-muted)' }}>
            {expenseCategories.length}
          </span>
        </div>

        <ul className="divide-y" style={{ borderColor: 'var(--app-border)' }}>
          {expenseCategories.map((cat) => {
            const label = getCategoryLabel(cat, t);
            const spentMinor = monthlySpend.byCategory.get(cat.id) ?? 0;
            const isCategoryEstimated = monthlySpend.estimatedCategories.has(cat.id);
            const limitMinor = cat.budgetMinor;
            const hasLimit = limitMinor !== undefined && limitMinor > 0;
            const pct = hasLimit ? (spentMinor / limitMinor) * 100 : 0;
            const clampedPct = Math.min(100, Math.max(0, pct));
            const isOver = hasLimit && spentMinor > limitMinor;
            const barColor = isOver
              ? 'var(--app-neg)'
              : pct >= 85
                ? 'var(--app-warn)'
                : 'var(--app-pos)';
            const isEditing = editingId === cat.id;
            const inputId = `bud-limit-input-${cat.id}`;

            return (
              <li key={cat.id} className="space-y-3 px-5 py-4" style={{ borderColor: 'var(--app-border)' }}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <CategoryIcon colorKey={cat.colorKey} iconKey={cat.iconKey} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold" style={{ color: 'var(--app-text)' }}>
                        {label}
                      </p>
                      <p className="tab-nums text-xs" style={{ color: 'var(--app-sec)' }}>
                        {hasLimit ? (
                          isCategoryEstimated ? (
                            <EstimatedValue
                              text={t('bud.spentOf', {
                                spent: formatBase(spentMinor),
                                limit: formatBase(limitMinor),
                              })}
                              explanation={t('set.ratesHint')}
                            />
                          ) : (
                            t('bud.spentOf', {
                              spent: formatBase(spentMinor),
                              limit: formatBase(limitMinor),
                            })
                          )
                        ) : isCategoryEstimated ? (
                          <EstimatedValue
                            text={`${formatBase(spentMinor)} · ${t('bud.noLimit')}`}
                            explanation={t('set.ratesHint')}
                          />
                        ) : (
                          `${formatBase(spentMinor)} · ${t('bud.noLimit')}`
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    {hasLimit && (
                      <span
                        className="tab-nums inline-flex items-center gap-1 text-xs font-semibold"
                        style={{ color: isOver ? 'var(--app-neg)' : 'var(--app-sec)' }}
                      >
                        {isOver && <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                        {isCategoryEstimated ? (
                          <EstimatedValue
                            text={
                              isOver
                                ? t('bud.overBudget', { amount: formatBase(spentMinor - limitMinor) })
                                : t('bud.leftAmount', { amount: formatBase(limitMinor - spentMinor) })
                            }
                            explanation={t('set.ratesHint')}
                          />
                        ) : isOver ? (
                          t('bud.overBudget', { amount: formatBase(spentMinor - limitMinor) })
                        ) : (
                          t('bud.leftAmount', { amount: formatBase(limitMinor - spentMinor) })
                        )}
                      </span>
                    )}

                    {!isEditing && (
                      <button
                        type="button"
                        onClick={() => startEdit(cat)}
                        className="app-focus ease-craft inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium"
                        style={{
                          backgroundColor: 'var(--app-elevated)',
                          borderColor: 'var(--app-border)',
                          color: 'var(--app-text)',
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{t('bud.editLimit')}</span>
                      </button>
                    )}
                  </div>
                </div>

                {hasLimit && (
                  <div
                    className="h-2.5 w-full overflow-hidden rounded-full"
                    style={{ backgroundColor: 'var(--app-elevated)' }}
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(clampedPct)}
                    aria-label={label}
                  >
                    <div
                      className="ease-craft h-full rounded-full"
                      style={{
                        width: `${clampedPct}%`,
                        backgroundColor: barColor,
                      }}
                    />
                  </div>
                )}

                {isEditing && (
                  <form
                    onSubmit={(event) => handleSaveLimit(event, cat)}
                    className="flex flex-wrap items-end gap-2.5 rounded-2xl p-3"
                    style={{ backgroundColor: 'var(--app-elevated)' }}
                  >
                    <div className="min-w-[160px] flex-1 space-y-1">
                      <label
                        htmlFor={inputId}
                        className="block text-xs font-medium"
                        style={{ color: 'var(--app-sec)' }}
                      >
                        {t('bud.editLimit')} ({baseCurrency})
                      </label>
                      <input
                        id={inputId}
                        type="text"
                        inputMode="decimal"
                        autoFocus
                        value={limitInput}
                        onChange={(event) => {
                          setLimitInput(event.target.value);
                          setEditError(null);
                        }}
                        className="app-focus tab-nums min-h-[44px] w-full rounded-xl border px-3 py-2 text-sm font-medium"
                        style={{
                          backgroundColor: 'var(--app-card)',
                          borderColor: 'var(--app-border)',
                          color: 'var(--app-text)',
                        }}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingId !== null}
                      className="app-focus btn-accent min-h-[44px] rounded-xl px-4 py-2 text-xs font-semibold"
                    >
                      {t('bud.saveLimit')}
                    </button>
                    <button
                      type="button"
                      onClick={cancelEdit}
                      disabled={savingId !== null}
                      aria-label={t('app.cancel')}
                      className="app-focus ease-craft inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border"
                      style={{
                        backgroundColor: 'var(--app-card)',
                        borderColor: 'var(--app-border)',
                        color: 'var(--app-sec)',
                      }}
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>

                    {editError !== null && (
                      <p role="alert" className="w-full text-xs font-medium" style={{ color: 'var(--app-neg)' }}>
                        {editError}
                      </p>
                    )}
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* Goals & Emergency Fund section */}
      {showGoals && (
        <section aria-labelledby="bud-goals-heading" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3
              id="bud-goals-heading"
              className="text-base font-semibold tracking-tight"
              style={{ color: 'var(--app-text)' }}
            >
              {t('bud.goalsTitle')}
            </h3>
            <button
              type="button"
              onClick={onOpenAddGoal}
              className="app-focus btn-accent inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('bud.addGoalBtn')}</span>
            </button>
          </div>

          {/* Emergency fund card */}
          <div className="bubble-card flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="flex items-center gap-3">
              <span
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
                style={{ backgroundColor: 'var(--app-elevated)', color: 'var(--app-pos)' }}
              >
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold" style={{ color: 'var(--app-text)' }}>
                  {t('bud.emergencyLabel')}
                </p>
                <p className="text-xs" style={{ color: 'var(--app-muted)' }}>
                  {t('bud.emergencyHint')}
                </p>
              </div>
            </div>

            <div className="tab-nums text-right">
              {financialMetrics?.emergencyFundMonths != null ? (
                <p className="text-xl font-bold" style={{ color: 'var(--app-text)' }}>
                  <EstimatedValue
                    text={t('bud.emergencyMonths', {
                      months: `~${financialMetrics.emergencyFundMonths.value.toFixed(1)}`,
                    })}
                    explanation={t('bud.emergencyHint')}
                  />
                </p>
              ) : (
                <p className="max-w-[220px] text-xs" style={{ color: 'var(--app-sec)' }}>
                  {t('bud.emergencyEmpty')}
                </p>
              )}
            </div>
          </div>

          {/* Savings goals list */}
          {snapshot.goals.length === 0 ? (
            <div
              className="bubble-card flex flex-col items-center justify-center gap-3 px-6 py-10 text-center"
              style={{ color: 'var(--app-sec)' }}
            >
              <Target className="h-6 w-6" style={{ color: 'var(--app-muted)' }} aria-hidden="true" />
              <p className="text-sm font-medium">{t('bud.noGoals')}</p>
              <button
                type="button"
                onClick={onOpenAddGoal}
                className="app-focus ease-craft inline-flex min-h-[44px] items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold"
                style={{
                  backgroundColor: 'var(--app-elevated)',
                  borderColor: 'var(--app-border)',
                  color: 'var(--app-text)',
                }}
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t('bud.addGoalBtn')}</span>
              </button>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {snapshot.goals.map((goal) => {
                const projection = projectGoalCompletion(goal, yearMonth);
                const reached = projection.remainingMinor === 0;
                const estMonth = projection.estimatedYearMonth.value;
                const monthsCount = projection.monthsToGoal.value;

                return (
                  <article key={goal.id} className="bubble-card flex flex-col justify-between gap-3 p-5">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="truncate text-sm font-semibold" style={{ color: 'var(--app-text)' }}>
                          {goal.name}
                        </h4>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span
                            className="tab-nums rounded-full px-2 py-0.5 text-xs font-semibold"
                            style={{
                              backgroundColor: 'var(--app-elevated)',
                              color: reached ? 'var(--app-pos)' : 'var(--app-text)',
                            }}
                          >
                            {Math.round(projection.progressPct)}%
                          </span>
                          <button
                            type="button"
                            onClick={() => onEditGoal(goal)}
                            aria-label={`${t('common.edit')} ${goal.name}`}
                            className="app-focus ease-craft inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border"
                            style={{
                              backgroundColor: 'var(--app-card)',
                              borderColor: 'var(--app-border)',
                              color: 'var(--app-sec)',
                            }}
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                      <p className="tab-nums text-xs" style={{ color: 'var(--app-sec)' }}>
                        {t('bud.spentOf', {
                          spent: formatGoalMoney(goal.currentMinor, goal.currency),
                          limit: formatGoalMoney(goal.targetMinor, goal.currency),
                        })}
                      </p>
                    </div>

                    <div
                      className="h-2.5 w-full overflow-hidden rounded-full"
                      style={{ backgroundColor: 'var(--app-elevated)' }}
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(projection.progressPct)}
                      aria-label={goal.name}
                    >
                      <div
                        className="ease-craft h-full rounded-full"
                        style={{
                          width: `${projection.progressPct}%`,
                          backgroundColor: reached ? 'var(--app-pos)' : 'var(--app-accent)',
                        }}
                      />
                    </div>

                    <div className="text-xs">
                      {reached ? (
                        <span
                          className="inline-flex items-center gap-1.5 font-semibold"
                          style={{ color: 'var(--app-pos)' }}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{t('bud.goalReached')}</span>
                        </span>
                      ) : estMonth !== null ? (
                        <span style={{ color: 'var(--app-sec)' }}>
                          <EstimatedValue
                            text={t('bud.goalEstimated', {
                              date: formatYearMonthShort(estMonth, intlLocale),
                            })}
                            explanation={t('bud.emergencyMonths', {
                              months: monthsCount ?? 0,
                            })}
                          />
                        </span>
                      ) : (
                        <span style={{ color: 'var(--app-muted)' }}>
                          {t('bud.goalUnreachable')}
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {showDebts && (
        <DebtPlannerSection
          debts={snapshot.debts}
          currencies={snapshot.currencies}
          baseCurrency={baseCurrency}
          locale={snapshot.preferences.locale}
          onOpenAddDebt={onOpenAddDebt}
          onEditDebt={onEditDebt}
        />
      )}
    </div>
  );
}

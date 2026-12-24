import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Info,
  Pencil,
  Plus,
} from 'lucide-react';
import {
  computeAccountBalances,
  computeSafeToSpend,
  convertMoney,
  createMoney,
  formatMoney,
  generateDueOccurrences,
  type CurrencyDef,
} from '../../domain/index.js';
import { getTranslator, type TranslationKey } from '../../i18n/index.js';
import type { CategoryDef, FinanceSnapshot } from '../../storage/types.js';
import { CategoryIcon } from '../components/CategoryIcon.js';
import { EstimatedValue } from '../components/EstimatedValue.js';

export interface HomeViewProps {
  snapshot: FinanceSnapshot;
  yearMonth: string;
  onChangeMonth: (ym: string) => void;
  onSelectCategory: (cat: CategoryDef) => void;
  onOpenAddCategory: (kind: 'expense' | 'income') => void;
  onEditCategory: (cat: CategoryDef) => void;
  onOpenClearSample: () => void;
  onOpenQuickEntry: () => void;
}

function shiftYearMonth(ym: string, delta: number): string {
  const parts = ym.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const total = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(total / 12);
  const nextMonth = (((total % 12) + 12) % 12) + 1;
  return `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}`;
}

function formatMonthLabel(ym: string, intlLocale: string): string {
  const parts = ym.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const date = new Date(Date.UTC(year, month - 1, 15));
  const raw = new Intl.DateTimeFormat(intlLocale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function monthBounds(ym: string): { start: string; end: string } {
  const parts = ym.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    start: `${ym}-01`,
    end: `${ym}-${String(days).padStart(2, '0')}`,
  };
}

export function HomeView({
  snapshot,
  yearMonth,
  onChangeMonth,
  onSelectCategory,
  onOpenAddCategory,
  onEditCategory,
  onOpenClearSample,
  onOpenQuickEntry,
}: HomeViewProps) {
  const [editingCategories, setEditingCategories] = useState(false);
  const locale = snapshot.preferences.locale;
  const t = useMemo(() => getTranslator(locale), [locale]);
  const intlLocale = locale === 'es' ? 'es-CO' : 'en-US';
  const baseCurrency = snapshot.preferences.baseCurrency;

  const currencyMap = useMemo(() => {
    const map = new Map<string, CurrencyDef>();
    for (const cur of snapshot.currencies) {
      map.set(cur.code, cur);
    }
    return map;
  }, [snapshot.currencies]);

  const baseDef = currencyMap.get(baseCurrency) ?? snapshot.currencies[0];

  const monthTransactions = useMemo(
    () => snapshot.transactions.filter((tx) => tx.date.startsWith(`${yearMonth}-`)),
    [snapshot.transactions, yearMonth],
  );

  const monthlyFlow = useMemo(() => {
    let incomeMinor = 0;
    let expenseMinor = 0;
    let incomeEstimated = false;
    let expenseEstimated = false;

    if (!baseDef) {
      return { incomeMinor, expenseMinor, incomeEstimated, expenseEstimated };
    }

    for (const tx of monthTransactions) {
      if (tx.kind !== 'income' && tx.kind !== 'expense') {
        continue;
      }
      let minor = tx.amount.minorUnits;
      let converted = false;
      if (tx.amount.currency !== baseDef.code) {
        const fromDef = currencyMap.get(tx.amount.currency);
        if (!fromDef) {
          continue;
        }
        try {
          minor = convertMoney(tx.amount, baseDef, fromDef, snapshot.rateTable).value.minorUnits;
          converted = true;
        } catch {
          continue;
        }
      }
      if (tx.kind === 'income') {
        incomeMinor += minor;
        if (converted) {
          incomeEstimated = true;
        }
      } else {
        expenseMinor += minor;
        if (converted) {
          expenseEstimated = true;
        }
      }
    }

    return { incomeMinor, expenseMinor, incomeEstimated, expenseEstimated };
  }, [monthTransactions, baseDef, currencyMap, snapshot.rateTable]);

  const safeToSpend = useMemo(() => {
    if (!baseDef) {
      return computeSafeToSpend(0, 0, 0, baseCurrency);
    }

    const toBaseMinor = (minorUnits: number, currency: string): number => {
      if (currency === baseDef.code) {
        return minorUnits;
      }
      const fromDef = currencyMap.get(currency);
      if (!fromDef) {
        return 0;
      }
      try {
        return convertMoney(
          createMoney(minorUnits, currency),
          baseDef,
          fromDef,
          snapshot.rateTable,
        ).value.minorUnits;
      } catch {
        return 0;
      }
    };

    let liquidMinor = 0;
    try {
      const balances = computeAccountBalances(snapshot.accounts, snapshot.transactions);
      for (const acc of snapshot.accounts) {
        if (acc.kind === 'cash' || acc.kind === 'bank' || acc.kind === 'high_yield') {
          const bal = balances[acc.id];
          if (bal) {
            liquidMinor += toBaseMinor(bal.minorUnits, bal.currency);
          }
        }
      }
    } catch {
      liquidMinor = 0;
    }

    const postedRuleIds = new Set<string>();
    for (const tx of monthTransactions) {
      if (tx.recurrenceRuleId !== undefined) {
        postedRuleIds.add(tx.recurrenceRuleId);
      }
    }

    const { start, end } = monthBounds(yearMonth);
    let upcomingBillsMinor = 0;
    for (const rule of snapshot.recurrences) {
      if (!rule.active || rule.template.kind !== 'expense') {
        continue;
      }
      try {
        const occurrences = generateDueOccurrences(rule, start, end);
        for (const occ of occurrences) {
          if (postedRuleIds.has(occ.ruleId)) {
            continue;
          }
          upcomingBillsMinor += toBaseMinor(occ.amount.minorUnits, occ.amount.currency);
        }
      } catch {
        continue;
      }
    }

    let reservedGoalsMinor = 0;
    for (const goal of snapshot.goals) {
      if (goal.currentMinor < goal.targetMinor && goal.monthlyContributionMinor > 0) {
        reservedGoalsMinor += toBaseMinor(goal.monthlyContributionMinor, goal.currency);
      }
    }

    return computeSafeToSpend(liquidMinor, upcomingBillsMinor, reservedGoalsMinor, baseCurrency);
  }, [snapshot, monthTransactions, yearMonth, baseCurrency, baseDef, currencyMap]);

  const categoryTotals = useMemo(() => {
    const totals = new Map<string, { minorUnits: number; isEstimated: boolean }>();
    if (!baseDef) {
      return totals;
    }
    for (const tx of monthTransactions) {
      if (tx.categoryId === undefined || (tx.kind !== 'expense' && tx.kind !== 'income')) {
        continue;
      }
      let addMinor = tx.amount.minorUnits;
      let converted = false;
      if (tx.amount.currency !== baseDef.code) {
        const fromDef = currencyMap.get(tx.amount.currency);
        if (!fromDef) {
          continue;
        }
        try {
          addMinor = convertMoney(tx.amount, baseDef, fromDef, snapshot.rateTable).value.minorUnits;
          converted = true;
        } catch {
          continue;
        }
      }
      const prev = totals.get(tx.categoryId) ?? { minorUnits: 0, isEstimated: false };
      totals.set(tx.categoryId, {
        minorUnits: prev.minorUnits + addMinor,
        isEstimated: prev.isEstimated || converted,
      });
    }
    return totals;
  }, [monthTransactions, baseDef, currencyMap, snapshot.rateTable]);

  const expenseCategories = useMemo(
    () => snapshot.categories.filter((cat) => cat.kind === 'expense'),
    [snapshot.categories],
  );

  const incomeCategories = useMemo(
    () => snapshot.categories.filter((cat) => cat.kind === 'income'),
    [snapshot.categories],
  );

  const formatAmount = (minorUnits: number): string => {
    if (!baseDef) {
      return `${minorUnits} ${baseCurrency}`;
    }
    return formatMoney(createMoney(minorUnits, baseDef.code), baseDef, intlLocale);
  };

  const resolveCategoryLabel = (cat: CategoryDef): string =>
    cat.customName ?? (cat.nameKey !== undefined ? t(cat.nameKey as TranslationKey) : cat.id);

  const estimatedFxExplanation = `${t('est.badgeLabel')} · ${t('set.ratesHint')}`;

  const renderCategoryCard = (cat: CategoryDef) => {
    const total = categoryTotals.get(cat.id) ?? { minorUnits: 0, isEstimated: false };
    const formattedTotal = formatAmount(total.minorUnits);
    const label = resolveCategoryLabel(cat);
    const tileAction = () => (editingCategories ? onEditCategory(cat) : onSelectCategory(cat));
    const editBorderStyle = editingCategories ? '1.5px dashed var(--app-accent)' : undefined;

    if (total.isEstimated && !editingCategories) {
      return (
        <div
          key={cat.id}
          className="relative flex flex-col items-start justify-between gap-3 p-4 text-left min-h-[104px]"
        >
          <button
            type="button"
            onClick={tileAction}
            aria-label={`${label}, ~${formattedTotal}`}
            className="bubble-tile app-focus absolute inset-0 w-full h-full"
            style={{ backgroundColor: `var(--cat-${cat.colorKey}-bg)` }}
          />
          <div className="relative z-10 pointer-events-none">
            <CategoryIcon colorKey={cat.colorKey} iconKey={cat.iconKey} size="md" />
          </div>
          <div className="relative z-10 w-full min-w-0 pointer-events-none">
            <p
              className="text-sm font-semibold truncate"
              style={{ color: 'var(--app-text)' }}
            >
              {label}
            </p>
            <p
              className="text-xs font-medium tab-nums mt-0.5 max-w-full pointer-events-auto inline-flex"
              style={{ color: 'var(--app-sec)' }}
            >
              <EstimatedValue
                text={formattedTotal}
                explanation={estimatedFxExplanation}
              />
            </p>
          </div>
        </div>
      );
    }

    return (
      <button
        key={cat.id}
        type="button"
        onClick={tileAction}
        aria-label={editingCategories ? `${t('home.editCategories')} ${label}` : undefined}
        className="bubble-tile app-focus relative flex flex-col items-start justify-between gap-3 p-4 text-left min-h-[104px]"
        style={{
          backgroundColor: `var(--cat-${cat.colorKey}-bg)`,
          ...(editBorderStyle !== undefined ? { border: editBorderStyle } : {}),
        }}
      >
        <div className="flex w-full items-start justify-between gap-2">
          <CategoryIcon colorKey={cat.colorKey} iconKey={cat.iconKey} size="md" />
          {editingCategories && (
            <span
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
              style={{ backgroundColor: 'var(--app-card)', color: 'var(--app-text)' }}
              aria-hidden="true"
            >
              <Pencil size={13} strokeWidth={2} />
            </span>
          )}
        </div>
        <div className="w-full min-w-0">
          <p
            className="text-sm font-semibold truncate"
            style={{ color: 'var(--app-text)' }}
          >
            {label}
          </p>
          <p
            className="text-xs font-medium tab-nums mt-0.5 truncate"
            style={{ color: 'var(--app-sec)' }}
          >
            {total.isEstimated ? `~${formattedTotal}` : formattedTotal}
          </p>
        </div>
      </button>
    );
  };

  const renderAddTile = (kind: 'expense' | 'income') => (
    <button
      key={`add-${kind}`}
      type="button"
      onClick={() => onOpenAddCategory(kind)}
      aria-label={`${t('home.addCategoryTile')} ${kind === 'expense' ? t('catModal.kindExpense') : t('catModal.kindIncome')}`}
      className="app-focus ease-craft flex min-h-[104px] flex-col items-center justify-center gap-2 rounded-2xl border p-4 text-center hover:opacity-90"
      style={{
        backgroundColor: 'var(--app-elevated)',
        borderStyle: 'dashed',
        borderWidth: '1.5px',
        borderColor: 'var(--app-border)',
        color: 'var(--app-sec)',
      }}
    >
      <span
        className="inline-flex h-10 w-10 items-center justify-center rounded-full"
        style={{ backgroundColor: 'var(--app-card)', color: 'var(--app-text)' }}
        aria-hidden="true"
      >
        <Plus size={18} strokeWidth={2} />
      </span>
      <span className="text-xs font-semibold" style={{ color: 'var(--app-text)' }}>
        {t('home.addCategoryTile')}
      </span>
    </button>
  );

  return (
    <div className="space-y-6 pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex w-full items-center justify-between gap-1 rounded-full p-1 sm:w-auto sm:justify-start"
          style={{ backgroundColor: 'var(--app-elevated)' }}
        >
          <button
            type="button"
            onClick={() => onChangeMonth(shiftYearMonth(yearMonth, -1))}
            aria-label={t('app.monthPrev')}
            className="app-focus ease-craft inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full"
            style={{ color: 'var(--app-text)' }}
          >
            <ChevronLeft size={18} strokeWidth={1.75} />
          </button>
          <span
            className="px-3 text-sm font-semibold tab-nums min-w-[9rem] text-center"
            style={{ color: 'var(--app-text)' }}
          >
            {formatMonthLabel(yearMonth, intlLocale)}
          </span>
          <button
            type="button"
            onClick={() => onChangeMonth(shiftYearMonth(yearMonth, 1))}
            aria-label={t('app.monthNext')}
            className="app-focus ease-craft inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full"
            style={{ color: 'var(--app-text)' }}
          >
            <ChevronRight size={18} strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {snapshot.preferences.isSampleData && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-2.5"
          style={{ backgroundColor: 'var(--app-elevated)' }}
        >
          <div className="flex items-center gap-2 min-w-0 text-sm" style={{ color: 'var(--app-sec)' }}>
            <Info size={16} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
            <span>{t('app.sampleBanner')}</span>
          </div>
          <button
            type="button"
            onClick={onOpenClearSample}
            className="app-focus ease-craft min-h-[44px] px-3.5 rounded-full text-xs font-semibold shrink-0 border"
            style={{
              backgroundColor: 'var(--app-card)',
              borderColor: 'var(--app-border)',
              color: 'var(--app-text)',
            }}
          >
            {t('app.sampleClearBtn')}
          </button>
        </div>
      )}

      <section
        className="rounded-3xl p-6"
        style={{
          backgroundColor: 'var(--app-hero-bg)',
          color: 'var(--app-hero-fg)',
          boxShadow: 'var(--app-card-shadow)',
        }}
      >
        <p className="text-xs font-medium opacity-85 mb-1">
          {t('home.safeToSpend')}
        </p>
        <div className="text-3xl sm:text-4xl font-semibold tracking-tight leading-tight">
          <EstimatedValue
            text={formatAmount(safeToSpend.value.minorUnits)}
            explanation={t('home.safeToSpendHint')}
          />
        </div>

        <div
          className="mt-5 pt-4 grid grid-cols-2 gap-4"
          style={{ borderTop: '1px solid rgba(255, 255, 255, 0.14)' }}
        >
          <div>
            <div className="flex items-center gap-1.5 text-xs opacity-85">
              <ArrowDownLeft size={14} strokeWidth={2} aria-hidden="true" />
              <span>{t('home.income')}</span>
            </div>
            <p className="mt-1 text-lg sm:text-xl font-semibold tab-nums">
              {monthlyFlow.incomeEstimated ? (
                <EstimatedValue
                  text={`+${formatAmount(monthlyFlow.incomeMinor)}`}
                  explanation={estimatedFxExplanation}
                />
              ) : (
                `+${formatAmount(monthlyFlow.incomeMinor)}`
              )}
            </p>
          </div>
          <div>
            <div className="flex items-center gap-1.5 text-xs opacity-85">
              <ArrowUpRight size={14} strokeWidth={2} aria-hidden="true" />
              <span>{t('home.expense')}</span>
            </div>
            <p className="mt-1 text-lg sm:text-xl font-semibold tab-nums">
              {monthlyFlow.expenseEstimated ? (
                <EstimatedValue
                  text={`−${formatAmount(monthlyFlow.expenseMinor)}`}
                  explanation={estimatedFxExplanation}
                />
              ) : (
                `−${formatAmount(monthlyFlow.expenseMinor)}`
              )}
            </p>
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="text-base font-semibold" style={{ color: 'var(--app-text)' }}>
              {t('home.expensesTitle')}
            </h2>
            <span className="text-xs" style={{ color: 'var(--app-muted)' }}>
              {editingCategories ? t('catModal.editTileHint') : t('home.tapToAdd')}
            </span>
          </div>
          <button
            type="button"
            aria-pressed={editingCategories}
            onClick={() => setEditingCategories((prev) => !prev)}
            className="app-focus ease-craft inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold"
            style={{
              backgroundColor: editingCategories ? 'var(--app-hero-bg)' : 'var(--app-card)',
              borderColor: editingCategories ? 'var(--app-hero-bg)' : 'var(--app-border)',
              color: editingCategories ? 'var(--app-hero-fg)' : 'var(--app-text)',
            }}
          >
            {!editingCategories && <Pencil size={13} strokeWidth={2} aria-hidden="true" />}
            <span>{editingCategories ? t('home.doneEditing') : t('home.editCategories')}</span>
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {expenseCategories.map(renderCategoryCard)}
          {renderAddTile('expense')}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold" style={{ color: 'var(--app-text)' }}>
          {t('home.incomesTitle')}
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {incomeCategories.map(renderCategoryCard)}
          {renderAddTile('income')}
        </div>
      </section>

      {monthTransactions.length === 0 && (
        <section className="bubble-card p-6 text-center space-y-2">
          <h3 className="text-base font-semibold" style={{ color: 'var(--app-text)' }}>
            {t('home.emptyTitle')}
          </h3>
          <p className="text-sm max-w-md mx-auto" style={{ color: 'var(--app-sec)' }}>
            {t('home.emptyBody')}
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onOpenQuickEntry}
              className="btn-accent app-focus inline-flex items-center gap-2 min-h-[44px] px-5 rounded-full text-sm font-semibold"
            >
              <Plus size={16} strokeWidth={2} aria-hidden="true" />
              <span>{t('nav.quickEntry')}</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

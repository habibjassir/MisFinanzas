import { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Trash2,
} from 'lucide-react';
import {
  convertMoney,
  createMoney,
  formatMoney,
  fromMinorUnits,
  generateDueOccurrences,
  type Account,
  type CurrencyDef,
  type DueOccurrence,
} from '../../domain/index.js';
import { getTranslator, type TranslationKey } from '../../i18n/index.js';
import type { CategoryDef, FinanceSnapshot } from '../../storage/types.js';
import { CategoryIcon } from '../components/CategoryIcon.js';
import { EstimatedValue } from '../components/EstimatedValue.js';

export interface CalendarViewProps {
  snapshot: FinanceSnapshot;
  yearMonth: string;
  onChangeMonth: (ym: string) => void;
  onDeleteTransaction: (id: string) => Promise<void>;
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

function getMonthInfo(ym: string): { year: number; month: number; days: number; leadingBlanks: number } {
  const parts = ym.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const jsDay = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const leadingBlanks = (jsDay + 6) % 7;
  return { year, month, days, leadingBlanks };
}

interface DaySummary {
  incomeMinor: number;
  expenseMinor: number;
  incomeEstimated: boolean;
  expenseEstimated: boolean;
}

export function CalendarView({
  snapshot,
  yearMonth,
  onChangeMonth,
  onDeleteTransaction,
}: CalendarViewProps) {
  const locale = snapshot.preferences.locale;
  const t = useMemo(() => getTranslator(locale), [locale]);
  const intlLocale = locale === 'es' ? 'es-CO' : 'en-US';
  const baseCurrency = snapshot.preferences.baseCurrency;

  const [selectedDay, setSelectedDay] = useState(1);
  const [filterByDay, setFilterByDay] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const monthInfo = useMemo(() => getMonthInfo(yearMonth), [yearMonth]);

  useEffect(() => {
    setSelectedDay((prev) => Math.min(prev, monthInfo.days));
    setConfirmDeleteId(null);
    setDeleteError(null);
  }, [yearMonth, monthInfo.days]);

  const currencyMap = useMemo(() => {
    const map = new Map<string, CurrencyDef>();
    for (const cur of snapshot.currencies) {
      map.set(cur.code, cur);
    }
    return map;
  }, [snapshot.currencies]);

  const accountMap = useMemo(() => {
    const map = new Map<string, Account>();
    for (const acc of snapshot.accounts) {
      map.set(acc.id, acc);
    }
    return map;
  }, [snapshot.accounts]);

  const categoryMap = useMemo(() => {
    const map = new Map<string, CategoryDef>();
    for (const cat of snapshot.categories) {
      map.set(cat.id, cat);
    }
    return map;
  }, [snapshot.categories]);

  const baseDef = currencyMap.get(baseCurrency) ?? snapshot.currencies[0];

  const compactFormatter = useMemo(
    () =>
      new Intl.NumberFormat(intlLocale, {
        notation: 'compact',
        maximumFractionDigits: 1,
      }),
    [intlLocale],
  );

  const monthTransactions = useMemo(
    () =>
      snapshot.transactions
        .filter((tx) => tx.date.startsWith(`${yearMonth}-`))
        .sort((a, b) => (a.date === b.date ? b.id.localeCompare(a.id) : b.date.localeCompare(a.date))),
    [snapshot.transactions, yearMonth],
  );

  const dailyTotals = useMemo(() => {
    const map = new Map<string, DaySummary>();
    if (!baseDef) {
      return map;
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
      const entry = map.get(tx.date) ?? {
        incomeMinor: 0,
        expenseMinor: 0,
        incomeEstimated: false,
        expenseEstimated: false,
      };
      if (tx.kind === 'income') {
        entry.incomeMinor += minor;
        if (converted) {
          entry.incomeEstimated = true;
        }
      } else {
        entry.expenseMinor += minor;
        if (converted) {
          entry.expenseEstimated = true;
        }
      }
      map.set(tx.date, entry);
    }
    return map;
  }, [monthTransactions, baseDef, currencyMap, snapshot.rateTable]);

  const selectedDate = `${yearMonth}-${String(selectedDay).padStart(2, '0')}`;

  const visibleTransactions = useMemo(
    () => (filterByDay ? monthTransactions.filter((tx) => tx.date === selectedDate) : monthTransactions),
    [filterByDay, monthTransactions, selectedDate],
  );

  const periodTotals = useMemo<DaySummary>(() => {
    if (filterByDay) {
      return (
        dailyTotals.get(selectedDate) ?? {
          incomeMinor: 0,
          expenseMinor: 0,
          incomeEstimated: false,
          expenseEstimated: false,
        }
      );
    }
    let incomeMinor = 0;
    let expenseMinor = 0;
    let incomeEstimated = false;
    let expenseEstimated = false;
    for (const entry of dailyTotals.values()) {
      incomeMinor += entry.incomeMinor;
      expenseMinor += entry.expenseMinor;
      incomeEstimated = incomeEstimated || entry.incomeEstimated;
      expenseEstimated = expenseEstimated || entry.expenseEstimated;
    }
    return { incomeMinor, expenseMinor, incomeEstimated, expenseEstimated };
  }, [filterByDay, dailyTotals, selectedDate]);

  const upcomingDue = useMemo(() => {
    const start = `${yearMonth}-01`;
    const end = `${yearMonth}-${String(monthInfo.days).padStart(2, '0')}`;
    const list: DueOccurrence[] = [];
    for (const rule of snapshot.recurrences) {
      try {
        const items = generateDueOccurrences(rule, start, end);
        for (const item of items) {
          list.push(item);
        }
      } catch {
        continue;
      }
    }
    list.sort((a, b) => a.date.localeCompare(b.date));
    return list;
  }, [snapshot.recurrences, yearMonth, monthInfo.days]);

  const resolveCategoryLabel = (cat: CategoryDef | undefined): string | null => {
    if (!cat) {
      return null;
    }
    return cat.customName ?? (cat.nameKey !== undefined ? t(cat.nameKey as TranslationKey) : cat.id);
  };

  const formatCompactBase = (minorUnits: number): string => {
    if (!baseDef) {
      return String(minorUnits);
    }
    const major = fromMinorUnits(createMoney(Math.abs(minorUnits), baseDef.code), baseDef);
    return compactFormatter.format(major);
  };

  const formatBaseAmount = (minorUnits: number): string => {
    if (!baseDef) {
      return `${minorUnits} ${baseCurrency}`;
    }
    return formatMoney(createMoney(minorUnits, baseDef.code), baseDef, intlLocale);
  };

  const estimatedFxExplanation = `${t('est.badgeLabel')} · ${t('set.ratesHint')}`;

  const formatSignedTx = (minorUnits: number, currency: string, kind: string): { text: string; color: string } => {
    const def = currencyMap.get(currency) ?? baseDef;
    const absMinor = Math.abs(minorUnits);
    const formatted = def
      ? formatMoney(createMoney(absMinor, def.code), def, intlLocale)
      : `${absMinor} ${currency}`;

    if (kind === 'income') {
      return { text: `+${formatted}`, color: 'var(--app-pos)' };
    }
    if (kind === 'expense') {
      return { text: `−${formatted}`, color: 'var(--app-neg)' };
    }
    if (kind === 'adjustment') {
      if (minorUnits > 0) {
        return { text: `+${formatted}`, color: 'var(--app-pos)' };
      }
      if (minorUnits < 0) {
        return { text: `−${formatted}`, color: 'var(--app-neg)' };
      }
      return { text: formatted, color: 'var(--app-sec)' };
    }
    return { text: formatted, color: 'var(--app-sec)' };
  };

  const handleConfirmDelete = async (id: string) => {
    if (deletingId !== null) {
      return;
    }
    setDeletingId(id);
    setDeleteError(null);
    try {
      await onDeleteTransaction(id);
      setConfirmDeleteId(null);
    } catch {
      setDeleteError(`${t('app.delete')} — ${t('calc.errorInvalid')}`);
    } finally {
      setDeletingId(null);
    }
  };

  const weekdays = [
    t('cal.weekdayMon'),
    t('cal.weekdayTue'),
    t('cal.weekdayWed'),
    t('cal.weekdayThu'),
    t('cal.weekdayFri'),
    t('cal.weekdaySat'),
    t('cal.weekdaySun'),
  ];

  const dayCells: number[] = [];
  for (let d = 1; d <= monthInfo.days; d += 1) {
    dayCells.push(d);
  }

  return (
    <div className="space-y-6 pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex items-center gap-1 rounded-full p-1"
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

        <button
          type="button"
          aria-pressed={filterByDay}
          onClick={() => setFilterByDay((prev) => !prev)}
          className="app-focus ease-craft min-h-[44px] px-4 rounded-full text-sm font-medium border"
          style={{
            backgroundColor: filterByDay ? 'var(--app-hero-bg)' : 'var(--app-card)',
            color: filterByDay ? 'var(--app-hero-fg)' : 'var(--app-text)',
            borderColor: filterByDay ? 'transparent' : 'var(--app-border)',
          }}
        >
          {filterByDay ? t('cal.showAll') : t('cal.filterDay')}
        </button>
      </div>

      <section className="bubble-card p-2.5 sm:p-5 overflow-hidden">
        <div className="grid grid-cols-7 gap-0.5 sm:gap-1 mb-2">
          {weekdays.map((dayName) => (
            <div
              key={dayName}
              className="text-center text-xs font-medium py-1"
              style={{ color: 'var(--app-muted)' }}
            >
              {dayName}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-0.5 sm:gap-1">
          {Array.from({ length: monthInfo.leadingBlanks }).map((_, idx) => (
            <div key={`blank-${idx}`} aria-hidden="true" className="min-h-[52px]" />
          ))}

          {dayCells.map((day) => {
            const iso = `${yearMonth}-${String(day).padStart(2, '0')}`;
            const summary = dailyTotals.get(iso);
            const active = day === selectedDay;
            const hasEstimated = Boolean(
              summary && (summary.incomeEstimated || summary.expenseEstimated),
            );

            return (
              <button
                key={iso}
                type="button"
                aria-pressed={active}
                aria-label={hasEstimated ? `${iso} (${t('est.badgeLabel')})` : iso}
                onClick={() => setSelectedDay(day)}
                className="app-focus ease-craft flex min-w-0 flex-col items-center justify-start gap-0.5 min-h-[54px] px-0.5 py-1 rounded-2xl"
                style={{
                  backgroundColor: active ? 'var(--app-elevated)' : 'transparent',
                }}
              >
                <span
                  className="inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-semibold tab-nums"
                  style={{
                    backgroundColor: active ? 'var(--app-accent)' : 'transparent',
                    color: active ? 'var(--app-accent-fg)' : 'var(--app-text)',
                  }}
                >
                  {day}
                </span>
                {summary && summary.incomeMinor > 0 && (
                  <span
                    className="text-[10px] font-medium tab-nums leading-tight truncate max-w-full"
                    style={{ color: 'var(--app-pos)' }}
                  >
                    {summary.incomeEstimated ? '~' : ''}+{formatCompactBase(summary.incomeMinor)}
                  </span>
                )}
                {summary && summary.expenseMinor > 0 && (
                  <span
                    className="text-[10px] font-medium tab-nums leading-tight truncate max-w-full"
                    style={{ color: 'var(--app-neg)' }}
                  >
                    {summary.expenseEstimated ? '~' : ''}−{formatCompactBase(summary.expenseMinor)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      <section className="bubble-card p-5 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold" style={{ color: 'var(--app-text)' }}>
            {filterByDay ? t('cal.dayTitle', { date: selectedDate }) : t('cal.recentTitle')}
          </h2>
          <span className="text-xs font-medium tab-nums" style={{ color: 'var(--app-muted)' }}>
            {t('cal.recordsCount', { count: visibleTransactions.length })}
          </span>
        </div>

        {(periodTotals.incomeMinor > 0 || periodTotals.expenseMinor > 0) && (
          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold tab-nums">
            <span style={{ color: 'var(--app-pos)' }}>
              {t('home.income')}:{' '}
              {periodTotals.incomeEstimated ? (
                <EstimatedValue
                  text={`+${formatBaseAmount(periodTotals.incomeMinor)}`}
                  explanation={estimatedFxExplanation}
                />
              ) : (
                `+${formatBaseAmount(periodTotals.incomeMinor)}`
              )}
            </span>
            <span style={{ color: 'var(--app-neg)' }}>
              {t('home.expense')}:{' '}
              {periodTotals.expenseEstimated ? (
                <EstimatedValue
                  text={`−${formatBaseAmount(periodTotals.expenseMinor)}`}
                  explanation={estimatedFxExplanation}
                />
              ) : (
                `−${formatBaseAmount(periodTotals.expenseMinor)}`
              )}
            </span>
          </div>
        )}

        {deleteError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-2.5 text-xs font-medium border"
            style={{
              backgroundColor: 'var(--app-elevated)',
              borderColor: 'var(--app-neg)',
              color: 'var(--app-neg)',
            }}
          >
            <span>{deleteError}</span>
            <button
              type="button"
              onClick={() => setDeleteError(null)}
              className="app-focus ease-craft min-h-[44px] px-3 rounded-xl border font-semibold shrink-0"
              style={{
                backgroundColor: 'var(--app-card)',
                borderColor: 'var(--app-border)',
                color: 'var(--app-text)',
              }}
            >
              {t('app.close')}
            </button>
          </div>
        )}

        {visibleTransactions.length === 0 ? (
          <p className="text-sm py-4 text-center" style={{ color: 'var(--app-sec)' }}>
            {t('cal.emptyDay')}
          </p>
        ) : (
          <ul className="divide-y" style={{ borderColor: 'var(--app-border)' }}>
            {visibleTransactions.map((tx) => {
              const cat = tx.categoryId !== undefined ? categoryMap.get(tx.categoryId) : undefined;
              const catLabel = resolveCategoryLabel(cat);
              const account = accountMap.get(tx.accountId);
              const destAccount =
                tx.destinationAccountId !== undefined
                  ? accountMap.get(tx.destinationAccountId)
                  : undefined;

              const typeOrCategory =
                tx.kind === 'transfer'
                  ? t('cal.transferTag')
                  : tx.kind === 'adjustment'
                    ? t('cal.adjustmentTag')
                    : (catLabel ?? '');

              const accountLabel =
                tx.kind === 'transfer' && destAccount
                  ? `${account?.name ?? tx.accountId} → ${destAccount.name}`
                  : (account?.name ?? tx.accountId);

              const signed = formatSignedTx(tx.amount.minorUnits, tx.amount.currency, tx.kind);
              const isConfirming = confirmDeleteId === tx.id;

              return (
                <li
                  key={tx.id}
                  className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3"
                  style={{ borderColor: 'var(--app-border)' }}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <CategoryIcon colorKey={cat?.colorKey ?? 'other'} iconKey={cat?.iconKey} size="sm" />
                    <div className="min-w-0">
                      <p
                        className="text-sm font-semibold truncate"
                        style={{ color: 'var(--app-text)' }}
                      >
                        {tx.description || typeOrCategory}
                      </p>
                      <p
                        className="text-xs truncate tab-nums"
                        style={{ color: 'var(--app-sec)' }}
                      >
                        {[typeOrCategory, accountLabel, tx.date].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className="text-sm font-semibold tab-nums text-right"
                      style={{ color: signed.color }}
                    >
                      {signed.text}
                    </span>
                    {isConfirming ? (
                      <div className="flex items-center gap-1.5" role="group" aria-label={t('cal.deleteConfirm')}>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="app-focus ease-craft min-h-[44px] px-3 rounded-xl text-xs font-medium border"
                          style={{
                            backgroundColor: 'var(--app-elevated)',
                            borderColor: 'var(--app-border)',
                            color: 'var(--app-text)',
                          }}
                        >
                          {t('app.cancel')}
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === tx.id}
                          onClick={() => void handleConfirmDelete(tx.id)}
                          className="app-focus ease-craft min-h-[44px] px-3 rounded-xl text-xs font-semibold"
                          style={{
                            backgroundColor: 'var(--app-neg)',
                            color: 'var(--app-card)',
                          }}
                        >
                          {t('app.delete')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError(null);
                          setConfirmDeleteId(tx.id);
                        }}
                        aria-label={t('app.delete')}
                        title={t('cal.deleteConfirm')}
                        className="app-focus ease-craft inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full"
                        style={{ color: 'var(--app-muted)' }}
                      >
                        <Trash2 size={16} strokeWidth={1.75} />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="bubble-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <CalendarClock size={18} strokeWidth={1.75} style={{ color: 'var(--app-sec)' }} aria-hidden="true" />
          <h2 className="text-base font-semibold" style={{ color: 'var(--app-text)' }}>
            {t('cal.upcomingTitle')}
          </h2>
        </div>

        {upcomingDue.length === 0 ? (
          <p className="text-sm py-2" style={{ color: 'var(--app-sec)' }}>
            {t('cal.upcomingEmpty')}
          </p>
        ) : (
          <ul className="divide-y" style={{ borderColor: 'var(--app-border)' }}>
            {upcomingDue.map((occ) => {
              const cat = occ.categoryId !== undefined ? categoryMap.get(occ.categoryId) : undefined;
              const account = accountMap.get(occ.accountId);
              const def = currencyMap.get(occ.amount.currency) ?? baseDef;
              const formatted = def
                ? formatMoney(occ.amount, def, intlLocale)
                : `${occ.amount.minorUnits} ${occ.amount.currency}`;

              return (
                <li
                  key={`${occ.ruleId}-${occ.date}`}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  style={{ borderColor: 'var(--app-border)' }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CategoryIcon colorKey={cat?.colorKey ?? 'subs'} iconKey={cat?.iconKey} size="sm" />
                    <div className="min-w-0">
                      <p
                        className="text-sm font-semibold truncate"
                        style={{ color: 'var(--app-text)' }}
                      >
                        {occ.description}
                      </p>
                      <p className="text-xs truncate tab-nums" style={{ color: 'var(--app-sec)' }}>
                        {t('cal.dueTag', { date: occ.date })}
                        {account ? ` · ${account.name}` : ''}
                      </p>
                    </div>
                  </div>
                  <span
                    className="text-sm font-semibold tab-nums shrink-0"
                    style={{ color: occ.kind === 'income' ? 'var(--app-pos)' : 'var(--app-neg)' }}
                  >
                    <EstimatedValue
                      text={`${occ.kind === 'income' ? '+' : '−'}${formatted}`}
                      explanation={`${t('est.badgeLabel')} · ${t('cal.dueTag', { date: occ.date })}`}
                    />
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

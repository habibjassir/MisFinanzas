import { PieChart, TrendingUp, ShieldCheck } from 'lucide-react';
import {
  DEFAULT_CURRENCIES,
  computeAccountBalances,
  computeFinancialMetrics,
  computeNetWorthHistory,
  convertMoney,
  createMoney,
  formatMoney,
} from '../../domain/index.js';
import type { CurrencyDef, Transaction } from '../../domain/index.js';
import { getTranslator, translations } from '../../i18n/index.js';
import type { Locale, TranslationKey } from '../../i18n/index.js';
import type { CategoryColorKey, CategoryDef, FinanceSnapshot } from '../../storage/types.js';
import { EstimatedValue } from '../components/EstimatedValue.js';

export interface ChartsViewProps {
  snapshot: FinanceSnapshot;
  yearMonth: string;
}

interface MonthSeriesPoint {
  readonly yearMonth: string;
  readonly label: string;
  readonly incomeMinor: number;
  readonly expenseMinor: number;
}

interface CategoryBreakdownItem {
  readonly id: string;
  readonly label: string;
  readonly colorKey: CategoryColorKey;
  readonly amountMinor: number;
  readonly sharePct: number;
}

const LIQUID_KINDS = new Set(['cash', 'bank', 'high_yield']);

function parseYearMonth(yearMonth: string): { year: number; month: number } {
  const parts = yearMonth.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return { year: 2026, month: 1 };
  }
  return { year, month };
}

function getRecentYearMonths(endYearMonth: string, count: number): string[] {
  const { year, month } = parseYearMonth(endYearMonth);
  const result: string[] = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const total = year * 12 + (month - 1) - offset;
    const y = Math.floor(total / 12);
    const m = (((total % 12) + 12) % 12) + 1;
    result.push(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`);
  }
  return result;
}

function formatMonthShort(yearMonth: string, intlLocale: string): string {
  const { year, month } = parseYearMonth(yearMonth);
  const date = new Date(Date.UTC(year, month - 1, 15));
  return new Intl.DateTimeFormat(intlLocale, {
    month: 'short',
    timeZone: 'UTC',
  })
    .format(date)
    .replace('.', '');
}

function isTranslationKey(locale: Locale, key: string): key is TranslationKey {
  return Object.prototype.hasOwnProperty.call(translations[locale], key);
}

function resolveCategoryLabel(
  category: CategoryDef | undefined,
  locale: Locale,
  t: ReturnType<typeof getTranslator>,
): string {
  if (category?.nameKey !== undefined && isTranslationKey(locale, category.nameKey)) {
    return t(category.nameKey);
  }
  if (category?.customName !== undefined && category.customName.trim().length > 0) {
    return category.customName;
  }
  return t('cat.other');
}

function safeConvertToBase(
  minorUnits: number,
  currencyCode: string,
  baseDef: CurrencyDef,
  currencyByCode: Map<string, CurrencyDef>,
  rateTable: FinanceSnapshot['rateTable'],
): { minorUnits: number; estimated: boolean } | null {
  if (currencyCode === baseDef.code) {
    return { minorUnits, estimated: false };
  }
  const sourceDef = currencyByCode.get(currencyCode);
  const sourceRate = rateTable.ratesToBase[currencyCode];
  const baseRate = rateTable.ratesToBase[baseDef.code];
  if (
    sourceDef === undefined ||
    typeof sourceRate !== 'number' ||
    sourceRate <= 0 ||
    typeof baseRate !== 'number' ||
    baseRate <= 0
  ) {
    return null;
  }
  const converted = convertMoney(createMoney(minorUnits, currencyCode), baseDef, sourceDef, rateTable);
  return { minorUnits: converted.value.minorUnits, estimated: converted.basis === 'estimated' };
}

function computeMonthlySeries(
  transactions: readonly Transaction[],
  months: readonly string[],
  baseDef: CurrencyDef,
  currencyByCode: Map<string, CurrencyDef>,
  rateTable: FinanceSnapshot['rateTable'],
  intlLocale: string,
): { points: MonthSeriesPoint[]; hasConverted: boolean } {
  const monthSet = new Set(months);
  const totalsByMonth = new Map<string, { incomeMinor: number; expenseMinor: number }>();
  for (const ym of months) {
    totalsByMonth.set(ym, { incomeMinor: 0, expenseMinor: 0 });
  }
  let hasConverted = false;

  for (const tx of transactions) {
    if (tx.kind !== 'income' && tx.kind !== 'expense') {
      continue;
    }
    const ym = tx.date.slice(0, 7);
    const bucket = totalsByMonth.get(ym);
    if (bucket === undefined || !monthSet.has(ym)) {
      continue;
    }
    const converted = safeConvertToBase(
      tx.amount.minorUnits,
      tx.amount.currency,
      baseDef,
      currencyByCode,
      rateTable,
    );
    if (converted === null) {
      continue;
    }
    if (converted.estimated) {
      hasConverted = true;
    }
    if (tx.kind === 'income') {
      bucket.incomeMinor += converted.minorUnits;
    } else {
      bucket.expenseMinor += converted.minorUnits;
    }
  }

  const points = months.map((ym) => {
    const bucket = totalsByMonth.get(ym) ?? { incomeMinor: 0, expenseMinor: 0 };
    return {
      yearMonth: ym,
      label: formatMonthShort(ym, intlLocale),
      incomeMinor: bucket.incomeMinor,
      expenseMinor: bucket.expenseMinor,
    };
  });

  return { points, hasConverted };
}

function computeCategoryBreakdown(
  transactions: readonly Transaction[],
  categories: readonly CategoryDef[],
  yearMonth: string,
  baseDef: CurrencyDef,
  currencyByCode: Map<string, CurrencyDef>,
  rateTable: FinanceSnapshot['rateTable'],
  locale: Locale,
  t: ReturnType<typeof getTranslator>,
): { items: CategoryBreakdownItem[]; totalMinor: number; hasConverted: boolean } {
  const categoryById = new Map(categories.map((cat) => [cat.id, cat]));
  const totals = new Map<string, number>();
  let totalMinor = 0;
  let hasConverted = false;

  for (const tx of transactions) {
    if (tx.kind !== 'expense' || !tx.date.startsWith(`${yearMonth}-`)) {
      continue;
    }
    const converted = safeConvertToBase(
      tx.amount.minorUnits,
      tx.amount.currency,
      baseDef,
      currencyByCode,
      rateTable,
    );
    if (converted === null || converted.minorUnits <= 0) {
      continue;
    }
    if (converted.estimated) {
      hasConverted = true;
    }
    const key = tx.categoryId ?? 'other';
    totals.set(key, (totals.get(key) ?? 0) + converted.minorUnits);
    totalMinor += converted.minorUnits;
  }

  const items: CategoryBreakdownItem[] = [];
  for (const [id, amountMinor] of totals.entries()) {
    const category = categoryById.get(id);
    items.push({
      id,
      label: resolveCategoryLabel(category, locale, t),
      colorKey: category?.colorKey ?? 'other',
      amountMinor,
      sharePct: totalMinor > 0 ? (amountMinor / totalMinor) * 100 : 0,
    });
  }

  items.sort((a, b) => b.amountMinor - a.amountMinor);
  return { items, totalMinor, hasConverted };
}

export function ChartsView({ snapshot, yearMonth }: ChartsViewProps) {
  const { locale, baseCurrency } = snapshot.preferences;
  const t = getTranslator(locale);
  const intlLocale = locale === 'es' ? 'es-CO' : 'en-US';

  const fallbackCurrency: CurrencyDef = snapshot.currencies[0] ??
    DEFAULT_CURRENCIES[0] ?? {
      code: 'COP',
      symbol: '$',
      name: 'Peso colombiano',
      decimals: 0,
      isCustom: false,
    };
  const currencyByCode = new Map(snapshot.currencies.map((c) => [c.code, c]));
  const baseDef = currencyByCode.get(baseCurrency) ?? fallbackCurrency;

  const recentMonths = getRecentYearMonths(yearMonth, 6);
  const { points: monthlySeries, hasConverted: hasConvertedSeries } = computeMonthlySeries(
    snapshot.transactions,
    recentMonths,
    baseDef,
    currencyByCode,
    snapshot.rateTable,
    intlLocale,
  );

  const netWorthHistory = (() => {
    if (snapshot.accounts.length === 0) return [];
    try {
      return computeNetWorthHistory(
        snapshot.accounts,
        snapshot.transactions,
        recentMonths,
        snapshot.currencies,
        snapshot.rateTable,
      );
    } catch {
      return [];
    }
  })();
  const netWorthHasEstimated = netWorthHistory.some(
    (point) => point.netWorth.netWorth.basis === 'estimated',
  );
  const firstNetWorthMinor = netWorthHistory[0]?.netWorth.netWorth.value.minorUnits ?? 0;
  const lastNetWorthMinor =
    netWorthHistory[netWorthHistory.length - 1]?.netWorth.netWorth.value.minorUnits ?? 0;
  const netWorthDeltaMinor = lastNetWorthMinor - firstNetWorthMinor;
  const nwMin = Math.min(...netWorthHistory.map((p) => p.netWorth.netWorth.value.minorUnits), 0);
  const nwMax = Math.max(...netWorthHistory.map((p) => p.netWorth.netWorth.value.minorUnits), 1);
  const nwRange = Math.max(1, nwMax - nwMin);

  const currentPoint = monthlySeries[monthlySeries.length - 1] ?? {
    yearMonth,
    label: formatMonthShort(yearMonth, intlLocale),
    incomeMinor: 0,
    expenseMinor: 0,
  };

  let liquidEmergencySavingsMinor = 0;
  try {
    const balances = computeAccountBalances(snapshot.accounts, snapshot.transactions);
    for (const account of snapshot.accounts) {
      if (!LIQUID_KINDS.has(account.kind)) {
        continue;
      }
      const balance = balances[account.id];
      if (balance === undefined || balance.minorUnits <= 0) {
        continue;
      }
      const converted = safeConvertToBase(
        balance.minorUnits,
        balance.currency,
        baseDef,
        currencyByCode,
        snapshot.rateTable,
      );
      if (converted !== null) {
        liquidEmergencySavingsMinor += converted.minorUnits;
      }
    }
  } catch {
    liquidEmergencySavingsMinor = 0;
  }

  let expenseMonthsCount = 0;
  let totalRecentExpenseMinor = 0;
  for (const point of monthlySeries) {
    if (point.expenseMinor > 0) {
      expenseMonthsCount += 1;
      totalRecentExpenseMinor += point.expenseMinor;
    }
  }
  const averageEssentialExpenseMinor =
    expenseMonthsCount > 0 ? Math.round(totalRecentExpenseMinor / expenseMonthsCount) : 0;

  const metrics = computeFinancialMetrics({
    monthlyIncomeMinor: currentPoint.incomeMinor,
    monthlyExpenseMinor: currentPoint.expenseMinor,
    liquidEmergencySavingsMinor,
    averageEssentialExpenseMinor,
    currency: baseDef.code,
  });

  const percentFormatter = new Intl.NumberFormat(intlLocale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  });
  const monthsFormatter = new Intl.NumberFormat(intlLocale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  const breakdown = computeCategoryBreakdown(
    snapshot.transactions,
    snapshot.categories,
    yearMonth,
    baseDef,
    currencyByCode,
    snapshot.rateTable,
    locale,
    t,
  );

  const maxSeriesValue = Math.max(
    1,
    ...monthlySeries.flatMap((point) => [point.incomeMinor, point.expenseMinor]),
  );

  const chartWidth = 600;
  const chartHeight = 224;
  const padTop = 18;
  const padBottom = 38;
  const padX = 24;
  const plotHeight = chartHeight - padTop - padBottom;
  const baselineY = padTop + plotHeight;
  const slotWidth = (chartWidth - padX * 2) / monthlySeries.length;
  const barWidth = Math.min(26, slotWidth * 0.3);
  const barGap = 6;

  const donutRadius = 72;
  const donutCircumference = 2 * Math.PI * donutRadius;
  let accumulatedLength = 0;
  const donutSegments = breakdown.items.map((item) => {
    const segLength =
      breakdown.totalMinor > 0 ? (item.amountMinor / breakdown.totalMinor) * donutCircumference : 0;
    const offset = -accumulatedLength;
    accumulatedLength += segLength;
    return { item, segLength, offset };
  });

  const totalBreakdownText = formatMoney(createMoney(breakdown.totalMinor, baseDef.code), baseDef, intlLocale);

  return (
    <div className="space-y-5">
      {/* Decision metric cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <article className="bubble-card p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="text-sm font-medium text-[var(--app-sec)]">{t('chart.savingsRate')}</p>
              {metrics.savingsRatePct !== null ? (
                <p
                  className="tab-nums text-3xl font-bold tracking-tight"
                  style={{
                    color: metrics.savingsRatePct.value >= 0 ? 'var(--app-pos)' : 'var(--app-neg)',
                  }}
                >
                  {metrics.savingsRatePct.value > 0 ? '+' : ''}
                  {percentFormatter.format(metrics.savingsRatePct.value)}%
                </p>
              ) : (
                <p className="tab-nums text-3xl font-bold tracking-tight text-[var(--app-muted)]">—</p>
              )}
            </div>
            <span
              className="bubble-icon-badge h-11 w-11 shrink-0"
              style={{ backgroundColor: 'var(--app-elevated)', color: 'var(--app-hero-ink)' }}
              aria-hidden="true"
            >
              <TrendingUp className="h-5 w-5" />
            </span>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[var(--app-muted)]">
            {metrics.savingsRatePct !== null ? t('chart.savingsRateHint') : t('chart.savingsRateEmpty')}
          </p>
        </article>

        <article className="bubble-card p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="text-sm font-medium text-[var(--app-sec)]">{t('chart.emergencyFund')}</p>
              {metrics.emergencyFundMonths !== null ? (
                <div className="tab-nums text-3xl font-bold tracking-tight text-[var(--app-text)]">
                  <EstimatedValue
                    text={t('bud.emergencyMonths', {
                      months: monthsFormatter.format(metrics.emergencyFundMonths.value),
                    })}
                    explanation={t('bud.emergencyHint')}
                  />
                </div>
              ) : (
                <p className="tab-nums text-3xl font-bold tracking-tight text-[var(--app-muted)]">—</p>
              )}
            </div>
            <span
              className="bubble-icon-badge h-11 w-11 shrink-0"
              style={{ backgroundColor: 'var(--app-elevated)', color: 'var(--app-pos)' }}
              aria-hidden="true"
            >
              <ShieldCheck className="h-5 w-5" />
            </span>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[var(--app-muted)]">
            {metrics.emergencyFundMonths !== null ? t('bud.emergencyHint') : t('bud.emergencyEmpty')}
          </p>
        </article>
      </section>

      {/* Net worth 6-month history area/line chart */}
      <section className="bubble-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-[var(--app-text)]">
              {t('chart.netWorthHistory')}
            </h3>
            {netWorthHistory.length > 0 && (
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-[var(--app-sec)]">
                <span>
                  {t('chart.netWorthCurrent')}:{' '}
                  <strong className="tab-nums text-[var(--app-text)]">
                    {netWorthHasEstimated ? (
                      <EstimatedValue
                        text={formatMoney(createMoney(lastNetWorthMinor, baseDef.code), baseDef, intlLocale)}
                        explanation={t('chart.netWorthFxNote')}
                      />
                    ) : (
                      formatMoney(createMoney(lastNetWorthMinor, baseDef.code), baseDef, intlLocale)
                    )}
                  </strong>
                </span>
                <span>
                  {t('chart.netWorthChange')}:{' '}
                  <strong
                    className="tab-nums"
                    style={{
                      color: netWorthDeltaMinor >= 0 ? 'var(--app-pos)' : 'var(--app-neg)',
                    }}
                  >
                    {netWorthDeltaMinor > 0 ? '+' : ''}
                    {formatMoney(createMoney(netWorthDeltaMinor, baseDef.code), baseDef, intlLocale)}
                  </strong>
                </span>
              </div>
            )}
          </div>
        </div>

        {netWorthHistory.length === 0 ? (
          <p className="mt-4 text-sm text-[var(--app-sec)]">{t('chart.netWorthEmpty')}</p>
        ) : (
          <div className="mt-4 w-full overflow-x-auto">
            {(() => {
              const w = 600;
              const h = 188;
              const pTop = 16;
              const pBottom = 34;
              const pX = 28;
              const plotH = h - pTop - pBottom;
              const stepX =
                netWorthHistory.length > 1
                  ? (w - pX * 2) / (netWorthHistory.length - 1)
                  : 0;
              const coords = netWorthHistory.map((point, idx) => {
                const value = point.netWorth.netWorth.value.minorUnits;
                const x = pX + idx * stepX;
                const y = pTop + plotH - ((value - nwMin) / nwRange) * plotH;
                return { x, y, point };
              });
              const linePath = coords
                .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
                .join(' ');
              const areaPath = `${linePath} L ${coords[coords.length - 1]!.x.toFixed(1)} ${(pTop + plotH).toFixed(1)} L ${coords[0]!.x.toFixed(1)} ${(pTop + plotH).toFixed(1)} Z`;
              const zeroY = pTop + plotH - ((0 - nwMin) / nwRange) * plotH;

              return (
                <svg
                  viewBox={`0 0 ${w} ${h}`}
                  role="img"
                  aria-label={`${t('chart.netWorthHistory')}: ${formatMoney(createMoney(lastNetWorthMinor, baseDef.code), baseDef, intlLocale)}`}
                  className="h-auto w-full min-w-[280px]"
                >
                  <line
                    x1={pX}
                    y1={zeroY}
                    x2={w - pX}
                    y2={zeroY}
                    stroke="var(--app-border)"
                    strokeDasharray="4 4"
                    strokeWidth="1"
                  />
                  <path d={areaPath} fill="var(--app-hero-bg)" fillOpacity="0.12" />
                  <path
                    d={linePath}
                    fill="none"
                    stroke="var(--app-hero-bg)"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {coords.map(({ x, y, point }) => (
                    <g key={point.yearMonth}>
                      <circle cx={x} cy={y} r="4.5" fill="var(--app-accent)" stroke="var(--app-card)" strokeWidth="2" />
                      <text
                        x={x}
                        y={h - 10}
                        textAnchor="middle"
                        fontSize="12"
                        fill="var(--app-sec)"
                      >
                        {formatMonthShort(point.yearMonth, intlLocale)}
                      </text>
                    </g>
                  ))}
                </svg>
              );
            })()}
          </div>
        )}
      </section>

      {/* 6-month Income vs Expense rounded bar chart */}
      <section className="bubble-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-[var(--app-text)]">{t('chart.trendTitle')}</h2>
              {hasConvertedSeries ? (
                <span className="text-xs font-medium text-[var(--app-muted)]">
                  <EstimatedValue text={t('est.badgeLabel')} explanation={t('set.ratesHint')} />
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-xs text-[var(--app-sec)]">{t('chart.trendSubtitle')}</p>
          </div>
          <div className="flex items-center gap-4 text-xs font-medium text-[var(--app-sec)]">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-3 w-3 rounded-[4px]"
                style={{ backgroundColor: 'var(--app-hero-bg)' }}
                aria-hidden="true"
              />
              {t('chart.incomeSeries')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-3 w-3 rounded-[4px]"
                style={{ backgroundColor: 'var(--app-accent)' }}
                aria-hidden="true"
              />
              {t('chart.expenseSeries')}
            </span>
          </div>
        </div>

        <div className="mt-4 w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            className="h-auto w-full min-w-[320px]"
            role="img"
            aria-label={`${t('chart.trendTitle')}: ${t('chart.trendSubtitle')}`}
          >
            {[0.25, 0.5, 0.75].map((ratio) => {
              const y = baselineY - plotHeight * ratio;
              return (
                <line
                  key={ratio}
                  x1={padX}
                  x2={chartWidth - padX}
                  y1={y}
                  y2={y}
                  stroke="var(--app-border)"
                  strokeDasharray="4 4"
                  strokeWidth="1"
                />
              );
            })}
            <line
              x1={padX}
              x2={chartWidth - padX}
              y1={baselineY}
              y2={baselineY}
              stroke="var(--app-border)"
              strokeWidth="1.5"
            />

            {monthlySeries.map((point, index) => {
              const centerX = padX + slotWidth * index + slotWidth / 2;
              const incomeRawHeight = (point.incomeMinor / maxSeriesValue) * plotHeight;
              const expenseRawHeight = (point.expenseMinor / maxSeriesValue) * plotHeight;
              const incomeH = point.incomeMinor > 0 ? Math.max(8, incomeRawHeight) : 0;
              const expenseH = point.expenseMinor > 0 ? Math.max(8, expenseRawHeight) : 0;
              const isCurrent = point.yearMonth === yearMonth;
              const incomeText = formatMoney(createMoney(point.incomeMinor, baseDef.code), baseDef, intlLocale);
              const expenseText = formatMoney(createMoney(point.expenseMinor, baseDef.code), baseDef, intlLocale);

              return (
                <g key={point.yearMonth}>
                  <title>{`${point.label} (${point.yearMonth}) — ${t('chart.incomeSeries')}: ${incomeText} | ${t('chart.expenseSeries')}: ${expenseText}`}</title>
                  {incomeH > 0 ? (
                    <rect
                      x={centerX - barWidth - barGap / 2}
                      y={baselineY - incomeH}
                      width={barWidth}
                      height={incomeH}
                      rx="8"
                      fill="var(--app-hero-bg)"
                    />
                  ) : null}
                  {expenseH > 0 ? (
                    <rect
                      x={centerX + barGap / 2}
                      y={baselineY - expenseH}
                      width={barWidth}
                      height={expenseH}
                      rx="8"
                      fill="var(--app-accent)"
                    />
                  ) : null}
                  <text
                    x={centerX}
                    y={baselineY + 24}
                    textAnchor="middle"
                    fill={isCurrent ? 'var(--app-text)' : 'var(--app-muted)'}
                    fontSize="12"
                    fontWeight={isCurrent ? '700' : '500'}
                    style={{ textTransform: 'capitalize' }}
                  >
                    {point.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="sr-only">
          <ul>
            {monthlySeries.map((point) => (
              <li key={point.yearMonth}>
                {point.yearMonth}: {t('chart.incomeSeries')}{' '}
                {formatMoney(createMoney(point.incomeMinor, baseDef.code), baseDef, intlLocale)},{' '}
                {t('chart.expenseSeries')}{' '}
                {formatMoney(createMoney(point.expenseMinor, baseDef.code), baseDef, intlLocale)}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Current-month expense donut chart & ranked list */}
      <section className="bubble-card p-5">
        <h2 className="text-base font-semibold text-[var(--app-text)]">{t('chart.donutTitle')}</h2>

        {breakdown.items.length === 0 ? (
          <div className="mt-5 flex flex-col items-center justify-center rounded-2xl border border-[var(--app-border)] bg-[var(--app-elevated)] px-6 py-10 text-center">
            <span
              className="bubble-icon-badge h-12 w-12"
              style={{ backgroundColor: 'var(--app-card)', color: 'var(--app-muted)' }}
              aria-hidden="true"
            >
              <PieChart className="h-6 w-6" />
            </span>
            <p className="mt-3 max-w-xs text-sm text-[var(--app-sec)]">{t('chart.donutEmpty')}</p>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 items-center gap-6 md:grid-cols-[220px_1fr]">
            <div className="relative mx-auto h-[200px] w-[200px] shrink-0">
              <svg
                viewBox="0 0 200 200"
                className="h-full w-full"
                role="img"
                aria-label={`${t('chart.donutTitle')}: ${totalBreakdownText}`}
              >
                <circle
                  cx="100"
                  cy="100"
                  r={donutRadius}
                  fill="none"
                  stroke="var(--app-elevated)"
                  strokeWidth="24"
                />
                <g transform="rotate(-90 100 100)">
                  {donutSegments.map(({ item, segLength, offset }) => (
                    <circle
                      key={item.id}
                      cx="100"
                      cy="100"
                      r={donutRadius}
                      fill="none"
                      stroke={`var(--cat-${item.colorKey}-badge)`}
                      strokeWidth="24"
                      strokeDasharray={`${Math.max(0, segLength)} ${donutCircumference}`}
                      strokeDashoffset={offset}
                    >
                      <title>{`${item.label}: ${formatMoney(createMoney(item.amountMinor, baseDef.code), baseDef, intlLocale)} (${percentFormatter.format(item.sharePct)}%)`}</title>
                    </circle>
                  ))}
                </g>
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
                <span className="text-[11px] font-medium text-[var(--app-muted)]">
                  {t('chart.expenseSeries')}
                </span>
                <span className="tab-nums mt-0.5 text-sm font-bold text-[var(--app-text)]">
                  {breakdown.hasConverted ? (
                    <EstimatedValue
                      text={totalBreakdownText}
                      explanation={t('set.ratesHint')}
                      className="pointer-events-auto"
                    />
                  ) : (
                    totalBreakdownText
                  )}
                </span>
              </div>
            </div>

            <div>
              <h3 className="mb-3 text-xs font-semibold text-[var(--app-muted)]">
                {t('chart.topCategories')}
              </h3>
              <ul className="space-y-3">
                {breakdown.items.map((item) => {
                  const amountText = formatMoney(createMoney(item.amountMinor, baseDef.code), baseDef, intlLocale);
                  const pctText = `${percentFormatter.format(item.sharePct)}%`;
                  return (
                    <li key={item.id} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="inline-flex min-w-0 items-center gap-2.5 font-medium text-[var(--app-text)]">
                          <span
                            className="h-3 w-3 shrink-0 rounded-full"
                            style={{ backgroundColor: `var(--cat-${item.colorKey}-badge)` }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span className="tab-nums shrink-0 text-right">
                          <span className="font-semibold text-[var(--app-text)]">{amountText}</span>
                          <span className="ml-2 text-xs text-[var(--app-muted)]">{pctText}</span>
                        </span>
                      </div>
                      <div
                        className="h-2 w-full overflow-hidden rounded-full"
                        style={{ backgroundColor: `var(--cat-${item.colorKey}-bg)` }}
                        aria-hidden="true"
                      >
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(2, Math.min(100, item.sharePct))}%`,
                            backgroundColor: `var(--cat-${item.colorKey}-badge)`,
                          }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

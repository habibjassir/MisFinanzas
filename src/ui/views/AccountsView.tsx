import { useMemo } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  CreditCard,
  Landmark,
  Pencil,
  Plus,
  Scale,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  computeAccountBalances,
  computeCreditCardStatement,
  computeInvestmentSummary,
  computeNetWorth,
  convertMoney,
  createMoney,
  formatMoney,
} from '../../domain/index.js';
import type {
  Account,
  AccountBalanceEntry,
  CurrencyCode,
  CurrencyDef,
  Money,
} from '../../domain/index.js';
import { getTranslator } from '../../i18n/index.js';
import type { FinanceSnapshot } from '../../storage/types.js';
import { AccountLogo } from '../components/AccountLogo.js';
import { EstimatedValue } from '../components/EstimatedValue.js';

export interface AccountsViewProps {
  snapshot: FinanceSnapshot;
  yearMonth: string;
  onReconcileAccount: (account: Account, balance: Money) => void;
  onOpenAddCurrency: () => void;
  onOpenAddAccount: () => void;
  onEditAccount: (account: Account) => void;
  onOpenTransfer: () => void;
}

interface AccountGroupSpec {
  readonly id: 'debitCash' | 'investments' | 'creditCards' | 'debts';
  readonly title: string;
  readonly entries: readonly AccountBalanceEntry[];
}

function getCurrencyMap(currencies: readonly CurrencyDef[]): Map<CurrencyCode, CurrencyDef> {
  return new Map(currencies.map((c) => [c.code, c]));
}

function parseIsoDay(isoDate: string): number {
  const parts = isoDate.split('-');
  const day = Number(parts[2]);
  return Number.isInteger(day) && day >= 1 && day <= 31 ? day : 1;
}

function GroupIcon({ id }: { id: AccountGroupSpec['id'] }) {
  const props = { className: 'h-4 w-4 shrink-0', 'aria-hidden': true as const };
  switch (id) {
    case 'debitCash':
      return <Wallet {...props} />;
    case 'investments':
      return <TrendingUp {...props} />;
    case 'creditCards':
      return <CreditCard {...props} />;
    case 'debts':
      return <Landmark {...props} />;
  }
}

export function AccountsView({
  snapshot,
  yearMonth,
  onReconcileAccount,
  onOpenAddCurrency,
  onOpenAddAccount,
  onEditAccount,
  onOpenTransfer,
}: AccountsViewProps) {
  const t = useMemo(() => getTranslator(snapshot.preferences.locale), [snapshot.preferences.locale]);
  const intlLocale = snapshot.preferences.locale === 'es' ? 'es-CO' : 'en-US';
  const currencyMap = useMemo(() => getCurrencyMap(snapshot.currencies), [snapshot.currencies]);
  const baseCurrency = snapshot.preferences.baseCurrency;
  const baseDef = currencyMap.get(baseCurrency);
  const hiddenModules = snapshot.preferences.hiddenModules;

  const balancesMap = useMemo(() => {
    try {
      return computeAccountBalances(snapshot.accounts, snapshot.transactions);
    } catch {
      return {} as Record<string, Money>;
    }
  }, [snapshot.accounts, snapshot.transactions]);

  const allEntries = useMemo<AccountBalanceEntry[]>(() => {
    return snapshot.accounts.map((account) => ({
      account,
      balance: balancesMap[account.id] ?? createMoney(account.initialBalanceMinor, account.currency),
    }));
  }, [snapshot.accounts, balancesMap]);

  const netWorthResult = useMemo(() => {
    if (baseDef === undefined) return null;
    try {
      return computeNetWorth(allEntries, snapshot.currencies, snapshot.rateTable);
    } catch {
      return null;
    }
  }, [allEntries, baseDef, snapshot.currencies, snapshot.rateTable]);

  const investmentSummary = useMemo(() => {
    if (hiddenModules.includes('investments') || baseDef === undefined) return null;
    try {
      const summary = computeInvestmentSummary(
        snapshot.accounts,
        snapshot.transactions,
        snapshot.currencies,
        snapshot.rateTable,
      );
      return summary.accounts.length > 0 ? summary : null;
    } catch {
      return null;
    }
  }, [hiddenModules, baseDef, snapshot.accounts, snapshot.transactions, snapshot.currencies, snapshot.rateTable]);

  const groups = useMemo<AccountGroupSpec[]>(() => {
    const debitCash: AccountBalanceEntry[] = [];
    const investments: AccountBalanceEntry[] = [];
    const creditCards: AccountBalanceEntry[] = [];
    const debts: AccountBalanceEntry[] = [];

    for (const entry of allEntries) {
      switch (entry.account.kind) {
        case 'cash':
        case 'bank':
          debitCash.push(entry);
          break;
        case 'high_yield':
        case 'investment':
          if (!hiddenModules.includes('investments')) {
            investments.push(entry);
          }
          break;
        case 'credit_card':
          creditCards.push(entry);
          break;
        case 'debt':
          if (!hiddenModules.includes('debts')) {
            debts.push(entry);
          }
          break;
      }
    }

    const specs: AccountGroupSpec[] = [
      { id: 'debitCash', title: t('acc.debitCash'), entries: debitCash },
      { id: 'investments', title: t('acc.investments'), entries: investments },
      { id: 'creditCards', title: t('acc.creditCards'), entries: creditCards },
      { id: 'debts', title: t('acc.debts'), entries: debts },
    ];
    return specs.filter((g) => g.entries.length > 0);
  }, [allEntries, hiddenModules, t]);

  const formatWithDef = (money: Money): string => {
    const def = currencyMap.get(money.currency);
    if (def === undefined) {
      return `${money.minorUnits} ${money.currency}`;
    }
    return formatMoney(money, def, intlLocale);
  };

  const getBaseEquivalent = (balance: Money): Money | null => {
    if (baseDef === undefined || balance.currency === baseDef.code) {
      return null;
    }
    const sourceDef = currencyMap.get(balance.currency);
    if (sourceDef === undefined) {
      return null;
    }
    try {
      const converted = convertMoney(balance, baseDef, sourceDef, snapshot.rateTable);
      return converted.basis === 'estimated' ? converted.value : null;
    } catch {
      return null;
    }
  };

  const netWorthMoney = netWorthResult?.netWorth.value ?? createMoney(0, baseCurrency);
  const assetsMoney = netWorthResult?.assets.value ?? createMoney(0, baseCurrency);
  const liabilitiesMoney = netWorthResult?.liabilities.value ?? createMoney(0, baseCurrency);
  const isNetWorthEstimated = netWorthResult?.netWorth.basis === 'estimated';

  return (
    <div className="space-y-5">
      {/* Header action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight" style={{ color: 'var(--app-text)' }}>
          {t('nav.accounts')}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenAddAccount}
            className="app-focus btn-accent inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('acc.addAccountBtn')}</span>
          </button>
          <button
            type="button"
            onClick={onOpenTransfer}
            disabled={snapshot.accounts.length < 2}
            title={snapshot.accounts.length < 2 ? t('tr.needTwoAccounts') : undefined}
            className="app-focus ease-craft inline-flex min-h-[44px] items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50"
            style={{
              backgroundColor: 'var(--app-card)',
              borderColor: 'var(--app-border)',
              color: 'var(--app-text)',
              boxShadow: 'var(--app-tile-shadow)',
            }}
          >
            <ArrowLeftRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('acc.transferBtn')}</span>
          </button>
          <button
            type="button"
            onClick={onOpenAddCurrency}
            className="app-focus ease-craft inline-flex min-h-[44px] items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium"
            style={{
              backgroundColor: 'var(--app-card)',
              borderColor: 'var(--app-border)',
              color: 'var(--app-text)',
              boxShadow: 'var(--app-tile-shadow)',
            }}
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('acc.addCurrencyBtn')}</span>
          </button>
        </div>
      </div>

      {/* Net worth hero card */}
      <section
        aria-label={t('acc.netWorth')}
        className="rounded-3xl p-5 sm:p-6"
        style={{
          backgroundColor: 'var(--app-hero-bg)',
          color: 'var(--app-hero-fg)',
          boxShadow: 'var(--app-card-shadow)',
        }}
      >
        <p className="text-xs font-medium opacity-80">
          {t('acc.netWorth')}
        </p>
        <div className="tab-nums mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
          {isNetWorthEstimated ? (
            <EstimatedValue
              text={formatWithDef(netWorthMoney)}
              explanation={t('acc.netWorthHint')}
            />
          ) : (
            <span>{formatWithDef(netWorthMoney)}</span>
          )}
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/15 pt-4">
          <div className="min-w-0">
            <p className="text-xs opacity-75">{t('acc.assets')}</p>
            <p className="tab-nums mt-0.5 truncate text-base font-semibold sm:text-lg">
              {isNetWorthEstimated ? (
                <EstimatedValue
                  text={formatWithDef(assetsMoney)}
                  explanation={t('acc.netWorthHint')}
                />
              ) : (
                formatWithDef(assetsMoney)
              )}
            </p>
          </div>
          <div className="min-w-0">
            <p className="text-xs opacity-75">{t('acc.liabilities')}</p>
            <p className="tab-nums mt-0.5 truncate text-base font-semibold sm:text-lg">
              {isNetWorthEstimated ? (
                <EstimatedValue
                  text={formatWithDef(liabilitiesMoney)}
                  explanation={t('acc.netWorthHint')}
                />
              ) : (
                formatWithDef(liabilitiesMoney)
              )}
            </p>
          </div>
        </div>
      </section>

      {/* Investments & high-yield summary card */}
      {investmentSummary !== null && baseDef !== undefined && (
        <section className="bubble-card space-y-4 p-5" aria-labelledby="inv-summary-title">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className="bubble-icon-badge h-9 w-9 shrink-0"
                style={{ backgroundColor: 'var(--app-elevated)', color: 'var(--app-pos)' }}
                aria-hidden="true"
              >
                <TrendingUp className="h-4 w-4" />
              </span>
              <h3 id="inv-summary-title" className="text-sm font-semibold" style={{ color: 'var(--app-text)' }}>
                {t('inv.title')}
              </h3>
            </div>
            <span className="tab-nums text-base font-bold" style={{ color: 'var(--app-text)' }}>
              {investmentSummary.totalCurrentBalance.basis === 'estimated' ? (
                <EstimatedValue
                  text={formatWithDef(investmentSummary.totalCurrentBalance.value)}
                  explanation={t('inv.fxNote')}
                />
              ) : (
                formatWithDef(investmentSummary.totalCurrentBalance.value)
              )}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl p-3" style={{ backgroundColor: 'var(--app-elevated)' }}>
              <p className="text-xs" style={{ color: 'var(--app-sec)' }}>
                {t('inv.contributions')}
              </p>
              <p className="tab-nums mt-0.5 text-sm font-semibold" style={{ color: 'var(--app-text)' }}>
                {investmentSummary.totalNetContributions.basis === 'estimated' ? (
                  <EstimatedValue
                    text={formatWithDef(investmentSummary.totalNetContributions.value)}
                    explanation={t('inv.fxNote')}
                  />
                ) : (
                  formatWithDef(investmentSummary.totalNetContributions.value)
                )}
              </p>
            </div>

            <div className="rounded-2xl p-3" style={{ backgroundColor: 'var(--app-elevated)' }}>
              <p className="text-xs" style={{ color: 'var(--app-sec)' }}>
                {t('inv.gain')}
              </p>
              <p
                className="tab-nums mt-0.5 text-sm font-semibold"
                style={{
                  color:
                    investmentSummary.totalNetGain.value.minorUnits < 0
                      ? 'var(--app-neg)'
                      : 'var(--app-pos)',
                }}
              >
                {investmentSummary.totalReturnPct.value !== null ? (
                  <EstimatedValue
                    text={`${formatWithDef(investmentSummary.totalNetGain.value)} (${investmentSummary.totalReturnPct.value >= 0 ? '+' : ''}${investmentSummary.totalReturnPct.value.toFixed(1)}%)`}
                    explanation={t('inv.returnNote')}
                  />
                ) : (
                  formatWithDef(investmentSummary.totalNetGain.value)
                )}
              </p>
            </div>

            <div className="col-span-2 rounded-2xl p-3 sm:col-span-1" style={{ backgroundColor: 'var(--app-elevated)' }}>
              <p className="text-xs" style={{ color: 'var(--app-sec)' }}>
                {t('inv.projectedYield')}
              </p>
              <p className="tab-nums mt-0.5 text-sm font-semibold" style={{ color: 'var(--app-text)' }}>
                {investmentSummary.totalProjectedAnnualYield.value.minorUnits > 0 ? (
                  <EstimatedValue
                    text={formatWithDef(investmentSummary.totalProjectedAnnualYield.value)}
                    explanation={t('inv.yieldNote')}
                  />
                ) : (
                  <span style={{ color: 'var(--app-muted)' }}>{t('inv.noRate')}</span>
                )}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Empty state or grouped account lists */}
      {snapshot.accounts.length === 0 || groups.length === 0 ? (
        <section
          className="bubble-card flex flex-col items-center justify-center gap-4 px-6 py-12 text-center"
          style={{ color: 'var(--app-sec)' }}
        >
          <span
            className="inline-flex h-12 w-12 items-center justify-center rounded-2xl"
            style={{ backgroundColor: 'var(--app-elevated)', color: 'var(--app-muted)' }}
          >
            <Wallet className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="text-sm font-medium">{t('acc.empty')}</p>
          <button
            type="button"
            onClick={onOpenAddAccount}
            className="app-focus btn-accent inline-flex min-h-[44px] items-center gap-2 rounded-full px-5 py-2 text-sm font-semibold"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('acc.addAccountBtn')}</span>
          </button>
        </section>
      ) : (
        <div className="space-y-4">
          {groups.map((group) => (
            <section
              key={group.id}
              aria-labelledby={`acc-group-${group.id}`}
              className="bubble-card overflow-hidden"
            >
              <div
                className="flex items-center justify-between border-b px-5 py-3.5"
                style={{ borderColor: 'var(--app-border)' }}
              >
                <div className="flex items-center gap-2.5" style={{ color: 'var(--app-text)' }}>
                  <span
                    className="inline-flex h-8 w-8 items-center justify-center rounded-xl"
                    style={{ backgroundColor: 'var(--app-elevated)', color: 'var(--app-sec)' }}
                  >
                    <GroupIcon id={group.id} />
                  </span>
                  <h3 id={`acc-group-${group.id}`} className="text-sm font-semibold">
                    {group.title}
                  </h3>
                </div>
                <span
                  className="tab-nums text-xs font-medium"
                  style={{ color: 'var(--app-muted)' }}
                >
                  {group.entries.length}
                </span>
              </div>

              <ul className="divide-y" style={{ borderColor: 'var(--app-border)' }}>
                {group.entries.map(({ account, balance }) => {
                  const baseEq =
                    group.id === 'investments' || balance.currency !== baseCurrency
                      ? getBaseEquivalent(balance)
                      : null;

                  const cardStatement =
                    account.kind === 'credit_card'
                      ? (() => {
                          try {
                            return computeCreditCardStatement(
                              account,
                              snapshot.transactions,
                              yearMonth,
                            );
                          } catch {
                            return null;
                          }
                        })()
                      : null;

                  const cutoffDay =
                    cardStatement !== null
                      ? parseIsoDay(cardStatement.periodEnd)
                      : account.cutoffDay;
                  const dueDay =
                    cardStatement !== null
                      ? parseIsoDay(cardStatement.paymentDueDate)
                      : account.paymentDueDay;

                  const limitMinor = account.creditLimitMinor;
                  const availableMinor = cardStatement?.availableCreditMinor ?? null;
                  const usedPct =
                    cardStatement !== null && limitMinor !== undefined && limitMinor > 0
                      ? Math.min(100, Math.max(0, (cardStatement.statementBalanceMinor / limitMinor) * 100))
                      : null;
                  const isOverLimit = availableMinor !== null && availableMinor < 0;

                  const balanceColor =
                    balance.minorUnits < 0 ? 'var(--app-neg)' : 'var(--app-text)';

                  return (
                    <li
                      key={account.id}
                      className="px-5 py-4"
                      style={{ borderColor: 'var(--app-border)' }}
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex flex-1 items-center justify-between gap-3 sm:min-w-0">
                          <div className="flex min-w-0 flex-1 items-center gap-3">
                            <AccountLogo kind={account.kind} logo={account.logo} size="md" />
                            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                              <div className="flex min-w-0 items-center gap-2">
                                <p
                                  className="truncate text-sm font-semibold"
                                  style={{ color: 'var(--app-text)' }}
                                >
                                  {account.name}
                                </p>
                                <span
                                  className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium"
                                  style={{
                                    backgroundColor: 'var(--app-elevated)',
                                    color: 'var(--app-sec)',
                                  }}
                                >
                                  {account.currency}
                                </span>
                              </div>

                              {baseEq !== null && (
                                <p className="tab-nums text-xs" style={{ color: 'var(--app-muted)' }}>
                                  <EstimatedValue
                                    text={formatWithDef(baseEq)}
                                    explanation={t('acc.netWorthHint')}
                                  />
                                </p>
                              )}
                            </div>
                          </div>

                          <p
                            className="tab-nums shrink-0 text-right text-base font-semibold"
                            style={{ color: balanceColor }}
                          >
                            {formatWithDef(balance)}
                          </p>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => onEditAccount(account)}
                            aria-label={`${t('common.edit')} ${account.name}`}
                            className="app-focus ease-craft inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium"
                            style={{
                              backgroundColor: 'var(--app-card)',
                              borderColor: 'var(--app-border)',
                              color: 'var(--app-text)',
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>{t('common.edit')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onReconcileAccount(account, balance)}
                            className="app-focus ease-craft inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium"
                            style={{
                              backgroundColor: 'var(--app-elevated)',
                              borderColor: 'var(--app-border)',
                              color: 'var(--app-text)',
                            }}
                          >
                            <Scale className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>{t('acc.reconcileBtn')}</span>
                          </button>
                        </div>
                      </div>

                      {cardStatement !== null && (
                        <div
                          className="mt-3 space-y-2 rounded-2xl p-3"
                          style={{ backgroundColor: 'var(--app-elevated)' }}
                        >
                          <div
                            className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs"
                            style={{ color: 'var(--app-sec)' }}
                          >
                            {cutoffDay !== undefined && (
                              <span>{t('acc.cutoffLabel', { day: cutoffDay })}</span>
                            )}
                            {dueDay !== undefined && (
                              <span>{t('acc.dueLabel', { day: dueDay })}</span>
                            )}
                          </div>

                          {limitMinor !== undefined && (
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span style={{ color: 'var(--app-sec)' }}>
                                  {t('acc.limitLabel')}:{' '}
                                  <span className="tab-nums font-medium" style={{ color: 'var(--app-text)' }}>
                                    {formatWithDef(createMoney(limitMinor, account.currency))}
                                  </span>
                                </span>
                                {availableMinor !== null && (
                                  <span
                                    className="inline-flex items-center gap-1 font-medium"
                                    style={{ color: isOverLimit ? 'var(--app-neg)' : 'var(--app-sec)' }}
                                  >
                                    {isOverLimit && (
                                      <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                    )}
                                    <span>{t('acc.availableLabel')}:</span>
                                    <span className="tab-nums">
                                      {formatWithDef(createMoney(availableMinor, account.currency))}
                                    </span>
                                  </span>
                                )}
                              </div>

                              {usedPct !== null && (
                                <div
                                  className="h-2 w-full overflow-hidden rounded-full"
                                  style={{ backgroundColor: 'var(--app-card)' }}
                                  role="progressbar"
                                  aria-valuemin={0}
                                  aria-valuemax={100}
                                  aria-valuenow={Math.round(usedPct)}
                                >
                                  <div
                                    className="ease-craft h-full rounded-full"
                                    style={{
                                      width: `${usedPct}%`,
                                      backgroundColor: isOverLimit
                                        ? 'var(--app-neg)'
                                        : usedPct >= 80
                                          ? 'var(--app-warn)'
                                          : 'var(--app-hero-bg)',
                                    }}
                                  />
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

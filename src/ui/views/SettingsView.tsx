import { useEffect, useId, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  Cloud,
  CloudOff,
  Compass,
  Download,
  ExternalLink,
  FileSpreadsheet,
  HardDrive,
  LogOut,
  Moon,
  RefreshCw,
  RotateCcw,
  Sun,
  Trash2,
  Upload,
  WifiOff,
} from 'lucide-react';
import type { ExchangeRateTable } from '../../domain/index.js';
import { getTranslator } from '../../i18n/index.js';
import type {
  AppLocale,
  AppPreferences,
  FinanceSnapshot,
  FinishMode,
  OptionalModuleId,
  ThemeMode,
} from '../../storage/types.js';
import { TurnstileWidget } from '../components/TurnstileWidget.js';

export interface SettingsViewProps {
  snapshot: FinanceSnapshot;
  outboxCount: number;
  onSavePreferences: (prefs: AppPreferences) => Promise<void>;
  onSaveRateTable: (rateTable: ExchangeRateTable) => Promise<void>;
  onClearSampleData: () => Promise<void>;
  onRestoreSampleData: () => Promise<void>;
  onRepeatTour: () => void;
  onOpenImportStatement: () => void;
  onExportJson: () => void;
  onExportCsv: () => void;
  onRestoreJson: (jsonText: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  cloudConfigured: boolean;
  cloudEmail: string | null;
  onSignInCloud: (
    email: string,
    password: string,
    captchaToken?: string,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  onSignUpCloud: (
    email: string,
    password: string,
    captchaToken?: string,
  ) => Promise<{ ok: true; message?: string } | { ok: false; error: string }>;
  onSignOutCloud: () => Promise<void>;
  onDeleteCloudAccount?: () => Promise<{ readonly ok: true } | { readonly ok: false; readonly error: string }>;
  onSyncNow: () => Promise<{ ok: true; message: string } | { ok: false; error: string }>;
  lastSyncedAt: string | null;
  readonly turnstileSiteKey?: string | null;
}

const MODULE_OPTIONS: readonly { id: OptionalModuleId; labelKey: 'set.modInvestments' | 'set.modDebts' | 'set.modGoals' | 'set.modCharts' }[] = [
  { id: 'investments', labelKey: 'set.modInvestments' },
  { id: 'debts', labelKey: 'set.modDebts' },
  { id: 'goals', labelKey: 'set.modGoals' },
  { id: 'charts', labelKey: 'set.modCharts' },
];

function buildDraftRates(rateTable: ExchangeRateTable): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [code, rate] of Object.entries(rateTable.ratesToBase)) {
    next[code] = String(rate);
  }
  return next;
}

function formatErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim().length > 0 ? error.message : fallback;
}

export function SettingsView({
  snapshot,
  outboxCount,
  onSavePreferences,
  onSaveRateTable,
  onClearSampleData,
  onRestoreSampleData,
  onRepeatTour,
  onOpenImportStatement,
  onExportJson,
  onExportCsv,
  onRestoreJson,
  cloudConfigured,
  cloudEmail,
  onSignInCloud,
  onSignUpCloud,
  onSignOutCloud,
  onDeleteCloudAccount,
  onSyncNow,
  lastSyncedAt,
  turnstileSiteKey,
}: SettingsViewProps) {
  const { preferences, rateTable, currencies } = snapshot;
  const t = getTranslator(preferences.locale);
  const restoreInputId = useId();
  const cloudEmailId = useId();
  const cloudPasswordId = useId();

  const [savedNotice, setSavedNotice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [ratesError, setRatesError] = useState<string | null>(null);
  const [invalidRateCodes, setInvalidRateCodes] = useState<readonly string[]>([]);
  const [draftRates, setDraftRates] = useState<Record<string, string>>(() =>
    buildDraftRates(rateTable),
  );

  // Backup & import state
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<{ fileName: string; text: string } | null>(null);

  // Cloud sync state
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<string | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [confirmDeleteCloud, setConfirmDeleteCloud] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  const normalizedTurnstileKey =
    typeof turnstileSiteKey === 'string' && turnstileSiteKey.trim().length > 0
      ? turnstileSiteKey.trim()
      : null;

  useEffect(() => {
    setDraftRates(buildDraftRates(rateTable));
    setRatesError(null);
    setInvalidRateCodes([]);
  }, [rateTable]);

  useEffect(() => {
    if (!savedNotice) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setSavedNotice(false);
    }, 2600);
    return () => {
      window.clearTimeout(timer);
    };
  }, [savedNotice]);

  const showSaved = (): void => {
    setActionError(null);
    setSavedNotice(true);
  };

  const handleUpdatePrefs = async (patch: Partial<AppPreferences>): Promise<void> => {
    setBusy(true);
    setSavedNotice(false);
    setActionError(null);
    try {
      await onSavePreferences({ ...preferences, ...patch });
      showSaved();
    } catch (error) {
      setActionError(formatErrorMessage(error, t('calc.errorInvalid')));
    } finally {
      setBusy(false);
    }
  };

  const handleFinishChange = (finish: FinishMode): void => {
    if (finish === preferences.finish || busy) return;
    void handleUpdatePrefs({ finish });
  };

  const handleThemeChange = (theme: ThemeMode): void => {
    if (theme === preferences.theme || busy) return;
    void handleUpdatePrefs({ theme });
  };

  const handleLocaleChange = (locale: AppLocale): void => {
    if (locale === preferences.locale || busy) return;
    void handleUpdatePrefs({ locale });
  };

  const handleBaseCurrencyChange = async (nextBase: string): Promise<void> => {
    if (nextBase === preferences.baseCurrency || busy) return;
    setBusy(true);
    setSavedNotice(false);
    setActionError(null);
    setRatesError(null);
    setInvalidRateCodes([]);
    const previousRateTable = rateTable;
    try {
      const rawPivot = rateTable.ratesToBase[nextBase];
      const pivot =
        typeof rawPivot === 'number' && Number.isFinite(rawPivot) && rawPivot > 0 ? rawPivot : 1;

      const codes = new Set<string>([
        ...currencies.map((c) => c.code),
        ...Object.keys(rateTable.ratesToBase),
        nextBase,
      ]);

      const nextRates: Record<string, number> = {};
      for (const code of codes) {
        if (code === nextBase) {
          nextRates[code] = 1;
          continue;
        }
        const rawOld = rateTable.ratesToBase[code];
        const oldRate =
          typeof rawOld === 'number' && Number.isFinite(rawOld) && rawOld > 0 ? rawOld : 1;
        const normalized = Number((oldRate / pivot).toPrecision(6));
        nextRates[code] = Number.isFinite(normalized) && normalized > 0 ? normalized : 1;
      }

      await onSaveRateTable({
        baseCurrency: nextBase,
        ratesToBase: nextRates,
      });
      try {
        await onSavePreferences({
          ...preferences,
          baseCurrency: nextBase,
        });
      } catch (prefError) {
        try {
          await onSaveRateTable(previousRateTable);
        } catch {
          // Best-effort rollback so rates and base currency remain aligned.
        }
        throw prefError;
      }
      showSaved();
    } catch (error) {
      setActionError(formatErrorMessage(error, t('cur.error')));
    } finally {
      setBusy(false);
    }
  };

  const nonBaseCurrencies = currencies.filter((c) => c.code !== preferences.baseCurrency);

  const handleRateInputChange = (code: string, value: string): void => {
    setDraftRates((prev) => ({ ...prev, [code]: value }));
    setRatesError(null);
    setInvalidRateCodes((prev) => prev.filter((item) => item !== code));
  };

  const handleSaveRates = async (): Promise<void> => {
    if (busy) return;
    const nextRates: Record<string, number> = {
      ...rateTable.ratesToBase,
      [preferences.baseCurrency]: 1,
    };
    const invalidCodes: string[] = [];

    for (const currency of nonBaseCurrencies) {
      const rawText = (draftRates[currency.code] ?? '').replace(',', '.').trim();
      const parsed = Number(rawText);
      if (rawText.length === 0 || !Number.isFinite(parsed) || parsed <= 0) {
        invalidCodes.push(currency.code);
        continue;
      }
      nextRates[currency.code] = parsed;
    }

    if (invalidCodes.length > 0) {
      setSavedNotice(false);
      setInvalidRateCodes(invalidCodes);
      setRatesError(t('cur.error'));
      return;
    }

    setBusy(true);
    setSavedNotice(false);
    setActionError(null);
    setRatesError(null);
    setInvalidRateCodes([]);
    try {
      await onSaveRateTable({
        baseCurrency: preferences.baseCurrency,
        ratesToBase: nextRates,
      });
      showSaved();
    } catch (error) {
      setRatesError(formatErrorMessage(error, t('cur.error')));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleModule = (moduleId: OptionalModuleId): void => {
    if (busy) return;
    const isHidden = preferences.hiddenModules.includes(moduleId);
    const nextHidden = isHidden
      ? preferences.hiddenModules.filter((id) => id !== moduleId)
      : [...preferences.hiddenModules, moduleId];
    void handleUpdatePrefs({ hiddenModules: nextHidden });
  };

  const handleClearSample = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setSavedNotice(false);
    setActionError(null);
    try {
      await onClearSampleData();
      showSaved();
    } catch (error) {
      setActionError(formatErrorMessage(error, t('calc.errorInvalid')));
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreSample = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setSavedNotice(false);
    setActionError(null);
    try {
      await onRestoreSampleData();
      showSaved();
    } catch (error) {
      setActionError(formatErrorMessage(error, t('calc.errorInvalid')));
    } finally {
      setBusy(false);
    }
  };

  const handleExportJsonClick = (): void => {
    setBackupError(null);
    setBackupNotice(null);
    onExportJson();
    setBackupNotice(t('bak.exportSuccess'));
  };

  const handleExportCsvClick = (): void => {
    setBackupError(null);
    setBackupNotice(null);
    onExportCsv();
    setBackupNotice(t('bak.exportSuccess'));
  };

  const handleRestoreFileChange = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file === undefined) return;
    setBackupError(null);
    setBackupNotice(null);
    try {
      const text = await file.text();
      setPendingRestore({ fileName: file.name, text });
    } catch {
      setPendingRestore(null);
      setBackupError(t('bak.restoreError'));
    }
  };

  const handleConfirmRestore = async (): Promise<void> => {
    if (pendingRestore === null || busy) return;
    setBusy(true);
    setBackupError(null);
    setBackupNotice(null);
    try {
      const result = await onRestoreJson(pendingRestore.text);
      if (result.ok) {
        setPendingRestore(null);
        setBackupNotice(t('bak.restoreSuccess'));
      } else {
        setBackupError(result.error || t('bak.restoreError'));
      }
    } catch (error) {
      setBackupError(formatErrorMessage(error, t('bak.restoreError')));
    } finally {
      setBusy(false);
    }
  };

  const handleCloudSignIn = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (cloudBusy) return;
    const trimmedEmail = authEmail.trim();
    if (trimmedEmail.length === 0 || authPassword.length === 0) {
      setCloudError(t('sync.syncError'));
      return;
    }
    if (normalizedTurnstileKey !== null && (captchaToken === null || captchaToken.length === 0)) {
      setCloudError(t('sync.captchaRequired'));
      return;
    }
    setCloudBusy(true);
    setCloudError(null);
    setCloudStatus(null);
    try {
      const res =
        captchaToken !== null && captchaToken.length > 0
          ? await onSignInCloud(trimmedEmail, authPassword, captchaToken)
          : await onSignInCloud(trimmedEmail, authPassword);
      if (res.ok) {
        setAuthPassword('');
      } else {
        setCloudError(res.error || t('sync.syncError'));
      }
    } catch (error) {
      setCloudError(formatErrorMessage(error, t('sync.syncError')));
    } finally {
      setCloudBusy(false);
      if (normalizedTurnstileKey !== null) {
        setCaptchaToken(null);
        setTurnstileResetKey((prev) => prev + 1);
      }
    }
  };

  const handleCloudSignUp = async (): Promise<void> => {
    if (cloudBusy) return;
    const trimmedEmail = authEmail.trim();
    if (trimmedEmail.length === 0 || authPassword.length === 0) {
      setCloudError(t('sync.syncError'));
      return;
    }
    if (normalizedTurnstileKey !== null && (captchaToken === null || captchaToken.length === 0)) {
      setCloudError(t('sync.captchaRequired'));
      return;
    }
    setCloudBusy(true);
    setCloudError(null);
    setCloudStatus(null);
    try {
      const res =
        captchaToken !== null && captchaToken.length > 0
          ? await onSignUpCloud(trimmedEmail, authPassword, captchaToken)
          : await onSignUpCloud(trimmedEmail, authPassword);
      if (res.ok) {
        setAuthPassword('');
        if (res.message) {
          setCloudStatus(res.message);
        }
      } else {
        setCloudError(res.error || t('sync.syncError'));
      }
    } catch (error) {
      setCloudError(formatErrorMessage(error, t('sync.syncError')));
    } finally {
      setCloudBusy(false);
      if (normalizedTurnstileKey !== null) {
        setCaptchaToken(null);
        setTurnstileResetKey((prev) => prev + 1);
      }
    }
  };

  const handleCloudSignOut = async (): Promise<void> => {
    if (cloudBusy) return;
    setCloudBusy(true);
    setCloudError(null);
    setCloudStatus(null);
    setConfirmDeleteCloud(false);
    try {
      await onSignOutCloud();
    } catch (error) {
      setCloudError(formatErrorMessage(error, t('sync.syncError')));
    } finally {
      setCloudBusy(false);
    }
  };

  const handleConfirmDeleteCloud = async (): Promise<void> => {
    if (cloudBusy || onDeleteCloudAccount === undefined) return;
    setCloudBusy(true);
    setCloudError(null);
    setCloudStatus(null);
    try {
      const res = await onDeleteCloudAccount();
      if (res.ok) {
        setConfirmDeleteCloud(false);
        setCloudStatus(t('sync.deleteAccountSuccess'));
      } else {
        setCloudError(res.error || t('sync.deleteAccountError'));
      }
    } catch (error) {
      setCloudError(formatErrorMessage(error, t('sync.deleteAccountError')));
    } finally {
      setCloudBusy(false);
    }
  };

  const handleSyncNowClick = async (): Promise<void> => {
    if (cloudBusy) return;
    setCloudBusy(true);
    setCloudError(null);
    setCloudStatus(null);
    try {
      const res = await onSyncNow();
      if (res.ok) {
        setCloudStatus(res.message || t('sync.syncSuccess'));
      } else {
        setCloudError(res.error || t('sync.syncError'));
      }
    } catch (error) {
      setCloudError(formatErrorMessage(error, t('sync.syncError')));
    } finally {
      setCloudBusy(false);
    }
  };

  const formattedLastSynced =
    lastSyncedAt !== null
      ? (() => {
          const parsed = new Date(lastSyncedAt);
          if (Number.isNaN(parsed.getTime())) return lastSyncedAt;
          return new Intl.DateTimeFormat(preferences.locale === 'es' ? 'es-CO' : 'en-US', {
            dateStyle: 'short',
            timeStyle: 'short',
          }).format(parsed);
        })()
      : null;

  const pillClass = (active: boolean): string =>
    [
      'app-focus ease-craft inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold',
      active
        ? 'border-[var(--app-hero-bg)] bg-[var(--app-hero-bg)] text-[var(--app-hero-fg)]'
        : 'border-[var(--app-border)] bg-[var(--app-elevated)] text-[var(--app-text)] hover:opacity-90',
    ].join(' ');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-[var(--app-text)]">{t('set.title')}</h2>
        <div role="status" aria-live="polite" className="min-h-[28px]">
          {savedNotice ? (
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
              style={{ backgroundColor: 'var(--app-elevated)', color: 'var(--app-pos)' }}
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {t('set.savedNotice')}
            </span>
          ) : null}
        </div>
      </div>

      {actionError !== null ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm font-medium"
          style={{
            backgroundColor: 'var(--app-elevated)',
            borderColor: 'var(--app-neg)',
            color: 'var(--app-neg)',
          }}
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      ) : null}

      {/* Appearance & language */}
      <section className="bubble-card space-y-5 p-5">
        <div className="space-y-2.5">
          <p className="text-sm font-semibold text-[var(--app-text)]">{t('set.finishLabel')}</p>
          <div className="flex flex-wrap gap-2.5" role="group" aria-label={t('set.finishLabel')}>
            <button
              type="button"
              aria-pressed={preferences.finish === 'paper'}
              disabled={busy}
              onClick={() => handleFinishChange('paper')}
              className={pillClass(preferences.finish === 'paper')}
            >
              <span
                className="h-3.5 w-3.5 rounded-full border"
                style={{
                  backgroundColor: 'var(--app-card)',
                  borderColor:
                    preferences.finish === 'paper' ? 'var(--app-hero-fg)' : 'var(--app-border)',
                }}
                aria-hidden="true"
              />
              {t('set.finishPaper')}
              {preferences.finish === 'paper' ? <Check className="h-4 w-4" aria-hidden="true" /> : null}
            </button>
            <button
              type="button"
              aria-pressed={preferences.finish === 'fresh'}
              disabled={busy}
              onClick={() => handleFinishChange('fresh')}
              className={pillClass(preferences.finish === 'fresh')}
            >
              <span
                className="h-3.5 w-3.5 rounded-full border"
                style={{
                  backgroundColor: 'var(--app-accent)',
                  borderColor:
                    preferences.finish === 'fresh' ? 'var(--app-hero-fg)' : 'var(--app-border)',
                }}
                aria-hidden="true"
              />
              {t('set.finishFresh')}
              {preferences.finish === 'fresh' ? <Check className="h-4 w-4" aria-hidden="true" /> : null}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div className="space-y-2.5">
            <p className="text-sm font-semibold text-[var(--app-text)]">{t('set.themeLabel')}</p>
            <div className="flex gap-2.5" role="group" aria-label={t('set.themeLabel')}>
              <button
                type="button"
                aria-pressed={preferences.theme === 'light'}
                disabled={busy}
                onClick={() => handleThemeChange('light')}
                className={pillClass(preferences.theme === 'light')}
              >
                <Sun className="h-4 w-4" aria-hidden="true" />
                {t('set.themeLight')}
              </button>
              <button
                type="button"
                aria-pressed={preferences.theme === 'dark'}
                disabled={busy}
                onClick={() => handleThemeChange('dark')}
                className={pillClass(preferences.theme === 'dark')}
              >
                <Moon className="h-4 w-4" aria-hidden="true" />
                {t('set.themeDark')}
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="text-sm font-semibold text-[var(--app-text)]">{t('set.langLabel')}</p>
            <div className="flex gap-2.5" role="group" aria-label={t('set.langLabel')}>
              <button
                type="button"
                aria-pressed={preferences.locale === 'es'}
                disabled={busy}
                onClick={() => handleLocaleChange('es')}
                className={pillClass(preferences.locale === 'es')}
              >
                {t('set.langEs')}
              </button>
              <button
                type="button"
                aria-pressed={preferences.locale === 'en'}
                disabled={busy}
                onClick={() => handleLocaleChange('en')}
                className={pillClass(preferences.locale === 'en')}
              >
                {t('set.langEn')}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Currency & exchange rates */}
      <section className="bubble-card space-y-4 p-5">
        <h3 className="text-base font-semibold text-[var(--app-text)]">{t('set.currencyLabel')}</h3>

        <div className="space-y-1.5">
          <label
            htmlFor="settings-base-currency"
            className="block text-sm font-medium text-[var(--app-sec)]"
          >
            {t('set.baseCurrencyLabel')}
          </label>
          <select
            id="settings-base-currency"
            value={preferences.baseCurrency}
            disabled={busy}
            onChange={(event) => {
              void handleBaseCurrencyChange(event.target.value);
            }}
            className="app-focus min-h-[44px] w-full rounded-xl border border-[var(--app-border)] bg-[var(--app-elevated)] px-3.5 py-2 text-sm font-medium text-[var(--app-text)] sm:max-w-xs"
          >
            {currencies.map((currency) => (
              <option key={currency.code} value={currency.code}>
                {currency.code} — {currency.name} ({currency.symbol})
              </option>
            ))}
          </select>
        </div>

        {nonBaseCurrencies.length > 0 ? (
          <div className="space-y-3 border-t border-[var(--app-border)] pt-4">
            <div>
              <p className="text-sm font-semibold text-[var(--app-text)]">{t('set.ratesTitle')}</p>
              <p className="mt-0.5 text-xs text-[var(--app-muted)]">{t('set.ratesHint')}</p>
            </div>

            <div className="space-y-2.5">
              {nonBaseCurrencies.map((currency) => {
                const inputId = `settings-rate-${currency.code}`;
                const isInvalid = invalidRateCodes.includes(currency.code);
                return (
                  <div
                    key={currency.code}
                    className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl bg-[var(--app-elevated)] px-3.5 py-2"
                  >
                    <label
                      htmlFor={inputId}
                      className="text-sm font-semibold text-[var(--app-text)]"
                    >
                      1 {currency.code} =
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id={inputId}
                        type="number"
                        step="any"
                        min="0.0001"
                        inputMode="decimal"
                        aria-invalid={isInvalid ? true : undefined}
                        aria-describedby={ratesError !== null ? 'settings-rates-error' : undefined}
                        value={draftRates[currency.code] ?? ''}
                        onChange={(event) => handleRateInputChange(currency.code, event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            void handleSaveRates();
                          }
                        }}
                        className="app-focus tab-nums min-h-[44px] w-32 rounded-xl border bg-[var(--app-card)] px-3 py-2 text-right text-sm font-semibold text-[var(--app-text)]"
                        style={{
                          borderColor: isInvalid ? 'var(--app-neg)' : 'var(--app-border)',
                        }}
                      />
                      <span className="w-10 text-xs font-semibold text-[var(--app-sec)]">
                        {preferences.baseCurrency}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {ratesError !== null ? (
              <p
                id="settings-rates-error"
                role="alert"
                className="flex items-center gap-1.5 text-xs font-medium"
                style={{ color: 'var(--app-neg)' }}
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{ratesError}</span>
              </p>
            ) : null}

            <div className="flex justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  void handleSaveRates();
                }}
                className="btn-accent app-focus inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-5 py-2 text-sm font-semibold"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                {t('app.save')}
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {/* Optional modules */}
      <section className="bubble-card space-y-3 p-5">
        <h3 className="text-base font-semibold text-[var(--app-text)]">{t('set.modulesTitle')}</h3>
        <div className="divide-y divide-[var(--app-border)]">
          {MODULE_OPTIONS.map((mod) => {
            const visible = !preferences.hiddenModules.includes(mod.id);
            const label = t(mod.labelKey);
            return (
              <div key={mod.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                <span className="text-sm font-medium text-[var(--app-text)]">{label}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={visible}
                  aria-label={label}
                  disabled={busy}
                  onClick={() => handleToggleModule(mod.id)}
                  className="app-focus inline-flex min-h-[44px] min-w-[56px] items-center justify-center rounded-full"
                >
                  <span
                    className="ease-craft relative inline-flex h-7 w-12 items-center rounded-full border border-[var(--app-border)] p-0.5"
                    style={{
                      backgroundColor: visible ? 'var(--app-hero-bg)' : 'var(--app-elevated)',
                    }}
                    aria-hidden="true"
                  >
                    <span
                      className="ease-craft h-5 w-5 rounded-full shadow-sm"
                      style={{
                        backgroundColor: visible ? 'var(--app-hero-fg)' : 'var(--app-muted)',
                        transform: visible ? 'translateX(20px)' : 'translateX(0px)',
                      }}
                    />
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Data & offline-first */}
      <section className="bubble-card space-y-4 p-5">
        <h3 className="text-base font-semibold text-[var(--app-text)]">{t('set.dataTitle')}</h3>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex items-center gap-3 rounded-xl bg-[var(--app-elevated)] px-3.5 py-3">
            <span
              className="bubble-icon-badge h-10 w-10 shrink-0"
              style={{ backgroundColor: 'var(--app-card)', color: 'var(--app-pos)' }}
              aria-hidden="true"
            >
              <WifiOff className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--app-text)]">{t('set.offlineReady')}</p>
              <p className="text-xs text-[var(--app-sec)]">
                {preferences.isSampleData ? t('set.sampleActive') : t('set.personalActive')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl bg-[var(--app-elevated)] px-3.5 py-3">
            <span
              className="bubble-icon-badge h-10 w-10 shrink-0"
              style={{ backgroundColor: 'var(--app-card)', color: 'var(--app-hero-ink)' }}
              aria-hidden="true"
            >
              <HardDrive className="h-4 w-4" />
            </span>
            <p className="tab-nums text-sm font-medium text-[var(--app-text)]">
              {t('set.pendingSync', { count: outboxCount })}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5 pt-1">
          {preferences.isSampleData ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                void handleClearSample();
              }}
              className="app-focus ease-craft inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[var(--app-neg)] px-4 py-2 text-sm font-semibold text-[var(--app-neg)] hover:opacity-90 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {t('set.clearSample')}
            </button>
          ) : null}

          <button
            type="button"
            disabled={busy}
            onClick={() => {
              void handleRestoreSample();
            }}
            className="app-focus ease-craft inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[var(--app-border)] bg-[var(--app-elevated)] px-4 py-2 text-sm font-semibold text-[var(--app-text)] hover:opacity-90 disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {t('set.restoreSample')}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={onRepeatTour}
            className="app-focus ease-craft inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[var(--app-border)] bg-[var(--app-card)] px-4 py-2 text-sm font-semibold text-[var(--app-text)] hover:opacity-90 disabled:opacity-50"
          >
            <Compass className="h-4 w-4" aria-hidden="true" />
            {t('set.repeatTour')}
          </button>

          <a
            href="/privacy.html"
            target="_blank"
            rel="noopener noreferrer"
            className="app-focus ease-craft inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[var(--app-border)] bg-[var(--app-card)] px-4 py-2 text-sm font-semibold text-[var(--app-text)] hover:opacity-90"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            {t('set.privacyPolicyLink')}
          </a>
        </div>
      </section>

      {/* Import & export backup */}
      <section className="bubble-card space-y-4 p-5">
        <h3 className="text-base font-semibold text-[var(--app-text)]">{t('bak.title')}</h3>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onOpenImportStatement}
            className="btn-accent app-focus inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-50"
          >
            <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t('bak.importStatementBtn')}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={handleExportJsonClick}
            className="app-focus ease-craft inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[var(--app-border)] bg-[var(--app-elevated)] px-4 py-2 text-sm font-semibold text-[var(--app-text)] hover:opacity-90 disabled:opacity-50"
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t('bak.exportJsonBtn')}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={handleExportCsvClick}
            className="app-focus ease-craft inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[var(--app-border)] bg-[var(--app-elevated)] px-4 py-2 text-sm font-semibold text-[var(--app-text)] hover:opacity-90 disabled:opacity-50"
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t('bak.exportCsvBtn')}
          </button>

          <label
            htmlFor={restoreInputId}
            className="ease-craft inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-full border border-[var(--app-border)] bg-[var(--app-card)] px-4 py-2 text-sm font-semibold text-[var(--app-text)] focus-within:ring-2 focus-within:ring-[var(--app-accent)] hover:opacity-90"
          >
            <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('bak.restoreJsonBtn')}</span>
            <input
              id={restoreInputId}
              type="file"
              accept=".json,application/json"
              disabled={busy}
              onChange={(event) => {
                void handleRestoreFileChange(event);
              }}
              className="sr-only"
            />
          </label>
        </div>

        {pendingRestore !== null ? (
          <div
            role="group"
            aria-label={t('bak.restoreConfirm')}
            className="space-y-3 rounded-2xl border p-4"
            style={{
              backgroundColor: 'var(--app-elevated)',
              borderColor: 'var(--app-border)',
            }}
          >
            <p className="text-sm font-medium text-[var(--app-text)]">{t('bak.restoreConfirm')}</p>
            <p className="text-xs text-[var(--app-sec)]">{pendingRestore.fileName}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  void handleConfirmRestore();
                }}
                className="btn-accent app-focus inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-50"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                {t('bak.restoreJsonBtn')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setPendingRestore(null)}
                className="app-focus ease-craft inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--app-border)] bg-[var(--app-card)] px-4 py-2 text-sm font-medium text-[var(--app-text)] disabled:opacity-50"
              >
                {t('app.cancel')}
              </button>
            </div>
          </div>
        ) : null}

        {backupError !== null ? (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-medium"
            style={{
              backgroundColor: 'var(--app-elevated)',
              borderColor: 'var(--app-neg)',
              color: 'var(--app-neg)',
            }}
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{backupError}</span>
          </div>
        ) : null}

        {backupNotice !== null ? (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-medium"
            style={{
              backgroundColor: 'var(--app-elevated)',
              color: 'var(--app-pos)',
            }}
          >
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{backupNotice}</span>
          </div>
        ) : null}
      </section>

      {/* Optional cloud sync */}
      <section className="bubble-card space-y-4 p-5">
        <h3 className="text-base font-semibold text-[var(--app-text)]">{t('sync.title')}</h3>

        {!cloudConfigured ? (
          <div className="flex items-start gap-3 rounded-2xl bg-[var(--app-elevated)] p-4">
            <span
              className="bubble-icon-badge h-10 w-10 shrink-0"
              style={{ backgroundColor: 'var(--app-card)', color: 'var(--app-sec)' }}
              aria-hidden="true"
            >
              <CloudOff className="h-4 w-4" />
            </span>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[var(--app-text)]">
                {t('sync.notConfiguredTitle')}
              </p>
              <p className="text-xs text-[var(--app-sec)]">{t('sync.notConfiguredBody')}</p>
            </div>
          </div>
        ) : cloudEmail === null ? (
          <form onSubmit={handleCloudSignIn} className="space-y-3" noValidate>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor={cloudEmailId}
                  className="block text-sm font-medium text-[var(--app-text)]"
                >
                  {t('sync.emailLabel')}
                </label>
                <input
                  id={cloudEmailId}
                  type="email"
                  autoComplete="email"
                  disabled={cloudBusy}
                  value={authEmail}
                  onChange={(event) => {
                    setAuthEmail(event.target.value);
                    setCloudError(null);
                  }}
                  className="app-focus min-h-[44px] w-full rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)] px-3.5 py-2 text-sm text-[var(--app-text)]"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor={cloudPasswordId}
                  className="block text-sm font-medium text-[var(--app-text)]"
                >
                  {t('sync.passwordLabel')}
                </label>
                <input
                  id={cloudPasswordId}
                  type="password"
                  autoComplete="current-password"
                  disabled={cloudBusy}
                  value={authPassword}
                  onChange={(event) => {
                    setAuthPassword(event.target.value);
                    setCloudError(null);
                  }}
                  className="app-focus min-h-[44px] w-full rounded-xl border border-[var(--app-border)] bg-[var(--app-bg)] px-3.5 py-2 text-sm text-[var(--app-text)]"
                />
              </div>
            </div>

            {normalizedTurnstileKey !== null ? (
              <TurnstileWidget
                siteKey={normalizedTurnstileKey}
                theme={preferences.theme}
                locale={preferences.locale}
                resetKey={turnstileResetKey}
                onTokenChange={setCaptchaToken}
              />
            ) : null}

            <div className="flex flex-wrap gap-2.5">
              <button
                type="submit"
                disabled={cloudBusy}
                className="btn-accent app-focus inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-5 py-2 text-sm font-semibold disabled:opacity-50"
              >
                <Cloud className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t('sync.signInBtn')}
              </button>
              <button
                type="button"
                disabled={cloudBusy}
                onClick={() => {
                  void handleCloudSignUp();
                }}
                className="app-focus ease-craft inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[var(--app-border)] bg-[var(--app-elevated)] px-5 py-2 text-sm font-semibold text-[var(--app-text)] hover:opacity-90 disabled:opacity-50"
              >
                {t('sync.signUpBtn')}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-3 rounded-2xl bg-[var(--app-elevated)] p-4">
              <span
                className="bubble-icon-badge h-10 w-10 shrink-0"
                style={{ backgroundColor: 'var(--app-card)', color: 'var(--app-pos)' }}
                aria-hidden="true"
              >
                <Cloud className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[var(--app-text)]">
                  {t('sync.signedInAs', { email: cloudEmail })}
                </p>
                {formattedLastSynced !== null ? (
                  <p className="tab-nums text-xs text-[var(--app-sec)]">
                    {t('sync.lastSynced', { time: formattedLastSynced })}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={cloudBusy}
                onClick={() => {
                  void handleSyncNowClick();
                }}
                className="btn-accent app-focus inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-5 py-2 text-sm font-semibold disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-4 w-4 shrink-0 ${cloudBusy ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {cloudBusy ? t('sync.syncing') : t('sync.syncNowBtn')}
              </button>
              <button
                type="button"
                disabled={cloudBusy}
                onClick={() => {
                  void handleCloudSignOut();
                }}
                className="app-focus ease-craft inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[var(--app-border)] bg-[var(--app-card)] px-4 py-2 text-sm font-semibold text-[var(--app-text)] hover:opacity-90 disabled:opacity-50"
              >
                <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t('sync.signOutBtn')}
              </button>

              {onDeleteCloudAccount !== undefined && !confirmDeleteCloud ? (
                <button
                  type="button"
                  disabled={cloudBusy}
                  onClick={() => setConfirmDeleteCloud(true)}
                  className="app-focus ease-craft inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold hover:opacity-90 disabled:opacity-50"
                  style={{
                    borderColor: 'var(--app-neg)',
                    color: 'var(--app-neg)',
                    backgroundColor: 'var(--app-card)',
                  }}
                >
                  <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {t('sync.deleteAccountBtn')}
                </button>
              ) : null}
            </div>

            {onDeleteCloudAccount !== undefined && confirmDeleteCloud ? (
              <div
                role="group"
                aria-label={t('sync.deleteAccountConfirm')}
                className="space-y-3 rounded-2xl border p-4"
                style={{
                  backgroundColor: 'var(--app-elevated)',
                  borderColor: 'var(--app-neg)',
                }}
              >
                <p className="text-sm font-medium text-[var(--app-text)]">
                  {t('sync.deleteAccountConfirm')}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={cloudBusy}
                    onClick={() => {
                      void handleConfirmDeleteCloud();
                    }}
                    className="app-focus ease-craft inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                    style={{ backgroundColor: 'var(--app-neg)' }}
                  >
                    <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {t('common.confirmDelete')}
                  </button>
                  <button
                    type="button"
                    disabled={cloudBusy}
                    onClick={() => setConfirmDeleteCloud(false)}
                    className="app-focus ease-craft inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--app-border)] bg-[var(--app-card)] px-4 py-2 text-sm font-medium text-[var(--app-text)] disabled:opacity-50"
                  >
                    {t('common.cancelDelete')}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        )}

        {cloudError !== null ? (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-medium"
            style={{
              backgroundColor: 'var(--app-elevated)',
              borderColor: 'var(--app-neg)',
              color: 'var(--app-neg)',
            }}
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{cloudError}</span>
          </div>
        ) : null}

        {cloudStatus !== null ? (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-medium"
            style={{
              backgroundColor: 'var(--app-elevated)',
              color: 'var(--app-pos)',
            }}
          >
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{cloudStatus}</span>
          </div>
        ) : null}
      </section>
    </div>
  );
}

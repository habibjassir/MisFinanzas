import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { AlertCircle, Trash2, Upload, X } from 'lucide-react';
import { fromMinorUnits, toMinorUnits } from '../../domain/index.js';
import type { Account, AccountKind, CurrencyCode, CurrencyDecimals, CurrencyDef } from '../../domain/index.js';
import { getTranslator } from '../../i18n/index.js';
import type { AppLocale } from '../../storage/types.js';
import { ACCOUNT_LOGO_PRESETS } from '../data/iconCatalog.js';
import { useFocusTrap } from '../hooks/useFocusTrap.js';
import { compressAccountLogoFile, isSafeAccountLogo } from '../utils/imageCompress.js';
import { AccountLogo } from './AccountLogo.js';

export interface AddAccountModalProps {
  open: boolean;
  currencies: readonly CurrencyDef[];
  defaultCurrency: CurrencyCode;
  locale: AppLocale;
  initialAccount?: Account | null;
  onClose: () => void;
  onSave: (account: Account) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}

const ACCOUNT_KIND_OPTIONS: readonly { readonly value: AccountKind; readonly labelKey: 'acc.kindBank' | 'acc.kindCash' | 'acc.kindCreditCard' | 'acc.kindHighYield' | 'acc.kindInvestment' | 'acc.kindDebt' }[] = [
  { value: 'bank', labelKey: 'acc.kindBank' },
  { value: 'cash', labelKey: 'acc.kindCash' },
  { value: 'credit_card', labelKey: 'acc.kindCreditCard' },
  { value: 'high_yield', labelKey: 'acc.kindHighYield' },
  { value: 'investment', labelKey: 'acc.kindInvestment' },
  { value: 'debt', labelKey: 'acc.kindDebt' },
];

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

function parseOptionalDay(raw: string): number | null | undefined {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return undefined;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < 1 || num > 31) return null;
  return num;
}

export function AddAccountModal({
  open,
  currencies,
  defaultCurrency,
  locale,
  initialAccount = null,
  onClose,
  onSave,
  onDelete,
}: AddAccountModalProps) {
  const t = useMemo(() => getTranslator(locale), [locale]);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);
  const titleId = useId();
  const nameId = useId();
  const kindId = useId();
  const currencyId = useId();
  const balanceId = useId();
  const limitId = useId();
  const cutoffId = useId();
  const dueId = useId();
  const rateId = useId();
  const logoFileId = useId();

  const [name, setName] = useState('');
  const [kind, setKind] = useState<AccountKind>('bank');
  const [currency, setCurrency] = useState<CurrencyCode>(defaultCurrency);
  const [initialBalanceInput, setInitialBalanceInput] = useState('');
  const [creditLimitInput, setCreditLimitInput] = useState('');
  const [cutoffDayInput, setCutoffDayInput] = useState('');
  const [dueDayInput, setDueDayInput] = useState('');
  const [annualRateInput, setAnnualRateInput] = useState('');
  const [logo, setLogo] = useState<string | undefined>(undefined);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isEditing = initialAccount !== null;

  useEffect(() => {
    if (!open) return;
    if (initialAccount !== null) {
      const def = currencies.find((c) => c.code === initialAccount.currency);
      const balanceMajor =
        def !== undefined
          ? fromMinorUnits({ minorUnits: initialAccount.initialBalanceMinor, currency: def.code }, def)
          : initialAccount.initialBalanceMinor;
      const limitMajor =
        initialAccount.creditLimitMinor !== undefined && def !== undefined
          ? fromMinorUnits({ minorUnits: initialAccount.creditLimitMinor, currency: def.code }, def)
          : initialAccount.creditLimitMinor;
      setName(initialAccount.name);
      setKind(initialAccount.kind);
      setCurrency(initialAccount.currency);
      setInitialBalanceInput(String(balanceMajor));
      setCreditLimitInput(limitMajor !== undefined ? String(limitMajor) : '');
      setCutoffDayInput(initialAccount.cutoffDay !== undefined ? String(initialAccount.cutoffDay) : '');
      setDueDayInput(initialAccount.paymentDueDay !== undefined ? String(initialAccount.paymentDueDay) : '');
      setAnnualRateInput(
        initialAccount.annualRateBps !== undefined ? String(initialAccount.annualRateBps / 100) : '',
      );
      setLogo(isSafeAccountLogo(initialAccount.logo) ? initialAccount.logo : undefined);
    } else {
      setName('');
      setKind('bank');
      setCurrency(
        currencies.some((c) => c.code === defaultCurrency)
          ? defaultCurrency
          : (currencies[0]?.code ?? defaultCurrency),
      );
      setInitialBalanceInput('');
      setCreditLimitInput('');
      setCutoffDayInput('');
      setDueDayInput('');
      setAnnualRateInput('');
      setLogo(undefined);
    }
    setUploadingLogo(false);
    setConfirmingDelete(false);
    setError(null);
    setSaving(false);
  }, [open, currencies, defaultCurrency, initialAccount]);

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
      setError(t('acc.nameRequired'));
      return;
    }

    let initialBalanceMinor = 0;
    if (initialBalanceInput.trim().length > 0) {
      const parsedBalance = parseMajorInput(initialBalanceInput, selectedCurrency.decimals);
      if (parsedBalance === null) {
        setError(t('acc.nameRequired'));
        return;
      }
      initialBalanceMinor = toMinorUnits(parsedBalance, selectedCurrency).minorUnits;
    }

    let creditLimitMinor: number | undefined;
    let cutoffDay: number | undefined;
    let paymentDueDay: number | undefined;

    if (kind === 'credit_card') {
      if (creditLimitInput.trim().length > 0) {
        const parsedLimit = parseMajorInput(creditLimitInput, selectedCurrency.decimals);
        if (parsedLimit === null || parsedLimit <= 0) {
          setError(t('acc.nameRequired'));
          return;
        }
        creditLimitMinor = toMinorUnits(parsedLimit, selectedCurrency).minorUnits;
      }

      const parsedCutoff = parseOptionalDay(cutoffDayInput);
      if (parsedCutoff === null) {
        setError(t('acc.nameRequired'));
        return;
      }
      cutoffDay = parsedCutoff;

      const parsedDue = parseOptionalDay(dueDayInput);
      if (parsedDue === null) {
        setError(t('acc.nameRequired'));
        return;
      }
      paymentDueDay = parsedDue;
    }

    let annualRateBps: number | undefined;
    if (kind === 'high_yield' || kind === 'investment' || kind === 'debt') {
      if (annualRateInput.trim().length > 0) {
        const parsedRate = parseMajorInput(annualRateInput, 2);
        if (parsedRate === null || parsedRate < 0) {
          setError(t('acc.nameRequired'));
          return;
        }
        annualRateBps = Math.round(parsedRate * 100);
      }
    }

    const account: Account = {
      id: initialAccount?.id ?? `acc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: trimmedName,
      kind,
      currency: selectedCurrency.code,
      initialBalanceMinor,
      ...(creditLimitMinor !== undefined ? { creditLimitMinor } : {}),
      ...(cutoffDay !== undefined ? { cutoffDay } : {}),
      ...(paymentDueDay !== undefined ? { paymentDueDay } : {}),
      ...(annualRateBps !== undefined ? { annualRateBps } : {}),
      ...(logo !== undefined && isSafeAccountLogo(logo) ? { logo } : {}),
    };

    setSaving(true);
    setError(null);
    try {
      await onSave(account);
      onClose();
    } catch {
      setError(t('acc.nameRequired'));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async (): Promise<void> => {
    if (saving || initialAccount === null || onDelete === undefined) return;
    setSaving(true);
    setError(null);
    try {
      await onDelete(initialAccount.id);
      onClose();
    } catch {
      setError(t('acc.deleteError'));
    } finally {
      setSaving(false);
    }
  };

  const handleLogoFileChange = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file === undefined) return;
    setUploadingLogo(true);
    setError(null);
    try {
      const res = await compressAccountLogoFile(file);
      if (res.ok) {
        setLogo(res.dataUrl);
      } else {
        setError(t('acc.logoError'));
      }
    } catch {
      setError(t('acc.logoError'));
    } finally {
      setUploadingLogo(false);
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
            {isEditing ? t('acc.editTitle') : t('acc.newTitle')}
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
          {/* Logo upload & quick icon presets */}
          <div className="space-y-2.5 rounded-2xl border p-3.5" style={{ borderColor: 'var(--app-border)', backgroundColor: 'var(--app-elevated)' }}>
            <p className="text-sm font-medium" style={{ color: 'var(--app-text)' }}>
              {t('acc.logoLabel')}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <AccountLogo kind={kind} logo={logo} size="lg" />
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor={logoFileId}
                  className="app-focus ease-craft inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--app-card)',
                    borderColor: 'var(--app-border)',
                    color: 'var(--app-text)',
                  }}
                >
                  <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{uploadingLogo ? t('debt.saving') : t('acc.logoUploadBtn')}</span>
                </label>
                <input
                  id={logoFileId}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  disabled={saving || uploadingLogo}
                  onChange={(event) => {
                    void handleLogoFileChange(event);
                  }}
                />
                {logo !== undefined && (
                  <button
                    type="button"
                    disabled={saving || uploadingLogo}
                    onClick={() => setLogo(undefined)}
                    className="app-focus min-h-[44px] rounded-xl border px-3 py-2 text-xs font-medium"
                    style={{
                      backgroundColor: 'var(--app-card)',
                      borderColor: 'var(--app-border)',
                      color: 'var(--app-sec)',
                    }}
                  >
                    {t('acc.logoRemoveBtn')}
                  </button>
                )}
              </div>
            </div>
            <p className="text-xs" style={{ color: 'var(--app-sec)' }}>
              {t('acc.logoHint')}
            </p>
            <div className="space-y-1.5 pt-1">
              <p className="text-xs font-medium" style={{ color: 'var(--app-sec)' }}>
                {t('acc.logoPresetsLabel')}
              </p>
              <div className="grid grid-cols-5 gap-2">
                {ACCOUNT_LOGO_PRESETS.map(({ key, icon: PresetIcon }) => {
                  const selected = logo === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={selected}
                      aria-label={key.replace('preset:', '')}
                      onClick={() => setLogo(key)}
                      className="app-focus ease-craft flex min-h-[44px] items-center justify-center rounded-xl"
                      style={{
                        backgroundColor: 'var(--app-card)',
                        border: selected ? '2px solid var(--app-text)' : '1px solid var(--app-border)',
                        color: selected ? 'var(--app-hero-ink)' : 'var(--app-sec)',
                      }}
                    >
                      <PresetIcon size={18} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={nameId}
              className="block text-sm font-medium"
              style={{ color: 'var(--app-text)' }}
            >
              {t('acc.nameLabel')}
            </label>
            <input
              id={nameId}
              type="text"
              placeholder={t('acc.namePlaceholder')}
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
                htmlFor={kindId}
                className="block text-sm font-medium"
                style={{ color: 'var(--app-text)' }}
              >
                {t('acc.kindLabel')}
              </label>
              <select
                id={kindId}
                value={kind}
                onChange={(event) => {
                  setKind(event.target.value as AccountKind);
                  setError(null);
                }}
                className="app-focus min-h-[44px] w-full rounded-xl border px-3.5 py-2.5 text-sm"
                style={{
                  backgroundColor: 'var(--app-bg)',
                  borderColor: 'var(--app-border)',
                  color: 'var(--app-text)',
                }}
              >
                {ACCOUNT_KIND_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {t(opt.labelKey)}
                  </option>
                ))}
              </select>
            </div>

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
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={balanceId}
              className="block text-sm font-medium"
              style={{ color: 'var(--app-text)' }}
            >
              {t('acc.initialBalanceLabel')}
            </label>
            <input
              id={balanceId}
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={initialBalanceInput}
              onChange={(event) => {
                setInitialBalanceInput(event.target.value);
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

          {kind === 'credit_card' && (
            <div className="space-y-3 rounded-xl border p-3.5" style={{ borderColor: 'var(--app-border)', backgroundColor: 'var(--app-elevated)' }}>
              <div className="space-y-1.5">
                <label
                  htmlFor={limitId}
                  className="block text-sm font-medium"
                  style={{ color: 'var(--app-text)' }}
                >
                  {t('acc.creditLimitLabel')}
                </label>
                <input
                  id={limitId}
                  type="text"
                  inputMode="decimal"
                  placeholder="0"
                  value={creditLimitInput}
                  onChange={(event) => {
                    setCreditLimitInput(event.target.value);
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

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor={cutoffId}
                    className="block text-sm font-medium"
                    style={{ color: 'var(--app-text)' }}
                  >
                    {t('acc.cutoffDayLabel')}
                  </label>
                  <input
                    id={cutoffId}
                    type="number"
                    min={1}
                    max={31}
                    inputMode="numeric"
                    placeholder="15"
                    value={cutoffDayInput}
                    onChange={(event) => {
                      setCutoffDayInput(event.target.value);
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
                    htmlFor={dueId}
                    className="block text-sm font-medium"
                    style={{ color: 'var(--app-text)' }}
                  >
                    {t('acc.dueDayLabel')}
                  </label>
                  <input
                    id={dueId}
                    type="number"
                    min={1}
                    max={31}
                    inputMode="numeric"
                    placeholder="5"
                    value={dueDayInput}
                    onChange={(event) => {
                      setDueDayInput(event.target.value);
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
            </div>
          )}

          {(kind === 'high_yield' || kind === 'investment' || kind === 'debt') && (
            <div className="space-y-1.5">
              <label
                htmlFor={rateId}
                className="block text-sm font-medium"
                style={{ color: 'var(--app-text)' }}
              >
                {t('acc.annualRateLabel')}
              </label>
              <input
                id={rateId}
                type="text"
                inputMode="decimal"
                placeholder="12.0"
                value={annualRateInput}
                onChange={(event) => {
                  setAnnualRateInput(event.target.value);
                  setError(null);
                }}
                className="app-focus tab-nums min-h-[44px] w-full rounded-xl border px-3.5 py-2.5 text-sm"
                style={{
                  backgroundColor: 'var(--app-bg)',
                  borderColor: 'var(--app-border)',
                  color: 'var(--app-text)',
                }}
              />
              <p className="text-xs" style={{ color: 'var(--app-sec)' }}>
                {t('acc.annualRateHint')}
              </p>
            </div>
          )}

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
                {t('acc.deleteConfirm')}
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
                {t('acc.saveAccountBtn')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

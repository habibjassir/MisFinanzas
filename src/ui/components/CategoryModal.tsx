import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertCircle, Trash2, X } from 'lucide-react';
import { fromMinorUnits, toMinorUnits } from '../../domain/index.js';
import type { CurrencyDecimals, CurrencyDef } from '../../domain/index.js';
import { getTranslator, type TranslationKey } from '../../i18n/index.js';
import type { AppLocale, CategoryColorKey, CategoryDef } from '../../storage/types.js';
import {
  DEFAULT_ICON_ID_BY_COLOR,
  ICON_GROUPS,
  parseCategoryIconKey,
  type IconGroupId,
} from '../data/iconCatalog.js';
import { useFocusTrap } from '../hooks/useFocusTrap.js';
import { CategoryIcon } from './CategoryIcon.js';

export interface CategoryModalProps {
  open: boolean;
  initialCategory?: CategoryDef | null;
  defaultKind: 'expense' | 'income';
  baseCurrencyDef: CurrencyDef | undefined;
  locale: AppLocale;
  onClose: () => void;
  onSave: (category: CategoryDef) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}

const COLOR_OPTIONS: readonly { readonly key: CategoryColorKey; readonly labelKey: TranslationKey }[] = [
  { key: 'food', labelKey: 'cat.food' },
  { key: 'traffic', labelKey: 'cat.traffic' },
  { key: 'housing', labelKey: 'cat.housing' },
  { key: 'home', labelKey: 'cat.home' },
  { key: 'shopping', labelKey: 'cat.shopping' },
  { key: 'health', labelKey: 'cat.health' },
  { key: 'fun', labelKey: 'cat.fun' },
  { key: 'subs', labelKey: 'cat.subs' },
  { key: 'salary', labelKey: 'cat.salary' },
  { key: 'invest', labelKey: 'cat.invest' },
  { key: 'other', labelKey: 'cat.other' },
];

const GROUP_LABEL_KEYS: Record<IconGroupId, TranslationKey> = {
  food: 'iconGroup.food',
  transport: 'iconGroup.transport',
  home: 'iconGroup.home',
  shopping: 'iconGroup.shopping',
  health: 'iconGroup.health',
  fun: 'iconGroup.fun',
  family: 'iconGroup.family',
  finance: 'iconGroup.finance',
};

function findGroupForIconKey(iconKey: string | undefined): IconGroupId {
  const parsed = parseCategoryIconKey(iconKey);
  if (parsed.type === 'emoji') {
    const match = ICON_GROUPS.find((g) => g.emojis.includes(parsed.value));
    return match?.id ?? 'food';
  }
  if (parsed.type === 'lucide') {
    const match = ICON_GROUPS.find((g) => g.icons.some((entry) => entry.id === parsed.value));
    return match?.id ?? 'food';
  }
  return 'food';
}

function parseOptionalMajor(raw: string, decimals: CurrencyDecimals): number | null | undefined {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (cleaned.length === 0) return undefined;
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
  if (!Number.isFinite(value) || value < 0) return null;
  return value;
}

export function CategoryModal({
  open,
  initialCategory = null,
  defaultKind,
  baseCurrencyDef,
  locale,
  onClose,
  onSave,
  onDelete,
}: CategoryModalProps) {
  const t = useMemo(() => getTranslator(locale), [locale]);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);
  const titleId = useId();
  const nameId = useId();
  const budgetId = useId();

  const [name, setName] = useState('');
  const [kind, setKind] = useState<'expense' | 'income'>(defaultKind);
  const [colorKey, setColorKey] = useState<CategoryColorKey>(
    defaultKind === 'income' ? 'salary' : 'other',
  );
  const [iconKey, setIconKey] = useState<string | undefined>(undefined);
  const [pickerTab, setPickerTab] = useState<'icons' | 'emojis'>('icons');
  const [activeGroup, setActiveGroup] = useState<IconGroupId>('food');
  const [budgetInput, setBudgetInput] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isEditing = initialCategory !== null;

  useEffect(() => {
    if (!open) return;
    if (initialCategory !== null) {
      const initialLabel =
        initialCategory.customName ??
        (initialCategory.nameKey !== undefined
          ? t(initialCategory.nameKey as TranslationKey)
          : initialCategory.id);
      const parsed = parseCategoryIconKey(initialCategory.iconKey);
      setName(initialLabel);
      setKind(initialCategory.kind);
      setColorKey(initialCategory.colorKey);
      setIconKey(initialCategory.iconKey);
      setPickerTab(parsed.type === 'emoji' ? 'emojis' : 'icons');
      setActiveGroup(
        findGroupForIconKey(
          initialCategory.iconKey ?? `lucide:${DEFAULT_ICON_ID_BY_COLOR[initialCategory.colorKey]}`,
        ),
      );
      if (initialCategory.budgetMinor !== undefined && baseCurrencyDef !== undefined) {
        setBudgetInput(
          String(
            fromMinorUnits(
              { minorUnits: initialCategory.budgetMinor, currency: baseCurrencyDef.code },
              baseCurrencyDef,
            ),
          ),
        );
      } else {
        setBudgetInput(
          initialCategory.budgetMinor !== undefined ? String(initialCategory.budgetMinor) : '',
        );
      }
    } else {
      const fallbackColor: CategoryColorKey = defaultKind === 'income' ? 'salary' : 'other';
      setName('');
      setKind(defaultKind);
      setColorKey(fallbackColor);
      setIconKey(undefined);
      setPickerTab('icons');
      setActiveGroup(defaultKind === 'income' ? 'finance' : 'food');
      setBudgetInput('');
    }
    setConfirmingDelete(false);
    setError(null);
    setSaving(false);
  }, [open, initialCategory, defaultKind, baseCurrencyDef, t]);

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

  const effectiveIconKey = iconKey ?? `lucide:${DEFAULT_ICON_ID_BY_COLOR[colorKey]}`;
  const currentGroup = ICON_GROUPS.find((g) => g.id === activeGroup) ?? ICON_GROUPS[0]!;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;

    const trimmedName = name.trim();
    if (trimmedName.length === 0) {
      setError(t('catModal.errorInvalid'));
      return;
    }

    let budgetMinor: number | undefined;
    if (kind === 'expense' && budgetInput.trim().length > 0) {
      const decimals: CurrencyDecimals = baseCurrencyDef?.decimals ?? 0;
      const parsedBudget = parseOptionalMajor(budgetInput, decimals);
      if (parsedBudget === null) {
        setError(t('catModal.errorInvalid'));
        return;
      }
      if (parsedBudget !== undefined) {
        budgetMinor =
          baseCurrencyDef !== undefined
            ? toMinorUnits(parsedBudget, baseCurrencyDef).minorUnits
            : Math.round(parsedBudget);
      }
    }

    const defaultTranslated =
      initialCategory?.nameKey !== undefined ? t(initialCategory.nameKey as TranslationKey) : null;
    const keepNameKey =
      initialCategory !== null &&
      initialCategory.nameKey !== undefined &&
      initialCategory.customName === undefined &&
      trimmedName === defaultTranslated;

    const category: CategoryDef = {
      id: initialCategory?.id ?? `cat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      ...(keepNameKey && initialCategory.nameKey !== undefined
        ? { nameKey: initialCategory.nameKey }
        : { customName: trimmedName }),
      kind,
      colorKey,
      ...(iconKey !== undefined ? { iconKey } : {}),
      ...(budgetMinor !== undefined ? { budgetMinor } : {}),
    };

    setSaving(true);
    setError(null);
    try {
      await onSave(category);
      onClose();
    } catch {
      setError(t('catModal.errorInvalid'));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async (): Promise<void> => {
    if (saving || initialCategory === null || onDelete === undefined) return;
    setSaving(true);
    setError(null);
    try {
      await onDelete(initialCategory.id);
      onClose();
    } catch {
      setError(t('catModal.deleteError'));
    } finally {
      setSaving(false);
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
          <div className="flex items-center gap-3">
            <CategoryIcon colorKey={colorKey} iconKey={iconKey} size="sm" />
            <h2 id={titleId} className="text-base font-semibold" style={{ color: 'var(--app-text)' }}>
              {isEditing ? t('catModal.editTitle') : t('catModal.newTitle')}
            </h2>
          </div>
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
          <div className="space-y-1.5">
            <label
              htmlFor={nameId}
              className="block text-sm font-medium"
              style={{ color: 'var(--app-text)' }}
            >
              {t('catModal.nameLabel')}
            </label>
            <input
              id={nameId}
              type="text"
              placeholder={t('catModal.namePlaceholder')}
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

          <div className="space-y-1.5">
            <p className="text-sm font-medium" style={{ color: 'var(--app-text)' }}>
              {t('catModal.kindLabel')}
            </p>
            <div
              className="grid grid-cols-2 gap-1.5 rounded-2xl p-1"
              style={{ backgroundColor: 'var(--app-elevated)' }}
            >
              {(['expense', 'income'] as const).map((option) => {
                const active = kind === option;
                return (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setKind(option);
                      setError(null);
                    }}
                    className="app-focus ease-craft min-h-[44px] rounded-xl text-sm font-semibold"
                    style={{
                      backgroundColor: active ? 'var(--app-card)' : 'transparent',
                      color: active ? 'var(--app-text)' : 'var(--app-sec)',
                    }}
                  >
                    {option === 'expense' ? t('catModal.kindExpense') : t('catModal.kindIncome')}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pastel color dots */}
          <div className="space-y-2">
            <p className="text-sm font-medium" style={{ color: 'var(--app-text)' }}>
              {t('catModal.colorLabel')}
            </p>
            <div className="flex flex-wrap gap-2">
              {COLOR_OPTIONS.map((opt) => {
                const selected = colorKey === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={selected}
                    aria-label={t(opt.labelKey)}
                    onClick={() => setColorKey(opt.key)}
                    className="app-focus ease-craft inline-flex h-11 w-11 items-center justify-center rounded-full"
                    style={{
                      backgroundColor: `var(--cat-${opt.key}-bg)`,
                      border: selected ? '2.5px solid var(--app-text)' : '2px solid transparent',
                    }}
                  >
                    <span
                      className="h-4 w-4 rounded-full"
                      style={{ backgroundColor: `var(--cat-${opt.key}-badge)` }}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Icon / Emoji categorized picker */}
          <div className="space-y-2.5">
            <p className="text-sm font-medium" style={{ color: 'var(--app-text)' }}>
              {t('catModal.iconLabel')}
            </p>

            <div
              className="grid grid-cols-2 gap-1 rounded-2xl p-1"
              style={{ backgroundColor: 'var(--app-elevated)' }}
            >
              {(['icons', 'emojis'] as const).map((tab) => {
                const active = pickerTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setPickerTab(tab)}
                    className="app-focus ease-craft min-h-[40px] rounded-xl text-xs font-semibold"
                    style={{
                      backgroundColor: active ? 'var(--app-card)' : 'transparent',
                      color: active ? 'var(--app-text)' : 'var(--app-sec)',
                    }}
                  >
                    {tab === 'icons' ? t('catModal.tabIcons') : t('catModal.tabEmojis')}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {ICON_GROUPS.map((group) => {
                const active = activeGroup === group.id;
                return (
                  <button
                    key={group.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setActiveGroup(group.id)}
                    className="app-focus ease-craft min-h-[36px] rounded-full border px-3 py-1 text-xs font-medium"
                    style={{
                      backgroundColor: active ? 'var(--app-hero-bg)' : 'var(--app-elevated)',
                      borderColor: active ? 'var(--app-hero-bg)' : 'var(--app-border)',
                      color: active ? 'var(--app-hero-fg)' : 'var(--app-text)',
                    }}
                  >
                    {t(GROUP_LABEL_KEYS[group.id])}
                  </button>
                );
              })}
            </div>

            <div
              className="grid grid-cols-5 gap-2 rounded-2xl border p-2.5"
              style={{
                backgroundColor: 'var(--app-bg)',
                borderColor: 'var(--app-border)',
              }}
            >
              {pickerTab === 'icons'
                ? currentGroup.icons.map(({ id, icon: IconComp }) => {
                    const key = `lucide:${id}`;
                    const selected = effectiveIconKey === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={selected}
                        aria-label={id}
                        onClick={() => setIconKey(key)}
                        className="app-focus ease-craft flex min-h-[44px] items-center justify-center rounded-xl"
                        style={{
                          backgroundColor: selected ? `var(--cat-${colorKey}-bg)` : 'var(--app-card)',
                          border: selected ? '2px solid var(--app-text)' : '1px solid var(--app-border)',
                          color: 'var(--app-text)',
                        }}
                      >
                        <IconComp size={18} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    );
                  })
                : currentGroup.emojis.map((emoji) => {
                    const key = `emoji:${emoji}`;
                    const selected = effectiveIconKey === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={selected}
                        aria-label={emoji}
                        onClick={() => setIconKey(key)}
                        className="app-focus ease-craft flex min-h-[44px] items-center justify-center rounded-xl text-xl leading-none"
                        style={{
                          backgroundColor: selected ? `var(--cat-${colorKey}-bg)` : 'var(--app-card)',
                          border: selected ? '2px solid var(--app-text)' : '1px solid var(--app-border)',
                        }}
                      >
                        <span aria-hidden="true">{emoji}</span>
                      </button>
                    );
                  })}
            </div>
          </div>

          {kind === 'expense' && (
            <div className="space-y-1.5">
              <label
                htmlFor={budgetId}
                className="block text-sm font-medium"
                style={{ color: 'var(--app-text)' }}
              >
                {t('catModal.budgetLabel')}
                {baseCurrencyDef !== undefined ? ` (${baseCurrencyDef.code})` : ''}
              </label>
              <input
                id={budgetId}
                type="text"
                inputMode="decimal"
                placeholder="0"
                value={budgetInput}
                onChange={(event) => {
                  setBudgetInput(event.target.value);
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
                {t('catModal.budgetHint')}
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
                {t('catModal.deleteConfirm')}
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
                {saving ? t('catModal.saving') : t('catModal.saveBtn')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

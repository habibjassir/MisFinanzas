import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Calendar,
  Home,
  PieChart,
  Plus,
  Settings,
  Target,
  Wallet,
  Wifi,
  WifiOff,
  type LucideIcon,
} from 'lucide-react';
import type { CurrencyCode } from '../domain/index.js';
import { getTranslator, type TranslationKey } from '../i18n/index.js';
import type { AppLocale, OptionalModuleId } from '../storage/types.js';

export type AppTab = 'home' | 'calendar' | 'accounts' | 'budget' | 'charts' | 'settings';

export interface AppShellProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenQuickEntry: () => void;
  locale: AppLocale;
  baseCurrency: CurrencyCode;
  hiddenModules: readonly OptionalModuleId[];
  children: ReactNode;
}

interface NavItem {
  readonly id: AppTab;
  readonly labelKey: TranslationKey;
  readonly icon: LucideIcon;
}

const PRIMARY_NAV_ITEMS: readonly NavItem[] = [
  { id: 'home', labelKey: 'nav.home', icon: Home },
  { id: 'calendar', labelKey: 'nav.calendar', icon: Calendar },
  { id: 'accounts', labelKey: 'nav.accounts', icon: Wallet },
  { id: 'budget', labelKey: 'nav.budget', icon: Target },
  { id: 'charts', labelKey: 'nav.charts', icon: PieChart },
];

function BrandGlyph() {
  return (
    <span
      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
      style={{ backgroundColor: 'var(--app-hero-bg)', color: 'var(--app-accent)' }}
      aria-hidden="true"
    >
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <circle cx="9.5" cy="12" r="5.5" fill="currentColor" fillOpacity="0.92" />
        <circle
          cx="14.75"
          cy="12"
          r="5"
          fill="var(--app-hero-fg)"
          fillOpacity="0.88"
        />
      </svg>
    </span>
  );
}

export function AppShell({
  activeTab,
  onSelectTab,
  onOpenQuickEntry,
  locale,
  baseCurrency,
  hiddenModules,
  children,
}: AppShellProps) {
  const t = useMemo(() => getTranslator(locale), [locale]);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const visiblePrimaryItems = useMemo(
    () =>
      PRIMARY_NAV_ITEMS.filter(
        (item) => !(item.id === 'charts' && hiddenModules.includes('charts')),
      ),
    [hiddenModules],
  );

  const statusLabel = isOnline ? t('app.online') : t('app.offline');
  const StatusIcon = isOnline ? Wifi : WifiOff;

  return (
    <div
      className="flex min-h-[100dvh] w-full flex-col md:flex-row"
      style={{ backgroundColor: 'var(--app-bg)', color: 'var(--app-text)' }}
    >
      {/* Desktop sidebar */}
      <aside
        className="hidden md:sticky md:top-0 md:flex md:h-[100dvh] md:w-[244px] md:shrink-0 md:flex-col md:justify-between md:border-r md:px-4 md:py-5"
        style={{
          backgroundColor: 'var(--app-card)',
          borderColor: 'var(--app-border)',
        }}
      >
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex min-w-0 items-center gap-2.5">
              <BrandGlyph />
              <span
                className="truncate text-base font-bold tracking-tight"
                style={{ color: 'var(--app-text)' }}
              >
                {t('app.name')}
              </span>
            </div>
            <span
              className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold tab-nums"
              style={{
                backgroundColor: 'var(--app-elevated)',
                color: 'var(--app-sec)',
              }}
            >
              {baseCurrency}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenQuickEntry}
            className="btn-accent app-focus inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold"
          >
            <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
            <span>{t('nav.quickEntry')}</span>
          </button>

          <nav aria-label={t('app.name')} className="space-y-1">
            {visiblePrimaryItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className="app-focus ease-craft flex min-h-[44px] w-full items-center gap-3 rounded-2xl px-3.5 text-left text-sm"
                  style={{
                    backgroundColor: isActive ? 'var(--app-elevated)' : 'transparent',
                    color: isActive ? 'var(--app-text)' : 'var(--app-sec)',
                    fontWeight: isActive ? 600 : 500,
                  }}
                >
                  <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
                  <span className="truncate">{t(item.labelKey)}</span>
                </button>
              );
            })}

            <div
              className="my-2 border-t"
              style={{ borderColor: 'var(--app-border)' }}
              aria-hidden="true"
            />

            <button
              type="button"
              onClick={() => onSelectTab('settings')}
              aria-current={activeTab === 'settings' ? 'page' : undefined}
              className="app-focus ease-craft flex min-h-[44px] w-full items-center gap-3 rounded-2xl px-3.5 text-left text-sm"
              style={{
                backgroundColor:
                  activeTab === 'settings' ? 'var(--app-elevated)' : 'transparent',
                color: activeTab === 'settings' ? 'var(--app-text)' : 'var(--app-sec)',
                fontWeight: activeTab === 'settings' ? 600 : 500,
              }}
            >
              <Settings size={18} strokeWidth={1.75} aria-hidden="true" />
              <span className="truncate">{t('nav.settings')}</span>
            </button>
          </nav>
        </div>

        <footer
          className="space-y-2 border-t px-1 pt-4 text-xs"
          style={{ borderColor: 'var(--app-border)', color: 'var(--app-muted)' }}
        >
          <p className="leading-snug">{t('app.privateSpace')}</p>
          <div className="inline-flex items-center gap-1.5 font-medium" role="status">
            <StatusIcon
              size={14}
              strokeWidth={1.75}
              style={{ color: isOnline ? 'var(--app-pos)' : 'var(--app-warn)' }}
              aria-hidden="true"
            />
            <span style={{ color: 'var(--app-sec)' }}>{statusLabel}</span>
          </div>
        </footer>
      </aside>

      {/* Mobile header */}
      <header
        className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b px-4 py-2 md:hidden"
        style={{
          backgroundColor: 'var(--app-card)',
          borderColor: 'var(--app-border)',
        }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <BrandGlyph />
          <div className="min-w-0">
            <p
              className="truncate text-sm font-bold leading-tight"
              style={{ color: 'var(--app-text)' }}
            >
              {t('app.name')}
            </p>
            <p
              className="inline-flex items-center gap-1 text-[11px] font-medium"
              style={{ color: 'var(--app-sec)' }}
              role="status"
            >
              <StatusIcon
                size={12}
                strokeWidth={1.75}
                style={{ color: isOnline ? 'var(--app-pos)' : 'var(--app-warn)' }}
                aria-hidden="true"
              />
              <span>{statusLabel}</span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onSelectTab('settings')}
          aria-label={t('nav.settings')}
          aria-current={activeTab === 'settings' ? 'page' : undefined}
          className="app-focus ease-craft inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full"
          style={{
            backgroundColor:
              activeTab === 'settings' ? 'var(--app-elevated)' : 'transparent',
            color: 'var(--app-text)',
          }}
        >
          <Settings size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </header>

      {/* Main scrollable content */}
      <main className="min-w-0 flex-1 overflow-x-clip px-4 pb-36 pt-4 md:px-8 md:py-6">
        <div className="mx-auto w-full max-w-5xl">{children}</div>
      </main>

      {/* Mobile floating quick entry pill (only on entry views to avoid covering controls) */}
      {(activeTab === 'home' || activeTab === 'calendar') && (
        <div className="pointer-events-none fixed bottom-20 right-4 z-30 md:hidden">
          <button
            type="button"
            onClick={onOpenQuickEntry}
            className="btn-accent app-focus pointer-events-auto inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 text-sm font-semibold"
          >
            <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
            <span>{t('nav.quickEntry')}</span>
          </button>
        </div>
      )}

      {/* Mobile bottom navigation bar */}
      <nav
        aria-label={t('app.name')}
        className="fixed inset-x-0 bottom-0 z-30 flex items-stretch justify-around border-t px-1 pb-[env(safe-area-inset-bottom)] md:hidden"
        style={{
          backgroundColor: 'var(--app-card)',
          borderColor: 'var(--app-border)',
        }}
      >
        {visiblePrimaryItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className="app-focus ease-craft flex min-h-[56px] min-w-[44px] flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[11px]"
              style={{
                color: isActive ? 'var(--app-text)' : 'var(--app-sec)',
                fontWeight: isActive ? 600 : 500,
              }}
            >
              <span
                className="inline-flex h-7 w-10 items-center justify-center rounded-full"
                style={{
                  backgroundColor: isActive ? 'var(--app-elevated)' : 'transparent',
                }}
                aria-hidden="true"
              >
                <Icon size={18} strokeWidth={1.75} />
              </span>
              <span className="max-w-full truncate">{t(item.labelKey)}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

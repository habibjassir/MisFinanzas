import {
  Banknote,
  CreditCard,
  Landmark,
  PiggyBank,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { AccountKind } from '../../domain/index.js';
import { resolveAccountPresetIcon } from '../data/iconCatalog.js';
import { isRasterAccountLogo } from '../utils/imageCompress.js';

export interface AccountLogoProps {
  kind: AccountKind;
  logo?: string | undefined;
  size?: 'sm' | 'md' | 'lg';
}

const DEFAULT_KIND_ICON: Record<AccountKind, LucideIcon> = {
  cash: Banknote,
  bank: Landmark,
  high_yield: PiggyBank,
  investment: TrendingUp,
  credit_card: CreditCard,
  debt: Wallet,
};

const SIZE_MAP = {
  sm: { box: 'h-9 w-9', icon: 16 },
  md: { box: 'h-10 w-10', icon: 18 },
  lg: { box: 'h-12 w-12', icon: 22 },
} as const;

export function AccountLogo({ kind, logo, size = 'md' }: AccountLogoProps) {
  const dimensions = SIZE_MAP[size];

  if (isRasterAccountLogo(logo)) {
    return (
      <span
        className={`inline-flex shrink-0 overflow-hidden rounded-full border ${dimensions.box}`}
        style={{
          borderColor: 'var(--app-border)',
          backgroundColor: 'var(--app-card)',
        }}
        aria-hidden="true"
      >
        <img src={logo} alt="" className="h-full w-full object-cover" />
      </span>
    );
  }

  const presetIcon = resolveAccountPresetIcon(logo);
  const Icon = presetIcon ?? DEFAULT_KIND_ICON[kind];

  return (
    <span
      className={`bubble-icon-badge shrink-0 rounded-full ${dimensions.box}`}
      style={{
        backgroundColor: 'var(--app-elevated)',
        color: 'var(--app-hero-ink)',
      }}
      aria-hidden="true"
    >
      <Icon size={dimensions.icon} strokeWidth={1.75} />
    </span>
  );
}

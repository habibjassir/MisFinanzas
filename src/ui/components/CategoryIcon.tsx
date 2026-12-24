import {
  Banknote,
  Car,
  CirclePlus,
  HeartPulse,
  Home,
  ShoppingBag,
  Smile,
  TrendingUp,
  Tv,
  Utensils,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { CategoryColorKey } from '../../storage/types.js';
import { parseCategoryIconKey, resolveLucideIcon } from '../data/iconCatalog.js';

export interface CategoryIconProps {
  colorKey: CategoryColorKey;
  iconKey?: string | undefined;
  size?: 'sm' | 'md' | 'lg';
}

const ICON_MAP: Record<CategoryColorKey, LucideIcon> = {
  food: Utensils,
  traffic: Car,
  housing: Home,
  home: Zap,
  shopping: ShoppingBag,
  health: HeartPulse,
  fun: Smile,
  subs: Tv,
  salary: Banknote,
  invest: TrendingUp,
  other: CirclePlus,
};

const SIZE_STYLES = {
  sm: { box: 'w-9 h-9', icon: 16, emoji: '1.05rem' },
  md: { box: 'w-11 h-11', icon: 18, emoji: '1.25rem' },
  lg: { box: 'w-12 h-12', icon: 20, emoji: '1.4rem' },
} as const;

export function CategoryIcon({ colorKey, iconKey, size = 'md' }: CategoryIconProps) {
  const dimensions = SIZE_STYLES[size];
  const parsed = parseCategoryIconKey(iconKey);

  if (parsed.type === 'emoji') {
    return (
      <span
        className={`bubble-icon-badge shrink-0 ${dimensions.box}`}
        style={{
          borderRadius: '9999px',
          backgroundColor: `var(--cat-${colorKey}-badge)`,
          fontSize: dimensions.emoji,
          lineHeight: 1,
        }}
        aria-hidden="true"
      >
        <span>{parsed.value}</span>
      </span>
    );
  }

  const Icon = parsed.type === 'lucide' ? resolveLucideIcon(parsed.value) : ICON_MAP[colorKey];

  return (
    <span
      className={`bubble-icon-badge shrink-0 ${dimensions.box}`}
      style={{
        borderRadius: '9999px',
        backgroundColor: `var(--cat-${colorKey}-badge)`,
        color: 'var(--app-card)',
      }}
      aria-hidden="true"
    >
      <Icon size={dimensions.icon} strokeWidth={1.75} />
    </span>
  );
}

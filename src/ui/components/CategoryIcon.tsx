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

export interface CategoryIconProps {
  colorKey: CategoryColorKey;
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
  sm: { box: 'w-9 h-9', icon: 16 },
  md: { box: 'w-11 h-11', icon: 18 },
  lg: { box: 'w-12 h-12', icon: 20 },
} as const;

export function CategoryIcon({ colorKey, size = 'md' }: CategoryIconProps) {
  const Icon = ICON_MAP[colorKey];
  const dimensions = SIZE_STYLES[size];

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

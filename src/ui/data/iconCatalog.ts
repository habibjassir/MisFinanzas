import {
  Activity,
  Apple,
  Baby,
  BadgeDollarSign,
  Banknote,
  Bed,
  Bike,
  BookOpen,
  Briefcase,
  Building2,
  Bus,
  Calculator,
  Camera,
  Car,
  Cat,
  CirclePlus,
  Coffee,
  Coins,
  CreditCard,
  Dog,
  Droplets,
  Dumbbell,
  Film,
  Flame,
  Fuel,
  Gamepad2,
  Gift,
  GraduationCap,
  Heart,
  HeartPulse,
  Home,
  Lamp,
  Landmark,
  Laptop,
  Leaf,
  MapPin,
  Music,
  Package,
  Palette,
  PawPrint,
  Percent,
  Phone,
  PiggyBank,
  Pill,
  Pizza,
  Plane,
  Receipt,
  Repeat,
  Sandwich,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smile,
  Sparkles,
  Stethoscope,
  Store,
  Tag,
  Ticket,
  TrainFront,
  TrendingUp,
  Trophy,
  Truck,
  Tv,
  Umbrella,
  Users,
  Utensils,
  UtensilsCrossed,
  Wallet,
  Watch,
  Wifi,
  Wine,
  Wrench,
  Zap,
  ShieldCheck,
  CakeSlice,
  Soup,
  Navigation,
  Glasses,
  Thermometer,
  Gem,
  type LucideIcon,
} from 'lucide-react';
import type { CategoryColorKey } from '../../storage/types.js';

export type IconGroupId =
  | 'food'
  | 'transport'
  | 'home'
  | 'shopping'
  | 'health'
  | 'fun'
  | 'family'
  | 'finance';

export interface CuratedIconEntry {
  readonly id: string;
  readonly icon: LucideIcon;
}

export interface IconGroupDef {
  readonly id: IconGroupId;
  readonly icons: readonly CuratedIconEntry[];
  readonly emojis: readonly string[];
}

export interface AccountPresetDef {
  readonly key: string; // e.g. 'preset:bank'
  readonly icon: LucideIcon;
}

export const ICON_GROUPS: readonly IconGroupDef[] = [
  {
    id: 'food',
    icons: [
      { id: 'utensils', icon: Utensils },
      { id: 'coffee', icon: Coffee },
      { id: 'pizza', icon: Pizza },
      { id: 'apple', icon: Apple },
      { id: 'sandwich', icon: Sandwich },
      { id: 'soup', icon: Soup },
      { id: 'cake', icon: CakeSlice },
      { id: 'wine', icon: Wine },
      { id: 'dining', icon: UtensilsCrossed },
      { id: 'groceries', icon: ShoppingCart },
    ],
    emojis: ['🍔', '🍕', '☕', '🍎', '🥗', '🍣', '🥐', '🌮', '🍺', '🍰', '🛒'],
  },
  {
    id: 'transport',
    icons: [
      { id: 'car', icon: Car },
      { id: 'bus', icon: Bus },
      { id: 'train', icon: TrainFront },
      { id: 'plane', icon: Plane },
      { id: 'bike', icon: Bike },
      { id: 'fuel', icon: Fuel },
      { id: 'truck', icon: Truck },
      { id: 'navigation', icon: Navigation },
      { id: 'mappin', icon: MapPin },
      { id: 'umbrella', icon: Umbrella },
    ],
    emojis: ['🚗', '🚌', '🚕', '🚇', '✈️', '🚲', '⛽', '🛵', '🅿️', '🗺️', '🚢'],
  },
  {
    id: 'home',
    icons: [
      { id: 'home', icon: Home },
      { id: 'zap', icon: Zap },
      { id: 'droplets', icon: Droplets },
      { id: 'flame', icon: Flame },
      { id: 'wifi', icon: Wifi },
      { id: 'phone', icon: Phone },
      { id: 'wrench', icon: Wrench },
      { id: 'bed', icon: Bed },
      { id: 'lamp', icon: Lamp },
      { id: 'leaf', icon: Leaf },
    ],
    emojis: ['🏠', '⚡', '💧', '🔥', '📶', '📱', '🔧', '🛋️', '🧹', '🪴', '🔑'],
  },
  {
    id: 'shopping',
    icons: [
      { id: 'shopping', icon: ShoppingBag },
      { id: 'shirt', icon: Shirt },
      { id: 'gift', icon: Gift },
      { id: 'tag', icon: Tag },
      { id: 'store', icon: Store },
      { id: 'package', icon: Package },
      { id: 'laptop', icon: Laptop },
      { id: 'watch', icon: Watch },
      { id: 'gem', icon: Gem },
      { id: 'glasses', icon: Glasses },
    ],
    emojis: ['🛍️', '👕', '👟', '🎁', '📦', '💻', '⌚', '💄', '🕶️', '🧴', '💍'],
  },
  {
    id: 'health',
    icons: [
      { id: 'health', icon: HeartPulse },
      { id: 'pill', icon: Pill },
      { id: 'stethoscope', icon: Stethoscope },
      { id: 'activity', icon: Activity },
      { id: 'dumbbell', icon: Dumbbell },
      { id: 'thermometer', icon: Thermometer },
      { id: 'heart', icon: Heart },
      { id: 'shield', icon: ShieldCheck },
      { id: 'smile', icon: Smile },
      { id: 'sparkles', icon: Sparkles },
    ],
    emojis: ['🏥', '💊', '🩺', '🏋️', '🧘', '🦷', '❤️', '🩹', '😴', '🧪', '🧠'],
  },
  {
    id: 'fun',
    icons: [
      { id: 'tv', icon: Tv },
      { id: 'film', icon: Film },
      { id: 'music', icon: Music },
      { id: 'gamepad', icon: Gamepad2 },
      { id: 'ticket', icon: Ticket },
      { id: 'camera', icon: Camera },
      { id: 'palette', icon: Palette },
      { id: 'book', icon: BookOpen },
      { id: 'trophy', icon: Trophy },
      { id: 'repeat', icon: Repeat },
    ],
    emojis: ['🎬', '📺', '🎵', '🎮', '🎟️', '📷', '🎨', '📚', '🎉', '🏖️', '🎭'],
  },
  {
    id: 'family',
    icons: [
      { id: 'users', icon: Users },
      { id: 'baby', icon: Baby },
      { id: 'paw', icon: PawPrint },
      { id: 'dog', icon: Dog },
      { id: 'cat', icon: Cat },
      { id: 'graduation', icon: GraduationCap },
      { id: 'briefcase', icon: Briefcase },
      { id: 'building', icon: Building2 },
      { id: 'calculator', icon: Calculator },
      { id: 'other', icon: CirclePlus },
    ],
    emojis: ['👨‍👩‍👧', '👶', '🐶', '🐱', '🐾', '🎓', '🏫', '💼', '🎂', '🤝', '⭐'],
  },
  {
    id: 'finance',
    icons: [
      { id: 'salary', icon: Banknote },
      { id: 'invest', icon: TrendingUp },
      { id: 'wallet', icon: Wallet },
      { id: 'card', icon: CreditCard },
      { id: 'landmark', icon: Landmark },
      { id: 'piggy', icon: PiggyBank },
      { id: 'coins', icon: Coins },
      { id: 'dollar', icon: BadgeDollarSign },
      { id: 'percent', icon: Percent },
      { id: 'receipt', icon: Receipt },
    ],
    emojis: ['💰', '💵', '💳', '🏦', '📈', '🐷', '🪙', '🧾', '📊', '💸', '🎯'],
  },
];

const LUCIDE_BY_ID = new Map<string, LucideIcon>();
for (const group of ICON_GROUPS) {
  for (const entry of group.icons) {
    LUCIDE_BY_ID.set(entry.id, entry.icon);
  }
}

export const DEFAULT_ICON_ID_BY_COLOR: Readonly<Record<CategoryColorKey, string>> = {
  food: 'utensils',
  traffic: 'car',
  housing: 'home',
  home: 'zap',
  shopping: 'shopping',
  health: 'health',
  fun: 'smile',
  subs: 'tv',
  salary: 'salary',
  invest: 'invest',
  other: 'other',
};

export const ACCOUNT_LOGO_PRESETS: readonly AccountPresetDef[] = [
  { key: 'preset:bank', icon: Landmark },
  { key: 'preset:card', icon: CreditCard },
  { key: 'preset:cash', icon: Banknote },
  { key: 'preset:wallet', icon: Wallet },
  { key: 'preset:savings', icon: PiggyBank },
  { key: 'preset:broker', icon: TrendingUp },
  { key: 'preset:coins', icon: Coins },
  { key: 'preset:shield', icon: ShieldCheck },
  { key: 'preset:briefcase', icon: Briefcase },
  { key: 'preset:home', icon: Home },
];

const ACCOUNT_PRESET_BY_KEY = new Map<string, LucideIcon>(
  ACCOUNT_LOGO_PRESETS.map((entry) => [entry.key, entry.icon]),
);

export type ParsedCategoryIcon =
  | { readonly type: 'emoji'; readonly value: string }
  | { readonly type: 'lucide'; readonly value: string }
  | { readonly type: 'default' };

/** Parses a category `iconKey` (`emoji:<char>` or `lucide:<id>`). */
export function parseCategoryIconKey(iconKey: string | undefined): ParsedCategoryIcon {
  if (iconKey === undefined || iconKey.length === 0) {
    return { type: 'default' };
  }
  if (iconKey.startsWith('emoji:')) {
    const emoji = iconKey.slice('emoji:'.length).trim();
    return emoji.length > 0 ? { type: 'emoji', value: emoji } : { type: 'default' };
  }
  if (iconKey.startsWith('lucide:')) {
    const id = iconKey.slice('lucide:'.length).trim();
    return LUCIDE_BY_ID.has(id) ? { type: 'lucide', value: id } : { type: 'default' };
  }
  return { type: 'default' };
}

/** Resolves a curated Lucide icon ID, falling back to `CirclePlus`. */
export function resolveLucideIcon(id: string): LucideIcon {
  return LUCIDE_BY_ID.get(id) ?? CirclePlus;
}

/** Resolves a `preset:*` account logo key, or `null` when unknown. */
export function resolveAccountPresetIcon(presetKey: string | undefined): LucideIcon | null {
  if (presetKey === undefined) {
    return null;
  }
  return ACCOUNT_PRESET_BY_KEY.get(presetKey) ?? null;
}

import {
  Baby, BookOpen, Briefcase, Bus, Car, ChartLine, Clapperboard, Coffee, Coins, Dumbbell, Ellipsis, Fuel, Gamepad2, Gift,
  HeartPulse, House, Landmark, Laptop, Music, PawPrint, Pill, Plane, Receipt, Shirt, ShoppingBag, ShoppingBasket, Smartphone,
  Store, Users, Utensils, Wifi, Wrench, Zap, type LucideIcon,
} from 'lucide-react';
import type { CATEGORY_ICONS } from '../../shared/categories';
import type { Category } from '../../shared/types';

export const ICONS: Record<(typeof CATEGORY_ICONS)[number], LucideIcon> = {
  utensils: Utensils, coffee: Coffee, basket: ShoppingBasket, bag: ShoppingBag, shirt: Shirt, car: Car, bus: Bus, fuel: Fuel,
  plane: Plane, home: House, bolt: Zap, phone: Smartphone, wifi: Wifi, heart: HeartPulse, pill: Pill, dumbbell: Dumbbell,
  book: BookOpen, gamepad: Gamepad2, film: Clapperboard, music: Music, gift: Gift, baby: Baby, paw: PawPrint, wrench: Wrench,
  briefcase: Briefcase, laptop: Laptop, store: Store, coins: Coins, bank: Landmark, chart: ChartLine, receipt: Receipt,
  users: Users, dots: Ellipsis,
};

export function CategoryIcon({ category, small }: { category?: Pick<Category, 'icon' | 'color'>; small?: boolean }) {
  const Icon = ICONS[category?.icon as keyof typeof ICONS] ?? Ellipsis;
  return (
    <span className={`tile ${small ? 'tile--small' : ''}`} data-color={category?.color ?? 'slate'} aria-hidden="true">
      <Icon size={small ? 16 : 20} strokeWidth={1.75} />
    </span>
  );
}

/** The mark: two beats around a line, one up (income) and one down (expenses). */
export function Logo() {
  return (
    <span className="logo">
      <svg viewBox="0 0 28 24" width="28" height="24" aria-hidden="true" fill="none" strokeWidth="3.4" strokeLinecap="round">
        <path stroke="currentColor" d="M3 12h.01M25 12h.01" />
        <path stroke="var(--income)" d="M10.3 3.5V12" />
        <path stroke="var(--expense)" d="M17.7 12v8.5" />
      </svg>
      Pulsora
    </span>
  );
}

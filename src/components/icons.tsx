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

/**
 * The mark: a letter P built like the pointed arches on Uzbek banknotes, with a second arch as its opening.
 * Source files are in brand/.
 */
export function Logo() {
  return (
    <span className="logo">
      <svg viewBox="11 3.5 42 56.5" width="21" height="28" aria-hidden="true">
        <path
          fill="currentColor"
          fillRule="evenodd"
          d="M11 60V28.5C11 17.2 20.5 10.2 32 3.5C43.5 10.2 53 17.2 53 28.5C53 40.2 44 47.5 32 47.5H24.5V60ZM24.5 34.5V28.5C24.5 24.3 27.6 21.4 32 18.2C36.4 21.4 39.5 24.3 39.5 28.5V34.5Z"
        />
      </svg>
      Pulsora
    </span>
  );
}

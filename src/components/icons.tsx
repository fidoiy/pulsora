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
 * The wordmark: "Pulsora" with a coin for the letter o, in one colour. Source files are in brand/.
 */
export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 6972 1500" role="img" aria-label="Pulsora">
      <path fill="currentColor" d="M0 1464V0H711Q944 0 1076 120Q1207 240 1207 467Q1207 694 1076 814Q944 934 711 934H369V1464ZM369 301V633H633Q733 633 786 594Q838 556 838 467Q838 378 786 340Q733 301 633 301ZM1981 415H2308V1464H1981V1312H1977Q1871 1497 1633 1497Q1478 1497 1386 1399Q1293 1301 1293 1124V415H1620V1020Q1620 1135 1660 1183Q1699 1231 1784 1231Q1981 1231 1981 1022ZM2456 0H2784V1464H2456ZM3443 802Q3514 818 3566 834Q3618 849 3676 877Q3734 905 3770 940Q3807 976 3831 1031Q3855 1086 3855 1155Q3855 1320 3735 1408Q3615 1497 3396 1497Q3259 1497 3157 1468Q3055 1439 2994 1386Q2933 1333 2902 1266Q2871 1199 2867 1116H3175Q3190 1271 3383 1271Q3452 1271 3490 1248Q3527 1225 3527 1181Q3527 1142 3496 1117Q3466 1092 3430 1082Q3395 1071 3308 1052Q3298 1050 3292 1048Q3287 1047 3278 1046Q3270 1044 3263 1042Q3201 1028 3154 1014Q3108 1001 3055 974Q3002 948 2968 916Q2934 884 2911 833Q2888 782 2888 719Q2888 572 3010 478Q3132 383 3347 383Q3468 383 3561 412Q3654 441 3708 492Q3763 542 3792 604Q3820 665 3824 737H3517Q3509 672 3471 640Q3433 608 3355 608Q3287 608 3252 630Q3216 653 3216 692Q3216 704 3218 714Q3220 724 3226 732Q3233 740 3238 746Q3244 751 3258 756Q3271 762 3282 766Q3292 770 3312 774Q3333 779 3348 782Q3364 786 3393 792Q3422 797 3443 802ZM5783 397Q5836 397 5873 405V692H5869Q5805 680 5744 692Q5683 705 5634 739Q5584 773 5554 834Q5523 896 5523 977V1464H5195V415H5523V587H5527Q5566 498 5632 448Q5698 397 5783 397ZM6583 706Q6583 608 6450 608Q6361 608 6316 643Q6272 678 6264 753H5957Q5961 675 5991 610Q6021 545 6079 493Q6137 441 6232 412Q6328 383 6452 383Q6682 383 6796 486Q6911 588 6911 827V1308Q6911 1386 6972 1386V1464Q6885 1497 6782 1497Q6680 1497 6637 1456Q6594 1416 6594 1353H6590Q6536 1415 6448 1456Q6359 1497 6260 1497Q6098 1497 6007 1414Q5916 1331 5916 1196Q5916 1046 6018 963Q6119 880 6315 841Q6460 812 6502 796Q6582 762 6583 706ZM6374 1271Q6474 1271 6528 1216Q6583 1161 6583 1081V954Q6518 979 6415 1001Q6243 1040 6243 1149Q6243 1271 6374 1271Z" />
      <path fill="currentColor" className="logo__coin" d="M3949 940A550 550 0 0 1 5049 940A550 550 0 0 1 3949 940ZM4073 940A426 426 0 0 0 4925 940A426 426 0 0 0 4073 940ZM4135 940A364 364 0 0 1 4863 940A364 364 0 0 1 4135 940Z" />
    </svg>
  );
}

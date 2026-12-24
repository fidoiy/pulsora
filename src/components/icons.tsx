import {
  Baby, BookOpen, Briefcase, Bus, Car, ChartLine, Clapperboard, Coffee, Coins, Dumbbell, Ellipsis, Fuel, Gamepad2, Gift,
  HandCoins, Handshake, HeartPulse, House, Landmark, Laptop, Music, PawPrint, Pill, Plane, Receipt, Shirt, ShoppingBag, ShoppingBasket, Smartphone,
  Store, Users, Utensils, Wifi, Wrench, Zap, type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import type { CATEGORY_ICONS } from '../../shared/categories';
import type { Category } from '../../shared/types';

/** The thickness of the lines of every icon, in pixels of the screen: the same at any size. `LucideProvider` in main.tsx gives it to all of them. */
export const LINE = 1.6;

export const ICONS: Record<(typeof CATEGORY_ICONS)[number], LucideIcon> = {
  utensils: Utensils, coffee: Coffee, basket: ShoppingBasket, bag: ShoppingBag, shirt: Shirt, car: Car, bus: Bus, fuel: Fuel,
  plane: Plane, home: House, bolt: Zap, phone: Smartphone, wifi: Wifi, heart: HeartPulse, pill: Pill, dumbbell: Dumbbell,
  book: BookOpen, gamepad: Gamepad2, film: Clapperboard, music: Music, gift: Gift, baby: Baby, paw: PawPrint, wrench: Wrench,
  briefcase: Briefcase, laptop: Laptop, store: Store, coins: Coins, bank: Landmark, chart: ChartLine, receipt: Receipt,
  users: Users, handshake: Handshake, handcoins: HandCoins, dots: Ellipsis,
};

/**
 * Where the eye sees the middle of a drawing, in units from the middle of its square: between the middle of its outline
 * and that of its weight. A basket is heavy at the bottom, so in the exact middle it looks too low.
 */
const SHIFTED: Record<string, string> = {
  basket: '0 .75 24 24', car: '0 1.2 24 24', bus: '0 .9 24 24', briefcase: '0 -.75 24 24', laptop: '0 .9 24 24', gift: '0 -.6 24 24',
  film: '-.4 -.6 24 24', utensils: '0 -.5 24 24', wifi: '0 -.4 24 24', shirt: '0 -.3 24 24', handshake: '0 -.3 24 24', store: '0 -.3 24 24', coffee: '.3 -.3 24 24',
};

export function CategoryGlyph({ name, size, color }: { name?: string; size: number; color?: string }) {
  const Icon = ICONS[name as keyof typeof ICONS] ?? Ellipsis;
  return <Icon size={size} viewBox={SHIFTED[name ?? ''] ?? '0 0 24 24'} className={color && 'glyph'} data-color={color} aria-hidden="true" />;
}

export function CategoryIcon({ category, small }: { category?: Pick<Category, 'icon' | 'color'>; small?: boolean }) {
  return (
    <span className={`tile ${small ? 'tile--small' : ''}`} data-color={category?.color ?? 'slate'} aria-hidden="true">
      <CategoryGlyph name={category?.icon} size={small ? 16 : 20} />
    </span>
  );
}

/* The wordmark: "Pulsora" with a dollar sign for the letter s, in one colour. Source files are in brand/. */
const PUL = 'M0 1464V0H623Q731 0 818 26Q904 51 970 103Q1035 155 1070 240Q1106 326 1106 438Q1106 587 1043 688Q980 788 874 833Q768 878 623 878H244V1464ZM244 207V669H612Q737 669 800 614Q862 558 862 438Q862 320 800 264Q737 207 612 207ZM1923 417H2138V1464H1923V1329H1918Q1871 1399 1784 1446Q1698 1493 1574 1493Q1420 1493 1323 1403Q1226 1313 1226 1140V417H1443V1079Q1443 1310 1650 1310Q1775 1310 1849 1240Q1923 1171 1923 1054ZM2335 0H2553V1464H2335Z';
const SIGN = 'M3204 831Q3365 869 3429 898Q3576 965 3600 1106Q3605 1136 3605 1169Q3605 1319 3488 1407Q3371 1495 3179 1495Q2936 1495 2815 1393Q2694 1291 2686 1116H2895Q2899 1163 2912 1197Q2926 1231 2956 1262Q2985 1293 3040 1309Q3095 1325 3175 1325Q3279 1325 3334 1283Q3388 1241 3388 1185Q3388 1164 3384 1146Q3380 1128 3370 1114Q3360 1100 3350 1089Q3341 1078 3322 1069Q3304 1060 3290 1054Q3276 1047 3250 1040Q3224 1033 3208 1029Q3191 1025 3160 1018Q3128 1011 3110 1007Q2967 973 2931 961Q2774 908 2734 795Q2719 752 2719 698Q2719 565 2830 477Q2941 389 3132 389Q3335 389 3446 484Q3556 579 3567 725H3358Q3352 690 3340 664Q3328 637 3304 612Q3280 586 3237 572Q3194 559 3134 559Q3039 559 2988 592Q2936 625 2936 682Q2936 704 2942 722Q2948 739 2964 752Q2979 765 2992 774Q3006 783 3036 792Q3066 800 3084 804Q3101 809 3142 818Q3183 826 3204 831ZM3050 215h170V470h-170ZM3050 1420h170V1675h-170Z';
const ORA = 'M5372 393Q5420 393 5466 399V602H5462Q5306 576 5197 670Q5089 763 5089 929V1464H4874V417H5089V614H5094Q5187 393 5372 393ZM6226 692Q6226 559 6038 559Q5910 559 5855 602Q5800 645 5792 747H5583Q5591 585 5703 487Q5814 389 6038 389Q6441 389 6441 755V1253Q6441 1313 6461 1338Q6482 1364 6542 1358V1460Q6482 1482 6417 1482Q6331 1482 6287 1449Q6243 1416 6228 1339H6224Q6172 1411 6083 1453Q5995 1495 5878 1495Q5720 1495 5627 1412Q5534 1330 5534 1196Q5534 1129 5555 1076Q5575 1024 5610 988Q5645 951 5701 923Q5758 895 5819 878Q5881 860 5966 843Q6009 835 6032 830Q6055 825 6087 817Q6120 809 6137 802Q6154 795 6174 784Q6194 773 6203 760Q6213 748 6219 730Q6226 713 6226 692ZM5925 1325Q6062 1325 6144 1258Q6226 1191 6226 1067V909Q6175 945 6007 979Q5870 1009 5811 1053Q5751 1097 5751 1175Q5751 1325 5925 1325ZM3824.5 1342.5Q3966 1495 4209 1495Q4452 1495 4594 1342.5Q4736 1190 4736 942Q4736 694 4594 541.5Q4452 389 4209 389Q3966 389 3824.5 541.5Q3683 694 3683 942Q3683 1190 3824.5 1342.5ZM3898 942Q3898 773 3979 669Q4060 565 4209 565Q4358 565 4439.5 669.5Q4521 774 4521 942Q4521 1109 4439.5 1214Q4358 1319 4209 1319Q4060 1319 3979 1214Q3898 1109 3898 942Z';

/** The whole wordmark, for files */
export const LOGO = PUL + SIGN + ORA;

/** The short logo: the dollar sign from the wordmark. */
export function Mark() {
  return <svg className="mark" viewBox="2686 215 919 1460" aria-hidden="true"><path fill="currentColor" d={SIGN} /></svg>;
}

export function Logo() {
  return <svg className="logo" viewBox="0 0 6542 1500" role="img" aria-label="Pulsora"><path fill="currentColor" d={LOGO} /></svg>;
}

// Every letter by itself, from left to right. A letter with a hole in it is two outlines.
const [P, HOLE_P, U, L] = PUL.split(/(?<=Z)/);
const [R, A, HOLE_A, O, HOLE_O] = ORA.split(/(?<=Z)/);
const LETTERS = [P! + HOLE_P, U!, L!, SIGN, O! + HOLE_O, R!, A! + HOLE_A];

const Letters = () => LETTERS.map((d, i) => <path key={i} fill="currentColor" d={d} data-sign={d === SIGN ? '' : undefined} style={{ '--i': i } as object} />);

/** The wordmark that puts itself together while the app opens. */
export const OpeningLogo = () => <svg className="splash__logo" viewBox="0 0 6542 1500"><Letters /></svg>;

/** A signal that keeps looking for a network. */
export function Signal({ size }: { size: number }) {
  return (
    <svg className="signal" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={(LINE * 24) / size} strokeLinecap="round" aria-hidden="true">
      {['M12 20h.01', 'M8.5 16.43a5 5 0 0 1 7 0', 'M5 12.86a10 10 0 0 1 14 0', 'M2 8.82a15 15 0 0 1 20 0'].map((d, i) => <path key={d} d={d} style={{ '--i': i } as object} />)}
    </svg>
  );
}

/** The logo at the top of a phone. A press runs a wave through its letters and turns the sign over like a coin. A button, because holding a link opens the menu of the browser. */
export function LogoButton({ label, onClick }: { label: string; onClick?: () => void }) {
  const [plays, setPlays] = useState(0);
  return (
    <button type="button" className="header__logo" aria-label={label} onClick={() => { setPlays(plays + 1); onClick?.(); }}>
      {/* A new key starts the animation again. */}
      <svg key={plays} className="logo" data-play={plays ? '' : undefined} viewBox="0 0 6542 1500" aria-hidden="true">
        <Letters />
      </svg>
    </button>
  );
}

/** The logo of the side menu: the sign alone, which turns and makes room for the other letters when the menu opens. */
export function GrowingLogo() {
  return (
    <span className="growing" aria-hidden="true">
      <svg viewBox="0 0 2553 1500"><path fill="currentColor" d={PUL} /></svg>
      <svg className="growing__sign" viewBox="2686 215 919 1460"><path fill="currentColor" d={SIGN} /></svg>
      <svg viewBox="3683 0 2859 1500"><path fill="currentColor" d={ORA} /></svg>
    </span>
  );
}

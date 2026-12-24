import { DollarSign, Euro, JapaneseYen, PoundSterling, RussianRuble, TurkishLira, type LucideIcon } from 'lucide-react';
import { LINE } from './icons';

const SIGNS: Record<string, LucideIcon> = { USD: DollarSign, EUR: Euro, RUB: RussianRuble, TRY: TurkishLira, GBP: PoundSterling, CNY: JapaneseYen };

/** Signs missing among the icons, drawn like them: the s of söm, the tenge, the underlined С of the Kyrgyz som, the dirham of 2025. */
const DRAWN: Record<string, string> = {
  UZS: 'M16.5 8.2C15.6 6.8 14 6 12 6c-2.6 0-4.5 1.2-4.5 3s1.6 2.5 4.5 3 4.5 1.3 4.5 3-1.9 3-4.5 3c-2.1 0-3.8-.9-4.6-2.4',
  KZT: 'M5.5 5h13M5.5 10h13M12 10v10',
  KGS: 'M16.5 6.300A6 6 0 1 0 16.5 13.700M7 20h10',
  AED: 'M8 4v16h3.500a8 8 0 0 0 0-16zM4.5 10h16M4.5 14h16',
};

/** The sign of a currency as a thin line, like every other icon. */
export function CurrencySign({ currency }: { currency: string }) {
  const Icon = SIGNS[currency];
  if (Icon) return <Icon className="currency-sign" size={20} aria-hidden="true" />;
  return (
    <svg className="currency-sign" viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" strokeWidth={(LINE * 24) / 18} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={DRAWN[currency]} />
    </svg>
  );
}

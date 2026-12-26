/**
 * Dates, sums and names of currencies in the language of the page. Chrome does not know Uzbek ("2026 M12"),
 * so those words are here. Digits are grouped in the same way in every language, "1,250,000.50", as they are typed.
 */
const UZ = {
  months: ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'],
  short: ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'],
  weekdays: ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'],
  currencies: {
    UZS: 'O‘zbekiston so‘mi', USD: 'AQSh dollari', EUR: 'Yevro', RUB: 'Rossiya rubli', KZT: 'Qozog‘iston tengesi',
    KGS: 'Qirg‘iziston somi', TRY: 'Turk lirasi', GBP: 'Britaniya funti', CNY: 'Xitoy yuani', AED: 'BAA dirhami',
  } as Record<string, string>,
};
/** Three letters each, so all of them fit under a chart; the browser would write "сент." and "июнь". */
const RU_MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
/** How a thousand, a million, a billion and a trillion are shortened; English does it by itself. */
const SHORT: Record<string, string[]> = { ru: ['тыс.', 'млн', 'млрд', 'трлн'], uz: ['ming', 'mln', 'mlrd', 'trln'] };

/** The same from a million on, for the balance in large type */
const LARGE: Record<string, string[]> = { en: ['Mln', 'Bln', 'Trln'], ru: ['Млн', 'Млрд', 'Трлн'], uz: ['Mln', 'Mlrd', 'Trln'] };

/** The way digits are written in every language */
export const DIGITS = 'en';

export interface DateStyle {
  weekday?: 'short';
  day?: 'numeric';
  month?: 'short' | 'long';
  year?: 'numeric';
  hour?: '2-digit' | 'numeric';
  minute?: '2-digit';
  hourCycle?: 'h23';
}
export interface DateFormat { format: (date: Date | number) => string; formatRange: (from: Date, to: Date) => string }

export function dateFormat(locale: string, style: DateStyle): DateFormat {
  if (locale !== 'uz') {
    const own = new Intl.DateTimeFormat(locale, style);
    // Russian adds "г." after a year; the number says it already.
    const plain = (text: string) => text.replace(/\s?г\.(?=\s|$)/g, '');
    if (locale === 'ru' && style.month === 'short' && !style.day) {
      const brief = (date: Date | number) => `${RU_MONTHS[new Date(date).getMonth()]}${style.year ? ` ${new Date(date).getFullYear()}` : ''}`;
      return { format: brief, formatRange: (from, to) => `${brief(from)} – ${brief(to)}` };
    }
    return { format: (date) => plain(own.format(date)), formatRange: (from, to) => plain(own.formatRange(from, to)) };
  }
  const { weekday, day, month, year, hour } = style;
  const nameOf = (date: Date) => UZ[month === 'long' ? 'months' : 'short'][date.getMonth()]!;
  const format = (at: Date | number) => {
    const date = new Date(at);
    const name = month && nameOf(date);
    const dated = day && name ? `${date.getDate()}-${name}` : name;
    const parts = [
      weekday && UZ.weekdays[date.getDay()],
      // "24-dekabr, 2026", but "dekabr 2026"
      dated && year && !day ? `${dated} ${date.getFullYear()}` : dated,
      year && (day || !name) && String(date.getFullYear()),
      hour && `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`,
    ];
    return parts.filter(Boolean).join(', ');
  };
  return {
    format,
    /** "1–15-dek, 2026", "28-noy – 5-dek, 2026" */
    formatRange: (from, to) => {
      const last = format(to);
      if (format(from) === last) return last;
      if (from.getFullYear() !== to.getFullYear()) return `${format(from)} – ${last}`;
      return from.getMonth() === to.getMonth() ? `${from.getDate()}–${last}` : `${from.getDate()}-${nameOf(from)} – ${last}`;
    },
  };
}

/** The name of a month inside a sentence, "2026-11": of November ("ноября"), and in a comparison with it ("ноябрю"). Only Russian changes the word. */
export function monthWords(locale: string, key: string): { of: string; to: string } {
  const date = new Date(`${key}-15T12:00:00`);
  if (locale !== 'ru') {
    const name = dateFormat(locale, { month: 'long' }).format(date);
    return { of: name.charAt(0).toUpperCase() + name.slice(1), to: name };
  }
  const of = dateFormat(locale, { day: 'numeric', month: 'long' }).format(date).replace(/^\d+\s/, '');
  return { of, to: of.replace(/я$/, 'ю').replace(/а$/, 'у') };
}

/** "1.2M", "1.2 млн", "1.2 mln" */
export function compactNumber(locale: string): (value: number) => string {
  const words = SHORT[locale];
  if (!words) {
    const own = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 });
    return (value) => own.format(value);
  }
  const digits = new Intl.NumberFormat(DIGITS, { maximumFractionDigits: 1 });
  return (value) => {
    let size = Math.abs(value);
    let step = 0;
    // 999,960 is already a million once it is rounded.
    while (step < words.length && Math.round(size * 10) / 10 >= 1000) { size /= 1000; step++; }
    return `${digits.format(value < 0 ? -size : size)}${step ? `\u00a0${words[step - 1]}` : ''}`;
  };
}

/** A million and more as "1.25" and "Mln". What does not fit is cut off, not rounded, so it never shows more than there is. Smaller sums have no short form. */
export function largeNumber(locale: string): (value: number) => { number: string; word: string } | null {
  const words = LARGE[locale] ?? LARGE.en!;
  const digits = new Intl.NumberFormat(DIGITS, { maximumFractionDigits: 2 });
  return (value) => {
    const size = Math.abs(value);
    if (size < 1e6) return null;
    const step = size < 1e9 ? 0 : size < 1e12 ? 1 : 2;
    return { number: digits.format(Math.floor(size / 10 ** (step * 3 + 4)) / 100), word: words[step]! };
  };
}

export function currencyName(locale: string): (code: string) => string {
  if (locale === 'uz') return (code) => UZ.currencies[code] ?? code;
  const names = new Intl.DisplayNames(locale, { type: 'currency' });
  return (code) => {
    const name = names.of(code) ?? code;
    return name.charAt(0).toUpperCase() + name.slice(1);
  };
}

const AGO = [['year', 365 * 86400], ['month', 30 * 86400], ['week', 7 * 86400], ['day', 86400], ['hour', 3600], ['minute', 60]] as const;
const UZ_AGO = { year: 'yil', month: 'oy', week: 'hafta', day: 'kun', hour: 'soat', minute: 'daqiqa' };

/** "2 days ago", "2 дн. назад", "2 kun oldin" */
export function agoFormat(locale: string): (at: number) => string {
  // Words only for now and for days: "last week" is longer than a number and says less.
  const [words, numbers] = (['auto', 'always'] as const).map((numeric) => new Intl.RelativeTimeFormat(locale, { style: 'short', numeric })) as [Intl.RelativeTimeFormat, Intl.RelativeTimeFormat];
  const own = locale !== 'uz';
  return (at) => {
    const seconds = Math.max(0, (Date.now() - at) / 1000);
    const [unit, length] = AGO.find(([, one]) => seconds >= one) ?? ['minute', 60];
    const count = Math.floor(seconds / length);
    if (!count) return own ? words.format(0, 'second') : 'hozir';
    return own ? (unit === 'day' ? words : numbers).format(-count, unit) : `${count} ${UZ_AGO[unit]} oldin`;
  };
}

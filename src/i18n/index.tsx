import { createContext, useContext, useLayoutEffect, useMemo, type ReactNode } from 'react';
import { isLocale, type Locale } from '../../shared/locales';
import { en, type Dictionary } from './en';
import { DIGITS } from './intl';
import { ru } from './ru';
import { uz } from './uz';

/** Languages of the interface, each named in itself */
export const LANGUAGES: Record<Locale, { label: string; dictionary: Dictionary }> = {
  ru: { label: 'Русский', dictionary: ru },
  uz: { label: 'O‘zbekcha', dictionary: uz },
  en: { label: 'English', dictionary: en },
};

type Key = { [S in keyof Dictionary]: `${S}.${Extract<keyof Dictionary[S], string>}` }[keyof Dictionary];
/** "history.records" for keys that exist as records_one and records_other. */
type PluralKey = Key extends infer K ? (K extends `${infer Base}_other` ? Base : never) : never;
type Params = Record<string, string | number>;

function createTranslator(locale: string, dictionary: Dictionary) {
  const plural = new Intl.PluralRules(locale);
  const number = new Intl.NumberFormat(DIGITS);
  const find = (key: string): string | undefined => {
    const [section, name] = key.split('.') as [string, string];
    return (dictionary as Record<string, Record<string, string>>)[section]?.[name];
  };
  const fill = (text: string, params?: Params) =>
    params ? text.replace(/\{(\w+)\}/g, (all, name: string) => String(params[name] ?? all)) : text;
  return {
    t: (key: Key, params?: Params) => fill(find(key) ?? key, params),
    plural: (key: PluralKey, count: number) =>
      fill(find(`${key}_${plural.select(count)}`) ?? find(`${key}_other`) ?? key, { count: number.format(count) }),
    error: (code: string) => find(`errors.${code}`) ?? dictionary.errors.server_error,
    categoryName: (category: { slug: string | null; name: string }) =>
      category.name || (category.slug && find(`categories.${category.slug}`)) || dictionary.common.uncategorized,
  };
}

type Translator = ReturnType<typeof createTranslator> & { locale: Locale };
export type Translate = Translator['t'];
const I18nContext = createContext<Translator | null>(null);

export function I18nProvider({ locale, children }: { locale: string; children: ReactNode }) {
  const known = isLocale(locale) ? locale : 'en';
  const value = useMemo(() => ({ ...createTranslator(known, LANGUAGES[known].dictionary), locale: known }), [known]);
  // Before the new words are painted: a screen reader must not read them in the old language.
  useLayoutEffect(() => {
    document.documentElement.lang = known;
  }, [known]);
  return <I18nContext value={value}>{children}</I18nContext>;
}

export function useI18n() {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useI18n needs I18nProvider');
  return value;
}

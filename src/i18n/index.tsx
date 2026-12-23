import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { en, type Dictionary } from './en';

/** Languages of the interface. The picker in Settings appears once there are two. */
export const LANGUAGES: Record<string, { label: string; dictionary: Dictionary }> = {
  en: { label: 'English', dictionary: en },
};

type Key = { [S in keyof Dictionary]: `${S}.${Extract<keyof Dictionary[S], string>}` }[keyof Dictionary];
/** "history.records" for keys that exist as records_one and records_other. */
type PluralKey = Key extends infer K ? (K extends `${infer Base}_other` ? Base : never) : never;
type Params = Record<string, string | number>;

function createTranslator(locale: string, dictionary: Dictionary) {
  const plural = new Intl.PluralRules(locale);
  const number = new Intl.NumberFormat(locale);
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

type Translator = ReturnType<typeof createTranslator> & { locale: string };
export type Translate = Translator['t'];
const I18nContext = createContext<Translator | null>(null);

export function I18nProvider({ locale, children }: { locale: string; children: ReactNode }) {
  const known = LANGUAGES[locale] ? locale : 'en';
  const value = useMemo(() => ({ ...createTranslator(known, LANGUAGES[known]!.dictionary), locale: known }), [known]);
  useEffect(() => {
    document.documentElement.lang = known;
  }, [known]);
  return <I18nContext value={value}>{children}</I18nContext>;
}

export function useI18n() {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useI18n needs I18nProvider');
  return value;
}

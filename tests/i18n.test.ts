import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATEGORY_COLORS, CATEGORY_ICONS, DEFAULT_CATEGORIES } from '../shared/categories';
import { GOAL_PRESETS } from '../shared/goals';
import { LOCALES } from '../shared/locales';
import { CURRENCIES } from '../shared/money';
import { checkCategory, checkName, checkPassword } from '../shared/validation';
import { en } from '../src/i18n/en';
import { compactNumber, currencyName, dateFormat, largeNumber, monthWords } from '../src/i18n/intl';
import { ru } from '../src/i18n/ru';
import { uz } from '../src/i18n/uz';
import { createFormat } from '../src/lib/format';

const flat = (dictionary: object) =>
  Object.fromEntries(Object.entries(dictionary).flatMap(([section, words]) => Object.entries(words as Record<string, string>).map(([key, text]) => [`${section}.${key}`, text])));
const texts = { en: flat(en), ru: flat(ru), uz: flat(uz) };
const PLURAL = /_(zero|one|two|few|many|other)$/;
const root = join(import.meta.dirname, '..');
const code = ['src', 'worker', 'shared'].flatMap((folder) => readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.tsx?$/.test(file) && !/i18n[\\/](en|ru|uz)\.ts$/.test(file)).map((file) => readFileSync(join(root, folder, file), 'utf8'))).join('\n');

describe('texts', () => {
  it.each(LOCALES)('%s has every text, with the same places to fill', (locale) => {
    const places = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(String).sort();
    for (const [key, text] of Object.entries(texts[locale])) {
      const english = texts.en[key] ?? texts.en[key.replace(PLURAL, '_other')];
      expect(english, key).toBeDefined();
      expect(text.trim(), key).not.toBe('');
      expect(places(text), key).toEqual(places(english!));
      // Words between two stars stand out, so the stars come in pairs.
      expect(text.split('**').length % 2, key).toBe(1);
    }
    expect(Object.keys(texts.en).filter((key) => !(key in texts[locale]))).toEqual([]);
  });

  it.each(LOCALES)('%s has every plural form its grammar asks for', (locale) => {
    const forms = new Intl.PluralRules(locale).resolvedOptions().pluralCategories;
    const counted = new Set(Object.keys(texts[locale]).filter((key) => PLURAL.test(key)).map((key) => key.replace(PLURAL, '')));
    expect(counted.size).toBeGreaterThan(0);
    for (const key of counted) for (const form of forms) expect(texts[locale], key).toHaveProperty([`${key}_${form}`]);
  });

  it('are all used, and every error of the server has one', () => {
    // These sections are read by a name that comes from the data.
    const named = new Set(['errors', 'categories', 'colors', 'icons', 'needs', 'wallet', 'site', 'app', 'export', 'mail', 'push', 'limitIdeas']);
    const ready = [...Object.keys(GOAL_PRESETS), 'own'].map((preset) => `goals.${preset}`);
    const unused = Object.keys(texts.en).map((key) => key.replace(PLURAL, '')).filter((key) => !named.has(key.split('.')[0]!) && !ready.includes(key) && !code.includes(`'${key}'`));
    expect(unused).toEqual([]);
    const sent = [...code.matchAll(/fail\(c, \d+, '(\w+)'/g)].map((match) => match[1]);
    expect(sent.length).toBeGreaterThan(20);
    for (const error of sent) expect(texts.en).toHaveProperty([`errors.${error}`]);
  });

  it.each(LOCALES)('%s names every icon, shape, colour and category', (locale) => {
    for (const [section, names] of [['icons', CATEGORY_ICONS], ['colors', CATEGORY_COLORS], ['categories', DEFAULT_CATEGORIES.map(({ slug }) => slug)]] as const) {
      for (const name of names) expect(texts[locale]).toHaveProperty([`${section}.${name}`]);
    }
  });

  it('are in one language: no Russian letters in Uzbek, and only the new Uzbek alphabet', () => {
    for (const [key, text] of Object.entries(texts.uz)) {
      expect(text, key).not.toMatch(/[Ѐ-ӿ]/);
      // Names of buttons in the phone and of people keep their own spelling.
      expect(text.replace(/\([^)]*\)|“File”|“Add[^”]*”|@\w+/g, ''), key).not.toMatch(/[oOgG][‘’ʻ'`]|[sS]h|[cC]h(?!rome)/);
    }
    for (const key of ['settings.system', 'editor.note', 'errors.network']) expect(texts.ru[key]).toMatch(/[а-я]/i);
  });
});

describe('dates and sums in every language', () => {
  const days = { day: 'numeric', month: 'short', year: 'numeric' } as const;
  const range = (locale: string, from: [number, number, number], to: [number, number, number]) =>
    dateFormat(locale, days).formatRange(new Date(...from), new Date(...to));

  it('write a stretch of days, also over New Year, without a stray "г."', () => {
    expect(range('ru', [2025, 11, 26], [2026, 0, 3])).toBe('26 дек. 2025 – 3 янв. 2026');
    expect(range('uz', [2025, 11, 26], [2026, 0, 3])).toBe('26-dek, 2025 – 3-yan, 2026');
    expect(range('uz', [2026, 0, 3], [2026, 0, 9])).toBe('3–9-yan, 2026');
    expect(range('uz', [2026, 0, 3], [2026, 0, 3])).toBe('3-yan, 2026');
  });
  it('know the months and days Chrome does not', () => {
    const words = { today: 'Bugun', yesterday: 'Keça' };
    const format = createFormat('uz', 'UZS', words);
    expect(format.period('month', '2026-12')).toBe('Dekabr 2026');
    expect(format.fullDate('2026-12-24')).toBe('24-dekabr, 2026');
    expect([0, 6].map(format.weekday)).toEqual(['Du', 'Ya']);
    expect(createFormat('ru', 'UZS', words).monthBrief('2026-05')).toBe('Май 2026');
  });
  it('put a month into a sentence', () => {
    expect(['2026-03', '2026-08', '2026-11', '2026-05'].map((key) => Object.values(monthWords('ru', key)).join(' '))).toEqual(['марта марту', 'августа августу', 'ноября ноябрю', 'мая маю']);
    expect([monthWords('en', '2026-11').of, monthWords('uz', '2026-11').of, monthWords('uz', '2026-10').to]).toEqual(['November', 'Noyabr', 'oktabr']);
  });
  it('shorten large numbers, and step over to the next word after rounding', () => {
    expect([950, 1_250, 999_960, 2_500_000_000].map(compactNumber('ru'))).toEqual(['950', '1.3\u00a0тыс.', '1\u00a0млн', '2.5\u00a0млрд']);
    expect(compactNumber('uz')(-1_200_000)).toBe('-1.2\u00a0mln');
    const large = (value: number, locale = 'uz') => Object.values(largeNumber(locale)(value) ?? {}).join(' ');
    expect([999_999.99, 1_000_000, 1_250_000, 1_020_000, 1_999_999, 25_025_500, -1_250_000, 125_048_000_000].map((value) => large(value)))
      .toEqual(['', '1 Mln', '1.25 Mln', '1.02 Mln', '1.99 Mln', '25.02 Mln', '1.25 Mln', '125.04 Mlrd']);
    expect([large(1e9, 'ru'), large(2.5e12, 'en')]).toEqual(['1 Млрд', '2.5 Trln']);
  });
  it('name every currency', () => {
    for (const locale of LOCALES) for (const currency of Object.keys(CURRENCIES)) expect(currencyName(locale)(currency)).not.toBe(currency);
  });
});

describe('forms', () => {
  it('ask for a name of a category in other words than for that of a person', () => {
    expect(checkName('')).toBe('name_required');
    expect(checkCategory({ name: ' ', icon: 'paw', color: 'teal' })).toMatchObject({ ok: false, field: 'name', error: 'category_name_required' });
  });
  it('take a new password only from the letters of an English keyboard', () => {
    expect(['correct horse 42', 'пароль12345', 'parolöğş123', 'short', 'x'.repeat(201), '~!@#$%^&'].map(checkPassword))
      .toEqual([null, 'password_latin', 'password_latin', 'password_short', 'too_long', null]);
  });
});

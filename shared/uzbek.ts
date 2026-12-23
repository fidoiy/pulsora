/**
 * Uzbek names in the alphabet of the law of 21 October 2026: O‘ → Ö, G‘ → Ğ, Sh → Ş, Ch → Ç, and Cyrillic → Latin.
 * Other names must stay as they are (Charles, O'Brien, Иван), so a name changes only when something in it is clearly Uzbek.
 */
const MARK = "['’‘ʻʼ`´]";
const LETTER = 'A-Za-zÀ-ɏ';

const CYRILLIC: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p',
  р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 's', ч: 'ç', ш: 'ş', ъ: '’', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: 'ö', қ: 'q', ғ: 'ğ', ҳ: 'h',
};

/** Endings that Uzbek names have. "ov" and "eva" alone are not here: Russian names have them too. */
const ENDINGS = /..(bek|boy|jon|qul|niyoz|iddin|ulla|ulloh|oxun|murod|nazar|(?<!^(di|sa|ni|ma|ja))xon)(ov|ova|ev|eva|yev|yeva)?$|q.*(ov|ova|ev|eva)$/;
/** Roots with sh or ch, which would otherwise look like any other name. Written in the new letters. */
const ROOTS = new RegExp([
  '^ş(er(zod|ali|mat|mu|bek|dor)|a(h|x)(z|b|r|n|l|j|o|i)|o(h|x|d|k|ir|mur|naz|yu|ş|ber|akr)|avkat|uhrat|uxrat|ukur|uku?r|arof|arif|irin|ams|amol|a(y|i)x|aroff?at)',
  '(dil|el|mir|nur|bek|jam|gul|xur|far|ra)şi?(o?d|id|an)', 'raş(id|od)', 'ravşan', 'ruxşona', 'xuşnud', 'huşnud', '^(h|x)oşim', 'maş(hur|rab|xur)',
  '^(t|b)oş(mat|pölat|pulat|bo|tem|ali|orat)', 'başorat', '^eş(mat|qobil|bo|on|pölat|nazar)', '^o?yşa', '^oyşa', 'anuşervon', 'xurşid',
  '^ç(ori|aros|aman|ehra|inor|öl|örtoq|ul?pon)', '^oçil', '^açil', 'qöçqor', 'quçqor', 'bibioyşa',
].join('|'));
const fromCyrillic = (text: string) =>
  text.replace(/[Ѐ-ӿ]/g, (char, at: number) => {
    const small = char.toLowerCase();
    let latin = CYRILLIC[small] ?? char;
    // "Елена", "Каримбаев": at the start and after a vowel the letter reads "ye".
    if (small === 'е' && (at === 0 || /[аеёиоуэюяўъь\s-]/i.test(text[at - 1]!))) latin = 'ye';
    if (char === small || !latin) return latin;
    const next = text[at + 1];
    const capitals = latin.length > 1 && next !== undefined && next !== next.toLowerCase();
    return capitals ? latin.toUpperCase() : latin[0]!.toUpperCase() + latin.slice(1);
  });

const newLetters = (text: string) =>
  text
    .replace(new RegExp(`O${MARK}`, 'g'), 'Ö').replace(new RegExp(`o${MARK}`, 'g'), 'ö')
    .replace(new RegExp(`G${MARK}`, 'g'), 'Ğ').replace(new RegExp(`g${MARK}`, 'g'), 'ğ')
    // Here s and h are two sounds.
    .replace(/\bIshoq/gi, (word) => word.replace(/h/i, '\u0000$&'))
    .replace(/S[hH]/g, 'Ş').replace(/s[hH]/g, 'ş').replace(/C[hH]/g, 'Ç').replace(/c[hH]/g, 'ç')
    .replaceAll('\u0000', '');

/** O' at the start is also Irish. There a capital follows, and in a name all in capitals the ending decides. */
const IRISH = new RegExp(`^O${MARK}[A-Z]`);
const isIrish = (word: string) => IRISH.test(word) && !(word === word.toUpperCase() && /(OV|OVA|EV|EVA|JON|BEK|XON|OY)$/.test(word));

function isUzbek(word: string): boolean {
  if (/[ўқғҳ]/i.test(word)) return true;
  if (isIrish(word)) return false;
  if (new RegExp(`[${LETTER}]`).test(word) && new RegExp(`[oOgG]${MARK}[${LETTER}]`).test(word)) return true;
  if (/[öğşç]/i.test(word) && !/[Ѐ-ӿ]/.test(word)) return false;
  const plain = newLetters(fromCyrillic(word)).toLowerCase();
  return ENDINGS.test(plain) || ROOTS.test(plain);
}

/** The first and the last name together: one clearly Uzbek part speaks for the other. */
export function modernUzbek<T extends { name: string; lastName: string }>(person: T): T {
  const words = `${person.name} ${person.lastName}`.split(/[\s-]+/).filter(Boolean);
  if (words.some(isIrish) || !words.some(isUzbek)) return person;
  const change = (text: string) => newLetters(fromCyrillic(text));
  return { ...person, name: change(person.name), lastName: change(person.lastName) };
}

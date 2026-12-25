import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The scales of the design, described at the top of src/styles/app.css. A size outside of them needs a reason written here. */
const css = readFileSync('src/styles/app.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const SPACE = [0, 2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48];
const ICONS = [12, 16, 20, 24, 40];
const RADII = [0, 8, 12, 16, 20, 28];

/** Rules placed by eye or by the size of something drawn, not by the scale. */
const BY_EYE = [
  '.header__logo', '.side__logo', '.side__link', '.side__user', '.header__account', // a finger's room around a sign, and icons in the middle of the rail
  '.balance__name h2', '.row-arrow', '.choices__edit', '.period > .filters__save', '.date-field__open',
  '.page-skeleton', '.empty', '.main', '.auth__form', '.dock',
  'picker-icon', 'checkmark', '[data-dock] .editor__foot', // drawn arrows and ticks; two parts of a window that overlap by a pixel
];

const rules = [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
  selector: selector!.trim(),
  declarations: body!.split(';').map((line) => line.split(/:(.*)/s).map((part) => part?.trim() ?? '')).filter(([name]) => name) as string[][],
}));

/** Every `property: value` that matches, as "selector { property: value }". */
function wrong(properties: RegExp, isWrong: (value: string) => boolean, except: string[] = []) {
  return rules.filter(({ selector }) => !except.some((part) => selector.includes(part)))
    .flatMap(({ selector, declarations }) => declarations
      .filter(([name, value]) => properties.test(name!) && isWrong(value!))
      .map(([name, value]) => `${selector} { ${name}: ${value} }`));
}

const pixels = (value: string) => [...value.matchAll(/(?<![\w.#-])-?(\d*\.?\d+)px/g)].map((match) => Number(match[1]));

describe('sizes come from the scales', () => {
  it('space', () => {
    expect(wrong(/^(padding|margin|gap|row-gap|column-gap)/, (value) => !/calc|clamp|max\(/.test(value) && pixels(value).some((n) => !SPACE.includes(n)), BY_EYE)).toEqual([]);
  });
  it('text', () => {
    expect(wrong(/^font-size$/, (value) => !/var\(--text-|inherit|^min\(7\.5rem|^\.55em$|clamp|vw/.test(value))).toEqual([]);
  });
  it('line height, letters and weight', () => {
    expect(wrong(/^line-height$/, (value) => !/^(1|1\.1|1\.2|1\.35|1\.5|1\.6|inherit|round\(1lh, 1px\))$/.test(value))).toEqual([]);
    expect(wrong(/^letter-spacing$/, (value) => !/^(0|\.015em|\.04em|-\.02em|-\.03em|-\.05em|inherit)$/.test(value))).toEqual([]);
    expect(wrong(/^font-weight$/, (value) => !/^(400|500)$/.test(value))).toEqual([]);
  });
  it('corners', () => {
    expect(wrong(/^border-radius$/, (value) => !value.includes('cqi') && pixels(value).some((n) => !RADII.includes(n)), ['.dock'])).toEqual([]);
  });
  it('screens', () => {
    const widths = [...css.matchAll(/@media[^{]*/g)].flatMap(([query]) => [...query.matchAll(/(?:min|max)-width: (\d+)px\)/g)]).map((match) => Number(match[1]));
    expect([...new Set(widths)].filter((n) => ![359, 360, 600, 601, 760, 761, 860, 861, 1000, 1001, 1100].includes(n))).toEqual([]);
  });
  it('icons', () => {
    const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.tsx'));
    const sizes = files.flatMap((name) => [...readFileSync(join('src', name), 'utf8').matchAll(/<[A-Z]\w*[^<>]*?\ssize=\{(\d+)\}/g)].map((match) => ({ name, size: Number(match[1]) })));
    const shared = files.flatMap((name) => [...readFileSync(join('src', name), 'utf8').matchAll(/\{ size: (\d+)/g)].map((match) => ({ name, size: Number(match[1]) })));
    sizes.push(...shared);
    expect(shared.length).toBeGreaterThan(2);
    expect(sizes.length).toBeGreaterThan(50);
    expect(sizes.filter(({ size }) => !ICONS.includes(size))).toEqual([]);
  });
  it('icons come from Lucide', () => {
    // An outline drawn by hand is a sign of a currency that Lucide does not have, or a picture: the dunes.
    const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.tsx') && !/CurrencySign|Dunes/.test(name));
    expect(files.filter((name) => /<svg[^>]*(stroke=|strokeWidth)|<svg[^>]*>\s*<path[^>]*\sstroke=/.test(readFileSync(join('src', name), 'utf8')))).toEqual([]);
  });
});

it('buttons, fields and lists to pick from are equally tall', () => {
  const height = (selector: string) => rules.filter((rule) => rule.selector === selector)
    .flatMap(({ declarations }) => declarations.filter(([name]) => name === 'height' || name === 'min-height').map(([, value]) => value))[0];
  for (const selector of ['.btn', '.field input', '.search input', '.select select', '.field .select select', '.picker__open', '.wallet-date__move', '.filters__save']) {
    expect(height(selector), selector).toBe('var(--h-control)');
  }
});

describe('the fraction of a sum', () => {
  const light = Object.fromEntries([...css.match(/^:root \{([^}]*)\}/m)![1]!.matchAll(/--([\w-]+): (#[\da-f]{3,6});/g)].map(([, name, value]) => [name, value]));
  const dark = { ...light, ...Object.fromEntries([...css.match(/^:root\[data-theme='dark'\] \{([^}]*color-scheme[^}]*)\}/m)![1]!.matchAll(/--([\w-]+): (#[\da-f]{3,6});/g)].map(([, name, value]) => [name, value])) };
  const channels = (hex: string) => (hex.length === 4 ? [...hex.slice(1)].map((c) => c + c) : hex.slice(1).match(/../g)!).map((part) => parseInt(part, 16));
  const luminance = (rgb: number[]) => rgb.map((v) => v / 255).map((v) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i]!, 0);
  const contrast = (ink: string, paper: string, share: number) => {
    const [front, back] = [channels(ink), channels(paper)];
    const [a, b] = [luminance(front.map((v, i) => v * share + back[i]! * (1 - share))), luminance(back)];
    return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
  };
  const share = (pattern: RegExp) => Number(css.match(pattern)![1]) / 100;
  const [usual, usualDark, plain] = [share(/\.cents \{[^}]*var\(--cents, (\d+)%\)/), share(/:root\[data-theme='dark'\] \{ --cents: (\d+)%/), share(/\.warning__sum\) \{ --cents: (\d+)%/)];

  it.each([['light', light, usual], ['dark', dark, usualDark]] as const)('is dimmer than the sum and still readable: %s', (_, colors, dim) => {
    for (const [ink, paper, part] of [['ink-2', 'bg', dim], ['ink-2', 'card', dim], ['good', 'card', dim], ['bad', 'card', dim], ['ink', 'card', plain], ['ink', 'bg', plain]] as const) {
      expect(part).toBeLessThan(1);
      expect(contrast(colors[ink]!, colors[paper]!, part), `${ink} on ${paper}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('is not dimmed further in the coloured sums of the month', () => {
    expect(rules.find((rule) => rule.selector === ':root .balance__month .cover__in')?.declarations[0]?.slice(0, 2)).toEqual(['--cents', 'inherit']);
  });

  it('is never caught by a rule for the small text around a sum', () => {
    expect(rules.map((rule) => rule.selector).filter((selector) => /\.(wallet-picker|total__wallets|month__pair) small(?!:not\(\.cents\)|\[)/.test(selector))).toEqual([]);
  });
});

it('a black button answers to the pointer: its colour is not mixed with itself', () => {
  const hover = rules.find(({ selector }) => selector.endsWith('.btn--solid:hover:not(:disabled)') && !/editor|verify/.test(selector))!;
  expect(hover.declarations.find(([name]) => name === 'background')![1]).toContain('var(--on-accent)');
});

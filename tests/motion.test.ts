import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EASE, T_LEAVE } from '../src/lib/motion';

/** The same action moves the same way everywhere: the times and distances come from the tokens at the top of src/styles/app.css. */
const css = readFileSync('src/styles/app.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const token = (name: string) => css.match(new RegExp(`--${name}: ([^;]+);`))![1]!;
const rules = [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector!.trim(), body: body! }));
const milliseconds = (time: string) => parseFloat(time) * 1000;

describe('motion comes from the tokens', () => {
  it('what is pressed gives way by one of four steps', () => {
    const pressed = rules.filter(({ selector, body }) => selector.includes(':active') && /(^|[\s;])(transform|scale):/.test(body));
    expect(pressed.length).toBeGreaterThan(15);
    // The arrow of a row in the settings goes where it leads instead.
    expect(pressed.filter(({ selector, body }) => !/transform: var\(--press(-wide|-round|-icon)?\)/.test(body) && !selector.includes('.settings__arrow'))).toEqual([]);
  });

  it('windows, their shade, lists and messages have no times of their own', () => {
    const moved = rules.filter(({ selector }) => /\.sheet|\.calendar(?![\w-])|picker\(select\)|\.toast|\.remind|\.offline-note > \[data-leaving\]|\.ask|\[data-asking\]/.test(selector));
    const own = moved.flatMap(({ selector, body }) => [...body.matchAll(/(?:animation|transition)(?:-duration)?: ([^;]+)/g)]
      .filter(([, value]) => /(?<![\w.-])(?!0s)\.?\d*\.?\d+m?s/.test(value!)).map(([line]) => `${selector} { ${line} }`));
    // The plus growing into a window; colours; the tick of a message; the card that is pulled by a finger and waits half a second; the shorter fade for whoever asked for less motion.
    expect(own.filter((rule) => !/data-from|background-color|\.toast path|\.remind \{|\.editor__foot\[data-asking\] > \.btn|\.calendar button|!important/.test(rule))).toEqual([]);
  });

  it('a window opened from a page is not taken for a part of it', () => {
    expect(rules.filter(({ selector }) => selector.includes(':is(.main, .page) >') && !selector.includes(':not(.page, dialog)'))).toEqual([]);
  });

  it('the scripts use the same curve and wait until the way out is over', () => {
    expect(EASE).toBe(token('ease').replace(/, /g, ', '));
    expect(T_LEAVE).toBeGreaterThanOrEqual(milliseconds(token('t-leave')));
    expect(T_LEAVE).toBeLessThan(milliseconds(token('t-leave')) + 50);
  });

  it('what goes away is quicker than what comes', () => {
    const times = Object.fromEntries(['t-window', 't-sheet', 't-leave', 't-list', 't-list-out', 't-note'].map((name) => [name, milliseconds(token(name))]));
    expect(times['t-leave']).toBeLessThan(times['t-window']!);
    expect(times['t-window']).toBeLessThan(times['t-sheet']!);
    expect(times['t-list-out']).toBeLessThan(times['t-list']!);
    expect(times['t-leave']).toBeLessThan(times['t-note']!);
  });
});

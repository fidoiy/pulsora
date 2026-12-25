/** On how many devices one person may be signed in. One more signs out the device that was not used for the longest time (the owner, 2026-12-25). */
export const DEVICES_MAX = 5;

/** One device where a person is signed in, as they see it themselves */
export interface Device {
  id: string;
  /** "iPhone • Safari" or "Android SM-S911B • Chrome", or empty when it is not known */
  name: string;
  /** When it was last here, right to five minutes */
  seenAt: number;
  /** The one that asks */
  here: boolean;
}

// The order matters: an iPhone also says "Mac", Android says "Linux", and nearly every browser says "Chrome" and "Safari".
const KINDS: [RegExp, string][] = [[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/CrOS/, 'ChromeOS'], [/Macintosh/, 'Mac'], [/Linux/, 'Linux']];
const BROWSERS: [RegExp, string][] = [[/Edg(e|A|iOS)?\//, 'Edge'], [/OPR\/|OPiOS|OPT\//, 'Opera'], [/YaBrowser/, 'Yandex'], [/SamsungBrowser/, 'Samsung Internet'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']];

const nameIn = (list: [RegExp, string][], text: string) => list.find(([sign]) => sign.test(text))?.[1];

/**
 * What the browser says about itself, made short: no versions. Only Chrome on Android tells the model (`Sec-CH-UA-Model`, asked for in public/_headers);
 * an iPhone and a computer never tell theirs. The app on the home screen of an iPhone names no browser.
 */
export function deviceOf(userAgent: string, model = '') {
  const kind = nameIn(KINDS, userAgent);
  const known = kind === 'Android' ? model.replace(/[^\w .()+-]/g, '').trim().slice(0, 40) : '';
  return [[kind, known].filter(Boolean).join(' '), nameIn(BROWSERS, userAgent)].filter(Boolean).join(' • ');
}

/** Some requests of the same phone come without the model: they do not take it away. */
export const keepModel = (stored: string, now: string) => (/^Android( •|$)/.test(now) && /^Android [^•]/.test(stored) ? stored : now);

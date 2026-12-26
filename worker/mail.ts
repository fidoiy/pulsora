import { isLocale } from '../shared/locales';
import { en } from '../src/i18n/en';
import { ru } from '../src/i18n/ru';
import { uz } from '../src/i18n/uz';
import type { AppEnv } from './env';
import { report } from './report';

const WORDS = { en, ru, uz };

const SITE = 'https://pulsora.uz';
/** The font of the site: San Francisco on Apple, and Geist where a mail program takes fonts. Gmail takes none; its own Google Sans is the nearest. */
const FONT = "-apple-system, BlinkMacSystemFont, 'Geist', 'Google Sans', Roboto, 'Segoe UI', Arial, sans-serif";
const FACES = [
  ['cyrillic', 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116'],
  ['latin-ext', 'U+0100-0130,U+0132-0151,U+0154-02BA'],
  ['latin', 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+2000-206F'],
].map(([name, range]) => `@font-face{font-family:'Geist';font-weight:100 900;src:url(${SITE}/geist/${name}.woff2) format('woff2');unicode-range:${range}}`).join('');

/** A card like the windows of the site. Mail programs read only simple HTML: a table, styles in the tags, colours of the dark theme in the head. */
const letter = (language: string, title: string, code: string, note: string, gap: number) => `<!doctype html><html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><meta name="format-detection" content="telephone=no"><title>Pulsora</title>
<style>@media screen{${FACES}}
@media (prefers-color-scheme:dark){.page{background:#0a0a0a!important}.card{background:#151515!important}.code{background:#202020!important}.ink{color:#f2f2f2!important}.note{color:#a3a3a0!important}}</style></head>
<body class="page" style="margin:0;padding:0;background:#ebebe8">
<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" style="background:#ebebe8"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" class="card" width="100%" cellpadding="0" cellspacing="0" style="max-width:400px;border-radius:28px;background:#fff"><tr><td align="center" style="padding:32px 24px;font-family:${FONT}">
<img src="${SITE}/icon-192.png" width="48" height="48" alt="Pulsora" style="display:block;border:0;border-radius:12px">
<p class="ink" style="margin:20px 0;font-size:20px;line-height:1.35;font-weight:500;color:#1b1b1b">${title}</p>
<p class="code ink" style="margin:0 0 20px;padding:16px 0 16px ${gap}px;border-radius:16px;background:#ebebe8;font-size:${gap > 4 ? 32 : 28}px;line-height:1.2;font-weight:500;letter-spacing:${gap}px;white-space:nowrap;color:#1b1b1b">${code}</p>
<p class="note" style="margin:0;font-size:14px;line-height:1.5;color:#5d5d5a">${note}</p>
</td></tr></table></td></tr></table></body></html>`;

/** Sends a code, in the language of the person: one that confirms an email, or one for a new password. Says whether the mail service took the letter. */
export async function mailCode(env: AppEnv['Bindings'], to: string, code: string, locale: string, reason: 'verify' | 'recovery' = 'verify'): Promise<boolean> {
  const language = isLocale(locale) ? locale : 'en';
  const { mail, verify, recovery } = WORDS[language];
  const words = reason === 'verify' ? { title: verify.title, text: mail.text, note: mail.note } : { title: recovery.title, text: mail.recoveryText, note: mail.recoveryNote };
  if (!env.RESEND_KEY) {
    await report(env.DB, 'Mail', 'No RESEND_KEY: letters cannot be sent');
    return false;
  }
  const html = letter(language, words.title, code, words.note, reason === 'verify' ? 8 : 4);
  try {
    const answer = await fetch(env.MAIL_API, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject: mail.subject.replace('{code}', code), html, text: `${words.text}\n\n${code}\n\n${words.note}` }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!answer.ok) await report(env.DB, 'Mail', `The service answered ${answer.status}`);
    await answer.body?.cancel();
    return answer.ok;
  } catch (error) {
    await report(env.DB, 'Mail', error);
    return false;
  }
}

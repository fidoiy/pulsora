import { isLocale } from '../shared/locales';
import { en } from '../src/i18n/en';
import { ru } from '../src/i18n/ru';
import { uz } from '../src/i18n/uz';
import type { AppEnv } from './env';

const WORDS = { en, ru, uz };

/** Sends the code that confirms an email, in the language of the person. Says whether the mail service took the letter. */
export async function mailCode(env: AppEnv['Bindings'], to: string, code: string, locale: string, isLocal: boolean): Promise<boolean> {
  const language = isLocale(locale) ? locale : 'en';
  const words = WORDS[language].mail;
  if (!env.RESEND_KEY) {
    // On the computer where the app is developed the code is read in the terminal.
    if (isLocal) console.log(`Code for ${to}: ${code}`);
    else console.error('No RESEND_KEY: letters cannot be sent');
    return isLocal;
  }
  const html = `<!doctype html><html lang="${language}"><body style="margin:0;padding:32px 16px;background:#f4f4f1;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#171717">
<div style="max-width:400px;margin:0 auto;padding:32px 24px;border-radius:20px;background:#fff;text-align:center">
<p style="margin:0 0 24px;font-size:20px;font-weight:500">Pulsora</p>
<p style="margin:0 0 16px;font-size:16px">${words.text}</p>
<p style="margin:0 0 16px;font-size:32px;letter-spacing:6px">${code}</p>
<p style="margin:0;font-size:14px;color:#5d5d5a">${words.note}</p></div></body></html>`;
  try {
    const answer = await fetch(env.MAIL_API, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject: words.subject.replace('{code}', code), html, text: `${words.text}\n\n${code}\n\n${words.note}` }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!answer.ok) console.error(`Mail service: ${answer.status}`);
    await answer.body?.cancel();
    return answer.ok;
  } catch (error) {
    console.error('Mail service:', error);
    return false;
  }
}

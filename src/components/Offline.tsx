import { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import type { Change } from '../lib/copy';
import { forgetRefused, useDevice } from '../lib/device';
import { useFormat } from '../lib/format';
import { Signal } from './icons';
import { Button, Sheet } from './ui';

/** How long the note is read before only its sign and the number stay, so the logo is not covered. */
const READ = 4000;

/** Stays at the top while there is no internet, and until everything made without it was sent. */
export function OfflineNote() {
  const { t } = useI18n();
  const { offline, waiting } = useDevice();
  const words = [offline && t('app.offline'), waiting > 0 && t('offline.waiting', { count: waiting })].filter(Boolean);
  const text = words.join(' · ');
  const [seen, setSeen] = useState('');
  useEffect(() => {
    if (!text) return setSeen('');
    const timer = setTimeout(() => setSeen(text), READ);
    return () => clearTimeout(timer);
  }, [text]);
  const short = seen === text;
  return (
    <div className="offline-note" role="status">
      {text && <span data-short={short || undefined}><Signal size={20} /><span className={short ? 'sr-only' : undefined}>{text}</span>{short && waiting > 0 && <b aria-hidden="true">{waiting}</b>}</span>}
    </div>
  );
}

/** What the server did not take, so that nothing is lost without a word. */
export function Refused() {
  const { t } = useI18n();
  const { refused } = useDevice();
  if (!refused.length) return null;
  return (
    <Sheet title={t('offline.refused')} onClose={forgetRefused}>
      <div className="editor__body refused">
        <p>{t('offline.refusedText')}</p>
        <ul>{refused.map((change, index) => <Lost key={index} change={change} />)}</ul>
        <Button onClick={forgetRefused}>{t('offline.understood')}</Button>
      </div>
    </Sheet>
  );
}

function Lost({ change: { path, body } }: { change: Change }) {
  const { t } = useI18n();
  const format = useFormat();
  const { type, amount, currency, date, note } = body as { type?: string; amount: number; currency: string; date: string; note: string };
  const name = path.startsWith('/transfers') ? t('transfer.title') : t(type === 'income' ? 'common.income' : 'common.expense');
  return <li><b>{name}: {format.moneyIn(amount, currency)}</b><span>{format.day(date)}{note && ` · ${note}`}</span></li>;
}

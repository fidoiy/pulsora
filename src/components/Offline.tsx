import { Wifi } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import type { Change } from '../lib/copy';
import { forgetRefused, useDevice } from '../lib/device';
import { useFormat } from '../lib/format';
import { Button, Sheet } from './ui';

/** How long the note is read before only its sign and the number stay, so the logo is not covered. */
const READ = 4000;
/** How long it takes to go up and away (app.css) */
const AWAY = 450;

/** Stays at the top while there is no internet, in red, and until everything made without it was sent. When the internet is back it says so in green for a moment. */
export function OfflineNote() {
  const { t } = useI18n();
  const { offline, waiting } = useDevice();
  const [before, setBefore] = useState(offline);
  const [back, setBack] = useState(false);
  if (before !== offline) {
    setBefore(offline);
    setBack(!offline);
  }
  useEffect(() => {
    if (!back) return;
    const timer = setTimeout(() => setBack(false), READ);
    return () => clearTimeout(timer);
  }, [back]);
  const words = [offline ? t('app.offline') : back && t('app.online'), waiting > 0 && t('offline.waiting', { count: waiting })].filter(Boolean);
  const text = words.join(' · ');
  const [seen, setSeen] = useState('');
  useEffect(() => {
    if (!text) return setSeen('');
    const timer = setTimeout(() => setSeen(text), READ);
    return () => clearTimeout(timer);
  }, [text]);
  const short = seen === text && !back;
  const now = text ? { text, short, waiting, state: offline ? 'lost' : back ? 'back' : undefined } : null;
  // What it said last stays drawn while it leaves.
  const last = useRef(now);
  if (now) last.current = now;
  const here = now !== null;
  const [gone, setGone] = useState(!here);
  useEffect(() => {
    if (here) return setGone(false);
    const timer = setTimeout(() => setGone(true), AWAY);
    return () => clearTimeout(timer);
  }, [here]);
  const drawn = now ?? (gone ? null : last.current);
  return (
    <div className="offline-note" role="status">
      {/* One element for all it says, so it grows and shrinks from one state into the next. */}
      {drawn && (
        <span data-short={drawn.short || undefined} data-state={drawn.state} data-leaving={!here || undefined}>
          <Wifi className={drawn.state === 'back' ? undefined : 'signal'} size={20} aria-hidden="true" />
          <span className="offline-note__text"><span>{drawn.text}</span></span>
          {drawn.short && drawn.waiting > 0 && <b aria-hidden="true">{drawn.waiting}</b>}
        </span>
      )}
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

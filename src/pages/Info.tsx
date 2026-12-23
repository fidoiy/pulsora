import {
  ArrowUpRight, ChartPie, ChevronDown, Cloud, Cookie, Database, EyeOff, HandCoins, LockKeyhole, MegaphoneOff, Send, ShieldCheck, Trash2,
} from 'lucide-react';
import type { MouseEvent, ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { BackBar } from '../components/Back';
import { Logo } from '../components/icons';
import { Credits } from '../components/Credits';
import { ThemeButton } from '../components/Layout';
import { useI18n } from '../i18n';

/** Pages that open without an account stand in this frame. */
export function PublicFrame({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [path] = useLocation();
  return (
    <div className="auth">
      <header className="auth__top">
        <Link href="/login" aria-label={t('app.name')}><Logo /></Link>
        <ThemeButton />
      </header>
      <main className="main">{children}</main>
      <Credits privacy={path !== '/privacy'} />
      {path === '/privacy' && <BackBar />}
    </div>
  );
}

export function NotFound() {
  const { t } = useI18n();
  const [, go] = useLocation();
  const back = (event: MouseEvent) => {
    event.preventDefault();
    if (window.history.length > 1) window.history.back();
    else go('/');
  };
  return (
    <section className="nf">
      <h1 className="nf__num" aria-label="404"><span>4</span><span>0</span><span>4</span></h1>
      <p className="nf__title">{t('notFound.title')}</p>
      <p className="nf__text">
        {t('notFound.text')} <a href="/" onClick={back}>{t('notFound.back')}</a>{t('notFound.or')} <Link href="/">{t('app.name')}</Link> {t('notFound.rest')}
      </p>
    </section>
  );
}

/** The promises that matter most, then every part as one line that opens for the details. */
const PROMISES = [['ads', MegaphoneOff], ['trackers', EyeOff], ['sold', HandCoins]] as const;
const PARTS = [
  ['store', Database, 'sky'], ['use', ChartPie, 'coral'], ['password', LockKeyhole, 'violet'], ['browser', Cookie, 'amber'],
  ['place', Cloud, 'blue'], ['limits', ShieldCheck, 'green'], ['remove', Trash2, 'pink'],
] as const;

export function Privacy() {
  const { t } = useI18n();
  return (
    <article className="privacy">
      <header className="page-head"><h1>{t('privacy.title')}</h1></header>
      <p className="privacy__lead">{t('privacy.lead')}</p>
      <ul className="privacy__promises">
        {PROMISES.map(([name, Icon]) => <li key={name}><Icon size={20} strokeWidth={1.75} aria-hidden="true" />{t(`privacy.${name}`)}</li>)}
      </ul>
      <div className="privacy__parts">
        {PARTS.map(([part, Icon, color]) => (
          <details key={part}>
            <summary data-color={color}>
              <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
              <span><h2>{t(`privacy.${part}`)}</h2><small>{t(`privacy.${part}Short`)}</small></span>
              <ChevronDown className="privacy__arrow" size={18} strokeWidth={1.75} aria-hidden="true" />
            </summary>
            <p>{t(`privacy.${part}Text`)}</p>
          </details>
        ))}
      </div>
      <a className="privacy__contact" href="https://t.me/asrorshef" target="_blank" rel="noopener" data-color="teal">
        <Send size={20} strokeWidth={1.75} aria-hidden="true" />
        <span><h2>{t('privacy.contact')}</h2><small>{t('privacy.contactText')}</small></span>
        <ArrowUpRight className="privacy__arrow" size={18} strokeWidth={1.75} aria-hidden="true" />
      </a>
      <p className="privacy__date">{t('privacy.updated')}</p>
    </article>
  );
}

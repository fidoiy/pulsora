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
      <meta name="robots" content="noindex" />
      <h1 className="nf__num" aria-label="404"><span>4</span><span>0</span><span>4</span></h1>
      <p className="nf__title">{t('notFound.title')}</p>
      <p className="nf__text">
        {t('notFound.text')} <a href="/" onClick={back}>{t('notFound.back')}</a>{t('notFound.or')} <Link href="/">{t('app.name')}</Link> {t('notFound.rest')}
      </p>
    </section>
  );
}

const PARTS = ['store', 'use', 'password', 'browser', 'place', 'remove'] as const;

/** Plain text: a heading and a few sentences for every part. */
export function Privacy() {
  const { t } = useI18n();
  return (
    <article className="privacy">
      <header className="page-head"><h1>{t('privacy.title')}</h1></header>
      <p className="privacy__lead">{t('privacy.lead')}</p>
      {PARTS.map((part) => (
        <section key={part}>
          <h2>{t(`privacy.${part}`)}</h2>
          <p>{t(`privacy.${part}Text`)}</p>
        </section>
      ))}
      <section>
        <h2>{t('privacy.contact')}</h2>
        <p>{t('privacy.contactText')} <a href="https://t.me/asrorshef" target="_blank" rel="noopener">@asrorshef</a></p>
      </section>
      <p className="privacy__date">{t('privacy.updated')}</p>
    </article>
  );
}

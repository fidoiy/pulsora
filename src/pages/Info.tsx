import type { MouseEvent, ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { BackButton } from '../components/Back';
import { Logo } from '../components/icons';
import { Credits } from '../components/Credits';
import { LanguagePicker } from '../components/LanguagePicker';
import { useI18n } from '../i18n';

/** Pages that open without an account stand in this frame. */
export function PublicFrame({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [path] = useLocation();
  return (
    <div className="auth">
      <header className="auth__top">
        <Link href="/login" aria-label={t('app.name')}><Logo /></Link>
        <div className="header__end">
          {path === '/privacy' && <BackButton href="/login" />}
          <LanguagePicker />
        </div>
      </header>
      <main className="main">{children}</main>
      <Credits privacy={path !== '/privacy'} />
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

/** Text whose words between two stars stand out. */
const Marked = ({ text }: { text: string }) => text.split('**').map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));

/** A large title, the promise, then short parts one under another. */
export function Privacy() {
  const { t } = useI18n();
  const list = (text: string) => <ul>{text.split('\n').map((line) => <li key={line}><Marked text={line} /></li>)}</ul>;
  return (
    <article className="privacy">
      <header className="page-head"><h1>{t('privacy.title')}</h1></header>
      <p className="privacy__date">{t('privacy.updated')}</p>
      <p className="privacy__lead"><Marked text={t('privacy.lead')} /></p>
      <section>
        <h2>{t('privacy.store')}</h2>
        {list(t('privacy.storeList'))}
        <p><Marked text={t('privacy.storeText')} /></p>
      </section>
      <section>
        <h2>{t('privacy.use')}</h2>
        {list(t('privacy.useList'))}
      </section>
      <section>
        <h2>{t('privacy.place')}</h2>
        <p><Marked text={t('privacy.placeText')} /></p>
      </section>
      <section>
        <h2>{t('privacy.remove')}</h2>
        <p><Marked text={t('privacy.removeText')} /></p>
      </section>
      <section>
        <h2>{t('privacy.contact')}</h2>
        <p>{t('privacy.contactText')} <a href="https://t.me/asrorshef" target="_blank" rel="noopener" data-color="blue">{t('privacy.contactLink')}</a></p>
      </section>
    </article>
  );
}

import { Plus } from 'lucide-react';
import { createContext, startTransition, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Link, useLocation } from 'wouter';
import { Avatar } from './Avatar';
import { useI18n } from '../i18n';
import { preload, useData } from '../lib/data';
import { frequentPath, pathsOf } from '../lib/early';
import { useHidingBar } from '../lib/hidingBar';
import { keepPush } from '../lib/push';
import { arrive, useSwipe, type Beside } from '../lib/swipe';
import { ExpenseIcon, HomeIcon, IncomeIcon, LogoButton, StatsIcon } from './icons';
import { BackButton } from './Back';
import { Credits } from './Credits';
import { useSession } from '../lib/session';
import { Sidebar, useSidebar } from './Sidebar';
import { VerifyCard, VerifyEmail } from './Verified';
import { TransactionEditor, type EditorTarget } from './TransactionEditor';
import { TransferEditor } from './TransferEditor';

const EditorContext = createContext<(target: EditorTarget) => void>(() => {});
export const useEditor = () => useContext(EditorContext);

/** Safari slides the page by itself when a finger pulls it back from the edge, and so does our own swipe: it must not slide twice. */
let slid = false;
window.addEventListener('popstate', (event) => {
  slid = event.hasUAVisualTransition;
  setTimeout(() => { slid = false; });
}, true);

export function Layout({ pageAt, otherAt }: { pageAt: (path: string) => ReactNode; otherAt: (path: string, admin: boolean) => ReactNode }) {
  const { t } = useI18n();
  const [path, navigate] = useLocation();
  const { user } = useSession();
  const [remind, setRemind] = useState<'card' | 'window' | null>('card');
  const [editor, setEditor] = useState<(EditorTarget & { id: number }) | null>(null);
  const opener = useRef<Element | null>(null);
  const main = useRef<HTMLElement>(null);
  const firstPath = useRef(path);
  const sidebar = useSidebar();

  const open = useCallback((target: EditorTarget) => {
    opener.current = document.activeElement;
    setEditor({ ...target, id: Date.now() });
  }, []);
  const close = useCallback(() => {
    setEditor(null);
    // Give the keyboard back to where it was, if that element is still there.
    requestAnimationFrame(() => (opener.current as HTMLElement | null)?.focus?.());
  }, []);

  useLayoutEffect(() => {
    if (firstPath.current === path) return;
    firstPath.current = path;
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [path]);

  const add = (event: MouseEvent<HTMLButtonElement>) => {
    // Safari does not focus a pressed button, and the window grows out of the focused one (Sheet).
    event.currentTarget.focus({ preventScroll: true });
    open({ type: path === '/income' ? 'income' : 'expense' });
  };
  const links = [
    { href: '/', label: t('nav.overview'), icon: HomeIcon, color: 'sky' },
    { href: '/income', label: t('nav.income'), icon: IncomeIcon, color: 'income' },
    { href: '/expenses', label: t('nav.expenses'), icon: ExpenseIcon, color: 'expense' },
    { href: '/stats', label: t('nav.stats'), icon: StatsIcon, color: 'violet' },
  ];
  const others = [{ href: '/settings', label: t('nav.settings') }, { href: '/account', label: t('settings.manage') }, { href: '/categories', label: t('nav.categories') }, { href: '/plans', label: t('plans.title') }, { href: '/privacy', label: t('privacy.title') },
    ...(user?.admin ? [{ href: '/admin', label: t('admin.title') }] : [])];
  // Notifications: this device stays signed up, and a press on one opens its page here.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    const timer = setTimeout(() => void keepPush(userId).catch(() => {}), 2000);
    return () => clearTimeout(timer);
  }, [userId]);
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const opened = ({ data }: MessageEvent) => { if (typeof data?.open === 'string') navigate(data.open); };
    navigator.serviceWorker.addEventListener('message', opened);
    return () => navigator.serviceWorker.removeEventListener('message', opened);
  }, [navigate]);
  const isCurrent = (href: string) => path === href;
  useHidingBar(path);
  // The mark in the menus waits at the last page while another one, like the settings, is open.
  const current = links.findIndex((link) => link.href === path);
  const [at, setAt] = useState(Math.max(current, 0));
  if (current >= 0 && current !== at) setAt(current);
  // On a phone the settings push the page they are opened from out of the screen, and on the way back that page pushes them out. What leaves stays drawn until it is outside, so the screen is never empty.
  const [before, setBefore] = useState(path);
  /** The page a finger has just thrown in: the header names it while it still moves. */
  const [coming, setComing] = useState<string | null>(null);
  /** Where a page opened from the settings, or by a note over another page, leads back to */
  const [origin, setOrigin] = useState('/settings');
  const [push, setPush] = useState<{ from: string; top: number; moving: boolean; back: boolean } | null>(null);
  if (before !== path) {
    setBefore(path);
    setComing(null);
    if (path !== '/settings') setOrigin(links.some((link) => link.href === before) ? before : '/settings');
    const back = before === '/settings';
    const pushes = !slid && (back || path === '/settings') && links.some((link) => link.href === (back ? path : before))
      && window.matchMedia('(max-width: 860px) and (prefers-reduced-motion: no-preference)').matches;
    setPush(pushes ? { from: before, top: window.scrollY, moving: true, back } : null);
  }
  // The page that comes back is whole at once: only the slide moves.
  useLayoutEffect(() => {
    if (push?.back && push.moving) main.current?.querySelectorAll('[data-pushed] > *').forEach(arrive);
  }, [push]);
  useEffect(() => {
    if (!push?.moving) return;
    const timer = setTimeout(() => setPush((now) => now && { ...now, moving: false }), 420);
    return () => clearTimeout(timer);
  }, [push]);
  const leaving = push?.moving ? { top: -push.top, height: `calc(100dvh - 68px + ${push.top}px)` } : undefined;
  const { version, notify } = useData();
  const [beside, setBeside] = useState<Beside | null>(null);
  useSwipe(main, {
    pages: links.map((link) => link.href),
    path,
    // The settings are left with a finger too, for the page they were opened from, and so is what opens from them.
    back: path === '/settings' ? links[at]!.href : others.some((page) => page.href === path) ? origin : undefined,
    beside,
    // Drawn in small pieces between the frames, so the finger never waits for it.
    show: (next, now) => (now ? flushSync(() => {
      setBeside(next);
      if (!next) setComing(null);
    }) : startTransition(() => setBeside(next))),
    coming: (next) => flushSync(() => setComing(next)),
    go: (next) => {
      slid = true;
      flushSync(() => {
        setBeside(null);
        navigate(next);
      });
      slid = false;
    },
  });
  useEffect(() => {
    if (current < 0 || !window.matchMedia('(max-width: 860px)').matches) return;
    const timer = setTimeout(() => preload([links[current - 1], links[current + 1]].flatMap((link) => (link ? pathsOf(link.href) : [])), version), 400);
    return () => clearTimeout(timer);
  }, [current, version]);
  // What is written down often is offered in the form, which must not wait for it.
  useEffect(() => {
    const timer = setTimeout(() => preload([frequentPath()], version), 600);
    return () => clearTimeout(timer);
  }, [version]);
  // The same elements every time: a page is not drawn again only because the one beside it comes or goes.
  const drawn = useMemo(() => new Map(['/', '/income', '/expenses', '/stats'].map((one) => [one, pageAt(one)])), [pageAt]);
  // The settings and what opens from them: no bar at the bottom, a button back in the header.
  const named = coming ?? path;
  const isOther = others.some((page) => page.href === named);
  const title = named === '/' ? undefined : [...links, ...others].find((link) => link.href === named)?.label;
  const TitleIcon = named === '/income' ? IncomeIcon : named === '/expenses' ? ExpenseIcon : named === '/stats' ? StatsIcon : null;

  const icons = (items: typeof links) => items.map(({ href, label, icon: Icon, color }) => (
    <Link key={href} href={href} className="dock__link" data-color={color} aria-current={isCurrent(href) ? 'page' : undefined}>
      <Icon size={24} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </Link>
  ));

  return (
    <EditorContext value={open}>
      <a className="skip" href="#main">{t('nav.skip')}</a>
      <Sidebar links={links} at={at} path={path} open={sidebar.open} onToggle={() => sidebar.toggle(main.current)} />
      {/* Phones: the logo (on other pages their title) and the account here, the pages in the bar at the bottom */}
      <header className="header">
        {title ? <span key={named} className="header__title" aria-hidden="true">
          {TitleIcon && <TitleIcon className="stat__icon" data-tone={named === '/income' ? 'income' : named === '/stats' ? 'stats' : 'expense'} size={24} />}
          <span>{title}</span>
        </span>
          : <LogoButton label={t('app.name')} onClick={() => path !== '/' && navigate('/')} />}
        {/* The account page has the same photo, large, right below: this one goes, and the way back takes its place */}
        <div className="header__end" data-alone={path === '/account' ? '' : undefined}>
          {/* The settings and the privacy policy are left with a finger, or by a press on the photo. */}
          {isOther && named !== '/settings' && named !== '/privacy' && <BackButton href="/settings" />}
          <Link href={path === '/settings' ? links[at]!.href : '/settings'} className="round-btn header__account" inert={path === '/account'} aria-label={t(path === '/settings' ? 'common.back' : 'nav.settings')} data-open={named === '/settings' ? '' : undefined}>
            <Avatar user={user} />
          </Link>
        </div>
      </header>

      <main id="main" ref={main} tabIndex={-1} className="main">
        {/* Always in the order of the bar and under its own key: the page a finger has pulled in stays the same one when it opens. */}
        {links.map(({ href, color }) => (href === path
          ? <div key={href} className="page" data-page={color} data-pushed={push?.back ? 'back' : undefined}>{drawn.get(href)}</div>
          : href === beside?.path ? <div key={href} className="page beside" data-page={color} inert aria-hidden="true" style={{ top: beside.top, left: `${beside.side * 100}%` }}>{drawn.get(href)}</div>
          : push?.moving && href === push.from && <div key={href} className="page beside leaving" data-page={color} inert aria-hidden="true" style={leaving}>{drawn.get(href)}</div>))}
        {[
          current < 0 && <div key={path} className="page" data-pushed={push ? '' : undefined}>{otherAt(path, user?.admin === 1)}</div>,
          beside?.path === '/settings' && path !== '/settings' && <div key="/settings" className="page beside" inert aria-hidden="true" style={{ top: beside.top, left: `${beside.side * 100}%` }}>{otherAt('/settings', user?.admin === 1)}</div>,
          current >= 0 && push?.back && push.moving && <div key={push.from} className="page beside leaving" data-back="" inert aria-hidden="true" style={leaving}>{otherAt(push.from, user?.admin === 1)}</div>,
        ]}
      </main>
      <Credits />

      <nav className="dock" aria-label={t('nav.main')} data-gone={isOther || undefined} inert={isOther}>
        {icons(links.slice(0, 2))}
        <button type="button" className="dock__add" data-morph aria-label={t('nav.addRecord')} onClick={add}>
          <Plus size={24} aria-hidden="true" />
        </button>
        {icons(links.slice(2))}
      </nav>
      {!user?.verified && remind === 'card' && <VerifyCard onOpen={() => setRemind('window')} onClose={() => setRemind(null)} />}
      {remind === 'window' && <VerifyEmail onDone={() => notify(t('verify.ok'))} onClose={() => setRemind(null)} />}
      {editor && (editor.transfer ? <TransferEditor key={editor.id} target={editor.transfer} onClose={close} /> : <TransactionEditor key={editor.id} target={editor} onClose={close} />)}
    </EditorContext>
  );
}

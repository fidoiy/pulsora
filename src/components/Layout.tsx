import { ArrowDownLeft, ArrowUpRight, ChartNoAxesColumn, House, Plus, UserRound } from 'lucide-react';
import { createContext, startTransition, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Link, useLocation } from 'wouter';
import { useI18n } from '../i18n';
import { periodOf, periodRange } from '../../shared/dates';
import { preload, useData } from '../lib/data';
import { today } from '../lib/format';
import { useHidingBar } from '../lib/hidingBar';
import { useSwipe, type Beside } from '../lib/swipe';
import { LogoButton } from './icons';
import { Avatar } from './Avatar';
import { BackButton } from './Back';
import { Credits } from './Credits';
import { RecoveryCode } from './RecoveryCode';
import { useSession } from '../lib/session';
import { Sidebar, useSidebar } from './Sidebar';
import { TransactionEditor, type EditorTarget } from './TransactionEditor';

const EditorContext = createContext<(target: EditorTarget) => void>(() => {});
export const useEditor = () => useContext(EditorContext);

/** What the pages of the bar load first, so the one beside is ready when a finger pulls it in. */
function pathsOf(page: string) {
  const now = today();
  const month = periodOf('month', now);
  const { from, to } = periodRange('month', month);
  return [`/summary?view=month&period=${month}&today=${now}`,
    ...(page === '/' ? ['/transactions?limit=15'] : page === '/stats' ? [] : [`/transactions?${new URLSearchParams({ type: page === '/income' ? 'income' : 'expense', from, to })}`])];
}

export function Layout({ children, pageAt }: { children: ReactNode; pageAt: (path: string) => ReactNode }) {
  const { t } = useI18n();
  const [path, navigate] = useLocation();
  const { user, code, setCode } = useSession();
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

  const add = () => open({ type: path === '/income' ? 'income' : 'expense' });
  const links = [
    { href: '/', label: t('nav.overview'), icon: House, color: 'sky' },
    { href: '/income', label: t('nav.income'), icon: ArrowDownLeft, color: 'income' },
    { href: '/expenses', label: t('nav.expenses'), icon: ArrowUpRight, color: 'expense' },
    { href: '/stats', label: t('nav.stats'), icon: ChartNoAxesColumn, color: 'violet' },
  ];
  const isCurrent = (href: string) => path === href;
  useHidingBar(path);
  // The mark in the menus waits at the last page while another one, like the settings, is open.
  const current = links.findIndex((link) => link.href === path);
  const [at, setAt] = useState(Math.max(current, 0));
  if (current >= 0 && current !== at) setAt(current);
  // On a phone the settings push the page they are opened from out of the screen. It stays drawn until it is outside, so the screen is never empty.
  const [before, setBefore] = useState(path);
  /** The page a finger has just thrown in: the header names it while it still moves. */
  const [coming, setComing] = useState<string | null>(null);
  const [push, setPush] = useState<{ from: string; top: number; moving: boolean } | null>(null);
  if (before !== path) {
    setBefore(path);
    setComing(null);
    const pushes = path === '/settings' && links.some((link) => link.href === before)
      && window.matchMedia('(max-width: 860px) and (prefers-reduced-motion: no-preference)').matches;
    setPush(pushes ? { from: before, top: window.scrollY, moving: true } : null);
  }
  useEffect(() => {
    if (!push?.moving) return;
    const timer = setTimeout(() => setPush((now) => now && { ...now, moving: false }), 420);
    return () => clearTimeout(timer);
  }, [push]);
  const { version } = useData();
  const [beside, setBeside] = useState<Beside | null>(null);
  useSwipe(main, {
    pages: links.map((link) => link.href),
    path,
    beside,
    // Drawn in small pieces between the frames, so the finger never waits for it.
    show: (next, now) => (now ? flushSync(() => {
      setBeside(next);
      if (!next) setComing(null);
    }) : startTransition(() => setBeside(next))),
    coming: (next) => flushSync(() => setComing(next)),
    go: (next) => flushSync(() => {
      setBeside(null);
      navigate(next);
    }),
  });
  useEffect(() => {
    if (current < 0 || !window.matchMedia('(max-width: 860px)').matches) return;
    const timer = setTimeout(() => preload([links[current - 1], links[current + 1]].flatMap((link) => (link ? pathsOf(link.href) : [])), version), 400);
    return () => clearTimeout(timer);
  }, [current, version]);
  // The same elements every time: a page is not drawn again only because the one beside it comes or goes.
  const drawn = useMemo(() => new Map(['/', '/income', '/expenses', '/stats'].map((one) => [one, pageAt(one)])), [pageAt]);
  const others = [{ href: '/settings', label: t('nav.settings') }, { href: '/account', label: t('settings.manage') }, { href: '/categories', label: t('nav.categories') }, { href: '/privacy', label: t('privacy.title') },
    ...(user?.admin ? [{ href: '/admin', label: t('admin.title') }] : [])];
  // The settings and what opens from them: no bar at the bottom, a button back in the header.
  const isOther = others.some((page) => page.href === path);
  const named = coming ?? path;
  const title = named === '/' ? undefined : [...links, ...others].find((link) => link.href === named)?.label;
  const TitleIcon = named === '/income' ? ArrowDownLeft : named === '/expenses' ? ArrowUpRight : named === '/stats' ? ChartNoAxesColumn : null;

  const icons = (items: typeof links) => items.map(({ href, label, icon: Icon, color }) => (
    <Link key={href} href={href} className="dock__link" data-color={color} aria-current={isCurrent(href) ? 'page' : undefined}>
      <Icon size={22} strokeWidth={2} aria-hidden="true" />
      <span>{label}</span>
    </Link>
  ));

  return (
    <EditorContext value={open}>
      <a className="skip" href="#main">{t('nav.skip')}</a>
      <Sidebar links={links} at={at} path={path} open={sidebar.open} onToggle={() => sidebar.toggle(main.current)} />
      {/* Phones: the logo (on other pages their title) and the account here, the pages in the bar at the bottom */}
      <header className="header">
        {title ? <span key={named} className="header__title" aria-hidden="true">
          {TitleIcon && <TitleIcon className="stat__icon" data-tone={named === '/income' ? 'income' : named === '/stats' ? 'stats' : 'expense'} size={24} strokeWidth={2} />}
          <span>{title}</span>
        </span>
          : <LogoButton label={t('app.name')} onClick={() => path !== '/' && navigate('/')} />}
        <div className="header__end">
          {isOther && <BackButton href={path === '/settings' ? links[at]!.href : '/settings'} />}
          <Link href="/settings" className="round-btn header__account" aria-label={t('nav.settings')} aria-current={isCurrent('/settings') ? 'page' : undefined}>
            {user?.avatar ? <Avatar user={user} /> : <UserRound size={20} strokeWidth={1.75} aria-hidden="true" />}
          </Link>
        </div>
      </header>

      <main id="main" ref={main} tabIndex={-1} className="main">
        {/* Always in the order of the bar and under its own key: the page a finger has pulled in stays the same one when it opens. */}
        {links.map(({ href, color }) => (href === path
          ? <div key={href} className="page" data-page={color}>{drawn.get(href)}</div>
          : href === beside?.path ? <div key={href} className="page beside" data-page={color} inert aria-hidden="true" style={{ top: beside.top, left: `${beside.side * 100}%` }}>{drawn.get(href)}</div>
          : push?.moving && href === push.from && <div key={href} className="page beside leaving" data-page={color} inert aria-hidden="true" style={{ top: -push.top, height: `calc(100dvh - 68px + ${push.top}px)` }}>{drawn.get(href)}</div>))}
        {current < 0 && <div key="other" className="page" data-pushed={push ? '' : undefined}>{children}</div>}
      </main>
      <Credits />

      <nav className="dock" aria-label={t('nav.main')} data-gone={isOther || undefined} inert={isOther}>
        {icons(links.slice(0, 2))}
        <button type="button" className="dock__add" data-morph aria-label={t('nav.addRecord')} onClick={add}>
          <Plus size={22} strokeWidth={2} aria-hidden="true" />
        </button>
        {icons(links.slice(2))}
      </nav>
      {editor && <TransactionEditor key={editor.id} target={editor} onClose={close} />}
      {code && <RecoveryCode code={code} onClose={() => setCode(null)} />}
    </EditorContext>
  );
}

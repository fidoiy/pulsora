import { ArrowDownLeft, ArrowUpRight, ChartNoAxesColumn, House, Moon, Plus, Sun, UserRound } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Link, useLocation } from 'wouter';
import { useI18n } from '../i18n';
import { periodOf, periodRange } from '../../shared/dates';
import { preload, useData } from '../lib/data';
import { today } from '../lib/format';
import { placeInBar, useSwipe, type Beside } from '../lib/swipe';
import { toggleTheme, useTheme } from '../lib/theme';
import { Logo } from './icons';
import { Avatar } from './Avatar';
import { BackBar } from './Back';
import { Credits } from './Credits';
import { RecoveryCode } from './RecoveryCode';
import { useSession } from '../lib/session';
import { Sidebar, useSidebar } from './Sidebar';
import { TransactionEditor, type EditorTarget } from './TransactionEditor';

const EditorContext = createContext<(target: EditorTarget) => void>(() => {});
export const useEditor = () => useContext(EditorContext);

export function ThemeButton() {
  const { t } = useI18n();
  const { isDark } = useTheme();
  return (
    <button type="button" className="round-btn" aria-label={`${t('settings.theme')}: ${t(isDark ? 'settings.dark' : 'settings.light')}`}
      onClick={() => toggleTheme(isDark)}>
      {isDark ? <Sun size={18} strokeWidth={1.75} /> : <Moon size={18} strokeWidth={1.75} />}
    </button>
  );
}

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
  // The mark in the menus waits at the last page while another one, like the settings, is open.
  const current = links.findIndex((link) => link.href === path);
  const [at, setAt] = useState(Math.max(current, 0));
  if (current >= 0 && current !== at) setAt(current);
  const { version } = useData();
  const [beside, setBeside] = useState<Beside | null>(null);
  useSwipe(main, {
    pages: links.map((link) => link.href),
    path,
    show: (next) => flushSync(() => setBeside(next)),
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
  const others = [{ href: '/settings', label: t('nav.settings') }, { href: '/account', label: t('settings.manage') }, { href: '/categories', label: t('nav.categories') }, { href: '/privacy', label: t('privacy.title') },
    ...(user?.admin ? [{ href: '/admin', label: t('admin.title') }] : [])];
  const title = path === '/' ? undefined : [...links, ...others].find((link) => link.href === path)?.label;
  const TitleIcon = path === '/income' ? ArrowDownLeft : path === '/expenses' ? ArrowUpRight : path === '/stats' ? ChartNoAxesColumn : null;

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
        {title ? <span key={path} className="header__title" aria-hidden="true">
          {TitleIcon && <TitleIcon className="stat__icon" data-tone={path === '/income' ? 'income' : path === '/stats' ? 'stats' : 'expense'} size={24} strokeWidth={2} />}
          {title}
        </span>
          : <Link href="/" className="header__logo" aria-label={t('app.name')}><Logo /></Link>}
        <Link href="/settings" className="round-btn header__account" aria-label={t('nav.settings')} aria-current={isCurrent('/settings') ? 'page' : undefined}>
          {user?.avatar ? <Avatar user={user} /> : <UserRound size={20} strokeWidth={1.75} aria-hidden="true" />}
        </Link>
      </header>

      <main id="main" ref={main} tabIndex={-1} className="main" data-page={links.find((link) => link.href === path)?.color}>
        {children}
        {beside && (
          <div key={beside.path} className="beside" data-page={links.find((link) => link.href === beside.path)?.color} inert aria-hidden="true" style={{ top: beside.top, left: `${beside.side * 100}%` }}>
            {pageAt(beside.path)}
          </div>
        )}
      </main>
      <Credits />

      {path === '/privacy' || path === '/account' ? <BackBar /> : <nav className="dock" aria-label={t('nav.main')}>
        {icons(links.slice(0, 2))}
        <button type="button" className="dock__add" data-morph aria-label={t('nav.addRecord')} onClick={add}>
          <Plus size={22} strokeWidth={2} aria-hidden="true" />
        </button>
        {icons(links.slice(2))}
        <span className="dock__mark" data-color={links[at]!.color} style={{ '--at': placeInBar(at), opacity: current < 0 ? 0 : 1 } as object} />
      </nav>}
      {editor && <TransactionEditor key={editor.id} target={editor} onClose={close} />}
      {code && <RecoveryCode code={code} onClose={() => setCode(null)} />}
    </EditorContext>
  );
}

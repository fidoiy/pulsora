import { ArrowDownLeft, ArrowUpRight, ChartNoAxesColumn, Moon, Plus, Settings, Sun } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Link, useLocation } from 'wouter';
import { useI18n } from '../i18n';
import { setTheme, useTheme } from '../lib/theme';
import { Logo } from './icons';
import { TransactionEditor, type EditorTarget } from './TransactionEditor';
import { Button } from './ui';

const EditorContext = createContext<(target: EditorTarget) => void>(() => {});
export const useEditor = () => useContext(EditorContext);

export function ThemeButton() {
  const { t } = useI18n();
  const { isDark } = useTheme();
  const toggle = () => {
    const change = () => setTheme(isDark ? 'light' : 'dark');
    if (!document.startViewTransition) return change();
    document.startViewTransition(() => flushSync(change));
  };
  return (
    <button type="button" className="round-btn" aria-label={`${t('settings.theme')}: ${t(isDark ? 'settings.dark' : 'settings.light')}`}
      onClick={toggle}>
      {isDark ? <Sun size={18} strokeWidth={1.75} /> : <Moon size={18} strokeWidth={1.75} />}
    </button>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [path] = useLocation();
  const [editor, setEditor] = useState<(EditorTarget & { id: number }) | null>(null);
  const opener = useRef<Element | null>(null);
  const main = useRef<HTMLElement>(null);
  const firstPath = useRef(path);

  const open = useCallback((target: EditorTarget) => {
    opener.current = document.activeElement;
    setEditor({ ...target, id: Date.now() });
  }, []);
  const close = useCallback(() => {
    setEditor(null);
    // Give the keyboard back to where it was, if that element is still there.
    requestAnimationFrame(() => (opener.current as HTMLElement | null)?.focus?.());
  }, []);

  useEffect(() => {
    if (firstPath.current === path) return;
    firstPath.current = path;
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [path]);

  const add = () => open({ type: path === '/income' ? 'income' : 'expense' });
  const links = [
    { href: '/', label: t('nav.overview'), icon: ChartNoAxesColumn, mobile: true },
    { href: '/income', label: t('nav.income'), icon: ArrowDownLeft, mobile: true },
    { href: '/expenses', label: t('nav.expenses'), icon: ArrowUpRight, mobile: true },
    { href: '/categories', label: t('nav.categories'), icon: null, mobile: false },
    { href: '/settings', label: t('nav.settings'), icon: Settings, mobile: true },
  ];
  const mobile = links.filter((link) => link.mobile);
  const isCurrent = (href: string) => path === href;

  const tab = ({ href, label, icon: Icon }: (typeof links)[number]) => (
    <Link key={href} href={href} className="tab" aria-current={isCurrent(href) ? 'page' : undefined}>
      {Icon && <Icon size={21} strokeWidth={1.75} aria-hidden="true" />}
      <span>{label}</span>
    </Link>
  );

  return (
    <EditorContext value={open}>
      <a className="skip" href="#main">{t('nav.skip')}</a>
      <header className="header">
        <Link href="/" className="header__logo" aria-label={t('app.name')}><Logo /></Link>
        <nav className="nav" aria-label={t('nav.main')}>
          {links.map(({ href, label }) => (
            <Link key={href} href={href} className="nav__link" aria-current={isCurrent(href) ? 'page' : undefined}>{label}</Link>
          ))}
        </nav>
        <ThemeButton />
        <Button className="header__add" onClick={add}><Plus size={18} strokeWidth={2} aria-hidden="true" />{t('nav.add')}</Button>
      </header>

      <main id="main" ref={main} tabIndex={-1} className="main">{children}</main>

      <nav className="tabbar" aria-label={t('nav.main')}>
        {mobile.slice(0, 2).map(tab)}
        <button type="button" className="tabbar__add" aria-label={t('nav.addRecord')} onClick={add}>
          <Plus size={24} strokeWidth={2} aria-hidden="true" />
        </button>
        {mobile.slice(2).map(tab)}
      </nav>
      {editor && <TransactionEditor key={editor.id} target={editor} onClose={close} />}
    </EditorContext>
  );
}

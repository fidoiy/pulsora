import { LogOut, Moon, Settings } from 'lucide-react';
import { useId, useRef, useState, useSyncExternalStore, type ComponentType } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'wouter';
import { useI18n } from '../i18n';
import { useSession } from '../lib/session';
import { toggleTheme, useTheme } from '../lib/theme';
import { useSignOut } from '../lib/useSignOut';
import { Avatar } from './Avatar';
import { Mark } from './icons';

export interface MenuItem {
  href: string;
  label: string;
  icon: ComponentType<{ size?: number; strokeWidth?: number; 'aria-hidden'?: 'true' }>;
  color: string;
}

/** Below this width the open menu would squeeze the page, so it stays narrow. */
const roomy = window.matchMedia('(min-width: 1200px)');
const watch = (listener: () => void) => {
  roomy.addEventListener('change', listener);
  return () => roomy.removeEventListener('change', listener);
};

/** The menu of the computer version: a column of icons that opens to show the names. Remembered on this device. */
export function useSidebar() {
  const [wanted, setWanted] = useState(() => {
    try {
      return localStorage.getItem('menu') !== 'narrow';
    } catch {
      return true;
    }
  });
  const fits = useSyncExternalStore(watch, () => roomy.matches);
  const toggle = (page: HTMLElement | null) => {
    const before = page?.getBoundingClientRect().left ?? 0;
    flushSync(() => setWanted(!wanted));
    try {
      localStorage.setItem('menu', wanted ? 'narrow' : 'open');
    } catch {
      // Private mode: the choice lasts until the page is closed.
    }
    // The page takes its new place at once and only slides there, so nothing is laid out twice.
    if (!page || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const shift = before - page.getBoundingClientRect().left;
    page.animate([{ transform: `translateX(${shift}px)` }, { transform: 'none' }], { duration: 250, easing: 'cubic-bezier(.23, 1, .32, 1)' });
  };
  return { open: wanted && fits, toggle };
}

export function Sidebar({ links, at, path, open, onToggle }: { links: MenuItem[]; at: number; path: string; open: boolean; onToggle: () => void }) {
  const { t, error: errorText } = useI18n();
  const { user } = useSession();
  const { isDark } = useTheme();
  const { busy, error, signOut } = useSignOut();
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const name = user?.name ?? '';
  return (
    <header className="side" data-open={open || undefined}>
      {/* The logo opens and closes the menu; the way home is the first link */}
      <button type="button" className="side__logo" aria-expanded={open} aria-label={t('nav.menu')} onClick={onToggle}><Mark /></button>

      <nav className="side__nav" aria-label={t('nav.main')}>
        {links.map(({ href, label, icon: Icon, color }) => (
          <Link key={href} href={href} className="side__link" data-color={color} aria-current={path === href ? 'page' : undefined}>
            <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
            <span className="side__name">{label}</span>
          </Link>
        ))}
        <span className="side__mark" data-color={links[at]!.color} style={{ '--at': at, opacity: path === links[at]!.href ? 1 : 0 } as object} />
      </nav>

      <button type="button" className="side__user" popoverTarget={id} aria-label={`${t('settings.account')}: ${name}`}>
        {user && <Avatar user={user} />}
        <span className="side__name">{name}</span>
      </button>
      <div ref={menu} id={id} popover="auto" className="side__menu">
        <Link href="/settings" aria-current={path === '/settings' ? 'page' : undefined} onClick={() => menu.current?.hidePopover()}>
          <Settings size={18} strokeWidth={1.75} aria-hidden="true" />{t('nav.settings')}
        </Link>
        <button type="button" role="switch" aria-checked={isDark} onClick={() => toggleTheme(isDark)}>
          <Moon size={18} strokeWidth={1.75} aria-hidden="true" />{t('settings.darkMode')}
          <i className="toggle" aria-hidden="true" />
        </button>
        <button type="button" disabled={busy} onClick={signOut}>
          <LogOut size={18} strokeWidth={1.75} aria-hidden="true" />{t('settings.signOut')}
        </button>
        {error && <p className="form-error" role="alert">{errorText(error)}</p>}
      </div>
    </header>
  );
}

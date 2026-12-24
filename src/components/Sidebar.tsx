import { fullName } from '../../shared/validation';
import { useState, useSyncExternalStore, type ComponentType } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'wouter';
import { useI18n } from '../i18n';
import { useSession } from '../lib/session';
import { Avatar } from './Avatar';
import { GrowingLogo } from './icons';

export interface MenuItem {
  href: string;
  label: string;
  icon: ComponentType<{ size?: number; 'aria-hidden'?: 'true' }>;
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
    // Overview and the settings stand in the middle of the window: the menu does not move them.
    const content = page?.querySelector('.page > *');
    const left = () => Math.round(content?.getBoundingClientRect().left ?? 0);
    const before = left();
    const margin = page && getComputedStyle(page).marginLeft;
    flushSync(() => setWanted(!wanted));
    try {
      localStorage.setItem('menu', wanted ? 'narrow' : 'open');
    } catch {
      // Private mode: the choice lasts until the page is closed.
    }
    if (!page || !margin || left() === before || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // The other pages also change their width. The margin moves, not a transform, so the right edge stays where it is.
    page.animate([{ marginLeft: margin }, { marginLeft: getComputedStyle(page).marginLeft }], { duration: 250, easing: 'cubic-bezier(.23, 1, .32, 1)' });
  };
  return { open: wanted && fits, toggle };
}

export function Sidebar({ links, at, path, open, onToggle }: { links: MenuItem[]; at: number; path: string; open: boolean; onToggle: () => void }) {
  const { t } = useI18n();
  const { user } = useSession();
  const name = user ? fullName(user) : '';
  return (
    <header className="side" data-open={open || undefined}>
      {/* The logo opens and closes the menu, and is whole while the menu is open; the way home is the first link */}
      <button type="button" className="side__logo" aria-expanded={open} aria-label={t('nav.menu')} onClick={onToggle}><GrowingLogo /></button>

      <nav className="side__nav" aria-label={t('nav.main')}>
        {links.map(({ href, label, icon: Icon, color }) => (
          <Link key={href} href={href} className="side__link" data-color={color} aria-current={path === href ? 'page' : undefined}>
            <Icon size={20} aria-hidden="true" />
            <span className="side__name">{label}</span>
          </Link>
        ))}
        <span className="side__mark" data-color={links[at]!.color} style={{ '--at': at, opacity: path === links[at]!.href ? 1 : 0 } as object} />
      </nav>

      <Link href="/settings" className="side__user" aria-label={`${t('nav.settings')}: ${name}`} aria-current={path === '/settings' ? 'page' : undefined}>
        <Avatar user={user} />
        {open && <span className="side__name">{user?.name}</span>}
      </Link>
    </header>
  );
}

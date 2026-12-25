import { fullName } from '../../shared/validation';
import { useState, type ComponentType } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'wouter';
import { useI18n } from '../i18n';
import { EASE } from '../lib/motion';
import { useSession } from '../lib/session';
import { Avatar } from './Avatar';
import { GrowingLogo } from './icons';

export interface MenuItem {
  href: string;
  label: string;
  icon: ComponentType<{ size?: number; 'aria-hidden'?: 'true' }>;
  color: string;
}

/** The menu of computers and tablets: a column of icons that opens to show the names. Only the logo opens and closes it. Remembered on this device; until then it is open where there is much room. */
export function useSidebar() {
  const [open, setOpen] = useState(() => {
    let kept: string | null = null;
    try {
      kept = localStorage.getItem('menu');
    } catch {
      // Storage is blocked: as on the first visit.
    }
    return kept ? kept === 'open' : window.matchMedia('(min-width: 1200px)').matches;
  });
  const toggle = (page: HTMLElement | null) => {
    // Overview and the settings stand in the middle of the window: the menu does not move them.
    const content = page?.querySelector('.page > *');
    const left = () => Math.round(content?.getBoundingClientRect().left ?? 0);
    const before = left();
    const margin = page && getComputedStyle(page).marginLeft;
    flushSync(() => setOpen(!open));
    try {
      localStorage.setItem('menu', open ? 'narrow' : 'open');
    } catch {
      // Private mode: the choice lasts until the page is closed.
    }
    if (!page || !margin || left() === before || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // The other pages also change their width. The margin moves, not a transform, so the right edge stays where it is.
    page.animate([{ marginLeft: margin }, { marginLeft: getComputedStyle(page).marginLeft }], { duration: 250, easing: EASE });
  };
  return { open, toggle };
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

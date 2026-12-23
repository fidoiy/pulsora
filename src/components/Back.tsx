import { ChevronLeft } from 'lucide-react';
import type { MouseEvent } from 'react';
import { Link } from 'wouter';
import { useI18n } from '../i18n';
import { useSession } from '../lib/session';

/** Links to the privacy policy carry this, so its way back knows that the page before it is ours. */
export const INSIDE = { inside: true };

/** On a phone the bar at the bottom turns into the way back to where the person came from. A page opened by its address leads to the settings, or without an account to the sign-in. */
export function BackBar() {
  const { t } = useI18n();
  const { user } = useSession();
  const back = (event: MouseEvent) => {
    if (!window.history.state?.inside) return;
    event.preventDefault();
    window.history.back();
  };
  return (
    <nav className="dock dock--back" aria-label={t('nav.main')}>
      <Link href={user ? '/settings' : '/login'} className="btn btn--solid" onClick={back}>
        <ChevronLeft size={18} strokeWidth={2} aria-hidden="true" />{t('common.back')}
      </Link>
    </nav>
  );
}

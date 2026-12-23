import { ChevronLeft } from 'lucide-react';
import type { MouseEvent } from 'react';
import { Link } from 'wouter';
import { useI18n } from '../i18n';

/** Links from the settings carry this, so its way back knows that the page before it is ours. */
export const INSIDE = { inside: true };

/** Phones: the way back, in the header. A page opened by its address, with nothing of ours before it, leads to `href`. */
export function BackButton({ href }: { href: string }) {
  const { t } = useI18n();
  const back = (event: MouseEvent) => {
    if (!window.history.state?.inside) return;
    event.preventDefault();
    window.history.back();
  };
  return (
    <Link href={href} className="round-btn header__back" aria-label={t('common.back')} onClick={back}>
      <ChevronLeft size={20} strokeWidth={1.75} aria-hidden="true" />
    </Link>
  );
}

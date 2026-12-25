import { ChevronLeft } from 'lucide-react';
import type { MouseEvent } from 'react';
import { Link } from 'wouter';
import { useI18n } from '../i18n';

/** The link to the privacy policy carries this, so its way back knows that the page before it is ours. */
export const INSIDE = { inside: true };

/** The way back from the privacy policy without an account. One opened by its address, with nothing of ours before it, leads to `href`. */
export function BackButton({ href }: { href: string }) {
  const { t } = useI18n();
  const back = (event: MouseEvent) => {
    if (!window.history.state?.inside) return;
    event.preventDefault();
    window.history.back();
  };
  return (
    <Link href={href} className="round-btn header__back" aria-label={t('common.back')} onClick={back}>
      <ChevronLeft size={20} aria-hidden="true" />
    </Link>
  );
}

/** Computers: the way back beside the title of a page that opens from the settings. Phones have none there (Layout.tsx). */
export function PageBack({ href = '/settings' }: { href?: string }) {
  const { t } = useI18n();
  return <Link href={href} className="round-btn page-back" aria-label={t('common.back')}><ChevronLeft size={20} aria-hidden="true" /></Link>;
}

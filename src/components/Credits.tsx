import { Link } from 'wouter';
import { INSIDE } from './Back';
import { useI18n } from '../i18n';

/** The quiet line at the bottom, on phones only in the settings. Without an account it also leads to the privacy policy, which otherwise is in the settings. */
export function Credits({ inPage, privacy }: { inPage?: boolean; privacy?: boolean }) {
  const { t } = useI18n();
  return (
    <footer className="credits" data-in-page={inPage}>
      {privacy && <Link href="/privacy" state={INSIDE}>{t('privacy.title')}</Link>}
      <p className="credits__maker">{t('app.poweredBy')} <a href="https://fidoiy.uz" target="_blank" rel="noopener">fidoiy</a></p>
    </footer>
  );
}

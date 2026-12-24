import { useEffect, useState, useSyncExternalStore } from 'react';
import { useI18n } from '../i18n';
import { isInstalledApp, isTablet } from '../lib/install';
import { OpeningLogo, Signal } from './icons';

/** Long enough for the logo to put itself together. */
const SHOWN = 600;

/** The opening of the app on the home screen, and on a tablet also in a browser. */
export function Splash({ ready }: { ready: boolean }) {
  const [step, setStep] = useState<'shown' | 'leaving' | 'gone'>(isInstalledApp || isTablet ? 'shown' : 'gone');
  const [played, setPlayed] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const timer = setTimeout(() => setPlayed(true), SHOWN);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (ready && played) setStep((now) => (now === 'shown' ? 'leaving' : now));
  }, [ready, played]);
  useEffect(() => {
    if (step !== 'leaving') return;
    const timer = setTimeout(() => setStep('gone'), 200);
    return () => clearTimeout(timer);
  }, [step]);
  return step === 'gone' ? null : <div className="splash" data-leaving={step === 'leaving' || undefined} aria-hidden="true"><OpeningLogo /></div>;
}

const subscribe = (listener: () => void) => {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
};

/** Stays at the top while there is no internet and the page still shows what it had loaded. */
export function OfflineNote() {
  const { t } = useI18n();
  const online = useSyncExternalStore(subscribe, () => navigator.onLine);
  return <div className="offline-note" role="status">{!online && <span><Signal size={20} />{t('app.offline')}</span>}</div>;
}

import { useEffect, useState } from 'react';
import { OpeningLogo } from './icons';

/** Long enough for the logo to put itself together. */
const SHOWN = 600;

/** The logo that puts itself together while the app opens, on the home screen and in a browser alike. */
export function Splash({ ready }: { ready: boolean }) {
  const [step, setStep] = useState<'shown' | 'leaving' | 'gone'>('shown');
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

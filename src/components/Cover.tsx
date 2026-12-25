import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../i18n';
import { EASE } from '../lib/motion';

/** Until the last star stands */
const TIME = 400;

/** Drawn, because the star of a font is small and stands high. */
function Stars() {
  const { t } = useI18n();
  return (
    <span className="stars">
      <span className="sr-only">{t('overview.covered')}</span>
      {Array.from({ length: 5 }, (_, i) => (
        <svg key={i} viewBox="-10 -10 20 20" aria-hidden="true" style={{ '--i': i } as object}>
          {[0, 60, 120].map((turn) => <path key={turn} d="M-3 -10H3L1.8 0L3 10H-3L-1.8 0Z" transform={`rotate(${turn})`} />)}
        </svg>
      ))}
    </span>
  );
}

/** A sum under the eye. The old look leaves quickly while the new one comes; then a covered sum is not in the page at all. */
export function Cover({ hidden, children }: { hidden: boolean; children: ReactNode }) {
  const box = useRef<HTMLSpanElement>(null);
  const width = useRef(0);
  const [state, setState] = useState({ hidden, moving: false });
  if (state.hidden !== hidden) setState({ hidden, moving: true });
  useEffect(() => {
    if (!state.moving) return;
    const timer = window.setTimeout(() => setState((now) => ({ ...now, moving: false })), TIME);
    return () => window.clearTimeout(timer);
  }, [state]);
  // What stands beside the sum slides along instead of jumping.
  useLayoutEffect(() => {
    const element = box.current!;
    const before = width.current;
    const after = element.offsetWidth;
    if (before && before !== after && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      element.animate([{ width: `${before}px` }, { width: `${after}px` }], { duration: 260, easing: EASE });
    }
  }, [hidden]);
  useLayoutEffect(() => {
    if (!state.moving) width.current = box.current!.offsetWidth;
  });
  return (
    <span ref={box} className="cover" data-moving={state.moving || undefined}>
      <span key={String(hidden)} className="cover__in">{hidden ? <Stars /> : children}</span>
      {state.moving && <span className="cover__out" aria-hidden="true">{hidden ? children : <Stars />}</span>}
    </span>
  );
}

/** Something that comes and goes, such as the exact sum under a covered one: it fades, and what is below closes up. */
export function Fold({ hidden, children }: { hidden: boolean; children: ReactNode }) {
  const [state, setState] = useState({ hidden, moving: false });
  if (state.hidden !== hidden) setState({ hidden, moving: true });
  useEffect(() => {
    if (!state.moving) return;
    const timer = window.setTimeout(() => setState((now) => ({ ...now, moving: false })), TIME);
    return () => window.clearTimeout(timer);
  }, [state]);
  if (hidden && !state.moving) return null;
  return <div className="fold" data-moving={state.moving ? (hidden ? 'out' : 'in') : undefined} aria-hidden={hidden || undefined}><div>{children}</div></div>;
}

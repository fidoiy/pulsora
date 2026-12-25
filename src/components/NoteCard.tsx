import { ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { T_LEAVE } from '../lib/motion';

/** How long the card slides in (app.css), and stays. */
const COMES = 950, STAYS = 5000;
/** How far up the card is pulled to put it away, and how far it moves before that is a pull and not a press. */
const AWAY = 20, PULL = 6;

/** A short word from above, over any page; a press opens what it is about. It goes by itself, but not from under a mouse or the keyboard; a finger or a mouse pulls it up and away, and so does Escape. */
export function NoteCard({ icon, text, onOpen, onClose }: { icon: ReactNode; text: string; onOpen: () => void; onClose: () => void }) {
  const [held, setHeld] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const close = useRef(onClose);
  const pull = useRef<{ from: number; moved: boolean } | null>(null);
  const pulled = useRef(false);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    if (held && !leaving) return;
    const timer = setTimeout(() => (leaving ? close.current() : setLeaving(true)), leaving ? T_LEAVE : COMES + STAYS);
    return () => clearTimeout(timer);
  }, [held, leaving]);
  function down(event: PointerEvent<HTMLElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    pull.current = { from: event.clientY, moved: false };
    pulled.current = false;
  }
  function move(event: PointerEvent<HTMLElement>) {
    const now = pull.current;
    if (!now) return;
    const way = event.clientY - now.from;
    if (!now.moved) {
      if (Math.abs(way) < PULL) return;
      now.moved = pulled.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      event.currentTarget.style.transition = 'none';
    }
    event.currentTarget.style.transform = `translateY(${Math.min(way, 0)}px)`;
  }
  function up(event: PointerEvent<HTMLElement>) {
    const now = pull.current;
    pull.current = null;
    if (!now?.moved) return;
    event.currentTarget.style.transition = '';
    // Let go too early, or taken over by the browser: it slides back
    if (event.type === 'pointerup' && now.from - event.clientY >= AWAY) setLeaving(true);
    else event.currentTarget.style.transform = '';
  }
  return (
    <aside className="remind" aria-label={text} data-leaving={leaving ? '' : undefined}
      onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}
      onFocus={(event) => { if (event.target.matches(':focus-visible')) setHeld(true); }} onBlur={() => setHeld(false)}
      onKeyDown={(event) => { if (event.key === 'Escape') setLeaving(true); }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <button type="button" className="remind__open" onClick={() => { if (!pulled.current) onOpen(); }}>{icon}<span>{text}</span><ChevronRight size={16} aria-hidden="true" /></button>
    </aside>
  );
}

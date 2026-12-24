import '@fontsource-variable/geist';
import { LucideProvider } from 'lucide-react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { LINE } from './components/icons';
import { watchDevice } from './lib/device';
import './lib/install';
import './styles/app.css';

// Fast presses on a button are not a double click on text: without this the browser marks the words near it.
// What counts is where the first press was, because a button may move or be covered by an animation before the next one.
let onControl = false;
let pressed = -Infinity;
document.addEventListener('mousedown', (event) => {
  const target = event.target as Element;
  // Windows counts presses 1, 2, 3, 1, 2, 3, so a new "first" one soon after another still belongs to the same series.
  if (event.detail < 2 && !(onControl && event.timeStamp - pressed < 500)) onControl = Boolean(target.closest('button, a, label, summary'));
  pressed = event.timeStamp;
  if (event.detail > 1 && onControl && !target.closest('input, select, textarea')) event.preventDefault();
});

// A finger or a mouse needs no focus ring, also when a closed window gives the focus back; the first press of a key that moves the focus brings it back.
const root = document.documentElement;
window.addEventListener('pointerdown', () => root.setAttribute('data-pointer', ''), true);
window.addEventListener('keydown', (event) => /^(Tab|Arrow)/.test(event.key) && root.removeAttribute('data-pointer'), true);

watchDevice();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LucideProvider strokeWidth={LINE} absoluteStrokeWidth>
      <App />
    </LucideProvider>
  </StrictMode>,
);

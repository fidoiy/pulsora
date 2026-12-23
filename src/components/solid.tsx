import type { ReactNode } from 'react';

const line = (width: number) => ({ fill: 'none', stroke: 'currentColor', strokeWidth: width, strokeLinecap: 'round', strokeLinejoin: 'round' }) as const;

/** A filled figure with thin lines cut out of it, so whatever is behind shows through. */
const Cut = ({ id, lines, width = 2, children }: { id: string; lines: string; width?: number; children: ReactNode }) => (
  <>
    <mask id={`cut-${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
      <path fill="#fff" d="M0 0h24v24H0z" /><path d={lines} {...line(width)} stroke="#000" />
    </mask>
    <g mask={`url(#cut-${id})`}>{children}</g>
  </>
);

/** Filled icons of the settings; each is used once on a page, so the names of the masks stay unique. */
const ICONS = {
  lock: <><rect x="4" y="10" width="16" height="11.5" rx="3.5" /><path d="M8 11V7.2a4 4 0 0 1 8 0V11" {...line(2.4)} /></>,
  key: <><path fillRule="evenodd" d="M8 10.5a5.75 5.75 0 1 0 0 11.5 5.75 5.75 0 1 0 0-11.5zm-.5 4.25a2 2 0 1 1 0 4 2 2 0 1 1 0-4z" /><path d="M12 12.2 20 4.2M16.3 8l3.2 3.2" {...line(2.6)} /></>,
  coin: <Cut id="coin" width={1.8} lines="M15 9.2c-.5-1-1.6-1.6-3-1.6-1.7 0-3 .8-3 2.2 0 3 6 1.4 6 4.4 0 1.4-1.3 2.2-3 2.2-1.4 0-2.5-.6-3-1.6M12 6v12"><circle cx="12" cy="12" r="10" /></Cut>,
  shield: <Cut id="shield" lines="m8.8 12 2.2 2.2 4.2-4.2"><path d="M20.5 13c0 5-3.7 7.7-8 9.2a1.5 1.5 0 0 1-1 0c-4.3-1.5-8-4.2-8-9.2V6A1.5 1.5 0 0 1 5 4.5c2 0 4.2-1.1 6-2.6a1.5 1.5 0 0 1 2 0c1.8 1.5 4 2.6 6 2.6A1.5 1.5 0 0 1 20.5 6z" /></Cut>,
  theme: <><circle cx="12" cy="12" r="9" {...line(2.2)} /><path d="M12 3a9 9 0 0 1 0 18z" /></>,
  language: <Cut id="language" width={1.7} lines="M1 12h22M12 1c3 3.2 4.3 6.8 4.3 11S15 19.8 12 23c-3-3.2-4.3-6.8-4.3-11S9 4.2 12 1z"><circle cx="12" cy="12" r="10" /></Cut>,
  signOut: <><path d="M6.5 2.5H11A1.5 1.5 0 0 1 12.5 4v16a1.5 1.5 0 0 1-1.5 1.5H6.5a4 4 0 0 1-4-4v-11a4 4 0 0 1 4-4z" /><path d="M16 12h5.5M18.3 8.3 22 12l-3.7 3.7" {...line(2.2)} /></>,
  monitor: <Cut id="monitor" lines="M6 12.5h2.5L10.5 8l3 8 2-3.5H18"><rect x="2" y="2.5" width="20" height="19" rx="5" /></Cut>,
  addToHome: <><rect x="2" y="2" width="9" height="9" rx="2.8" /><rect x="13" y="2" width="9" height="9" rx="2.8" /><rect x="2" y="13" width="9" height="9" rx="2.8" /><path d="M17.5 13.9v7.2M13.9 17.5h7.2" {...line(2.4)} /></>,
  trash: <><path d="M4 6.5h16M9 6V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V6" {...line(2.2)} /><path d="M5.5 9h13l-.8 10a3 3 0 0 1-3 2.8H9.3a3 3 0 0 1-3-2.8z" /></>,
  mail: <Cut id="mail" lines="m3 7.5 9 6 9-6"><rect x="1.5" y="4" width="21" height="16" rx="3.5" /></Cut>,
};

/** One colour each; the letter beside the email stays quiet. */
const COLORS: Partial<Record<keyof typeof ICONS, string>> = { coin: 'green', lock: 'blue', key: 'amber', theme: 'violet', language: 'sky', shield: 'teal', monitor: 'pink', addToHome: 'sky', trash: 'coral' };

export const Solid = ({ name, size = 22 }: { name: keyof typeof ICONS; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" data-color={COLORS[name]} aria-hidden="true">{ICONS[name]}</svg>
);

import type { ReactNode } from 'react';
import type { AvatarShape } from '../../shared/avatars';

/** The same piece `count` times around the centre. */
const turn = (count: number, piece: ReactNode, full = 360) =>
  Array.from({ length: count }, (_, at) => <g key={at} transform={`rotate(${(at * full) / count} 12 12)`}>{piece}</g>);

const line = (width: number) => ({ fill: 'none', stroke: 'currentColor', strokeWidth: width, strokeLinecap: 'round', strokeLinejoin: 'round' }) as const;

/** Flat figures of one colour on a 24 × 24 field, heavy enough to be told apart at 15 px. */
const SHAPES: Record<AvatarShape, ReactNode> = {
  flower: <>{turn(6, <circle cx="12" cy="6" r="4.2" />)}<circle cx="12" cy="12" r="5" /></>,
  clover: <>{turn(4, <circle cx="7.2" cy="7.2" r="5.2" />)}<path d="M7.2 7.2h9.6v9.6H7.2z" /></>,
  sparkle: <path d="M12 1c.9 7 4 10.1 11 11-7 .9-10.1 4-11 11-.9-7-4-10.1-11-11 7-.9 10.1-4 11-11z" />,
  burst: turn(3, <rect x="4.6" y="4.6" width="14.8" height="14.8" rx="1.5" />, 90),
  rings: <><circle cx="12" cy="12" r="9.2" {...line(3)} /><circle cx="12" cy="12" r="4" /></>,
  arches: <><path d="M2 21v-8a10 10 0 0 1 20 0v8h-4v-8a6 6 0 0 0-12 0v8z" /><path d="M9 21v-8a3 3 0 0 1 6 0v8z" /></>,
  halves: <><path d="M1.5 11a8.5 8.5 0 0 1 17 0z" /><path d="M5.5 13a8.5 8.5 0 0 0 17 0z" /></>,
  bowls: <><path d="M3 2h18a9 9 0 0 1-18 0z" /><path d="M3 22h18a9 9 0 0 0-18 0z" /></>,
  petals: turn(4, <path d="M2 2h3.5a6 6 0 0 1 6 6v3.5H8a6 6 0 0 1-6-6z" />),
  asterisk: turn(3, <rect x="9.8" y="1.5" width="4.4" height="21" rx="2.2" />, 180),
  pills: <g transform="rotate(45 12 12)"><rect x="3.5" y="7" width="5" height="10" rx="2.5" /><rect x="9.5" y="1.5" width="5" height="21" rx="2.5" /><rect x="15.5" y="7" width="5" height="10" rx="2.5" /></g>,
  dots: [4.5, 12, 19.5].flatMap((cx) => [4.5, 12, 19.5].map((cy) => <circle key={`${cx} ${cy}`} cx={cx} cy={cy} r="2.8" />)),
  diamonds: <g transform="rotate(45 12 12)">{turn(4, <rect x="4.5" y="4.5" width="6.7" height="6.7" rx="1.2" />)}</g>,
  orbit: <><circle cx="10" cy="14" r="8" /><circle cx="20" cy="4.5" r="3" /></>,
  duo: <path fillRule="evenodd" d="M1.5 12a7 7 0 1 0 14 0 7 7 0 1 0-14 0zm7 0a7 7 0 1 0 14 0 7 7 0 1 0-14 0z" />,
  trio: turn(3, <circle cx="12" cy="6.2" r="4.7" />),
  waves: [5.5, 12, 18.5].map((y) => <path key={y} d={`M2.5 ${y}c3.2-4 6.3-4 9.5 0s6.3 4 9.5 0`} {...line(3.4)} />),
  stripes: <><rect x="2" y="3" width="13" height="5" rx="2.5" /><rect x="9" y="9.5" width="13" height="5" rx="2.5" /><rect x="2" y="16" width="13" height="5" rx="2.5" /></>,
  drop: <path fillRule="evenodd" d="M12 2h10v10A10 10 0 1 1 12 2zm0 6.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 1 0 0-7.6z" />,
  peaks: <path fillRule="evenodd" d="M8.5 4.5 16 19.5H1zM15.5 4.5 23 19.5H8z" />,
  hexagon: <path fillRule="evenodd" d="m12 1.5 9 5.2v10.6l-9 5.2-9-5.2V6.7zM12 7.5 8 9.7v4.6l4 2.2 4-2.2V9.7z" />,
  tiles: <><path d="M11.3 2v9.3H2A9.3 9.3 0 0 1 11.3 2z" /><path d="M12.7 22v-9.3H22a9.3 9.3 0 0 1-9.3 9.3z" /><circle cx="17.35" cy="6.65" r="4.65" /><circle cx="6.65" cy="17.35" r="4.65" /></>,
  fan: turn(3, <path d="M12 12C6 9.5 6 3.5 12 1c6 2.5 6 8.5 0 11z" />),
  loop: <path d="M12 12C10 8.5 8.2 7 6.5 7a5 5 0 0 0 0 10c1.7 0 3.5-1.5 5.5-5s3.8-5 5.5-5a5 5 0 0 1 0 10c-1.7 0-3.5-1.5-5.5-5z" {...line(3.4)} />,
  cutout: <path fillRule="evenodd" d="M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20zm0 3.5c.6 4.2 2.3 5.9 6.5 6.5-4.2.6-5.9 2.3-6.5 6.5-.6-4.2-2.3-5.9-6.5-6.5 4.2-.6 5.9-2.3 6.5-6.5z" />,
  bloom: turn(8, <ellipse cx="12" cy="5.3" rx="2.1" ry="4.2" />),
};

export const Shape = ({ name }: { name: AvatarShape }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">{SHAPES[name]}</svg>
);

import type { ReactNode } from 'react';

/** The points of a star around x, y. */
function star(x: number, y: number, r: number, points = 5, inner = 0.4, turn = 0) {
  return Array.from({ length: points * 2 }, (_, i) => {
    const a = (Math.PI * i) / points - Math.PI / 2 + turn;
    const size = i % 2 ? r * inner : r;
    return `${(x + Math.cos(a) * size).toFixed(2)},${(y + Math.sin(a) * size).toFixed(2)}`;
  }).join(' ');
}

const stripe = (y: number, height: number, fill: string) => <path key={y} d={`M0 ${y}h24v${height}H0z`} fill={fill} />;

/** Flags simplified for a small round picture. They are drawn, because Windows has no flags among its emoji. */
const FLAGS: Record<string, ReactNode> = {
  UZS: <>
    {stripe(0, 24, '#fff')}{stripe(0, 7.6, '#0099b5')}{stripe(16.4, 7.6, '#1eb53a')}{stripe(7.6, 0.8, '#ce1126')}{stripe(15.6, 0.8, '#ce1126')}
    <path d="M9.4 1.9a2.5 2.5 0 1 0 0 4.4 2.2 2.2 0 1 1 0-4.4Z" fill="#fff" />
    {[[12, 5.6], [14.6, 5.6], [17.2, 5.6], [14.6, 3], [17.2, 3]].map(([x, y]) => <polygon key={`${x}${y}`} points={star(x!, y!, 1)} fill="#fff" />)}
  </>,
  USD: <>
    {stripe(0, 24, '#fff')}{[0, 6.86, 13.72, 20.58].map((y) => stripe(y, 3.43, '#c8313e'))}
    <path d="M0 0h12v13.72H0z" fill="#2f3f73" />
    {[[5, 5], [9, 5], [7, 8], [3, 8], [5, 11], [9, 11], [9, 2.2]].map(([x, y]) => <polygon key={`${x}-${y}`} points={star(x!, y!, 1.2)} fill="#fff" />)}
  </>,
  EUR: <>
    {stripe(0, 24, '#039')}
    {Array.from({ length: 12 }, (_, i) => <polygon key={i} points={star(12 + 7 * Math.sin((i * Math.PI) / 6), 12 - 7 * Math.cos((i * Math.PI) / 6), 1.5)} fill="#fc0" />)}
  </>,
  RUB: <>{stripe(0, 8, '#fff')}{stripe(8, 8, '#0039a6')}{stripe(16, 8, '#d52b1e')}</>,
  KZT: <>
    {stripe(0, 24, '#00afca')}
    <polygon points={star(12, 9.6, 6, 20, 0.78)} fill="#fec50c" /><circle cx="12" cy="9.6" r="3.7" fill="#fec50c" stroke="#00afca" strokeWidth=".7" />
    <path d="M4.4 13.2c1.6 3.4 4.4 4.6 6.4 4.8L12 19.6l1.2-1.6c2-.2 4.8-1.4 6.4-4.8-2 1.9-4.6 2.7-7.6 2.7s-5.6-.8-7.6-2.7Z" fill="#fec50c" />
  </>,
  KGS: <>
    {stripe(0, 24, '#e8112d')}
    <polygon points={star(12, 12, 7.4, 20, 0.72)} fill="#ffef00" /><circle cx="12" cy="12" r="4" fill="#ffef00" stroke="#e8112d" strokeWidth=".9" />
    <path d="M8.6 10.4c2.6.4 5 2.4 6 5M15.4 10.4c-2.6.4-5 2.4-6 5" fill="none" stroke="#e8112d" strokeWidth=".8" />
  </>,
  TRY: <>
    {stripe(0, 24, '#e30a17')}<circle cx="9.6" cy="12" r="5.4" fill="#fff" /><circle cx="11" cy="12" r="4.3" fill="#e30a17" />
    <polygon points={star(16.2, 12, 2.7, 5, 0.4, -Math.PI / 2)} fill="#fff" />
  </>,
  GBP: <>
    {stripe(0, 24, '#012169')}<path d="m0 0 24 24M24 0 0 24" stroke="#fff" strokeWidth="4.6" /><path d="m0 0 24 24M24 0 0 24" stroke="#c8102e" strokeWidth="1.8" />
    <path d="M12 0v24M0 12h24" stroke="#fff" strokeWidth="7.4" /><path d="M12 0v24M0 12h24" stroke="#c8102e" strokeWidth="4.4" />
  </>,
  CNY: <>
    {stripe(0, 24, '#ee1c25')}<polygon points={star(8.4, 11, 4.2)} fill="#ff0" />
    {[[14.4, 5.6], [17, 8.6], [17, 12.6], [14.4, 15.8]].map(([x, y]) => <polygon key={y} points={star(x!, y!, 1.5)} fill="#ff0" />)}
  </>,
  AED: <>{stripe(0, 8, '#00732f')}{stripe(8, 8, '#fff')}{stripe(16, 8, '#000')}<path d="M0 0h7.5v24H0z" fill="#f00" /></>,
};

export function Flag({ currency }: { currency: string }) {
  return <svg className="flag" viewBox="0 0 24 24" width={24} height={24} aria-hidden="true">{FLAGS[currency]}</svg>;
}

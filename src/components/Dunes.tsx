/** The pictures beside the forms: hills like the areas of a chart, under a soft light. Blue for coming back, green with a rising sun for a new account, a violet night with a moon for a forgotten password. */
const VIEWS = {
  day: {
    stars: [],
    sun: [318, 238, 30], rings: [92, 152, 218],
    sky: ['#2b48a8', '#5b84ee', '#a9c3ff'], light: '#dfe9ff',
    far: ['#7d9cec', '#3d5bbb'], lit: ['#86a6f8', '#2c479f'], shade: ['#263f94', '#101d4d', '#0a1130'],
    hills: [
      'M0 338C70 300 120 296 178 318C250 344 330 262 460 292V600H0Z',
      'M0 446C90 420 150 330 222 318C300 330 372 404 460 420V600H0Z',
      'M222 318C300 330 372 404 460 420V600H0V548C96 500 236 492 276 446C306 410 240 372 222 318Z',
    ],
  },
  dawn: {
    stars: [],
    sun: [150, 306, 44], rings: [104, 172, 246],
    sky: ['#0c5a48', '#2aa57c', '#a8efcb'], light: '#e2fff0',
    far: ['#6fd3a8', '#1f8463'], lit: ['#86e0b8', '#1b6f55'], shade: ['#14604a', '#0a3529', '#05201a'],
    hills: [
      'M0 330C60 300 118 318 176 338C262 366 350 306 460 252V600H0Z',
      'M0 398C80 392 190 372 296 300C352 312 404 362 460 378V600H0Z',
      'M296 300C230 344 268 392 214 430C160 466 60 462 0 500V600H460V378C404 362 352 312 296 300Z',
    ],
  },
  night: {
    /** With stars the light is a moon. */
    stars: [[64, 92, 1.6], [128, 188, 1.2], [96, 268, 1.5], [206, 66, 1.3], [262, 150, 1.1], [398, 74, 1.7], [424, 236, 1.2], [330, 40, 1.1], [36, 212, 1.1], [180, 262, 1.1]],
    sun: [322, 188, 34], rings: [96, 158, 226],
    sky: ['#2a1a63', '#6b46c9', '#c3a6f7'], light: '#eee4ff',
    far: ['#9a7be0', '#5336a3'], lit: ['#a88bec', '#43298c'], shade: ['#38217a', '#1c1046', '#110a2c'],
    hills: [
      'M0 306C80 330 128 372 206 362C300 350 366 292 460 306V600H0Z',
      'M0 372C64 344 112 338 164 356C250 386 340 452 460 432V600H0Z',
      'M164 356C250 386 340 452 460 432V600H0V566C70 540 190 536 222 484C246 444 196 402 164 356Z',
    ],
  },
} as const;

export function Dunes({ view, on }: { view: keyof typeof VIEWS; on: boolean }) {
  const { stars, sun: [x, y, r], rings, sky, light, far, lit, shade, hills } = VIEWS[view];
  const id = (name: string) => `${view}-${name}`;
  const fill = (name: string) => `url(#${id(name)})`;
  return (
    <svg className="dunes" data-on={on} viewBox="0 0 460 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id={id('sky')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={sky[0]} /><stop offset=".32" stopColor={sky[1]} /><stop offset=".56" stopColor={sky[2]} />
        </linearGradient>
        <radialGradient id={id('light')} cx={x} cy={y} r={r + 160} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" stopOpacity=".75" /><stop offset=".35" stopColor={light} stopOpacity=".28" /><stop offset="1" stopColor={light} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('far')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={far[0]} /><stop offset=".5" stopColor={far[1]} /></linearGradient>
        <linearGradient id={id('lit')} x1="0" y1="0" x2=".25" y2="1"><stop offset="0" stopColor={lit[0]} /><stop offset=".7" stopColor={lit[1]} /></linearGradient>
        <linearGradient id={id('shade')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={shade[0]} /><stop offset=".55" stopColor={shade[1]} /><stop offset="1" stopColor={shade[2]} /></linearGradient>
      </defs>
      <path fill={fill('sky')} d="M0 0H460V600H0Z" />
      <g fill="none" stroke="#fff" strokeWidth="1">
        {rings.map((ring, i) => <circle key={ring} cx={x} cy={y} r={ring} opacity={[0.34, 0.22, 0.13][i]} />)}
      </g>
      <path fill={fill('light')} d="M0 0H460V600H0Z" />
      {stars.map(([left, top, size]) => <circle key={left} cx={left} cy={top} r={size} fill="#fff" opacity=".8" />)}
      {stars.length ? <path fill="#fff" d={`M${x} ${y - r}A${r * .75} ${r * .75} 0 0 0 ${x + r} ${y}A${r} ${r} 0 1 1 ${x} ${y - r}Z`} /> : <circle cx={x} cy={y} r={r} fill="#fff" />}
      <path fill={fill('far')} d={hills[0]} />
      <path fill={fill('lit')} d={hills[1]} />
      <path fill={fill('shade')} d={hills[2]} />
    </svg>
  );
}

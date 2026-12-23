/** The colours of the 200,000 note: its paper, three tones for the stone, and the blue of the tiles. */
const TONES = { paper: '#a6dbd7', light: '#bce5e1', wall: '#8accca', stone: '#7ac1c1', shade: '#6bb0b4', tile: '#2f6fb7' };

const arch = (x: number, top: number, half: number, rise: number) =>
  `M${x - half} 101V${top + rise}C${x - half} ${top + rise * 0.45} ${x - half * 0.45} ${top + rise * 0.3} ${x} ${top}C${x + half * 0.45} ${top + rise * 0.3} ${x + half} ${top + rise * 0.45} ${x + half} ${top + rise}V101z`;

/** A tower with its lantern and dome. */
const Tower = ({ x }: { x: number }) => (
  <>
    <path fill={TONES.shade} d={`M${x - 4} 38h8v63h-8z`} />
    <path fill={TONES.light} d={`M${x - 3} 28h6v9h-6z`} /><path fill={TONES.shade} d={`M${x - 1} 30h2v7h-2zM${x - 5} 36.5h10V39h-10z`} />
    <path fill={TONES.tile} d={`M${x - 3.8} 28c-.6-4 2.2-6 3.8-10 1.6 4 4.4 6 3.8 10z`} />
  </>
);

/**
 * Cash looks like Uzbek money. Drawn by hand after the 200,000 note: the palace of Khudayar Khan in Kokand before the
 * eight-pointed star, in the tones of the paper. Without the number, which could be taken for the sum of the person.
 */
export const Banknote = ({ className, small }: { className?: string; /** For a badge: only the portal, close up */ small?: boolean }) => (
  <svg className={className} viewBox={small ? '75 14 88 58' : '0 0 160 100'} preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
    <path fill={TONES.paper} d="M0 0h160v100H0z" />
    <g transform="translate(119 48)" fill={TONES.light}><path d="M-33-33h66v66h-66z" /><path d="M-33-33h66v66h-66z" transform="rotate(45)" /></g>
    {/* The wings, then the portal with its towers */}
    <path fill={TONES.wall} d="M76 52h86v49H76z" /><path fill={TONES.tile} d="M76 52h86v5H76z" />
    <path fill={TONES.stone} d={[84, 154].map((x) => arch(x, 66, 5.5, 12)).join('')} />
    <path fill={TONES.stone} d="M99 41h40v60H99z" /><path fill={TONES.tile} d="M99 41h40v6H99z" />
    <path fill={TONES.light} d={arch(119, 52, 13, 20)} /><path fill={TONES.shade} d={arch(119, 56, 10.5, 18)} />
    <path fill={TONES.wall} d={arch(119, 74, 5, 10)} />
    <Tower x={97} /><Tower x={141} />
  </svg>
);

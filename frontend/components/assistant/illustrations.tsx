// Decorative, hand-built SVG illustrations (no external images). All are aria-hidden.

const LEAF = "M0 0 C 12 -11, 36 -13, 54 0 C 36 13, 12 11, 0 0 Z";

const SPRIG: [number, number, number, number][] = [
  // x, y, rotation, scale
  [44, 196, -112, 1.05], [62, 178, -20, 1.1], [78, 150, -128, 1.15], [102, 132, -32, 1.2],
  [120, 104, -138, 1.1], [146, 88, -42, 1.05], [160, 62, -146, 0.95], [186, 48, -50, 0.9], [204, 30, -84, 0.8],
];
const SPRIG_2: [number, number, number, number][] = [
  [8, 200, -80, 0.8], [18, 178, -150, 0.75], [30, 162, -40, 0.7], [36, 140, -120, 0.65],
];

/** Translucent leafy sprig for the bottom of the sidebar. */
export function LeafSprig({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 240 220" className={className} aria-hidden focusable="false">
      <g fill="none" stroke="#166534" strokeLinecap="round" strokeOpacity="0.22">
        <path d="M34 224 C 70 170, 120 120, 214 26" strokeWidth="2" />
        <path d="M4 224 C 14 196, 24 168, 40 132" strokeWidth="1.6" />
      </g>
      {[...SPRIG, ...SPRIG_2].map(([x, y, r, s], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
          <path d={LEAF} fill={i % 3 === 0 ? "#22c55e" : "#4ade80"} fillOpacity={0.16 + (i % 4) * 0.03} />
          <path d="M2 0 L 48 0" stroke="#166534" strokeOpacity="0.18" strokeWidth="1" />
        </g>
      ))}
    </svg>
  );
}

// Deterministic grass blades (no Math.random, so server and client render the same markup).
const BLADES = Array.from({ length: 96 }, (_, i) => {
  const x = Math.round((i * 3.4 + ((i * 37) % 5) - 2) * 10) / 10;
  const h = 12 + ((i * 53) % 15);
  const lean = ((i * 29) % 9) - 4;
  return {
    d: `M${x - 1.6} 170 Q ${x + lean * 0.4} ${170 - h * 0.55} ${x + lean} ${170 - h} Q ${x + lean * 0.25} ${170 - h * 0.45} ${x + 1.6} 170 Z`,
    fill: i % 3 === 0 ? "#14532d" : i % 3 === 1 ? "#166534" : "#15803d",
  };
});

/** A sunny lawn: soft sky, rolling mowed hills and a fringe of grass. */
export function LawnScene({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 320 170" preserveAspectRatio="xMidYMax slice" className={className} aria-hidden focusable="false">
      <defs>
        <linearGradient id="lb-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f0fdf4" />
          <stop offset="1" stopColor="#dcfce7" />
        </linearGradient>
        <linearGradient id="lb-hill" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#4ade80" />
          <stop offset="1" stopColor="#22c55e" />
        </linearGradient>
        <pattern id="lb-stripes" width="28" height="170" patternUnits="userSpaceOnUse" patternTransform="skewX(-28)">
          <rect width="14" height="170" fill="#16a34a" />
          <rect x="14" width="14" height="170" fill="#15803d" />
        </pattern>
      </defs>
      <rect width="320" height="170" fill="url(#lb-sky)" />
      <circle cx="226" cy="38" r="20" fill="#fde68a" fillOpacity="0.5" />
      <circle cx="226" cy="38" r="12" fill="#fcd34d" fillOpacity="0.65" />
      <path d="M0 112 C 70 88, 150 100, 210 92 C 260 86, 300 90, 320 84 L320 170 L0 170 Z" fill="#bbf7d0" />
      <path d="M0 126 C 90 108, 190 124, 320 104 L320 170 L0 170 Z" fill="url(#lb-hill)" />
      <path d="M0 140 C 110 126, 220 142, 320 128 L320 170 L0 170 Z" fill="url(#lb-stripes)" />
      {BLADES.map((b, i) => <path key={i} d={b.d} fill={b.fill} />)}
    </svg>
  );
}

/** Small brand mark: a two-leaf sprout in a rounded green square. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden focusable="false">
      <rect width="32" height="32" rx="9" fill="#166534" />
      <path d="M16 25 V 15" stroke="#dcfce7" strokeWidth="2" strokeLinecap="round" />
      <path d="M16 16 C 16 10, 20 7, 25 7 C 25 12, 22 16, 16 16 Z" fill="#22c55e" />
      <path d="M16 19 C 16 14, 12 11, 7 11 C 7 16, 10 19, 16 19 Z" fill="#86efac" />
    </svg>
  );
}

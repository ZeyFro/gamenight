import type { CSSProperties, ReactNode } from "react";

/**
 * Décors des bannières de thème de saison (S01) : SVG dessiné à la main, sans image ni `id`, positions écrites (même HTML partout).
 * Une bannière va du bandeau très large à la carte tout en hauteur : le décor est découpé en couches ancrées (haut, coins, bas)
 * et les particules sont posées en pourcentage, rien n'est étiré. Ciel et animations : `profile-cosmetics.css`.
 */
const timing = (time: number, lag: number) => ({ "--art-time": `${time}s`, "--art-lag": `${-lag}s` }) as CSSProperties;

/** Semis : [x %, y %, taille]. */
const SPOTS = [
  [4, 46, 1], [9, 18, 0.7], [14, 68, 0.8], [21, 34, 1.1], [27, 12, 0.6], [31, 55, 0.9], [37, 27, 0.7], [42, 73, 1], [47, 9, 0.8], [52, 42, 0.6], [57, 21, 1.1],
  [61, 62, 0.7], [66, 33, 0.9], [71, 14, 0.6], [75, 52, 1], [81, 29, 0.8], [86, 66, 0.7], [90, 17, 1], [95, 43, 0.8], [17, 6, 0.9], [54, 78, 0.8], [78, 80, 0.9],
] as const;

/** Particules : chaque forme est centrée sur (0, 0). */
const air = (shape: (i: number) => ReactNode, move: string, time: number) => (
  <svg className="pc-scene-air">
    {SPOTS.map(([x, y, size], i) => (
      <svg key={`${x}-${y}`} x={`${x}%`} y={`${y}%`} overflow="visible">
        <g className={move} style={timing(time + (i % 5), i * 1.3)}><g transform={`scale(${size}) rotate(${(i * 47) % 360})`}>{shape(i)}</g></g>
      </svg>
    ))}
  </svg>
);

const around = (count: number, child: ReactNode) => Array.from({ length: count }, (_, i) => <g key={i} transform={`rotate(${(i * 360) / count})`}>{child}</g>);

/** Coin haut gauche ; `mirror` le pose à droite. */
const corner = (art: ReactNode, mirror = false) => (
  <svg className={`pc-scene-corner${mirror ? " pc-scene-right" : ""}`} viewBox="0 0 160 120" preserveAspectRatio="xMinYMin meet">{art}</svg>
);
/** Sol : 1600 de large, centré ; un bandeau large en montre plus, sans déformer. */
const ground = (art: ReactNode) => <svg className="pc-scene-ground" viewBox="0 0 1600 120" preserveAspectRatio="xMidYMax slice">{art}</svg>;
const every = (step: number, child: (i: number) => ReactNode) => Array.from({ length: Math.ceil(1600 / step) }, (_, i) => <g key={i} transform={`translate(${i * step} 0)`}>{child(i)}</g>);

// ─── Givre ──────────────────────────────────────────────────────────────────
/** Fougère de givre : une tige, des barbes en chevron qui raccourcissent, chacune avec ses aiguilles. */
const fern = (length: number) => {
  const barbs = Array.from({ length: 7 }, (_, i) => {
    const x = (length * (i + 1)) / 8.5;
    const arm = length * 0.34 * (1 - i / 9);
    const needle = arm * 0.3;
    return [-1, 1].map((side) => `M${x} 0l${arm * 0.62} ${side * arm * 0.78}m${-arm * 0.31} ${-side * arm * 0.39}l${needle} 0m${-needle} 0l${-needle * 0.2} ${side * needle}`).join("");
  });
  return <path d={`M0 0H${length}${barbs.join("")}`} />;
};
const frost = (
  <g fill="none" stroke="#eaf8ff" strokeLinecap="round">
    <g strokeWidth="1.6">{[[4, 4, 24, 118], [2, 2, 52, 84], [2, 6, 82, 70]].map(([x, y, angle, length]) => <g key={angle} transform={`translate(${x} ${y}) rotate(${angle})`} opacity="0.9">{fern(length)}</g>)}</g>
    <path strokeWidth="2.5" opacity="0.55" d="M0 62Q10 40 6 26Q18 12 34 10Q52 2 84 0" />
  </g>
);
const flake = <g stroke="#fff" strokeWidth="1" strokeLinecap="round">{around(6, <path d="M0 0V-5M0 -3l-1.6 -1.6M0 -3l1.6 -1.6" />)}</g>;
const icicles = (
  <svg className="pc-scene-top" viewBox="0 0 1600 40" preserveAspectRatio="xMidYMin slice">
    {every(100, () => <path fill="#d9f1ff" opacity="0.85" d="M0 0H100V5L94 6L91 22L87 6L78 7L75 15L71 7L58 6L53 34L47 6L38 5L35 18L31 6L17 7L14 26L9 6L0 5Z" />)}
  </svg>
);
const pine = (x: number, y: number, s: number) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path fill="#12395c" d="M0 -62L14 -40H8L21 -20H13L27 2H-27L-13 -20H-21L-8 -40H-14Z" />
    <path fill="#f2fbff" d="M0 -62L14 -40L6 -44L0 -38L-6 -45L-14 -40ZM-21 -20L-9 -29L0 -23L9 -29L21 -20L10 -23L0 -16L-10 -23Z" />
  </g>
);
const givre = (
  <>
    <svg className="pc-scene-air"><circle cx="61%" cy="30%" r="17" fill="#f4fbff" opacity="0.95" /><circle cx="61%" cy="30%" r="27" fill="#f4fbff" opacity="0.16" /></svg>
    {ground(<>
      <path fill="#8fc3e6" d="M0 120V82Q100 30 220 68T430 62T660 76T880 52T1100 74T1340 56T1600 72V120Z" />
      {every(230, (i) => <>{pine(40 + (i % 2) * 30, 98, 1.15)}{pine(92, 102, 0.75)}{pine(178, 96, i % 2 ? 1 : 0.6)}</>)}
      <path fill="#dff2fd" d="M0 120V96Q140 76 300 100T640 94T960 102T1280 92T1600 100V120Z" />
      <path fill="#fff" d="M0 120V108Q180 96 380 112T800 106T1200 114T1600 108V120Z" />
    </>)}
    {icicles}
    {corner(frost)}{corner(<g transform="translate(160 0) scale(-1 1)">{frost}</g>, true)}
    {air((i) => (i % 3 ? <circle r="2" fill="#fff" /> : flake), "pc-snow", 7)}
  </>
);

// ─── Floraison ──────────────────────────────────────────────────────────────
const PETAL = "M0 0C-7 -4 -8 -13 -3 -13L0 -11L3 -13C8 -13 7 -4 0 0Z";
const blossom = (x: number, y: number, s: number, fill = "#ffd6e8") => (
  <g key={`${x}-${y}`} transform={`translate(${x} ${y}) scale(${s})`}>
    <g fill={fill} stroke="#e0548f" strokeWidth="0.6">{around(5, <path d={PETAL} />)}</g>
    <g stroke="#c2255c" strokeWidth="0.7">{around(7, <path d="M0 0V-5" />)}</g>
    <circle r="2.6" fill="#ffd43b" />
  </g>
);
const branch = (
  <>
    <g fill="none" stroke="#4a2c2a" strokeLinecap="round">
      <path strokeWidth="7" d="M-4 14Q36 20 62 40T128 54" />
      <path strokeWidth="3.5" d="M38 24Q52 6 84 8M76 46Q82 72 70 92M100 53Q120 36 146 34" />
    </g>
    <g fill="#8ce99a" stroke="#2b8a3e" strokeWidth="0.6">
      {[[52, 16, -20], [88, 56, 40], [64, 80, 110], [128, 38, -30], [22, 26, 70]].map(([x, y, a]) => <path key={x} transform={`translate(${x} ${y}) rotate(${a})`} d="M0 0Q9 -8 19 0Q9 8 0 0Z" />)}
    </g>
    {blossom(26, 16, 1.15)}{blossom(84, 9, 0.95, "#fff0f6")}{blossom(62, 42, 1.25)}{blossom(70, 92, 0.9, "#ffc0da")}{blossom(128, 54, 1)}{blossom(146, 33, 0.8, "#fff0f6")}
    <g fill="#f783ac">{[[110, 30], [80, 70], [44, 36], [136, 60]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="3.5" />)}</g>
  </>
);
const tulip = (x: number, fill: string, h: number) => (
  <g transform={`translate(${x} 112)`}>
    <path d={`M0 6V${-h}M0 -6Q-12 -10 -13 -26Q-2 -20 0 -8`} fill="#40c057" stroke="#2b8a3e" strokeWidth="2.5" />
    <path transform={`translate(0 ${-h})`} fill={fill} d="M-9 -12Q-9 4 0 4T9 -12L4 -6L0 -15L-4 -6Z" />
  </g>
);
const floraison = (
  <>
    {ground(<>
      <path fill="#69b578" d="M0 120V74Q130 36 280 76T560 66T850 80T1120 58T1380 78T1600 64V120Z" />
      <path fill="#2f8f4e" d="M0 120V96Q170 70 340 98T700 92T1040 100T1340 88T1600 98V120Z" />
      {every(32, (i) => <path fill="none" stroke="#8ce99a" strokeWidth="2" strokeLinecap="round" d={`M4 120Q6 ${104 - (i % 3) * 4} 0 ${98 - (i % 4) * 3}M10 120Q10 108 17 ${101 + (i % 3) * 3}`} />)}
      {every(160, (i) => <>{tulip(30, i % 2 ? "#ff6b6b" : "#f783ac", 24)}{tulip(52, "#ffd43b", 16)}{blossom(104, 104, 0.7, "#fff")}{blossom(136, 112, 0.55, "#e5dbff")}</>)}
    </>)}
    {corner(branch)}{corner(<g transform="translate(160 0) scale(-0.8 0.8)">{branch}</g>, true)}
    {air((i) => <path transform="translate(0 6)" fill={i % 2 ? "#ffd6e8" : "#ff9ec4"} d={PETAL} />, "pc-petal", 8)}
  </>
);

// ─── Solstice ───────────────────────────────────────────────────────────────
const sun = (
  <g transform="translate(96 46)">
    <circle r="44" fill="#ffe066" opacity="0.2" /><circle r="33" fill="#ffe066" opacity="0.35" />
    <g className="pc-rays" fill="#fff3bf">{around(16, <path d="M-2.5 -27L0 -45L2.5 -27Z" />)}</g>
    <circle r="23" fill="#fff9db" /><circle r="19" fill="#ffe066" />
  </g>
);
const sky = (
  <g fill="none" strokeLinecap="round">
    <path stroke="#ffd8a8" strokeWidth="4" opacity="0.7" d="M6 30H70M24 40H112M2 56H42M58 20H92" />
    <path stroke="#3b1220" strokeWidth="2" d="M46 74q7 -8 13 0q6 -8 13 0M84 62q5 -6 9 0q4 -6 9 0M30 90q4 -5 7 0q3 -5 7 0" />
  </g>
);
/** Cercle de pierres levées, là où le soleil du solstice se couche. */
const stones = (
  <g fill="#3d0f1f">
    <path d="M0 96V44L8 40L16 45V96ZM34 96V41L44 38L50 43V96ZM-4 40L2 30L54 27L57 38ZM68 96V56L76 50L83 57V96ZM-30 96V62L-22 58L-17 64V96ZM98 96V70L106 66L111 73V96Z" />
    <path fill="#ffb347" d="M15 46h2v50h-2ZM49 44h1.6v52h-1.6ZM82 58h1.4v38h-1.4Z" />
  </g>
);
const solstice = (
  <>
    {ground(<>
      <path fill="#a8321f" d="M0 92Q90 62 200 92ZM420 92Q520 50 660 92ZM1000 92Q1090 66 1180 92ZM1360 92Q1460 56 1600 92Z" />
      <path fill="#7a1f2b" d="M0 120V92H1600V120Z" />
      {every(200, (i) => <path fill="none" stroke="#ffc078" strokeWidth="2" strokeLinecap="round" d={`M${10 + (i % 3) * 20} 99h46M90 106h62M36 114h30M150 ${96 + (i % 2) * 4}h24`} />)}
      <path fill="none" stroke="#ffe066" strokeWidth="3" strokeLinecap="round" d="M770 98h86M786 105h54M800 112h28M812 118h12" />
      <path fill="#3d0f1f" d="M700 96Q760 82 830 92T940 96Z" />
      <g transform="translate(736 0)">{stones}</g>
      {[180, 1260].map((x) => <g key={x} transform={`translate(${x} 28) scale(0.7)`}>{stones}</g>)}
    </>)}
    {corner(sky)}{corner(<g transform="translate(20 0)">{sun}</g>, true)}
    {air((i) => <path fill="#fff3bf" opacity={i % 2 ? 0.9 : 0.55} d="M0 -4L1 -1L4 0L1 1L0 4L-1 1L-4 0L-1 -1Z" />, "pc-glint", 3)}
  </>
);

// ─── Braise ─────────────────────────────────────────────────────────────────
const charred = (
  <>
    <g fill="none" stroke="#120807" strokeLinecap="round">
      <path strokeWidth="8" d="M-4 4Q26 30 56 34T104 62" />
      <path strokeWidth="4" d="M34 26Q50 4 78 6M68 40Q66 64 48 78M90 53Q112 48 132 62M20 17Q14 40 20 58" />
      <path strokeWidth="2" d="M60 6L68 -4M58 70L62 86M112 52L118 38" />
    </g>
    <path fill="none" stroke="#ff922b" strokeWidth="1.4" strokeLinecap="round" d="M8 14Q26 28 46 32M62 37Q74 42 82 49M44 16L56 9" />
    <g fill="#ffd43b">{[[104, 62], [78, 6], [48, 78], [132, 62], [20, 58]].map(([x, y]) => <g key={x}><circle cx={x} cy={y} r="6" fill="#ff6b1a" opacity="0.4" /><circle cx={x} cy={y} r="2.5" /></g>)}</g>
  </>
);
const flame = (x: number, s: number, lag: number) => (
  <g transform={`translate(${x} 116) scale(${s})`}>
    <g className="pc-blaze" style={timing(1.6, lag)}>
      <path fill="#e8440c" d="M-22 4Q-30 -22 -10 -34Q-12 -20 -4 -22Q-12 -48 10 -68Q6 -44 20 -34Q26 -40 24 -50Q40 -22 22 4Z" />
      <path fill="#ff922b" d="M-13 4Q-18 -14 -4 -24Q-4 -12 2 -16Q0 -32 11 -44Q9 -26 17 -18Q24 -8 13 4Z" />
      <path fill="#ffe066" d="M-6 4Q-9 -8 3 -20Q2 -9 8 -8Q12 -2 6 4Z" />
    </g>
  </g>
);
const coal = (
  <>
    <path fill="#1c0b09" d="M0 120L6 106L22 101L34 108L38 120ZM34 120L44 104L64 99L76 112L74 120ZM72 120L84 109L100 107L106 120Z" />
    <path fill="none" stroke="#ff7a18" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" d="M12 114L20 108L27 112M46 116L55 106L62 110L68 106M86 116L94 112L99 116" />
  </>
);
const braise = (
  <>
    {ground(<>
      <path fill="#5c140f" d="M0 120V76L120 30L190 70L260 52L390 92L520 40L600 74L700 58L800 12L900 66L1000 50L1110 88L1240 34L1330 72L1450 44L1600 84V120Z" />
      <path fill="none" stroke="#ff922b" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" d="M786 20L800 12L815 22M795 17L788 34L791 46L780 64M808 19L814 38L826 52L830 74" />
      <path fill="#2a0a08" d="M0 120V98L140 72L300 104L470 80L640 108L800 84L980 106L1150 76L1320 104L1480 86L1600 100V120Z" />
      {every(210, (i) => <>{flame(46, i % 2 ? 0.95 : 0.7, i * 0.4)}{flame(78, 0.5, i * 0.9)}{flame(168, i % 2 ? 0.55 : 0.85, i * 0.6)}</>)}
      {every(106, () => coal)}
    </>)}
    {corner(charred)}{corner(<g transform="translate(160 0) scale(-1 1)">{charred}</g>, true)}
    {air((i) => <><circle r="4.5" fill="#ff6b1a" opacity="0.3" /><circle r="1.8" fill={i % 2 ? "#ffd43b" : "#ff922b"} /></>, "pc-ember", 5)}
  </>
);

const SCENES: Record<string, ReactNode> = { givre, floraison, solstice, braise };

/** Décor d'une bannière de thème (`theme-banniere-<thème>-<année>`), `null` pour les autres bannières (CSS seul). */
export function SeasonBannerArt({ id }: { id: string }) {
  const scene = SCENES[/^theme-banniere-([a-z]+)-\d{4}$/.exec(id)?.[1] ?? ""];
  return scene ? <span aria-hidden="true" className="pc-scene">{scene}</span> : null;
}

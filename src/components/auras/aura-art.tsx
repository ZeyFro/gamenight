import type { CSSProperties, ReactNode } from "react";
import type { AuraId } from "@/lib/auras";

/**
 * Dessins des auras, repère 160 × 160 centré en (80, 80). La photo (rayon 40) et le cercle d'XP (jusqu'au rayon 48) passent
 * devant : la partie visible est la couronne de 48 à 80. Rien ne dépasse le carré. Traits épais (≥ 2,4) : lisibles à 48 px.
 * Aucun hasard : positions écrites ou calculées et ARRONDIES (même HTML côté serveur et dans tous les navigateurs).
 */
type AuraArt = (color: string, uid: string) => ReactNode;

const round = (value: number) => Math.round(value * 100) / 100;
/** Point à la distance `r` du centre ; 0° = haut, sens horaire. */
function at(r: number, deg: number): [number, number] {
  const angle = (deg * Math.PI) / 180;
  return [round(80 + r * Math.sin(angle)), round(80 - r * Math.cos(angle))];
}
const xy = (r: number, deg: number) => at(r, deg).join(" ");
const range = (count: number) => Array.from({ length: count }, (_, i) => i);
const turn = (deg: number) => `rotate(${deg} 80 80)`;

type Motion = "spin" | "spin-back" | "pulse" | "twinkle" | "flash" | "sway" | "drift" | "rise" | "fall" | "streak" | "scatter" | "flame";
/** Groupe animé (`auras.css`) : durée `time`, décalage `lag`, en secondes. `origin` : centre de la transformation. */
function Move({ by, time, lag = 0, origin, children }: { by: Motion; time: number; lag?: number; origin?: string; children: ReactNode }) {
  const style = { "--aura-time": `${time}s`, "--aura-delay": `${-lag}s`, ...(origin ? { transformOrigin: origin } : {}) } as CSSProperties;
  return <g className={`aura-${by}`} style={style}>{children}</g>;
}

/** Étoile à quatre branches. */
function Spark({ x, y, r, fill }: { x: number; y: number; r: number; fill: string }) {
  const k = round(r * 0.22);
  return <path d={`M${x} ${round(y - r)}L${round(x + k)} ${round(y - k)}L${round(x + r)} ${y}L${round(x + k)} ${round(y + k)}L${x} ${round(y + r)}L${round(x - k)} ${round(y + k)}L${round(x - r)} ${y}L${round(x - k)} ${round(y - k)}Z`} fill={fill} />;
}

const respiration: AuraArt = (color) =>
  [[54, 9, 0.85], [65, 6, 0.5], [74.5, 4, 0.28]].map(([r, width, opacity], i) => (
    <Move key={r} by="pulse" time={5} lag={5 - i * 0.6}>
      <circle cx="80" cy="80" r={r} fill="none" stroke={color} strokeWidth={width} opacity={opacity} />
    </Move>
  ));

const lucioles: AuraArt = (color) =>
  [[64, 18, 4], [57, 74, 2.6], [69, 112, 3.8], [58, 158, 3], [68, 205, 4.2], [56, 246, 2.6], [69, 284, 3.6], [60, 330, 2.8]].map(([r, deg, size], i) => {
    const [x, y] = at(r, deg);
    return (
      <Move key={deg} by="drift" time={6 + (i % 3)} lag={i * 1.3}>
        <Move by="twinkle" time={2.4 + (i % 4) * 0.5} lag={i * 0.7}>
          <path d={`M${xy(r - 3, deg - 24)}Q${xy(r + 8, deg - 12)} ${x} ${y}`} fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" opacity="0.45" />
          <circle cx={x} cy={y} r={size * 2.3} fill={color} opacity="0.28" />
          <circle cx={x} cy={y} r={size} fill="#f8ffd9" />
        </Move>
      </Move>
    );
  });

const ascension: AuraArt = (color, uid) => (
  <>
    <defs>
      <linearGradient id={`${uid}-beam`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fff6d6" />
        <stop offset="0.35" stopColor={color} />
        <stop offset="1" stopColor={color} stopOpacity="0" />
      </linearGradient>
    </defs>
    {[[12, 62, 66], [23, 34, 104], [35, 12, 130], [50, 24, 60], [64, 6, 60], [80, 0, 60], [96, 10, 60], [110, 22, 60], [125, 8, 132], [137, 36, 98], [148, 58, 66]].map(([x, y, height], i) => (
      <Move key={x} by="rise" time={3.4 + (i % 3) * 0.5} lag={i * 1.1}>
        <rect x={x - 2.6} y={y} width="5.2" height={height} rx="2.6" fill={`url(#${uid}-beam)`} />
      </Move>
    ))}
  </>
);

const orage: AuraArt = (color) =>
  range(6).map((i) => (
    <Move key={i} by="flash" time={2.6} lag={i * 0.9}>
      <path
        transform={turn(i * 60 + 12)}
        d={i % 2 ? "M80 35L71 22L78 22L74 9L89 24L82 24L86 35Z" : "M77 36L65 17L76 18L69 1L95 21L84 21L90 35Z"}
        fill={i % 2 ? color : "#e9f1ff"} stroke={i % 2 ? "#e9f1ff" : color} strokeWidth="1.6" strokeLinejoin="round"
      />
    </Move>
  ));

const maree: AuraArt = (color) => (
  <Move by="spin-back" time={18}>
    {range(5).map((i) => (
      <g key={i} transform={turn(i * 72)}>
        <path d={`M${xy(48, -62)}Q${xy(66, -44)} ${xy(77, 2)}Q${xy(66, -8)} ${xy(60, 4)}Q${xy(57, 14)} ${xy(48, 22)}Z`} fill={color} opacity="0.9" />
        <path d={`M${xy(50, -44)}Q${xy(62, -30)} ${xy(77, 2)}`} fill="none" stroke="#e6fbff" strokeWidth="3" strokeLinecap="round" />
        <circle cx={at(72, 12)[0]} cy={at(72, 12)[1]} r="2.8" fill="#e6fbff" />
      </g>
    ))}
  </Move>
);

const poussiere: AuraArt = (color) => (
  <Move by="spin" time={40}>
    {range(60).map((i) => {
      const t = Math.floor(i / 3) / 20;
      const [x, y] = at(50 + 26 * t + ((i * 7) % 5) - 2, (i % 3) * 120 + t * 105 + ((i * 13) % 11));
      return <circle key={i} cx={x} cy={y} r={round(5 - 3.2 * t)} fill={["#f3e8ff", color, "#ff9df0", color][(i * 3 + Math.floor(i / 5)) % 4]} opacity={round(1 - t * 0.35)} />;
    })}
    {range(14).map((i) => {
      const [x, y] = at(54 + ((i * 11) % 23), i * 137);
      return <circle key={`s${i}`} cx={x} cy={y} r="1.2" fill="#fff" opacity="0.7" />;
    })}
  </Move>
);

const eclipse: AuraArt = (color, uid) => (
  <>
    <defs>
      <linearGradient id={`${uid}-corona`} x1="0" y1="1" x2="1" y2="0">
        <stop offset="0" stopColor="#fff2b8" />
        <stop offset="0.4" stopColor={color} />
        <stop offset="0.8" stopColor={color} stopOpacity="0" />
      </linearGradient>
    </defs>
    <Move by="spin" time={36}>
      <circle cx="80" cy="80" r="75" fill="none" stroke={`url(#${uid}-corona)`} strokeWidth="6" opacity="0.4" />
      <circle cx="80" cy="80" r="69" fill={`url(#${uid}-corona)`} />
      <circle cx="87.5" cy="72.5" r="59" fill="#05040d" />
      <Spark x={31.5} y={128.5} r={15} fill="#fffbe6" />
    </Move>
  </>
);

const singularite: AuraArt = () => (
  <>
    {range(5).map((i) => (
      <Move key={i} by={i % 2 ? "spin-back" : "spin"} time={16 + i * 3}>
        <g transform={turn(i * 36)}>
          <ellipse cx="80" cy="80" rx="77" ry="50" fill="none" stroke={["#73fefe", "#fd7ac4", "#ffe297", "#bab0ff", "#86ffc1"][i]} strokeWidth="2.6" />
          <circle cx="157" cy="80" r="3" fill="#fff" />
        </g>
      </Move>
    ))}
  </>
);

const aube: AuraArt = (color) => (
  <>
    <Move by="twinkle" time={5}>
      {range(9).map((i) => (
        <path key={i} transform={turn(i * 20 - 80)} d={i % 2 ? "M75.5 36L80 14L84.5 36Z" : "M74 36L80 1L86 36Z"} fill={i % 2 ? "#ff8d5c" : color} />
      ))}
    </Move>
    {[[101, 4, "#ffe9b8"], [112, 14, color], [123, 26, "#ff8d5c"], [134, 44, "#ff6f61"]].map(([y, x, stroke], i) => (
      <Move key={y} by="drift" time={6} lag={i * 1.5}>
        <path d={`M${x} ${y}H${160 - Number(x)}`} stroke={String(stroke)} strokeWidth="4" strokeLinecap="round" />
      </Move>
    ))}
  </>
);

const projecteurs: AuraArt = (color, uid) => (
  <>
    <defs>
      <linearGradient id={`${uid}-cone`} x1="0" y1="1" x2="0" y2="0">
        <stop offset="0" stopColor="#fff" />
        <stop offset="0.55" stopColor={color} stopOpacity="0.75" />
        <stop offset="0.88" stopColor={color} stopOpacity="0" />
      </linearGradient>
    </defs>
    {[0, 1].map((side) => (
      <g key={side} transform={side ? "translate(160 0) scale(-1 1)" : undefined}>
        <Move by="sway" time={7} lag={side * 2} origin="26px 146px">
          <path d="M20 141L88 0L156 22L33 148Z" fill={`url(#${uid}-cone)`} opacity="0.85" />
        </Move>
        <path d="M16 139L31 149L24 158L10 148Z" fill="#8d86b8" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
      </g>
    ))}
  </>
);

const voiles: AuraArt = (color, uid) => (
  <>
    <defs>
      <linearGradient id={`${uid}-veil`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#b48cff" stopOpacity="0" />
        <stop offset="0.5" stopColor="#5fd7ff" stopOpacity="0.6" />
        <stop offset="1" stopColor={color} />
      </linearGradient>
    </defs>
    <Move by="drift" time={9}>
      <path d="M2 62C14 14 38 34 58 14S104 -2 122 14S150 14 158 44C142 58 134 46 118 48S88 28 60 46S22 40 2 62Z" fill={`url(#${uid}-veil)`} />
      <path d="M2 62C22 40 22 58 60 46S102 50 118 48S142 58 158 44" fill="none" stroke="#e4ffee" strokeWidth="2.6" strokeLinecap="round" />
    </Move>
    <Move by="drift" time={11} lag={5}>
      <path d="M4 122C10 84 30 100 48 98S96 122 116 100S152 92 157 118C140 134 136 124 118 134S72 150 48 132S20 140 4 122Z" fill={`url(#${uid}-veil)`} opacity="0.85" />
      <path d="M4 122C20 140 24 122 48 132S72 150 118 134S140 134 157 118" fill="none" stroke="#e4ffee" strokeWidth="2.6" strokeLinecap="round" />
    </Move>
  </>
);

const STARS: [number, number, number][] = [[62, 8, 10], [73, 52, 7], [57, 88, 8], [74, 128, 11], [60, 170, 7], [73, 212, 8], [58, 252, 10], [74, 300, 8]];
const constellation: AuraArt = (color) => (
  <>
    <path d={STARS.slice(0, 7).map(([r, deg], i) => `${i ? "L" : "M"}${xy(r, deg)}`).join("") + `M${xy(58, 252)}L${xy(74, 300)}`} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" opacity="0.75" />
    {STARS.map(([r, deg, size], i) => (
      <Move key={deg} by="twinkle" time={3 + (i % 3)} lag={i * 0.8}>
        <Spark x={at(r, deg)[0]} y={at(r, deg)[1]} r={size * 0.95} fill="#fff" />
      </Move>
    ))}
  </>
);

const prisme: AuraArt = () => (
  <>
    <path d="M0 48L80 74V86L0 58Z" fill="#fff" />
    {["#ff5a6e", "#ff9d45", "#ffe45c", "#5ff08a", "#52b9ff", "#b27dff"].map((fill, i) => (
      <Move key={fill} by="twinkle" time={3.6} lag={3.6 - i * 0.35}>
        <path d={`M80 80L${xy(79, 66 + i * 12)}L${xy(79, 78 + i * 12)}Z`} fill={fill} />
      </Move>
    ))}
    <path d={`M${xy(78, 0)}L${xy(78, 120)}L${xy(78, 240)}Z`} fill="none" stroke="#fff" strokeWidth="4" strokeLinejoin="round" />
  </>
);

const vitrail: AuraArt = () =>
  range(12).map((i) => (
    <Move key={i} by="twinkle" time={4.8} lag={(i * 5) % 12 * 0.4}>
      <path
        transform={turn(i * 30)}
        d={`M${xy(50, -12)}L${xy(65, -12.5)}Q${xy(74, -9)} ${xy(79, 0)}Q${xy(74, 9)} ${xy(65, 12.5)}L${xy(50, 12)}Z`}
        fill={["#ff4f6d", "#ffc53d", "#3fa9ff", "#37d98a"][i % 4]} stroke="#fff0c2" strokeWidth="1.8" strokeLinejoin="round"
      />
      <circle transform={turn(i * 30)} cx="80" cy="16" r="3.4" fill="#fff" opacity="0.75" />
    </Move>
  ));

const braises: AuraArt = (color, uid) => (
  <>
    <defs>
      <radialGradient id={`${uid}-hearth`} cx="0.5" cy="1" r="0.8">
        <stop offset="0" stopColor="#ffd25e" />
        <stop offset="0.5" stopColor="#ff5d2a" stopOpacity="0.8" />
        <stop offset="1" stopColor="#ff5d2a" stopOpacity="0" />
      </radialGradient>
    </defs>
    <path d="M12 104A72 72 0 0 0 148 104Q80 134 12 104Z" fill={`url(#${uid}-hearth)`} />
    {[[80, 136, 5], [62, 142, 3.6], [98, 143, 4], [46, 132, 4.6], [114, 131, 4.8], [31, 120, 3.6], [129, 118, 3.4], [22, 101, 4.2], [139, 99, 4.4], [27, 80, 3], [133, 78, 2.8], [18, 62, 2.4], [142, 57, 2.6], [36, 48, 2.2], [122, 42, 2], [56, 26, 1.8], [96, 20, 1.8]].map(([x, y, r], i) => (
      <Move key={`${x}-${y}`} by="rise" time={2.6 + (i % 4) * 0.5} lag={i * 0.77}>
        <path d={`M${x} ${round(y - r * 1.6)}L${round(x + r)} ${y}L${x} ${round(y + r * 1.6)}L${round(x - r)} ${y}Z`} fill={["#fff0a8", color, "#ff6a3c"][i % 3]} />
      </Move>
    ))}
  </>
);

const flocons: AuraArt = (color) => (
  <Move by="spin" time={60}>
    {range(6).map((i) => {
      const big = i % 2 === 0;
      return (
        <g key={i} transform={`translate(${xy(big ? 63.5 : 62, i * 60)}) scale(${big ? 1 : 0.68})`}>
          <Move by="twinkle" time={4} lag={i * 1.1}>
            {range(6).map((arm) => (
              <path key={arm} transform={`rotate(${arm * 60})`} d="M0 0V-15M-4.6 -13L0 -8.4L4.6 -13" fill="none" stroke={big ? "#fff" : color} strokeWidth={big ? 2.8 : 3.6} strokeLinecap="round" strokeLinejoin="round" />
            ))}
          </Move>
        </g>
      );
    })}
  </Move>
);

const bulles: AuraArt = (color) =>
  [[34, 126, 14], [14, 100, 7], [60, 145, 8], [20, 70, 10], [34, 40, 6], [92, 141, 5], [122, 124, 8], [146, 98, 11], [134, 68, 5], [126, 34, 13], [98, 15, 7], [70, 20, 4.5], [148, 52, 4]].map(([x, y, r], i) => (
    <Move key={`${x}-${y}`} by="rise" time={4.5 + (i % 4) * 0.8} lag={i * 1.7}>
      <circle cx={x} cy={y} r={r} fill={color} fillOpacity="0.2" stroke={color} strokeWidth="2.4" />
      <path d={`M${round(x - r * 0.55)} ${round(y - r * 0.1)}A${round(r * 0.58)} ${round(r * 0.58)} 0 0 1 ${round(x + r * 0.05)} ${round(y - r * 0.56)}`} fill="none" stroke="#fff" strokeWidth={round(1.2 + r * 0.1)} strokeLinecap="round" />
    </Move>
  ));

const petales: AuraArt = (color) =>
  [[122, 20, 20, 1.15], [146, 50, 70, 0.9], [92, 12, -35, 0.85], [142, 88, 130, 1.1], [50, 24, -70, 1], [24, 44, -20, 0.8], [16, 78, 45, 1.15], [30, 112, 100, 0.95], [60, 142, 150, 1.2], [98, 144, -120, 0.85], [124, 124, 60, 1]].map(([x, y, deg, scale], i) => (
    <Move key={`${x}-${y}`} by="fall" time={4.4 + (i % 4) * 0.6} lag={i * 1.3}>
      <g transform={`translate(${x} ${y}) rotate(${deg}) scale(${scale})`}>
        <path d="M0 11C-9 5 -9 -6 -3.6 -11L0 -7L3.6 -11C9 -6 9 5 0 11Z" fill={i % 3 ? color : "#ff7fb0"} />
        <path d="M0 8V-3" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" opacity="0.8" />
      </g>
    </Move>
  ));

/** Cases d'une grille de 8 : denses contre la photo à droite, clairsemées en s'éloignant ; rien à gauche. */
const PIXELS = range(20).flatMap((col) => range(20).map((row) => ({ x: col * 8, y: row * 8, seed: (col * 37 + row * 61 + col * row * 7) % 20 }))).filter(({ x, y, seed }) => {
  const distance = Math.hypot(x + 4 - 80, y + 4 - 80);
  if (distance < 44 || distance > 78 || x < 64) return false;
  return seed < 19 - (distance - 44) * 0.42 - (x < 88 ? 5 : 0);
});
const pixels: AuraArt = (color) =>
  range(4).map((group) => (
    <Move key={group} by="scatter" time={3.2} lag={group * 0.8}>
      {PIXELS.filter((_, i) => i % 4 === group).map(({ x, y, seed }) => (
        <rect key={`${x}-${y}`} x={x + 0.6} y={y + 0.6} width="6.8" height="6.8" fill={seed % 5 === 0 ? "#fff" : seed % 3 === 0 ? "#ff4fc8" : color} />
      ))}
    </Move>
  ));

const meteores: AuraArt = (color, uid) => (
  <>
    <defs>
      <linearGradient id={`${uid}-tail`} x1="1" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={color} stopOpacity="0" />
        <stop offset="1" stopColor="#e6f1ff" />
      </linearGradient>
    </defs>
    {[[22, 62, 52, 5], [12, 108, 34, 3.4], [46, 128, 40, 4], [58, 30, 26, 3], [96, 142, 58, 5.4], [122, 72, 34, 3.6], [134, 112, 22, 3]].map(([x, y, length, r], i) => (
      <Move key={`${x}-${y}`} by="streak" time={2.6 + (i % 3) * 0.6} lag={i * 0.9}>
        <path d={`M${round(x - r * 0.7)} ${round(y - r * 0.7)}L${x + length} ${y - length}L${round(x + r * 0.7)} ${round(y + r * 0.7)}Z`} fill={`url(#${uid}-tail)`} />
        <circle cx={x} cy={y} r={r * 1.9} fill={color} opacity="0.35" />
        <circle cx={x} cy={y} r={r} fill="#fff" />
      </Move>
    ))}
  </>
);

const BARS = [10, 22, 15, 27, 8, 18, 12, 24, 16];
const frequence: AuraArt = (color) =>
  range(3).map((group) => (
    <Move key={group} by="pulse" time={1.4 + group * 0.3} lag={group * 0.5}>
      {range(12).map((k) => {
        const i = k * 3 + group;
        return <path key={i} transform={turn(i * 10)} d={`M80 29V${29 - BARS[i % 9]}`} stroke={i % 9 === 3 || i % 9 === 7 ? "#ffe0f6" : i % 2 ? color : "#9b6bff"} strokeWidth="5.4" />;
      })}
    </Move>
  ));

const HEXES: [number, number, number][] = [[80, 20, 1], [59.2, 20, 0.4], [100.8, 20, 0.4], [111.2, 38, 1], [132, 38, 0.5], [142.4, 56, 0.35], [132, 74, 1], [142.4, 92, 0.6], [121.6, 128, 0.5], [111.2, 122, 0], [100.8, 140, 1], [80, 140, 0.45], [59.2, 140, 0.8], [38.4, 128, 0], [28, 110, 1], [17.6, 92, 0.5], [28, 74, 0.7], [17.6, 56, 0.35], [38.4, 38, 0.8]];
const champ: AuraArt = (color) =>
  HEXES.filter(([, , fill]) => fill > 0).map(([x, y, fill], i) => (
    <Move key={`${x}-${y}`} by="twinkle" time={3.6} lag={(i * 7) % 16 * 0.23}>
      <path
        transform={`translate(${x} ${y})`} d="M0 -11L9.5 -5.5V5.5L0 11L-9.5 5.5V-5.5Z"
        fill={color} fillOpacity={fill * 0.75} stroke="#cfe3ff" strokeWidth="2.2" strokeLinejoin="round"
      />
    </Move>
  ));

const sceau: AuraArt = (color) => (
  <>
    <Move by="spin" time={30}>
      {[0, 180].map((deg) => (
        <path key={deg} transform={turn(deg)} d={`M${xy(74, 0)}L${xy(74, 120)}L${xy(74, 240)}Z`} fill="none" stroke={color} strokeWidth="3.4" strokeLinejoin="round" />
      ))}
      {range(6).map((i) => <circle key={i} cx={at(71, i * 60)[0]} cy={at(71, i * 60)[1]} r="6.5" fill="#2a0713" stroke="#ffd9df" strokeWidth="2.6" />)}
    </Move>
    <Move by="spin-back" time={30}>
      <circle cx="80" cy="80" r="62" fill="none" stroke={color} strokeWidth="2.6" />
      {range(12).map((i) => <path key={i} transform={turn(i * 30 + 15)} d={["M80 12V22M76 16H84", "M76 12L84 12L80 22Z", "M77 12V22M83 12V22"][i % 3]} fill="none" stroke="#ffd9df" strokeWidth="2.4" strokeLinejoin="round" />)}
    </Move>
  </>
);

const FLAME = "M80 146C42 148 14 118 20 86C22 74 32 66 28 48C40 54 44 62 46 68C46 48 60 36 54 12C70 20 76 34 78 44C84 30 82 14 90 1C102 18 106 32 104 48C112 44 114 34 112 24C126 40 120 56 126 66C132 62 134 54 132 46C146 64 142 84 141 94C138 124 116 146 80 146Z";
const brasier: AuraArt = (color) => (
  <>
    <Move by="flame" time={1.9} origin="80px 146px"><path d={FLAME} fill="#5a3df0" /></Move>
    <Move by="flame" time={1.6} lag={0.7} origin="80px 146px"><path d={FLAME} transform="translate(80 146) scale(-0.86 0.84) translate(-80 -146)" fill={color} /></Move>
    <Move by="flame" time={1.3} lag={0.4} origin="80px 146px"><path d={FLAME} transform="translate(80 144) scale(0.7 0.7) translate(-80 -146)" fill="#d3c4ff" opacity="0.8" /></Move>
  </>
);

/** Secteur d'anneau, de `from` à `to` degrés, entre deux rayons. */
const sector = (inner: number, outer: number, from: number, to: number) =>
  `M${xy(inner, from)}L${xy(outer, from)}A${outer} ${outer} 0 0 1 ${xy(outer, to)}L${xy(inner, to)}A${inner} ${inner} 0 0 0 ${xy(inner, from)}Z`;

/** Douze marches qui s'élargissent et s'éclairent jusqu'à la porte, en haut. */
const derniereMarche: AuraArt = (color, uid) => (
  <>
    <defs>
      <linearGradient id={`${uid}-door`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fffdf2" /><stop offset="1" stopColor={color} /></linearGradient>
    </defs>
    {range(12).map((i) => {
      const from = 26 + i * 25.4;
      const outer = 55 + i * 1.7;
      const fill = ["#4d4574", "#5a5082", "#685c8f", "#776a9a", "#87789f", "#9886a0", "#aa959d", "#bba497", "#ccb28f", "#dcc08a", "#ebcd88", color][i];
      return (
        <Move key={i} by="twinkle" time={6} lag={6 - i * 0.4}>
          <path d={sector(49, outer, from, from + 23)} fill={fill} />
          <path d={`M${xy(outer, from)}A${round(outer)} ${round(outer)} 0 0 1 ${xy(outer, from + 23)}`} fill="none" stroke="#fff6df" strokeWidth="2.4" opacity={round(0.3 + i * 0.06)} />
        </Move>
      );
    })}
    <Move by="pulse" time={4} origin="80px 18px">
      {[-52, -26, 0, 26, 52].map((deg) => <path key={deg} transform={`rotate(${deg} 80 20)`} d="M80 9V1.5" stroke="#fff3cf" strokeWidth="2.6" strokeLinecap="round" />)}
    </Move>
    <path d="M69.5 34V20A10.5 10.5 0 0 1 90.5 20V34Z" fill={`url(#${uid}-door)`} stroke="#fff8e2" strokeWidth="2.4" strokeLinejoin="round" />
  </>
);

/** Petite créature de neige perchée sur la photo, et ses traces de pas tout autour. */
const compagnon: AuraArt = (color) => (
  <>
    {range(10).map((i) => {
      const deg = 86 + i * 26;
      const [x, y] = at(i % 2 ? 66 : 58, deg);
      return (
        <Move key={i} by="twinkle" time={5} lag={5 - i * 0.5}>
          <g transform={`translate(${x} ${y}) rotate(${deg - 90})`} fill={i % 3 ? color : "#fff"} opacity={round(0.95 - i * 0.05)}>
            <ellipse cx="0" cy="2.4" rx="3.6" ry="3" />
            <circle cx="-4" cy="-2" r="1.6" /><circle cx="0" cy="-3.6" r="1.7" /><circle cx="4" cy="-2" r="1.6" />
          </g>
        </Move>
      );
    })}
    <Move by="sway" time={5} origin="118px 52px">
      <path d="M107 32L107.5 13.5L121 24ZM137 32L137.5 15L125 24Z" fill="#dff2ff" stroke={color} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M110.5 27L110.8 19L117 24ZM133.5 27L133.8 20L128.5 24Z" fill="#ffb3cd" />
      <circle cx="122" cy="38" r="17" fill="#f7fcff" stroke={color} strokeWidth="1.8" />
      <path d="M107 44Q122 54 137.5 44L136 50.5Q122 60 109 50.5Z" fill="#ff6f91" />
      <path d="M131 51L137 62L130.5 62.5L126.5 53.5Z" fill="#e2527a" />
      <ellipse cx="115.5" cy="35.5" rx="2.5" ry="3.2" fill="#1d2340" /><ellipse cx="128.5" cy="35.5" rx="2.5" ry="3.2" fill="#1d2340" />
      <circle cx="116.4" cy="34.3" r="0.9" fill="#fff" /><circle cx="129.4" cy="34.3" r="0.9" fill="#fff" />
      <path d="M119.3 40Q120.7 42 122 40Q123.3 42 124.7 40" fill="none" stroke="#1d2340" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="111.3" cy="40.5" r="2.3" fill="#ffc4d6" /><circle cx="132.7" cy="40.5" r="2.3" fill="#ffc4d6" />
    </Move>
  </>
);

/** Traîne effilée le long du cercle : `length` degrés derrière la tête, `width` à la tête. */
function tail(length: number, width: number): string {
  const side = (sign: number) => range(25).map((i) => xy(63 + (sign * width * (1 - i / 24)) / 2, -(i / 24) * length));
  return `M${side(1).join("L")}L${side(-1).reverse().join("L")}Z`;
}
const comete: AuraArt = (color) => (
  <>
    {[[22, 58], [71, 74], [118, 54], [163, 73], [214, 55], [262, 74], [309, 56], [338, 75]].map(([deg, r], i) => (
      <Move key={deg} by="twinkle" time={3 + (i % 3)} lag={i * 0.9}><Spark x={at(r, deg)[0]} y={at(r, deg)[1]} r={i % 2 ? 3 : 4.2} fill="#e8efff" /></Move>
    ))}
    <Move by="spin" time={11}>
      <g transform={turn(58)}>
        <path d={tail(250, 17)} fill={color} opacity="0.4" />
        <path d={tail(170, 12)} fill="#7fe6ff" opacity="0.75" />
        <path d={tail(95, 6)} fill="#fff" />
        <circle cx="80" cy="17" r="12" fill={color} opacity="0.5" />
        <circle cx="80" cy="17" r="8" fill="#fff" />
        <circle cx="82" cy="15.5" r="4" fill="#cfe6ff" />
      </g>
    </Move>
  </>
);

/** Un dessin par aura : le type impose que chaque identifiant du catalogue en ait un. */
export const AURA_ART: Record<AuraId, AuraArt> = {
  "aura-respiration": respiration,
  "aura-lucioles": lucioles,
  "aura-ascension": ascension,
  "aura-orage": orage,
  "aura-maree": maree,
  "aura-poussiere-cosmique": poussiere,
  "aura-eclipse": eclipse,
  "aura-singularite": singularite,
  "aura-aube": aube,
  "aura-projecteurs": projecteurs,
  "aura-voiles-boreaux": voiles,
  "aura-constellation": constellation,
  "aura-prisme": prisme,
  "aura-vitrail": vitrail,
  "aura-braises": braises,
  "aura-flocons": flocons,
  "aura-bulles": bulles,
  "aura-petales": petales,
  "aura-pixels": pixels,
  "aura-meteores": meteores,
  "aura-frequence": frequence,
  "aura-champ-de-force": champ,
  "aura-sceau-arcanique": sceau,
  "aura-brasier-spectral": brasier,
  "aura-derniere-marche": derniereMarche,
  "aura-compagnon": compagnon,
  "aura-comete": comete,
};

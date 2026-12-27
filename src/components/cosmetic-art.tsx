import type { CSSProperties, ReactNode } from "react";

/**
 * Dessins des effets et de l'entrée gagnés dans la Tour et le pass (V07, S01) : SVG décoratif, sans JS ni état, positions écrites
 * (même HTML partout). Animations et version immobile : `profile-cosmetics.css`. Les auras ont leur propre fichier (`aura-art.tsx`).
 */
const timing = (time: number, lag: number) => ({ "--art-time": `${time}s`, "--art-lag": `${-lag}s` }) as CSSProperties;

/** Rafale qui s'enroule : [x, y, longueur, échelle, durée]. */
const GUSTS = [[96, 46, 150, 1, 7], [214, 92, 110, 0.8, 8.5], [60, 132, 120, 0.7, 6.5], [190, 172, 150, 0.95, 9], [12, 88, 90, 0.6, 7.5], [300, 34, 90, 0.7, 8]] as const;
const wind = (
  <>
    <g fill="none" stroke="#dff1ff" strokeWidth="3" strokeLinecap="round">
      {GUSTS.map(([x, y, length, scale, time], i) => (
        <g key={y} transform={`translate(${x} ${y}) scale(${scale})`}>
          <g className="pc-gust" style={timing(time, i * 2.3)}>
            <path d={`M0 0H${length}C${length + 26} 0 ${length + 26} -30 ${length + 6} -30C${length - 8} -30 ${length - 9} -13 ${length + 4} -13`} opacity="0.75" />
            <path d={`M${length * 0.2} 13H${length + 22}C${length + 44} 13 ${length + 42} 37 ${length + 26} 36`} opacity="0.4" />
          </g>
        </g>
      ))}
    </g>
    {([["#6f93c8", 0.4, 14, 204], ["#44638f", 0.7, 18, 222], ["#5f81b0", 0.55, 11, 242]] as const).map(([fill, opacity, time, y], i) => (
      <path key={y} className="pc-cloud" style={timing(time, i * 4)} fill={fill} opacity={opacity}
        d={`M-40 ${y + 60}V${y + 6}${"q14 -26 38 -14q12 -24 40 -8q22 -14 42 22".repeat(5)}V${y + 60}Z`} />
    ))}
  </>
);

/** Confettis : [x, y, forme, couleur, angle]. `r` papier, `c` rond, `s` serpentin. Le centre, où se lit le texte, reste clairsemé. */
const PAPERS = [
  [112, 24, "r", 0, 20], [142, 52, "s", 1, -10], [170, 18, "c", 2, 0], [196, 40, "r", 3, 65], [226, 16, "s", 4, 30], [254, 46, "r", 1, -30], [286, 22, "c", 0, 0],
  [120, 92, "c", 3, 0], [104, 128, "r", 4, 40], [98, 166, "s", 0, 60], [108, 204, "r", 2, -20], [280, 88, "s", 2, -40], [294, 126, "r", 0, 15], [300, 164, "c", 4, 0], [290, 200, "r", 3, 50],
  [94, 238, "r", 1, 75], [304, 58, "c", 0, 0], [308, 236, "r", 2, -45], [92, 62, "s", 1, 10], [160, 118, "r", 4, -60], [238, 122, "r", 1, 35],
  [24, 40, "r", 2, 30], [60, 74, "s", 3, 15], [36, 128, "c", 1, 0], [70, 176, "r", 0, -35], [22, 214, "s", 4, 45], [76, 20, "c", 4, 0],
  [334, 36, "s", 3, -25], [372, 70, "r", 4, 55], [344, 120, "r", 2, -15], [380, 158, "c", 0, 0], [336, 196, "s", 1, 70], [370, 232, "r", 3, 25], [388, 22, "r", 1, 80],
] as const;
const INKS = ["#ff7ac0", "#ffd45e", "#69e2ff", "#a88bff", "#7df0a4"];
const confetti = PAPERS.map(([x, y, shape, ink, angle], i) => (
  <g key={`${x}-${y}`} transform={`translate(${x} ${y}) rotate(${angle})`}>
    <g className="pc-paper" style={timing(4.5 + (i % 4) * 0.8, i * 1.7)}>
      {shape === "r" ? <path d="M-5 -3.4L5 -4.4L5.6 3L-4.4 4Z" fill={INKS[ink]} />
        : shape === "c" ? <circle r="3.6" fill={INKS[ink]} />
        : <path d="M-13 0q3.3 -8 6.5 0t6.5 0t6.5 0t6.5 0" fill="none" stroke={INKS[ink]} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />}
    </g>
  </g>
));

const EFFECT_ART: Partial<Record<string, ReactNode>> = { "fx-wind": wind, "fx-confetti": confetti };
export const hasEffectArt = (id: string) => id in EFFECT_ART;

/** Remplit son parent. `null` si l'effet n'a pas de dessin (flammes, particules : CSS seul). */
export function EffectArt({ id }: { id: string }) {
  const art = EFFECT_ART[id];
  return art ? <svg aria-hidden="true" focusable="false" viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" className="pc-art">{art}</svg> : null;
}

/** Portes de l'ascenseur, au premier plan : ouvertes au repos, elles ne cachent donc rien sans animation. */
export function LiftDoors() {
  return <span aria-hidden="true" className="pc-doors"><i /><i /></span>;
}

import { useId } from "react";

/** Un grade = une Tour qui gagne un étage. Même nom et même ordre que `RANKS` (src/lib/xp.ts). */
export const GRADE_ART = {
  Bronze: { floors: 1, light: "#f3b98a", mid: "#b5703c", dark: "#5c3017", glow: "#e39a5e" },
  Argent: { floors: 2, light: "#f7f9ff", mid: "#a9b4cc", dark: "#4d566d", glow: "#cfdaf5" },
  Or: { floors: 3, light: "#fff0b0", mid: "#e8ac2e", dark: "#7b4b0a", glow: "#ffcf55" },
  Platine: { floors: 4, light: "#dcfffb", mid: "#4fc9c4", dark: "#14555f", glow: "#6ff2e6" },
  Diamant: { floors: 5, light: "#f3faff", mid: "#6fb0ff", dark: "#1f3f92", glow: "#9ccbff" },
  Légende: { floors: 6, light: "#ffe3fb", mid: "#b06bff", dark: "#43168a", glow: "#e08bff" },
} as const;
export type GradeName = keyof typeof GRADE_ART;

const GROUND = 136;
const HEIGHT = 17;

export function GradeBadge({ grade, size = 96, locked = false, className = "" }: { grade: GradeName; size?: number; locked?: boolean; className?: string }) {
  const id = useId().replace(/[^a-z0-9]/gi, "");
  const { floors, light, mid, dark, glow } = GRADE_ART[grade];
  const base = 34 + floors * 6;
  const levels = Array.from({ length: floors }, (_, i) => ({ y: GROUND - (i + 1) * HEIGHT, w: base - i * 8, i }));
  const top = levels[floors - 1];
  const roof = top.y - 4;
  // Les premiers grades sont vus de plus près : la Tour grandit à chaque étage sans jamais devenir illisible.
  const zoom = 0.58 + 0.07 * floors;
  return (
    <svg viewBox={`${60 - 60 * zoom} ${146 - 150 * zoom} ${120 * zoom} ${150 * zoom}`} width={size * 0.8} height={size} aria-hidden="true" className={`v6-grade ${locked ? "v6-grade-locked" : ""} ${className}`}>
      <defs>
        <linearGradient id={`${id}s`} x1="0" x2="1"><stop offset="0" stopColor={dark} /><stop offset=".32" stopColor={mid} /><stop offset=".5" stopColor={light} /><stop offset=".68" stopColor={mid} /><stop offset="1" stopColor={dark} /></linearGradient>
        <linearGradient id={`${id}l`} x1="0" x2="1"><stop offset="0" stopColor={mid} /><stop offset=".5" stopColor="#fff" /><stop offset="1" stopColor={mid} /></linearGradient>
        <radialGradient id={`${id}g`}><stop offset="0" stopColor={glow} stopOpacity=".6" /><stop offset="1" stopColor={glow} stopOpacity="0" /></radialGradient>
      </defs>
      <circle cx="60" cy={floors > 3 ? 72 : 100} r={34 + floors * 5} fill={`url(#${id}g)`} />
      {/* Légende : lune et rayons derrière la Tour. */}
      {floors === 6 && <><g stroke={light} strokeWidth="1.4" strokeLinecap="round" opacity=".75">{Array.from({ length: 16 }, (_, i) => { const a = (i * Math.PI) / 8; const far = i % 2 ? 52 : 58; return <path key={i} d={`M${60 + 44 * Math.cos(a)} ${62 + 44 * Math.sin(a)}L${60 + far * Math.cos(a)} ${62 + far * Math.sin(a)}`} />; })}</g><circle cx="60" cy="62" r="38" fill="none" stroke={light} strokeWidth="1.2" opacity=".55" /></>}
      {/* Diamant et Légende : cristaux au pied. */}
      {floors >= 5 && [[14, 26], [22, 38], [98, 38], [106, 26]].map(([x, h]) => <g key={x}><path d={`M${x - 5} ${GROUND}L${x - 6} ${GROUND - h * 0.65}L${x} ${GROUND - h}L${x + 6} ${GROUND - h * 0.65}L${x + 5} ${GROUND}Z`} fill={mid} stroke={light} strokeWidth=".8" /><path d={`M${x} ${GROUND - h}V${GROUND}L${x - 5} ${GROUND}L${x - 6} ${GROUND - h * 0.65}Z`} fill={light} opacity=".45" /></g>)}
      <path d={`M${60 - base / 2 - 8} ${GROUND + 6}H${60 + base / 2 + 8}L${60 + base / 2 + 3} ${GROUND}H${60 - base / 2 - 3}Z`} fill={`url(#${id}s)`} stroke={dark} />
      {/* Platine et plus : contreforts. */}
      {floors >= 4 && [-1, 1].map((s) => <path key={s} d={`M${60 + s * (base / 2 - 1)} ${GROUND}L${60 + s * (base / 2 + 9)} ${GROUND}L${60 + s * (base / 2 - 5)} ${GROUND - 46}Z`} fill={mid} stroke={dark} strokeWidth=".8" />)}
      {levels.map(({ y, w, i }) => (
        <g key={i}>
          <path d={`M${60 - w / 2} ${y + HEIGHT}L${60 - w / 2 + 2} ${y + 3}H${60 + w / 2 - 2}L${60 + w / 2} ${y + HEIGHT}Z`} fill={`url(#${id}s)`} />
          {floors >= 2 && <path d={`M${60 - w / 2 + 3} ${y + 12.5}H${60 + w / 2 - 3}`} stroke={dark} strokeWidth=".7" opacity=".55" />}
          <rect x={60 - w / 2 - 1.5} y={y} width={w + 3} height="3.6" rx="1" fill={`url(#${id}l)`} stroke={dark} strokeWidth=".5" />
          {i === 0
            ? <><path d={`M54 ${GROUND}V${GROUND - 7}a6 6 0 0 1 12 0V${GROUND}Z`} fill={dark} /><path d={`M57 ${GROUND}V${GROUND - 6}a3 3 0 0 1 6 0V${GROUND}Z`} fill={floors >= 3 ? "#ffe9a8" : mid} /></>
            : (floors - i > 2 ? [-10, 0, 10] : [-5, 5]).filter((x) => Math.abs(x) < w / 2 - 5).map((x) => <path key={x} d={`M${58 + x} ${y + 14}V${y + 8.5}a2 2 0 0 1 4 0V${y + 14}Z`} fill={floors >= 3 ? "#ffe9a8" : dark} />)}
        </g>
      ))}
      {/* Créneaux jusqu'à l'Or, flèche ensuite. */}
      {floors <= 3 && Array.from({ length: 4 }, (_, i) => <rect key={i} x={60 - top.w / 2 + i * ((top.w - 6) / 3)} y={roof - 2} width="6" height="6.5" fill={mid} stroke={dark} strokeWidth=".6" />)}
      {floors === 3 && [-1, 1].map((s) => <path key={s} d={`M${60 + s * 10} ${levels[1].y + 4}v17l${s * 4} -4 ${s * 4} 4v-17Z`} fill="#fff3c4" stroke={dark} strokeWidth=".7" />)}
      {floors === 3 && <><path d={`M60 ${roof + 2}V${roof - 21}`} stroke={dark} strokeWidth="1.8" /><path d={`M61 ${roof - 21}l15 4.5 -15 5Z`} fill={light} stroke={dark} strokeWidth=".6" /></>}
      {floors >= 4 && <><path d={`M${60 - top.w / 2 + 1} ${roof + 4}L60 ${roof - (floors === 6 ? 17 : 23)}L${60 + top.w / 2 - 1} ${roof + 4}Z`} fill={`url(#${id}s)`} stroke={light} strokeWidth=".9" /><path d={`M60 ${roof - (floors === 6 ? 17 : 23)}V${roof + 4}`} stroke="#fff" strokeWidth=".8" opacity=".7" /></>}
      {floors === 5 && <path d={`M60 ${roof - 34}l5 6 -5 7 -5 -7Z`} fill="#fff" stroke={mid} strokeWidth=".9" />}
      {floors === 6 && <path d={`M49 ${roof - 14}l-3 -12 7 5 7 -10 7 10 7 -5 -3 12Z`} fill="#ffe08a" stroke="#8a5a12" strokeWidth=".9" strokeLinejoin="round" />}
    </svg>
  );
}

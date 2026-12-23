import { useId } from "react";
import styles from "./missions.module.css";

/** Tour du sachet de booster (GameNight-V5.2), centrée sur (150, 218). */
const TOWER = "M117 147H130V156H143V147H157V156H170V147H183V168L177 175V202H123V175L117 168ZM132 179H139V193H132ZM146 179H154V193H146ZM161 179H168V193H161ZM116 206H184V213H180V238H120V213H116ZM130 218H138V233H130ZM146 218H154V233H146ZM162 218H170V233H162ZM113 242H187V250H183V274H163V261A13 13 0 0 0 137 261V274H117V250H113ZM108 278H192V282H108ZM120 286H180V290H120Z";

const BOOSTER_X: Record<number, number[]> = { 1: [160], 2: [128, 192] };

/** Coffre décoratif : tout ce qu'il montre est aussi écrit à côté. `boosters` > 0 fait sortir les sachets gagnés. */
export function ChestArt({ open, opening, boosters }: { open: boolean; opening: boolean; boosters: number }) {
  const id = useId();
  const gold = `${id}gold`;
  const violet = `${id}violet`;
  const foil = `${id}foil`;
  const beam = `${id}beam`;
  const inside = `${id}inside`;
  return (
    <div className={`${styles.stage} ${open ? styles.open : ""} ${opening ? styles.opening : ""}`} aria-hidden="true">
      <span className={styles.halo} />
      <span className={styles.podium} />
      <svg viewBox="0 0 320 250" className={styles.art} focusable="false">
        <defs>
          <linearGradient id={gold} x2="1" y2=".4">
            {["#fff3cf", "#e2ad5f", "#ffe9b4", "#b77b3a", "#ffeab8"].map((color, i) => <stop key={i} offset={i / 4} stopColor={color} />)}
          </linearGradient>
          <linearGradient id={violet} x2=".9" y2="1">
            {["#4a3396", "#241a52", "#3b2a7d", "#150f33"].map((color, i) => <stop key={i} offset={i / 3} stopColor={color} />)}
          </linearGradient>
          <linearGradient id={foil} x2="1">
            {["#3a2773", "#cfabfb", "#523c84", "#ded4ff", "#2c215c"].map((color, i) => <stop key={i} offset={i / 4} stopColor={color} />)}
          </linearGradient>
          <linearGradient id={beam} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#fff6d4" stopOpacity=".95" />
            <stop offset=".35" stopColor="#ffdc94" stopOpacity=".45" />
            <stop offset="1" stopColor="#c79bff" stopOpacity="0" />
          </linearGradient>
          <radialGradient id={inside}>
            <stop offset="0" stopColor="#fff3c9" />
            <stop offset=".5" stopColor="#c98b3c" />
            <stop offset="1" stopColor="#1a1033" />
          </radialGradient>
        </defs>

        <g className={styles.lid} stroke={`url(#${gold})`}>
          <path d="M48 130V106C48 84 66 72 92 72H228C254 72 272 84 272 106V130Z" fill={`url(#${violet})`} strokeWidth="3" />
          <path d="M58 122V107C58 91 71 82 93 82H227C249 82 262 91 262 107V122" fill="none" strokeWidth="1" opacity=".7" />
          <path d="M92 72V130M108 72V130M212 72V130M228 72V130" fill="none" strokeWidth="2" />
        </g>

        <g className={styles.interior}>
          <path d="M52 130 64 116H256L268 130Z" fill={`url(#${inside})`} stroke={`url(#${gold})`} strokeWidth="1.5" />
          <path className={styles.beam} d="M66 130 18 4H302L254 130Z" fill={`url(#${beam})`} />
        </g>

        {(BOOSTER_X[Math.min(boosters, 2)] ?? []).map((x, i) => (
          <g key={x} transform={`translate(${x} 66) rotate(${boosters > 1 ? (i === 0 ? -8 : 8) : -4})`}>
            <g className={styles.pack}>
              <rect x="-30" y="-42" width="60" height="84" rx="2" fill={`url(#${violet})`} stroke="#cdb3ff" />
              <path d="M-30-42H30V-35H-30ZM-30 35H30V42H-30Z" fill={`url(#${foil})`} />
              <path d="M-25-31H25V31H-25ZM0-26-19 0 0 26 19 0Z" fill="none" stroke={`url(#${gold})`} />
              <circle r="14" fill="#100c28" stroke={`url(#${gold})`} strokeWidth=".8" />
              <path d={TOWER} transform="scale(.135) translate(-150 -218)" fill={`url(#${gold})`} fillRule="evenodd" />
            </g>
          </g>
        ))}

        <g stroke={`url(#${gold})`}>
          <path d="M44 128H276V144H44Z" fill="#1b1340" strokeWidth="3" />
          <path d="M52 144H268L262 224H58Z" fill={`url(#${violet})`} strokeWidth="3" />
          <path d="M62 153H258L253 215H67Z" fill="none" strokeWidth="1" opacity=".7" />
          <path d="M92 144 95 224M108 144 111 224M212 144 209 224M228 144 225 224" fill="none" strokeWidth="2" />
          <path d="M160 137 190 172 160 207 130 172Z" fill="#100c28" strokeWidth="2" />
          <path d="M160 143 184 172 160 201 136 172Z" fill="none" strokeWidth=".8" />
        </g>
        <path d={TOWER} transform="translate(160 172) scale(.21) translate(-150 -218)" fill={`url(#${gold})`} fillRule="evenodd" />
      </svg>
    </div>
  );
}

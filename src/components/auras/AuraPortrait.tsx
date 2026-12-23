import type { ReactNode } from "react";
import Image from "next/image";
import { auraColor } from "@/lib/auras";
import { AuraLayer } from "./AuraLayer";
import "./auras.css";

/**
 * Portrait réutilisable (accueil, profil, boutique) : photo ou initiales, aura DERRIÈRE, cercle d'XP dans la couleur de l'aura
 * (`var(--accent)` sans aura). Composant de présentation : ni état, ni requête, utilisable côté serveur et navigateur.
 *
 * Props :
 * - `src` : photo (`null` = initiales de `name`) ;
 * - `name` : pseudo, sert de nom accessible et d'initiales. `decorative` retire le nom accessible quand le pseudo est écrit à côté ;
 * - `size` : diamètre de la PHOTO en px, constant avec ou sans aura (défaut 96) ;
 * - `auraId` : `frameFx?.id` tel quel ; une valeur qui n'est pas une aura (`frame-*`, `null`) ne dessine rien ;
 * - `xpProgress` : 0 à 1 (`levelProgress(xp).fraction`) ; absent = pas de cercle ;
 * - `still` : aura figée ;
 * - `photo` : remplace la photo par défaut (même classe `aura-portrait-photo` attendue) ;
 * - `reserveAura` : garde la place de l'aura même sans aura équipée (essayage en boutique, grilles alignées).
 *
 * Boîte occupée : 2 × `size` avec une aura (rien ne dépasse), 1,2 × `size` avec le seul cercle, `size` sinon.
 */
export type AuraPortraitProps = {
  src: string | null;
  name: string;
  size?: number;
  auraId?: string | null;
  xpProgress?: number;
  still?: boolean;
  photo?: ReactNode;
  reserveAura?: boolean;
  decorative?: boolean;
  className?: string;
};

export function initialsOf(name: string): string {
  const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[1]].map((word) => [...word][0]) : [...(words[0] ?? name)].slice(0, 2);
  return letters.join("").toUpperCase() || "?";
}

export function AuraPortrait({ src, name, size = 96, auraId, xpProgress, still, photo, reserveAura = false, decorative = false, className = "" }: AuraPortraitProps) {
  const color = auraColor(auraId);
  const box = Math.round(size * (color || reserveAura ? 2 : xpProgress === undefined ? 1 : 1.2));
  return (
    <span
      className={`aura-portrait inline-block ${className}`.trim()}
      style={{ width: box, height: box }}
      {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": name })}
    >
      <span className="aura-portrait-stage" style={{ width: size * 2, height: size * 2 }}>
        <AuraLayer id={auraId} still={still} />
        {photo ? photo : src ? (
          <Image src={src} alt="" width={size} height={size} className="aura-portrait-photo" />
        ) : (
          <span className="aura-portrait-photo" style={{ fontSize: Math.round(size * 0.3) }}>{initialsOf(name)}</span>
        )}
        {xpProgress !== undefined && <XpRing progress={xpProgress} color={color} />}
      </span>
    </span>
  );
}

/** Cercle d'XP décoratif (la valeur est écrite en texte ailleurs). Même repère que `AuraLayer` : photo de rayon 40 sur 160. */
export function XpRing({ progress, color }: { progress: number; color?: string | null }) {
  const percent = Number.isFinite(progress) ? Math.round(Math.min(1, Math.max(0, progress)) * 1000) / 10 : 0;
  return (
    <svg aria-hidden focusable="false" viewBox="0 0 160 160" className="aura-xp-ring" data-xp-percent={percent}>
      <circle cx="80" cy="80" r="44" fill="none" stroke="#141623" strokeWidth="8" />
      <circle cx="80" cy="80" r="44" fill="none" stroke="#474865" strokeWidth="4" />
      {percent > 0 && (
        <circle
          cx="80" cy="80" r="44" fill="none" strokeWidth="4" strokeLinecap="round"
          pathLength="100" strokeDasharray={`${percent} 100`} transform="rotate(-90 80 80)"
          style={{ stroke: color ?? "var(--accent)" }}
        />
      )}
    </svg>
  );
}

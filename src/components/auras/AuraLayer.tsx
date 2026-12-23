import { useId } from "react";
import { getAura } from "@/lib/auras";
import { AURA_ART } from "./aura-art";
import "./auras.css";

/**
 * Dessin d'une aura : SVG purement décoratif (`aria-hidden`), sans JS ni état (utilisable côté serveur et navigateur).
 *
 * Remplit son parent, qui doit être positionné et carré : la photo occupe la MOITIÉ centrale de ce carré (rayon 40 sur 160).
 * À placer AVANT la photo dans le DOM. Un `id` qui n'est pas une aura (cadre, inconnu, vide) ne rend rien.
 *
 * - `id` : identifiant `aura-*` du catalogue (`src/lib/auras.ts`) ;
 * - `still` : version figée (listes longues, vignettes de boutique). Les réglages « réduire les animations » figent aussi l'aura.
 */
export function AuraLayer({ id, still = false }: { id: string | null | undefined; still?: boolean }) {
  const uid = `aura${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const aura = getAura(id);
  if (!aura) return null;
  return (
    <svg aria-hidden focusable="false" viewBox="0 0 160 160" data-aura={aura.id} className={`aura-layer${still ? " aura-still" : ""}`}>
      <defs>
        {/* Fond sombre fondu : l'aura reste lisible sur le thème clair et sur une bannière importée. */}
        <radialGradient id={`${uid}-back`}>
          <stop offset="0.45" stopColor="#07061a" stopOpacity="0.9" />
          <stop offset="0.75" stopColor="#07061a" stopOpacity="0.6" />
          <stop offset="1" stopColor="#07061a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}-glow`}>
          <stop offset="0.5" stopColor={aura.color} stopOpacity="0.42" />
          <stop offset="1" stopColor={aura.color} stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="80" cy="80" r="80" fill={`url(#${uid}-back)`} />
      <circle cx="80" cy="80" r="72" fill={`url(#${uid}-glow)`} />
      {AURA_ART[aura.id](aura.color, uid)}
    </svg>
  );
}

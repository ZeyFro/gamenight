/**
 * V06 (`APP_THEMES_ENABLED`) : pack de thème, skin de la barre d'XP et animation de victoire. Tout est gratuit et gardé sur
 * l'appareil (cookie `gn_style` = `pack.xp.victoire`), jamais en base. Liste fermée : toute autre valeur redonne le réglage
 * « classique ». Un 4ᵉ segment facultatif garde la couleur du joueur (`ownColor`, sans « # »). Les couleurs sont dans `src/app/app-themes.css` (contrastes mesurés par `app-style.test.ts`).
 */
export const PACKS = [
  { id: "classique", label: "Classique", color: "#8b5cf6" },
  { id: "ocean", label: "Océan", color: "#589aff" },
  { id: "braise", label: "Grenat", color: "#fa6e73" },
  { id: "foret", label: "Sapin", color: "#49ddb6" },
] as const;

export const XP_SKINS = [
  { id: "classique", label: "Classique" },
  { id: "aurore", label: "Zénith" },
  { id: "rayures", label: "Rayures" },
  { id: "paliers", label: "Paliers" },
] as const;

export const VICTORIES = [
  { id: "classique", label: "Confettis" },
  { id: "feux", label: "Feux d’artifice" },
  { id: "etoiles", label: "Pluie d’étoiles" },
  { id: "aucune", label: "Aucune" },
] as const;

export type PackId = (typeof PACKS)[number]["id"];
export type XpSkinId = (typeof XP_SKINS)[number]["id"];
export type VictoryId = (typeof VICTORIES)[number]["id"];
/** `ownColor` : la couleur que le joueur avait avant qu'un pack n'apporte la sienne, rendue au retour à « Classique ». */
export interface AppStyle { pack: PackId; xp: XpSkinId; victory: VictoryId; ownColor?: string }

export const APP_STYLE_COOKIE = "gn_style";
export const DEFAULT_APP_STYLE: AppStyle = { pack: "classique", xp: "classique", victory: "classique" };

const pick = <T extends string>(list: readonly { id: T }[], value: string | undefined): T => list.find((item) => item.id === value)?.id ?? list[0].id;

export function parseAppStyle(value: string | undefined | null): AppStyle {
  const [pack, xp, victory, ownColor] = (value ?? "").split(".");
  return { pack: pick(PACKS, pack), xp: pick(XP_SKINS, xp), victory: pick(VICTORIES, victory), ...(/^[0-9a-f]{6}$/.test(ownColor ?? "") ? { ownColor: `#${ownColor}` } : {}) };
}

export function serializeAppStyle({ pack, xp, victory, ownColor }: AppStyle): string {
  return `${pack}.${xp}.${victory}${ownColor ? `.${ownColor.slice(1).toLowerCase()}` : ""}`;
}

/** Attributs posés sur `<html>` : la CSS et la célébration les lisent. */
export function appStyleAttributes({ pack, xp, victory }: AppStyle) {
  return { "data-gn-pack": pack, "data-gn-xp": xp, "data-gn-victory": victory };
}

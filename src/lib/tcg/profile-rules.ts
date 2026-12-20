/**
 * Règles pures de l'avatar et de la vitrine de cartes du profil (T06, PR 2). Aucune lecture en base.
 *
 * Choix documentés (à valider par Maxime en lisant) :
 *  - UNE carte d'avatar et 3 cartes de vitrine au plus ; l'ordre de la vitrine est celui choisi par le joueur, sans doublon.
 *  - On ne peut CHOISIR qu'une carte ACTIVE du catalogue et POSSÉDÉE (quantité > 0) ; la même carte peut servir d'avatar ET
 *    figurer en vitrine.
 *  - À l'AFFICHAGE, une carte désactivée ou plus possédée est simplement ignorée (jamais d'erreur) : l'avatar retombe sur l'avatar
 *    Discord (`avatar: null`), la vitrine perd cette carte. Le choix reste en base : si la carte redevient valide, elle réapparaît.
 */

export const SHOWCASE_CARDS_MAX = 3;

export type ShowcaseCardsCheck = "ok" | "too_many" | "duplicate" | "invalid";

/** Vitrine de cartes : 0 à 3 identifiants distincts (0 = vitrine vidée). */
export function validateShowcaseCards(ids: readonly unknown[]): ShowcaseCardsCheck {
  if (!Array.isArray(ids)) return "invalid";
  if (ids.some((id) => typeof id !== "string" || id.length === 0)) return "invalid";
  if (new Set(ids).size !== ids.length) return "duplicate";
  if (ids.length > SHOWCASE_CARDS_MAX) return "too_many";
  return "ok";
}

/** Carte visible : conservée seulement si elle est valide (active et possédée), dans l'ordre choisi, sans doublon, 3 au plus. */
export function resolveShowcase(chosen: readonly string[] | null | undefined, valid: ReadonlySet<string>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of chosen ?? []) {
    if (!valid.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length === SHOWCASE_CARDS_MAX) break;
  }
  return out;
}

/** Avatar visible : l'identifiant choisi s'il est valide, sinon `null` (= repli sur l'avatar Discord). */
export function resolveAvatar(chosen: string | null | undefined, valid: ReadonlySet<string>): string | null {
  return chosen && valid.has(chosen) ? chosen : null;
}

/** Calendrier de l'ouverture (maquette V5.2), en millisecondes. Rang de rareté : 0 (Commune) à 5 (Sommet). */

/** Durée totale, jusqu'à l'éventail posé, selon la meilleure rareté du booster. */
export const OPENING_TOTAL_MS = [4000, 5000, 6500, 8000, 11000, 14000] as const;
/** Séquence de révélation, propre à chaque rareté. */
export const REVEAL_MS = [760, 980, 1230, 1490, 1770, 2120] as const;
/** Acte réservé à une carte Sommet, entre le suspense et la révélation (`BOOSTER_SPECTACLE_ENABLED`). */
export const SUMMIT_ACT_MS = 3600;
export const SUMMIT_RANK = OPENING_TOTAL_MS.length - 1;
/** Déploiement final de l'éventail. */
export const SPREAD_MS = 540;

/** Fin du suspense : avant cet instant, rien ne doit laisser deviner la rareté. */
export function suspenseMs(rank: number): number {
  return OPENING_TOTAL_MS[rank] - REVEAL_MS[rank] - SPREAD_MS;
}

export const OPENING_ROUTES = ["normal", "stairs", "mirror"] as const;
export type OpeningRoute = (typeof OPENING_ROUTES)[number];

/** Parcours tiré SANS regarder la rareté : dans la maquette, deux d'entre eux annonçaient au moins une Légendaire. */
export function pickRoute(random: () => number = Math.random): OpeningRoute {
  return OPENING_ROUTES[Math.min(OPENING_ROUTES.length - 1, Math.floor(random() * OPENING_ROUTES.length))];
}

export const clamp = (x: number) => Math.max(0, Math.min(x, 1));
export const ease = (x: number) => 1 - (1 - clamp(x)) ** 3;

/** Place de la meilleure carte dans l'éventail : au centre, c'est elle qui sort du sachet. */
export const CENTER = 2;

/** Met la meilleure carte (la nouvelle en cas d'égalité) au centre, sans changer l'ordre des autres. */
export function arrangeHand<T>(cards: readonly T[], rank: (card: T) => number, isNew: (card: T) => boolean): T[] {
  if (cards.length === 0) return [];
  const score = (card: T) => rank(card) * 2 + (isNew(card) ? 1 : 0);
  const best = cards.reduce((top, card, i) => (score(card) > score(cards[top]) ? i : top), 0);
  const rest = cards.filter((_, i) => i !== best);
  const center = Math.min(CENTER, rest.length);
  return [...rest.slice(0, center), cards[best], ...rest.slice(center)];
}

import type { CardRarity } from "@prisma/client";
import { boosterDayKey } from "@/lib/tcg/booster-rules";
import { plural } from "@/lib/plural";

/**
 * Règles pures des doublons du TCG (T05). Barèmes du cahier (T05) ; le reste est PROPOSÉ, À VALIDER PAR MAXIME.
 * Mythique et Sommet n'ont PAS de barème de fragments (décision du propriétaire) : ni recyclables, ni fabricables, aucun solde de
 * fragments. Fixer leur barème plus tard = retirer la rareté de l'ensemble ci-dessous ET ajouter sa ligne aux tables : tsc oblige
 * les deux (les tables sont typées par `Exclude<CardRarity, …>`).
 */

/** Raretés SANS barème de recyclage : le recyclage est refusé tant qu'il n'est pas fixé. */
export const RARITIES_WITHOUT_RECYCLING = ["MYTHIC", "SUMMIT"] as const satisfies readonly CardRarity[];
/** Raretés JAMAIS fabricables (décision du propriétaire, définitif : se retirer de cette liste est une décision de produit, pas de barème). */
export const RARITIES_NEVER_CRAFTABLE = ["MYTHIC", "SUMMIT"] as const satisfies readonly CardRarity[];

export type RecyclableRarity = Exclude<CardRarity, (typeof RARITIES_WITHOUT_RECYCLING)[number]>;
export type CraftableRarity = Exclude<RecyclableRarity, (typeof RARITIES_NEVER_CRAFTABLE)[number]>;

export const RECYCLE_REFUSAL = "Cette rareté ne peut pas encore être recyclée.";
export const CRAFT_REFUSAL = "Cette rareté ne peut pas être fabriquée.";

export function isRecyclableRarity(rarity: CardRarity): rarity is RecyclableRarity {
  return !(RARITIES_WITHOUT_RECYCLING as readonly CardRarity[]).includes(rarity);
}

export function isCraftableRarity(rarity: CardRarity): rarity is CraftableRarity {
  return isRecyclableRarity(rarity) && !(RARITIES_NEVER_CRAFTABLE as readonly CardRarity[]).includes(rarity);
}

const RECYCLE_TABLE: Readonly<Record<RecyclableRarity, number>> = {
  COMMON: 1,
  RARE: 5,
  EPIC: 20,
  LEGENDARY: 100,
};

/**
 * Fragments gagnés en recyclant UN doublon, par rareté (cahier T05 : 1 / 5 / 20 / 100). Indexable par toute `CardRarity` : pas
 * d'entrée (`undefined`) = pas de barème = non recyclable (Mythique, Sommet). La table interne est, elle, exhaustive sur `RecyclableRarity`.
 */
export const RECYCLE_FRAGMENTS: Readonly<Partial<Record<CardRarity, number>>> = RECYCLE_TABLE;

/** Fabriquer une carte coûte 10 fois le gain de recyclage (cahier T05 : 10 / 50 / 200 / 1 000). */
export const CRAFT_COST_MULTIPLIER = 10;

const CRAFT_TABLE: Readonly<Record<CraftableRarity, number>> = {
  COMMON: RECYCLE_TABLE.COMMON * CRAFT_COST_MULTIPLIER,
  RARE: RECYCLE_TABLE.RARE * CRAFT_COST_MULTIPLIER,
  EPIC: RECYCLE_TABLE.EPIC * CRAFT_COST_MULTIPLIER,
  LEGENDARY: RECYCLE_TABLE.LEGENDARY * CRAFT_COST_MULTIPLIER,
};

/** Coût de fabrication (cahier T05 : 10 / 50 / 200 / 1 000). Indexable par toute `CardRarity` ; `undefined` = non fabricable. */
export const CRAFT_FRAGMENT_COST: Readonly<Partial<Record<CardRarity, number>>> = CRAFT_TABLE;

export function craftCost(rarity: CraftableRarity): number {
  return CRAFT_TABLE[rarity];
}

export type CraftBlockerCode = "nothing_missing" | "insufficient_fragments";

/**
 * Empêchement d'une fabrication dans une rareté d'un jeu, `null` si elle est possible. Partagé par le service (refus) et l'atelier
 * (affichage). `missing` = cartes FABRICABLES manquantes ; `missingExclusive` = exclusives manquantes du JEU entier : la phrase ne dit
 * pas dans quelle rareté elles sont.
 */
export function craftBlocker(
  { rarity, missing, missingExclusive, fragments }: { rarity: CraftableRarity; missing: number; missingExclusive: number; fragments: number },
): { code: CraftBlockerCode; message: string } | null {
  if (missing < 1) {
    const exclusives = missingExclusive < 1 ? "" :
      ` Il te manque encore ${missingExclusive} ${plural(missingExclusive, "carte exclusive", "cartes exclusives")} de ce jeu, ${plural(missingExclusive, "impossible", "impossibles")} à fabriquer.`;
    return { code: "nothing_missing", message: `Il ne te manque aucune carte à fabriquer dans cette rareté de ce jeu.${exclusives}` };
  }
  const cost = craftCost(rarity);
  if (fragments < cost) {
    const short = cost - fragments;
    return { code: "insufficient_fragments", message: `Il te manque ${short} ${plural(short, "fragment")}.` };
  }
  return null;
}

/** Échanges par joueur et par jour civil Europe/Paris (cahier T05 : 3), comme le booster quotidien. Les deux parties sont comptées. */
export const TRADE_DAILY_CAP = 3;

/** Exemplaires qu'on garde toujours : on ne recycle ni n'échange jamais la dernière copie. */
export const KEPT_COPIES = 1;

/**
 * Exemplaires disponibles (doublons) pour une quantité possédée : règle UNIQUE de la « carte engagée », partagée par le recyclage, le boost
 * d'XP et l'échange. Le dernier exemplaire ne part jamais (c'est lui qui tient l'avatar et la vitrine) et `engaged` retire les doublons
 * promis dans une offre d'échange en attente (`trade-engagement.ts`).
 */
export function spareCopies(quantity: number, engaged: number = 0): number {
  return Math.max(0, quantity - KEPT_COPIES - engaged);
}

/** Refus quand tous les doublons sont promis dans des offres d'échange. */
export const ENGAGED_REFUSAL = "Tes doublons de cette carte sont promis dans une offre d'échange. Annule l'offre pour les récupérer.";

/**
 * Carte exclusive (liée aux exploits et aux étages de la Tour, cahier T04) : `metadata.exclusive === true`.
 * CONVENTION PROPOSÉE : le schéma n'a pas de colonne dédiée et le cahier ne dit pas comment on les marque.
 * Une carte exclusive n'est ni fabricable ni échangeable (recyclable, c'est un doublon comme un autre).
 */
export function isExclusiveCard(metadata: unknown): boolean {
  return typeof metadata === "object" && metadata !== null && !Array.isArray(metadata) && (metadata as Record<string, unknown>).exclusive === true;
}

export function recycleGain(rarity: RecyclableRarity, count: number): number {
  return RECYCLE_TABLE[rarity] * count;
}

/**
 * Identifiant de la fenêtre d'échanges contenant `nowMs` : le jour civil Europe/Paris (`boosterDayKey`, jours de 23 h et 25 h
 * inclus), représenté par le minuit UTC de cette date calendaire. Ce n'est PAS l'instant du minuit parisien : seul compte que deux
 * instants du même jour Paris donnent la même valeur, et que les jours se suivent dans l'ordre (purge des fenêtres anciennes).
 */
export function tradeWindowStart(nowMs: number): Date {
  const [year, month, day] = boosterDayKey(new Date(nowMs)).split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

import type { CardRarity } from "@prisma/client";
import { isFriendsEnabled } from "@/lib/friends-rules";

/**
 * Interrupteur d'environnement du TCG (T04/T05), ÉTEINT par défaut : `TCG_ENABLED=true` l'allume (allumage dans Vercel par
 * ChatGPT, jamais par un agent). Helper UNIQUE : tout le service `src/lib/tcg/` et ses branchements aux événements existants
 * (soirée validée, présence, synchronisation Steam) passent par lui et ne font RIEN quand il est éteint.
 */
export function isTcgEnabled(): boolean {
  return process.env.TCG_ENABLED === "true";
}

/** Cartes exclusives (T04, docs/CARTES_EXCLUSIVES.md), ÉTEINT par défaut : `CARD_EXCLUSIVE_UNLOCK_ENABLED=true` et `TCG_ENABLED`. Sans Prisma (#1164). */
export function isExclusiveUnlockEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.CARD_EXCLUSIVE_UNLOCK_ENABLED === "true" && isTcgEnabled();
}

/**
 * Interrupteur des USAGES des cartes (T06 : album, avatar / vitrine du profil, boosts d'XP temporaires), ÉTEINT par défaut :
 * `TCG_USAGES_ENABLED=true` (exactement) l'allume ; vide ou absent = éteint. Allumage dans Vercel par ChatGPT ou Maxime, jamais par un agent.
 * Il ne remplace PAS `TCG_ENABLED` : un service T06 n'est actif que si les DEUX sont allumés (`isTcgUsagesActive`). Helper UNIQUE
 * des trois PR de T06 (album, avatar / vitrine, boost d'XP) : ne pas créer d'autre variable.
 */
export function isTcgUsagesEnabled(): boolean {
  return process.env.TCG_USAGES_ENABLED === "true";
}

/** Vrai seulement si le TCG (`TCG_ENABLED`) ET ses usages (`TCG_USAGES_ENABLED`) sont allumés : le test à utiliser dans tout service T06. */
export function isTcgUsagesActive(): boolean {
  return isTcgEnabled() && isTcgUsagesEnabled();
}

/**
 * Échanges de cartes entre amis (T04 / T05), ÉTEINTS par défaut : `CARD_TRADES_ENABLED=true` (exactement) les ouvre, si `TCG_ENABLED` et
 * les amis (`POTES_FRIENDS_ENABLED`) sont allumés aussi. Éteint : aucune page, aucune offre lue ni écrite, aucun doublon engagé.
 */
export function isCardTradesActive(env: Record<string, string | undefined> = process.env): boolean {
  return env.CARD_TRADES_ENABLED === "true" && isTcgEnabled() && isFriendsEnabled();
}

/** Calendrier des sorties et jauge de recyclage, ÉTEINTS par défaut : `CARD_EXTRAS_ENABLED=true` (exactement) et `TCG_ENABLED`. */
export function isCardExtrasActive(env: Record<string, string | undefined> = process.env): boolean {
  return env.CARD_EXTRAS_ENABLED === "true" && isTcgEnabled();
}

/** Compteur de garantie, ÉTEINT par défaut : `CARD_PITY_ENABLED=true` (exactement) et `TCG_ENABLED`. Affichage seul, jamais lu par le tirage. */
export function isCardPityActive(env: Record<string, string | undefined> = process.env): boolean {
  return env.CARD_PITY_ENABLED === "true" && isTcgEnabled();
}

/**
 * T06 PR 3 — BOOST D'XP TEMPORAIRE par consommation d'un doublon. PARAMÈTRES PROPOSÉS, À VALIDER PAR MAXIME (le cahier ne les fixe pas).
 * Pourcentage (pas de valeur fixe) : suit le point d'attribution de C089 (+10 % Nitro) et pèse autant sur un vote de 2 XP que sur un gros gain.
 * Mythique et Sommet n'ont pas de barème : consommation REFUSÉE tant qu'il n'est pas fixé. Le fixer = retirer la rareté de
 * `RARITIES_WITHOUT_XP_BOOST` et ajouter sa ligne ci-dessous (tsc oblige les deux).
 */
export const RARITIES_WITHOUT_XP_BOOST = ["MYTHIC", "SUMMIT"] as const satisfies readonly CardRarity[];
export type XpBoostRarity = Exclude<CardRarity, (typeof RARITIES_WITHOUT_XP_BOOST)[number]>;

export const XP_BOOST_BY_RARITY: Readonly<Record<XpBoostRarity, { readonly percent: number; readonly durationMs: number }>> = {
  COMMON: { percent: 5, durationMs: 1 * 3600 * 1000 },
  RARE: { percent: 10, durationMs: 3 * 3600 * 1000 },
  EPIC: { percent: 15, durationMs: 12 * 3600 * 1000 },
  LEGENDARY: { percent: 25, durationMs: 24 * 3600 * 1000 },
};

/** Plafond ABSOLU du bonus d'XP (carte et C089 confondus : on prend le plus grand, jamais la somme ni le produit). */
export const XP_BOOST_MAX_PERCENT = 25;

/** Consommations par membre, par communauté et par jour civil Europe/Paris. */
export const XP_BOOST_DAILY_CAP = 2;

/** Effet visuel propre à chaque rareté (T02), ÉTEINT par défaut : `CARD_RARITY_FX_ENABLED=true` (exactement) et `TCG_ENABLED`. CSS seulement. */
export function isCardRarityFxActive(env: Record<string, string | undefined> = process.env): boolean {
  return env.CARD_RARITY_FX_ENABLED === "true" && isTcgEnabled();
}

/**
 * T04 : cartes exclusives gagnées par un exploit (badge) ou un étage de la Tour (docs/CARTES_EXCLUSIVES.md). Éteint par défaut :
 * `CARD_EXCLUSIVE_UNLOCK_ENABLED=true` (exactement) et `TCG_ENABLED`. Le lien carte → condition est dans `data/cartes/exclusives.json`.
 */
export function isExclusiveUnlockEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.CARD_EXCLUSIVE_UNLOCK_ENABLED === "true" && isTcgEnabled();
}

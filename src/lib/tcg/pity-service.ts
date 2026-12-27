import { prisma } from "@/lib/prisma";
import type { SessionMember } from "@/lib/session-member";

/**
 * Compteur de garantie (T04), calculé depuis le journal des ouvertures (`BoosterOpening`) : aucune colonne, rien à écrire. AFFICHAGE
 * SEULEMENT : le tirage (`drawBooster`) ne le lit pas, les chances sont inchangées. Règle proposée, à valider : docs/CARTES_COMPLEMENTS.md.
 */

/** Repère PROPOSÉ, À VALIDER PAR MAXIME. */
export const PITY_BOOSTERS = 30;

export interface PityScreen {
  /** Boosters ouverts depuis la dernière carte Légendaire, Mythique ou Sommet. */
  since: number;
  target: number;
}

export async function readPity({ userId, communityId }: SessionMember): Promise<PityScreen> {
  const [row] = await prisma.$queryRaw<{ since: number }[]>`
    SELECT COUNT(*)::int AS "since" FROM "BoosterOpening" o
    WHERE o."communityId" = ${communityId} AND o."userId" = ${userId} AND o."createdAt" > COALESCE((
      SELECT MAX(l."createdAt") FROM "BoosterOpening" l
      WHERE l."communityId" = ${communityId} AND l."userId" = ${userId}
        AND (l."cards" @> '[{"rarity":"LEGENDARY"}]' OR l."cards" @> '[{"rarity":"MYTHIC"}]' OR l."cards" @> '[{"rarity":"SUMMIT"}]')
    ), '-infinity'::timestamp)`;
  return { since: row?.since ?? 0, target: PITY_BOOSTERS };
}

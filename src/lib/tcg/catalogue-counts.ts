import { Prisma } from "@prisma/client";
import type { SessionMember } from "@/lib/session-member";
import type { CatalogueCount } from "@/lib/tcg/album-game-rules";
import type { CraftableRarity } from "@/lib/tcg/duplicate-rules";

/**
 * SOURCE UNIQUE de « carte manquante » et « carte fabricable manquante » : la fabrication, l'atelier, l'album et l'éligibilité de la
 * mission de fabrication lisent tous ces deux requêtes. Une carte manquante n'est jamais chargée : des NOMBRES, ou, pour le tirage
 * seulement, des identifiants qui ne sortent pas de la transaction.
 *
 * Manquante = au catalogue actif, aucun exemplaire dans CETTE communauté (une ligne d'inventaire à 0 compte comme manquante).
 * Fabricable = manquante, non exclusive, d'une rareté à barème (`isCraftableRarity`, appliqué par l'appelant).
 */

type Db = Pick<Prisma.TransactionClient, "$queryRaw">;

/** Même sens que `isExclusiveCard` : le booléen JSON `true`, rien d'autre (`"true"`, 1, tableau ou clé absente = non exclusive). */
export const IS_EXCLUSIVE = Prisma.sql`(COALESCE(c."metadata"->'exclusive' = 'true'::jsonb, FALSE))`;

function activeCardsWithOwnership({ userId, communityId }: SessionMember): Prisma.Sql {
  return Prisma.sql`
    FROM "Card" c LEFT JOIN "CardInventory" i
      ON i."cardId" = c."id" AND i."communityId" = ${communityId} AND i."userId" = ${userId} AND i."quantity" > 0
    WHERE c."active"`;
}

/** Décompte du catalogue actif vu par un membre, agrégé par Postgres. `setCodes` : `null` = tous les jeux. */
export async function countCatalogue(db: Db, member: SessionMember, setCodes: string[] | null = null): Promise<CatalogueCount[]> {
  return db.$queryRaw<CatalogueCount[]>`
    SELECT c."setCode", c."rarity"::text AS "rarity", c."metadata"->>'game' AS "game", COUNT(*)::int AS "count",
      COUNT(*) FILTER (WHERE i."cardId" IS NULL AND ${IS_EXCLUSIVE})::int AS "missingExclusive",
      COUNT(*) FILTER (WHERE i."cardId" IS NULL AND NOT ${IS_EXCLUSIVE})::int AS "missingRegular"
    ${activeCardsWithOwnership(member)} AND (${setCodes}::text[] IS NULL OR c."setCode" = ANY(${setCodes}::text[]))
    GROUP BY 1, 2, 3
  `;
}

/** Identifiants des cartes fabricables manquantes d'un jeu et d'une rareté, pour le tirage. Ne JAMAIS les renvoyer au client. */
export async function listCraftableMissingIds(db: Db, member: SessionMember, setCodes: string[], rarity: CraftableRarity): Promise<string[]> {
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT c."id" ${activeCardsWithOwnership(member)}
      AND i."cardId" IS NULL AND NOT ${IS_EXCLUSIVE} AND c."rarity" = ${rarity}::"CardRarity" AND c."setCode" = ANY(${setCodes}::text[])
    ORDER BY c."id"
  `;
  return rows.map((row) => row.id);
}

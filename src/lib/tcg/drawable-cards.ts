import type { Prisma } from "@prisma/client";
import { CARD_VIEW_SELECT } from "@/lib/tcg/card-view";
import { IS_EXCLUSIVE } from "@/lib/tcg/catalogue-counts";
import { isExclusiveCard } from "@/lib/tcg/duplicate-rules";

/**
 * SOURCE UNIQUE de « carte tirable » : au catalogue actif et NON exclusive. Sans aucune carte tirable, un booster ne s'ouvre pas : il ne
 * se vend donc pas (`purchaseBooster`, `purchaseShopOffer`) et la mission « Ouvrir un booster » n'est pas tirée. Les boosters gagnés
 * restent acquis. Relu à chaque appel : tout repart dès qu'une carte tirable est activée (docs/BOOSTERS_SANS_CARTE.md).
 */

/** Cartes qui peuvent sortir d'un booster, pour le tirage. */
export async function listDrawableCards(db: Pick<Prisma.TransactionClient, "card">) {
  const cards = await db.card.findMany({ where: { active: true }, select: CARD_VIEW_SELECT });
  return cards.filter((card) => !isExclusiveCard(card.metadata));
}

/** Même règle, sans charger le catalogue (équivalence gardée par `no-cards.integration.test.ts`). `setCodes` : `null` = tous les jeux. */
export async function hasDrawableCard(db: Pick<Prisma.TransactionClient, "$queryRaw">, setCodes: string[] | null = null): Promise<boolean> {
  const rows = await db.$queryRaw<unknown[]>`
    SELECT 1 AS "ok" FROM "Card" c
    WHERE c."active" AND NOT ${IS_EXCLUSIVE} AND (${setCodes}::text[] IS NULL OR c."setCode" = ANY(${setCodes}::text[]))
    LIMIT 1`;
  return rows.length > 0;
}

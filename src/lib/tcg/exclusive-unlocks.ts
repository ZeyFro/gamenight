import { z } from "zod";
import rules from "../../../data/cartes/exclusives.json";
import { listCronCommunityIds } from "@/lib/community-isolation";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { persistServerError } from "@/lib/error-log";
import { logger } from "@/lib/logger";
import { lockCommunityProgress } from "@/lib/member-stats";
import { prisma } from "@/lib/prisma";
import { isTcgEnabled } from "@/lib/tcg/config";
import { isExclusiveCard } from "@/lib/tcg/duplicate-rules";

/**
 * T04 : cartes exclusives gagnées par un exploit (badge) ou un étage de la Tour (docs/CARTES_EXCLUSIVES.md). Éteint par défaut :
 * `CARD_EXCLUSIVE_UNLOCK_ENABLED=true` (exactement) et `TCG_ENABLED`. Le lien carte → condition est dans `data/cartes/exclusives.json`.
 */
export function isExclusiveUnlockEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.CARD_EXCLUSIVE_UNLOCK_ENABLED === "true" && isTcgEnabled();
}

const ruleSchema = z.union([
  z.strictObject({ etages: z.number().int().positive() }),
  z.strictObject({ badge: z.string().min(1) }),
]);
export const exclusiveRulesSchema = z.record(z.string().min(1).max(80), ruleSchema);
export type ExclusiveRules = z.infer<typeof exclusiveRulesSchema>;

/** Registre partagé avec la boutique : le préfixe sépare les deux, une carte n'est donnée qu'une fois par membre et par serveur. */
const sourceId = (code: string) => `exclusive:${code}`;

/**
 * Passe de rattrapage et de suite (cron `notification-executor`) : aucun message, aucune XP. S'arrête à `deadline` (le reste passe au
 * prochain passage) ; l'erreur d'un joueur est comptée dans `failed` et journalisée, sans bloquer les autres.
 */
export async function grantExclusiveCards(input: unknown = rules, deadline?: Date): Promise<{ granted: number; failed: number }> {
  let granted = 0;
  let failed = 0;
  let firstError: unknown;
  if (!isExclusiveUnlockEnabled()) return { granted, failed };
  const wanted = exclusiveRulesSchema.parse(input);
  const codes = Object.keys(wanted);
  if (codes.length === 0) return { granted, failed };
  const cards = (await prisma.card.findMany({ where: { code: { in: codes }, active: true }, select: { id: true, code: true, metadata: true } }))
    .filter((card) => isExclusiveCard(card.metadata));
  const unusable = codes.filter((code) => !cards.some((card) => card.code === code));
  if (unusable.length > 0) logger.warn("tcg-exclusive", "Cartes absentes, désactivées ou non exclusives.", { codes: unusable.join(", ") });

  const badges = Object.values(wanted).flatMap((rule) => ("badge" in rule ? [rule.badge] : []));
  let badgesChecked = badges.length === 0;
  const late = () => deadline !== undefined && Date.now() >= deadline.getTime();

  passes: for (const communityId of await listCronCommunityIds()) {
    const scopedDb = scopedTransactionPrisma(prisma, { communityIds: [communityId], includesDefault: false });
    const active = { memberships: { some: { communityId, status: "ACTIVE" as const } } };
    if (!badgesChecked) {
      badgesChecked = true;
      const known = new Set((await scopedDb.badge.findMany({ where: { name: { in: badges } }, select: { name: true } })).map((badge) => badge.name));
      const unknown = badges.filter((name) => !known.has(name));
      if (unknown.length > 0) logger.warn("tcg-exclusive", "Badges inconnus.", { badges: unknown.join(", ") });
    }
    for (const card of cards) {
      const rule = wanted[card.code];
      const earners = "etages" in rule
        ? await scopedDb.towerChallengeProgress.findMany({
            where: { communityId, floorsClimbed: { gte: rule.etages }, community: { towerChallengesEnabled: true }, user: active },
            select: { userId: true },
          })
        : await scopedDb.userBadge.findMany({ where: { communityId, badge: { name: rule.badge }, user: active }, select: { userId: true } });
      if (earners.length === 0) continue;
      const done = new Set((await scopedDb.cardGrantLedger.findMany({
        where: { communityId, source: "SHOP_ROTATION", sourceId: sourceId(card.code), userId: { in: earners.map((e) => e.userId) } },
        select: { userId: true },
      })).map((row) => row.userId));
      for (const { userId } of earners) {
        if (done.has(userId)) continue;
        if (late()) break passes;
        try {
          granted += await prisma.$transaction(async (tx) => {
            if (!(await lockCommunityProgress(tx, communityId, userId))) return 0;
            const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
            const { count } = await scopedDb.cardGrantLedger.createMany({
              data: [{ communityId, userId, cardId: card.id, source: "SHOP_ROTATION", sourceId: sourceId(card.code) }], skipDuplicates: true,
            });
            if (count !== 1) return 0;
            await scopedDb.cardInventory.upsert({
              where: { communityId_userId_cardId: { communityId, userId, cardId: card.id } },
              create: { communityId, userId, cardId: card.id, quantity: 1 },
              update: { quantity: { increment: 1 } },
            });
            return 1;
          });
        } catch (error) {
          failed += 1;
          firstError ??= error;
        }
      }
    }
  }
  if (failed > 0) {
    persistServerError("cron:tcg-exclusive", firstError, { route: "cron/notification-executor" });
    logger.error("tcg-exclusive", firstError, { failed });
  }
  return { granted, failed };
}

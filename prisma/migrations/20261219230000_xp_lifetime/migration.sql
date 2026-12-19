-- E01 : XP à vie, qui ne baisse jamais (base du niveau et du grade). Additive.
ALTER TABLE "CommunityMemberStats" ADD COLUMN "xpLifetime" INTEGER NOT NULL DEFAULT 0;

-- Rattrapage initial, SILENCIEUX : aucune ligne LevelUpEvent, aucune notification, aucune annonce Discord.
-- Somme des gains positifs du ledger XpEvent (jamais purgé), par communauté et par membre, hors ADMIN_ADJUSTMENT
-- (la correction manuelle ne compte jamais dans l'XP à vie). GREATEST avec xpTotal : une ligne dont le ledger est
-- incomplet (XP antérieure au ledger) ne peut pas passer sous son XP de saison actuelle.
UPDATE "CommunityMemberStats" AS s
SET "xpLifetime" = GREATEST(
  s."xpTotal",
  COALESCE((
    SELECT SUM(e."amount") FROM "XpEvent" AS e
    WHERE e."communityId" = s."communityId" AND e."userId" = s."userId"
      AND e."amount" > 0 AND e."reason" <> 'ADMIN_ADJUSTMENT'
  ), 0)
);

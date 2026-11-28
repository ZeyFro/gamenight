-- Hall of Fame permanent (C050, PR 1) : classement figé au moment de l'attribution et marque d'annonce (PR 2).
-- Additive : quatre colonnes facultatives, aucune donnée existante modifiée. Retour arrière : prisma/rollbacks/20261129100000_tower_season_award_snapshot.sql
ALTER TABLE "TowerSeasonAward" ADD COLUMN "floors" INTEGER;
ALTER TABLE "TowerSeasonAward" ADD COLUMN "difficultWins" INTEGER;
ALTER TABLE "TowerSeasonAward" ADD COLUMN "reachedAt" TIMESTAMP(3);
ALTER TABLE "TowerSeasonAward" ADD COLUMN "announcedAt" TIMESTAMP(3);

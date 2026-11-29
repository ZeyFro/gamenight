-- Retour arrière MANUEL de 20261129100000_tower_season_award_snapshot (jamais exécuté automatiquement).
-- Effet : supprime le classement figé (étages, défis difficiles, heure d'arrivée) et la marque d'annonce des distinctions de saison ; ces valeurs sont perdues. Les distinctions elles-mêmes (place, saison, expiration) restent.
-- Avant : revenir à un code antérieur à cette PR (sinon le Hall of Fame et l'attribution lisent des colonnes absentes). Laisser les colonnes en place est sans risque : l'ancien code les ignore.
ALTER TABLE "TowerSeasonAward" DROP COLUMN "announcedAt";
ALTER TABLE "TowerSeasonAward" DROP COLUMN "reachedAt";
ALTER TABLE "TowerSeasonAward" DROP COLUMN "difficultWins";
ALTER TABLE "TowerSeasonAward" DROP COLUMN "floors";

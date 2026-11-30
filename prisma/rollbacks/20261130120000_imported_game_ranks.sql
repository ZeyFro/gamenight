-- Retour arrière MANUEL, jamais exécuté automatiquement.
-- Effet : suppression des rangs importés et de la date de contrôle ; les
-- identifiants déclarés restent. Les données de rangs ne sont pas récupérables.
-- Revenir d’abord à un code qui ne lit plus UserGameRank.
DROP TABLE "UserGameRank";
ALTER TABLE "User" DROP COLUMN "gameRankImportCheckedAt";
ALTER TABLE "User" DROP COLUMN "hypixelUsername";
ALTER TABLE "User" DROP COLUMN "faceitNickname";

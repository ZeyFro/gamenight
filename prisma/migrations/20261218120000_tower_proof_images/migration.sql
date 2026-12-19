-- Défis Tower simples (lot 2) : preuve déposée depuis le site. Colonne JSON facultative portant jusqu'à 3 images
-- [{ "path", "mime", "size" }] (stockage Blob privé de la galerie). Additive, sans valeur par défaut : les lignes existantes restent NULL.
-- Aucune contrainte n'est modifiée : une preuve du site écrit le marqueur « 0 » dans proofChannelId et proofMessageId (voir le code).
-- AlterTable
ALTER TABLE "TowerChallengeAttempt" ADD COLUMN "proofImages" JSONB;

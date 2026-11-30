-- C043 (décision de Maxime du 18/11/2026) : un tournoi est public ou privé.
-- Défaut PUBLIC : tous les tournois existants gardent le comportement historique.
CREATE TYPE "TournamentVisibility" AS ENUM ('PUBLIC', 'PRIVATE');

ALTER TABLE "Tournament"
  ADD COLUMN "visibility" "TournamentVisibility" NOT NULL DEFAULT 'PUBLIC';

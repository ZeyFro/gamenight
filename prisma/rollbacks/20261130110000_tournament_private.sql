-- Retour arrière MANUEL de 20261130110000_tournament_private (jamais exécuté automatiquement).
-- Effet : supprime la visibilité privée et les invités des tournois ; un tournoi privé redevient public (colonnes perdues).
-- Avant : revenir à un code antérieur à cette PR. L'ancien code ignore ces colonnes, donc les laisser en place est aussi sans risque.
ALTER TABLE "Tournament" DROP COLUMN "inviteeIds";
ALTER TABLE "Tournament" DROP COLUMN "isPrivate";

-- Retour arrière MANUEL de 20261205100000_team_invitations_titles (jamais exécuté automatiquement).
-- Effets : supprime la table des invitations d'équipe (les invitations en attente sont perdues), la colonne `title`
-- des membres (les titres honorifiques sont perdus) et rétablit `CommunityTeam.gameId` NOT NULL.
-- Les équipes créées par `/equipe creer` n'ont pas de jeu : elles reçoivent le jeu le plus ancien du catalogue pour que
-- la contrainte NOT NULL puisse être rétablie (si le catalogue est vide, la dernière instruction échoue : rien n'est modifié
-- par la transaction de l'opérateur). À jouer APRÈS être revenu à un code antérieur à cette PR (sinon /equipe creer échoue).
DROP TABLE "CommunityTeamInvitation";
DROP TYPE "TeamInvitationStatus";
ALTER TABLE "CommunityTeamMember" DROP COLUMN "title";
UPDATE "CommunityTeam" SET "gameId" = (SELECT "id" FROM "Game" ORDER BY "createdAt" ASC, "id" ASC LIMIT 1) WHERE "gameId" IS NULL;
ALTER TABLE "CommunityTeam" ALTER COLUMN "gameId" SET NOT NULL;

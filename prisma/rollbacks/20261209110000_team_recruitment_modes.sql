-- Retour arrière MANUEL de 20261209110000_team_recruitment_modes (jamais exécuté automatiquement).
-- Effet : supprime les choix de mode de recrutement enregistrés pour les équipes. Les adhésions et les autres données d'équipe restent intactes.
-- À jouer APRÈS être revenu à un code antérieur à cette migration; le code courant attend cette colonne et cet enum.
ALTER TABLE "CommunityTeam" DROP COLUMN "recruitmentMode";
DROP TYPE "TeamRecruitmentMode";

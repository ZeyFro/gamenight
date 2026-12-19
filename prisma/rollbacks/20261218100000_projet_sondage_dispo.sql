-- Retour arrière MANUEL de 20261218100000_projet_sondage_dispo (jamais exécuté automatiquement).
-- Effet : supprime le lien facultatif sondage → projet (clé étrangère, index, colonne). Les sondages eux-mêmes
-- et les projets restent intacts ; seul le rattachement est perdu.
-- À jouer APRÈS être revenu à un code antérieur à cette migration; le code courant attend cette colonne.
ALTER TABLE "SessionAvailabilityPoll" DROP CONSTRAINT "SessionAvailabilityPoll_projectId_fkey";
DROP INDEX "SessionAvailabilityPoll_projectId_idx";
ALTER TABLE "SessionAvailabilityPoll" DROP COLUMN "projectId";

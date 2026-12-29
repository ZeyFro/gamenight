-- Retour arrière MANUEL de 20261229140000_year_recap_archive (A68) : supprime l'archive minimale des soirées terminées.
-- Les lignes de « YearRecapParticipation » écrites depuis la migration sont perdues : ce sont des données de bilan, pas des soirées.
DROP TABLE IF EXISTS "YearRecapParticipation";
ALTER TABLE "SessionResult" DROP COLUMN IF EXISTS "yearRecapArchived";

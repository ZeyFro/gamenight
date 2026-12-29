-- Retour arrière MANUEL de 20261229140000_year_recap_archive : à effectuer après retour au code sans A68 et sauvegarde ; efface les archives minimales du bilan, sans toucher les résultats historiques.
-- Ne pas exécuter automatiquement ; après sauvegarde, supprime exclusivement les objets ajoutés par cette migration.
DROP TABLE IF EXISTS "YearRecapParticipation";
ALTER TABLE "SessionResult" DROP COLUMN IF EXISTS "yearRecapArchived";

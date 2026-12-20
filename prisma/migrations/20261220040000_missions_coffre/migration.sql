-- R08 : coffre de complétion des missions du jour (1 booster). Additive ; la valeur d'enum n'est PAS utilisée dans cette migration.
-- Aucune nouvelle table : l'ouverture est enregistrée dans BoosterLedger (clé unique communauté, membre, source, sourceId).
ALTER TYPE "BoosterSource" ADD VALUE IF NOT EXISTS 'MISSION_CHEST';

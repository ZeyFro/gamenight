-- Nom facultatif d'une soirée (B04), saisi à la création. Colonne nullable, additive : les soirées existantes restent sans nom.
ALTER TABLE "Session" ADD COLUMN "name" TEXT;

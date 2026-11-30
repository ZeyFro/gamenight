-- Retour arrière MANUEL de 20261130100000_session_name (jamais exécuté automatiquement).
-- Effet : supprime le nom facultatif des soirées ; les noms saisis depuis la migration sont perdus.
-- Avant : revenir à un code antérieur à cette PR. L'ancien code ignore cette colonne, donc la laisser en place est aussi sans risque.
ALTER TABLE "Session" DROP COLUMN "name";

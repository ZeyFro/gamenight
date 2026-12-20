-- Retour arrière MANUEL de 20261220040000_missions_coffre (jamais exécuté automatiquement).
-- Rien à défaire : PostgreSQL ne retire pas proprement une valeur d'enum, et les lignes BoosterLedger déjà écrites avec cette source
-- en dépendent. La valeur 'MISSION_CHEST' est inoffensive pour l'ancien code ; la migration utilise ADD VALUE IF NOT EXISTS.
-- Pour annuler les boosters déjà crédités (décision à part) : décrémenter BoosterBalance.count d'autant et supprimer ces lignes du registre.
SELECT 1;

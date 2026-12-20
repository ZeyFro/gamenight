-- Retour arrière MANUEL de 20261220010000_session_validated_bonus (jamais exécuté automatiquement).
-- Rien à défaire : PostgreSQL ne retire pas proprement une valeur d'enum, et les lignes XpEvent déjà écrites avec ce motif en
-- dépendent. La valeur 'SESSION_VALIDATED_BONUS' est inoffensive pour l'ancien code ; la migration utilise ADD VALUE IF NOT EXISTS.
-- Pour annuler le bonus déjà versé (décision à part) : corriger xpTotal/xpBalance/xpLifetime des lignes XpEvent de ce motif.
SELECT 1;

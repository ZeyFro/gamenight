-- Retour arrière MANUEL de 20261222130000_card_grant_ledger (jamais exécuté automatiquement).
-- Supprime le registre des cartes données : l'historique est PERDU et un octroi déjà fait pourrait être rejoué. Les cartes déjà
-- données restent dans "CardInventory". Préférer laisser la table en place (l'ancien code l'ignore).
-- La valeur 'SHOP_ROTATION' de "BoosterSource" reste : PostgreSQL ne retire pas proprement une valeur d'enum, elle est inoffensive
-- pour l'ancien code et la migration utilise ADD VALUE IF NOT EXISTS (elle se rejoue sans erreur).
DROP TABLE IF EXISTS "CardGrantLedger";
DROP TYPE IF EXISTS "CardGrantSource";

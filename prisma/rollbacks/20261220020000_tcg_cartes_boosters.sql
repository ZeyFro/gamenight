-- Retour arrière MANUEL de 20261220020000_tcg_cartes_boosters (jamais exécuté automatiquement).
-- Supprime les tables du TCG et leurs types : les cartes, inventaires, boosters et fragments écrits depuis sont PERDUS.
-- Préférer laisser les tables en place (l'ancien code les ignore) et couper l'interrupteur TCG_ENABLED.
-- Table créée plus tard (20261222130000_card_grant_ledger) : sa clé étrangère vers "Card" bloquerait la suppression du catalogue.
DROP TABLE IF EXISTS "CardGrantLedger";
DROP TABLE IF EXISTS "FragmentBalance";
DROP TABLE IF EXISTS "BoosterOpening";
DROP TABLE IF EXISTS "BoosterLedger";
DROP TABLE IF EXISTS "BoosterBalance";
DROP TABLE IF EXISTS "CardInventory";
DROP TABLE IF EXISTS "Card";
DROP TYPE IF EXISTS "BoosterSource";
DROP TYPE IF EXISTS "CardRarity";

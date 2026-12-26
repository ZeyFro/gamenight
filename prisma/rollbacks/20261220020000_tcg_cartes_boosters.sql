-- Retour arrière MANUEL de 20261220020000_tcg_cartes_boosters (jamais exécuté automatiquement).
-- Supprime les tables du TCG et leurs types : les cartes, inventaires, boosters et fragments écrits depuis sont PERDUS.
-- Préférer laisser les tables en place (l'ancien code les ignore) et couper l'interrupteur TCG_ENABLED.
-- Table créée plus tard (20261222130000_card_grant_ledger) : sa clé étrangère vers "Card" bloquerait la suppression du catalogue.
--
-- REVENIR EN AVANT après ce script : exécuter prisma/migrations/20261220020000_tcg_cartes_boosters/migration.sql, puis, dans l'ordre,
-- les migrations « rejouer » ci-dessous, puis les lignes « puis » (seules instructions TCG de migrations qui créent aussi autre chose).
-- rejouer : 20261222120000_card_rarity_mythic_summit
-- rejouer : 20261222130000_card_grant_ledger
-- puis : ALTER TYPE "BoosterSource" ADD VALUE IF NOT EXISTS 'MISSION_CHEST';
-- puis : ALTER TYPE "BoosterSource" ADD VALUE IF NOT EXISTS 'SEASON_PASS';
DROP TABLE IF EXISTS "CardGrantLedger";
DROP TABLE IF EXISTS "FragmentBalance";
DROP TABLE IF EXISTS "BoosterOpening";
DROP TABLE IF EXISTS "BoosterLedger";
DROP TABLE IF EXISTS "BoosterBalance";
DROP TABLE IF EXISTS "CardInventory";
DROP TABLE IF EXISTS "Card";
DROP TYPE IF EXISTS "CardGrantSource";
DROP TYPE IF EXISTS "BoosterSource";
DROP TYPE IF EXISTS "CardRarity";

-- Retour arrière MANUEL de 20261223120000_season_pass (jamais exécuté automatiquement).
-- Supprime le registre des récompenses du pass : l'historique est PERDU, et rallumer le pass redonnerait les boosters et fragments déjà reçus.
-- Ce qui a été donné (boosters, fragments, XP) reste aux joueurs. Préférer éteindre SEASON_PASS_ENABLED et laisser les tables en place.
-- Les valeurs 'SEASON_PASS' de "XpReason" et "BoosterSource" restent : PostgreSQL ne retire pas proprement une valeur d'enum, elles sont inoffensives.
DROP TABLE IF EXISTS "SeasonPassClaim";
DROP TABLE IF EXISTS "SeasonPassSeason";

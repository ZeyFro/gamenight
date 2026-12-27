-- Retour arrière MANUEL de 20261224110000_faction_war (jamais exécuté automatiquement).
-- Supprime les guerres, leurs classements figés et les distinctions reçues : l'historique est PERDU. Aucun XP ni objet n'a été donné, rien d'autre ne change.
-- Préférer éteindre FACTION_WAR_ENABLED et laisser les tables en place.
DROP TABLE IF EXISTS "FactionWarReward";
DROP TABLE IF EXISTS "FactionWarDeparture";
DROP TABLE IF EXISTS "FactionWar";

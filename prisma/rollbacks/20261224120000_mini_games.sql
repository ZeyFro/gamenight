-- Retour arrière MANUEL de 20261224120000_mini_games (jamais exécuté automatiquement).
-- Supprime les réponses au quiz et les duels : l'historique est PERDU. Préférer éteindre MINI_GAMES_ENABLED et laisser les tables en place.
DROP TABLE IF EXISTS "GameDuel";
DROP TABLE IF EXISTS "GameQuizAnswer";
DROP TYPE IF EXISTS "GameDuelStatus";

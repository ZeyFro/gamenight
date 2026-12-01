-- Retour arrière MANUEL de 20261130140000_discord_activity_game_votes (jamais exécuté automatiquement).
-- Effet : supprime les votes de l'activité Discord et la table elle-même ; les votes en cours sont perdus (ils expirent
-- de toute façon après 24 heures). Aucune autre table n'est touchée.
-- Avant : revenir à un code antérieur à cette PR (sinon l'activité lit une table absente).
DROP TABLE "DiscordActivityGameVote";

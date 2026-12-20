-- Retour arrière MANUEL de 20261220030000_tcg_boost_xp (jamais exécuté automatiquement).
-- Supprime la table des boosts d'XP temporaires : l'historique des consommations et les boosts en cours sont PERDUS (les cartes déjà consommées ne sont pas rendues).
-- Préférer laisser la table en place (l'ancien code l'ignore) et couper l'interrupteur TCG_USAGES_ENABLED.
DROP TABLE IF EXISTS "CardXpBoost";

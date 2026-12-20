-- Retour arrière MANUEL de 20261220030000_missions_modele (jamais exécuté automatiquement).
-- Supprime la table des missions et ses types : les missions attribuées depuis sont PERDUES (aucune récompense n'en dépend dans cette PR).
-- Préférer laisser la table en place (l'ancien code l'ignore).
DROP TABLE IF EXISTS "MissionAssignment";
DROP TYPE IF EXISTS "MissionStatus";
DROP TYPE IF EXISTS "MissionScope";

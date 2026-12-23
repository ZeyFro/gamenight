-- Retour arrière MANUEL de 20261223130000_idea_box (jamais exécuté automatiquement).
-- Supprime les idées et leurs soutiens : le contenu est PERDU. Préférer éteindre IDEA_BOX_ENABLED et laisser les tables en place.
-- La valeur 'IDEA_STATUS' de "NotificationType" reste : PostgreSQL ne retire pas proprement une valeur d'enum. Avant de revenir à un code qui ne la
-- connaît pas, supprimer les notifications de ce type, sinon la cloche de leurs destinataires échoue à les lire.
DROP TABLE IF EXISTS "IdeaSupport";
DROP TABLE IF EXISTS "Idea";
DROP TYPE IF EXISTS "IdeaStatus";

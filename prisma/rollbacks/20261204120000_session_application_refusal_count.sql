-- Retour arrière MANUEL de 20261204120000_session_application_refusal_count (jamais exécuté automatiquement).
-- Effet : supprime le compteur de refus ; le nombre de refus déjà enregistrés est perdu.
-- Aucune autre colonne ni table n'est touchée.
-- Avant : revenir à un code antérieur à cette PR (sinon la lecture lit une colonne absente).
ALTER TABLE "SessionApplication" DROP COLUMN "refusalCount";

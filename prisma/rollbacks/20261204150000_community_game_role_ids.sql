-- Retour arrière MANUEL de 20261204150000_community_game_role_ids (jamais exécuté automatiquement).
-- Effet : supprime la liste des rôles de jeu proposés sur /profil/roles ; la page retombe alors sur le séparateur « ━━ JEUX ━━ ».
-- Aucune autre colonne ni table n'est touchée.
-- Avant : revenir à un code antérieur à cette PR (sinon la lecture lit une colonne absente).
ALTER TABLE "Community" DROP COLUMN "gameRoleIds";

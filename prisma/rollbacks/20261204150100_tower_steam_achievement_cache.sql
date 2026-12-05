-- Retour arrière MANUEL de 20261204150000_tower_steam_achievement_cache (jamais exécuté automatiquement).
-- Effet : supprime le cache des succès Steam (schéma + taux mondial par appid). Aucune donnée de défi (Definition/Attempt)
-- n'est touchée : seule la table de cache disparaît, elle sera simplement recréée au prochain appel Steam réussi.
-- Avant : revenir à un code antérieur à cette PR (sinon le code lit une table absente).
DROP TABLE "TowerSteamAchievementCache";

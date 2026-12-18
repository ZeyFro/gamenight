-- Retour arrière MANUEL de 20261217100000_ajout_config_pc_profil (jamais exécuté automatiquement).
-- Effet : supprime la table de config PC facultative du profil (processeur, carte graphique, RAM, écran/périphériques). Aucune autre donnée n'est affectée.
-- À jouer APRÈS être revenu à un code antérieur à cette migration; le code courant attend cette table.
DROP TABLE "UserPcConfig";

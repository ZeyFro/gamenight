-- Retour arrière MANUEL de 20261218120000_tower_proof_images (jamais exécuté automatiquement).
-- Effet : supprime la colonne des images de preuve déposées depuis le site. Les preuves déjà déposées gardent le marqueur « 0 » (leur annonce Discord ne s'affichera plus) ; les fichiers Blob restent à nettoyer à la main.
-- À jouer APRÈS être revenu à un code antérieur à cette migration; le code courant attend cette colonne.
ALTER TABLE "TowerChallengeAttempt" DROP COLUMN "proofImages";

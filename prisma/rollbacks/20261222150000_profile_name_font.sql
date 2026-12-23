-- Retour arrière MANUEL de 20261222150000_profile_name_font (jamais exécuté automatiquement).
-- Effet : supprime la police de pseudo choisie par chaque joueur. Les achats (CommunityMemberCosmetic) sont conservés.
-- À jouer APRÈS être revenu à un code antérieur à cette migration; le code courant attend cette colonne.
ALTER TABLE "ProfileCustomization" DROP COLUMN "nameFontId";

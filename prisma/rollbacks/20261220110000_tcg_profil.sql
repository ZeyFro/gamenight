-- Retour arrière MANUEL de 20261220110000_tcg_profil (jamais exécuté automatiquement).
-- Supprime la carte d'avatar et la vitrine de cartes du profil : les choix écrits depuis sont PERDUS.
-- Préférer laisser les colonnes en place (l'ancien code les ignore) et couper l'interrupteur TCG_USAGES_ENABLED.
ALTER TABLE "ProfileCustomization" DROP COLUMN IF EXISTS "showcaseCardIds";
ALTER TABLE "ProfileCustomization" DROP COLUMN IF EXISTS "avatarCardId";

-- T02 : raretés Mythique et Sommet du TCG. Additive : deux valeurs ajoutées à la fin de l'enum "CardRarity" (l'ordre de l'enum sert au tri de l'album).
-- Aucune carte créée, aucune ligne modifiée, aucune valeur utilisée ici : PostgreSQL interdit d'utiliser une valeur d'enum ajoutée dans la même transaction.
-- IF NOT EXISTS : la migration se rejoue sans erreur (même précédent que 20261220000000_steam_play_xp).
-- Appliquée automatiquement après fusion dans main par `migrate-production.yml` (docs/MIGRATIONS.md), jamais au build.
ALTER TYPE "CardRarity" ADD VALUE IF NOT EXISTS 'MYTHIC';
ALTER TYPE "CardRarity" ADD VALUE IF NOT EXISTS 'SUMMIT';

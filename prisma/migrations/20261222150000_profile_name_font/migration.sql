-- Police du pseudo : emplacement de personnalisation distinct de la couleur du pseudo.
-- Additive : colonne facultative, NULL pour tous (police du site), aucune ligne existante modifiée.
-- Appliquée automatiquement après fusion dans main par `migrate-production.yml` (docs/MIGRATIONS.md), jamais au build.
ALTER TABLE "ProfileCustomization" ADD COLUMN "nameFontId" VARCHAR(64);

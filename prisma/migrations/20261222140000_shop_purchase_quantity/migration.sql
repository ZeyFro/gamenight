-- V03 : plusieurs exemplaires d'un même article par semaine (3 boosters de la rotation). Additive : une colonne avec valeur par défaut, les achats déjà faits valent 1 ;
-- la clé unique (communauté, membre, semaine, article) ne change pas.
-- AlterTable
ALTER TABLE "ShopPurchase" ADD COLUMN "quantity" INTEGER NOT NULL DEFAULT 1;

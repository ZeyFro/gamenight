-- V03 (PR A) : offres de la boutique tournante. Additive (une table, aucun changement de l'existant) ; catalogue commun, sans communityId ni userId ; interrupteur SHOP_ROTATION_ENABLED éteint par défaut.
-- CreateTable
CREATE TABLE "ShopOffer" (
    "id" TEXT NOT NULL,
    "weekKey" VARCHAR(8) NOT NULL,
    "kind" VARCHAR(16) NOT NULL,
    "itemId" VARCHAR(64) NOT NULL,
    "priceXp" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopOffer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ShopOffer_weekKey_position_idx" ON "ShopOffer"("weekKey", "position");

-- CreateIndex
CREATE UNIQUE INDEX "ShopOffer_weekKey_itemId_key" ON "ShopOffer"("weekKey", "itemId");

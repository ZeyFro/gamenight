-- V03 (PR B) : achats de la boutique tournante. Additive (une table, aucun changement de l'existant) ; collectif (communityId obligatoire) ; interrupteur SHOP_ROTATION_ENABLED éteint par défaut.
-- CreateTable
CREATE TABLE "ShopPurchase" (
    "id" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "weekKey" VARCHAR(8) NOT NULL,
    "offerId" TEXT NOT NULL,
    "kind" VARCHAR(16) NOT NULL,
    "itemId" VARCHAR(64) NOT NULL,
    "priceXp" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopPurchase_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ShopPurchase_userId_idx" ON "ShopPurchase"("userId");

-- CreateIndex
CREATE INDEX "ShopPurchase_offerId_idx" ON "ShopPurchase"("offerId");

-- CreateIndex
CREATE UNIQUE INDEX "ShopPurchase_communityId_userId_weekKey_itemId_key" ON "ShopPurchase"("communityId", "userId", "weekKey", "itemId");

-- AddForeignKey
ALTER TABLE "ShopPurchase" ADD CONSTRAINT "ShopPurchase_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopPurchase" ADD CONSTRAINT "ShopPurchase_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "ShopOffer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

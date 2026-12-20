-- T06 (PR 3) : boost d'XP temporaire obtenu en consommant un doublon. Additive (une table, aucun changement de l'existant) ; interrupteur TCG_USAGES_ENABLED éteint par défaut.
-- CreateTable
CREATE TABLE "CardXpBoost" (
    "id" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "rarity" VARCHAR(16) NOT NULL,
    "percent" INTEGER NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "dayKey" VARCHAR(10) NOT NULL,
    "consumptionKey" VARCHAR(160) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CardXpBoost_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CardXpBoost_consumptionKey_key" ON "CardXpBoost"("consumptionKey");

-- CreateIndex
CREATE INDEX "CardXpBoost_communityId_userId_expiresAt_idx" ON "CardXpBoost"("communityId", "userId", "expiresAt");

-- CreateIndex
CREATE INDEX "CardXpBoost_communityId_userId_dayKey_idx" ON "CardXpBoost"("communityId", "userId", "dayKey");

-- CreateIndex
CREATE INDEX "CardXpBoost_userId_idx" ON "CardXpBoost"("userId");

-- AddForeignKey
ALTER TABLE "CardXpBoost" ADD CONSTRAINT "CardXpBoost_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

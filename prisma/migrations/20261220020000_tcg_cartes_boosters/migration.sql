-- T04 : moteur économique du TCG (cartes génériques, inventaire, boosters, fragments). Additive ; interrupteur TCG_ENABLED éteint par défaut.
-- CreateEnum
CREATE TYPE "CardRarity" AS ENUM ('COMMON', 'RARE', 'EPIC', 'LEGENDARY');

-- CreateEnum
CREATE TYPE "BoosterSource" AS ENUM ('DAILY_PLAY', 'SESSION_VALIDATED', 'XP_PURCHASE', 'ADMIN');

-- CreateTable
CREATE TABLE "Card" (
    "id" TEXT NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "rarity" "CardRarity" NOT NULL,
    "setCode" VARCHAR(80) NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Card_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CardInventory" (
    "communityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CardInventory_pkey" PRIMARY KEY ("communityId","userId","cardId")
);

-- CreateTable
CREATE TABLE "BoosterBalance" (
    "communityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BoosterBalance_pkey" PRIMARY KEY ("communityId","userId")
);

-- CreateTable
CREATE TABLE "BoosterLedger" (
    "id" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "source" "BoosterSource" NOT NULL,
    "sourceId" VARCHAR(120) NOT NULL,
    "dayKey" VARCHAR(10) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BoosterLedger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BoosterOpening" (
    "id" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "cards" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BoosterOpening_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FragmentBalance" (
    "communityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rarity" "CardRarity" NOT NULL,
    "amount" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FragmentBalance_pkey" PRIMARY KEY ("communityId","userId","rarity")
);

-- CreateIndex
CREATE UNIQUE INDEX "Card_code_key" ON "Card"("code");

-- CreateIndex
CREATE INDEX "Card_active_rarity_idx" ON "Card"("active", "rarity");

-- CreateIndex
CREATE INDEX "CardInventory_userId_idx" ON "CardInventory"("userId");

-- CreateIndex
CREATE INDEX "CardInventory_cardId_idx" ON "CardInventory"("cardId");

-- CreateIndex
CREATE INDEX "BoosterBalance_userId_idx" ON "BoosterBalance"("userId");

-- CreateIndex
CREATE INDEX "BoosterLedger_communityId_userId_source_dayKey_idx" ON "BoosterLedger"("communityId", "userId", "source", "dayKey");

-- CreateIndex
CREATE INDEX "BoosterLedger_userId_idx" ON "BoosterLedger"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "BoosterLedger_communityId_userId_source_sourceId_key" ON "BoosterLedger"("communityId", "userId", "source", "sourceId");

-- CreateIndex
CREATE INDEX "BoosterOpening_communityId_userId_createdAt_idx" ON "BoosterOpening"("communityId", "userId", "createdAt");

-- CreateIndex
CREATE INDEX "BoosterOpening_userId_idx" ON "BoosterOpening"("userId");

-- CreateIndex
CREATE INDEX "FragmentBalance_userId_idx" ON "FragmentBalance"("userId");

-- AddForeignKey
ALTER TABLE "CardInventory" ADD CONSTRAINT "CardInventory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CardInventory" ADD CONSTRAINT "CardInventory_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "Card"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoosterBalance" ADD CONSTRAINT "BoosterBalance_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoosterLedger" ADD CONSTRAINT "BoosterLedger_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoosterOpening" ADD CONSTRAINT "BoosterOpening_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FragmentBalance" ADD CONSTRAINT "FragmentBalance_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


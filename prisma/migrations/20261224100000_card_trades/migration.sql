-- T04 / T05 : offres d'échange de cartes entre amis, blocage d'un joueur, signalement privé d'un échange. Additive : aucune table ni ligne
-- existante modifiée. Rien n'est lu ni écrit tant que CARD_TRADES_ENABLED est éteint, sauf par l'export et la suppression de compte (ACCOUNT_DELETION_ENABLED).
-- Appliquée automatiquement après fusion dans main par `migrate-production.yml` (docs/MIGRATIONS.md), jamais au build.
-- CreateEnum
CREATE TYPE "CardTradeStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CardTradeReportReason" AS ENUM ('PRESSURE', 'UNFAIR', 'OTHER');

-- CreateTable
CREATE TABLE "UserBlock" (
    "blockerId" TEXT NOT NULL,
    "blockedId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserBlock_pkey" PRIMARY KEY ("blockerId","blockedId")
);

-- CreateTable
CREATE TABLE "CardTrade" (
    "id" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    "initiatorId" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "offeredCardId" TEXT NOT NULL,
    "requestedCardId" TEXT NOT NULL,
    "rarity" "CardRarity" NOT NULL,
    "status" "CardTradeStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "respondedAt" TIMESTAMP(3),

    CONSTRAINT "CardTrade_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CardTradeReport" (
    "id" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    "tradeId" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "reason" "CardTradeReportReason" NOT NULL,
    "note" VARCHAR(300),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "CardTradeReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UserBlock_blockedId_idx" ON "UserBlock"("blockedId");

-- CreateIndex
CREATE INDEX "CardTrade_communityId_initiatorId_status_idx" ON "CardTrade"("communityId", "initiatorId", "status");

-- CreateIndex
CREATE INDEX "CardTrade_communityId_partnerId_status_idx" ON "CardTrade"("communityId", "partnerId", "status");

-- CreateIndex
CREATE INDEX "CardTrade_initiatorId_idx" ON "CardTrade"("initiatorId");

-- CreateIndex
CREATE INDEX "CardTrade_partnerId_idx" ON "CardTrade"("partnerId");

-- CreateIndex
CREATE INDEX "CardTrade_offeredCardId_idx" ON "CardTrade"("offeredCardId");

-- CreateIndex
CREATE INDEX "CardTrade_requestedCardId_idx" ON "CardTrade"("requestedCardId");

-- CreateIndex
CREATE INDEX "CardTradeReport_closedAt_createdAt_idx" ON "CardTradeReport"("closedAt", "createdAt");

-- CreateIndex
CREATE INDEX "CardTradeReport_reporterId_idx" ON "CardTradeReport"("reporterId");

-- CreateIndex
CREATE UNIQUE INDEX "CardTradeReport_tradeId_reporterId_key" ON "CardTradeReport"("tradeId", "reporterId");

-- AddForeignKey
ALTER TABLE "UserBlock" ADD CONSTRAINT "UserBlock_blockerId_fkey" FOREIGN KEY ("blockerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserBlock" ADD CONSTRAINT "UserBlock_blockedId_fkey" FOREIGN KEY ("blockedId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CardTrade" ADD CONSTRAINT "CardTrade_initiatorId_fkey" FOREIGN KEY ("initiatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CardTrade" ADD CONSTRAINT "CardTrade_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CardTrade" ADD CONSTRAINT "CardTrade_offeredCardId_fkey" FOREIGN KEY ("offeredCardId") REFERENCES "Card"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CardTrade" ADD CONSTRAINT "CardTrade_requestedCardId_fkey" FOREIGN KEY ("requestedCardId") REFERENCES "Card"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CardTradeReport" ADD CONSTRAINT "CardTradeReport_tradeId_fkey" FOREIGN KEY ("tradeId") REFERENCES "CardTrade"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CardTradeReport" ADD CONSTRAINT "CardTradeReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


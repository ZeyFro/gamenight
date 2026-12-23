-- V03 / T04 : octrois de la boutique tournante (booster et carte précise). Additive : aucune ligne existante modifiée.
-- 1. Source dédiée du registre des boosters : elle ne compte pas dans le plafond d'achats quotidien (XP_PURCHASE seulement).
--    La valeur n'est PAS utilisée ici : PostgreSQL interdit d'utiliser une valeur d'enum ajoutée dans la même transaction.
-- 2. Registre des cartes données, équivalent de "BoosterLedger" : la clé unique (communauté, membre, source, sourceId) rend chaque octroi idempotent.
-- Appliquée automatiquement après fusion dans main par `migrate-production.yml` (docs/MIGRATIONS.md), jamais au build.
ALTER TYPE "BoosterSource" ADD VALUE IF NOT EXISTS 'SHOP_ROTATION';

-- CreateEnum
CREATE TYPE "CardGrantSource" AS ENUM ('SHOP_ROTATION');

-- CreateTable
CREATE TABLE "CardGrantLedger" (
    "id" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "source" "CardGrantSource" NOT NULL,
    "sourceId" VARCHAR(120) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CardGrantLedger_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CardGrantLedger_userId_idx" ON "CardGrantLedger"("userId");

-- CreateIndex
CREATE INDEX "CardGrantLedger_cardId_idx" ON "CardGrantLedger"("cardId");

-- CreateIndex
CREATE UNIQUE INDEX "CardGrantLedger_communityId_userId_source_sourceId_key" ON "CardGrantLedger"("communityId", "userId", "source", "sourceId");

-- AddForeignKey
ALTER TABLE "CardGrantLedger" ADD CONSTRAINT "CardGrantLedger_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CardGrantLedger" ADD CONSTRAINT "CardGrantLedger_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "Card"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- S01 : pass de saison gratuit (SEASON_PASS_ENABLED, éteint). Additive : deux tables neuves et deux valeurs d'enum, aucune ligne existante modifiée.
-- Les valeurs d'enum ne sont PAS utilisées ici : PostgreSQL interdit d'utiliser une valeur ajoutée dans la même transaction.
-- Appliquée automatiquement après fusion dans main par `migrate-production.yml` (docs/MIGRATIONS.md), jamais au build.
ALTER TYPE "XpReason" ADD VALUE IF NOT EXISTS 'SEASON_PASS';
ALTER TYPE "BoosterSource" ADD VALUE IF NOT EXISTS 'SEASON_PASS';

-- CreateTable
CREATE TABLE "SeasonPassClaim" (
    "id" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "seasonStartAt" TIMESTAMP(3) NOT NULL,
    "tier" INTEGER NOT NULL,
    "kind" VARCHAR(16) NOT NULL,
    "amount" INTEGER NOT NULL,
    "rarity" VARCHAR(16),
    "automatic" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SeasonPassClaim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeasonPassSeason" (
    "communityId" TEXT NOT NULL,
    "seasonStartAt" TIMESTAMP(3) NOT NULL,
    "seasonName" VARCHAR(80) NOT NULL,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settledTiers" INTEGER[] DEFAULT ARRAY[]::INTEGER[],

    CONSTRAINT "SeasonPassSeason_pkey" PRIMARY KEY ("communityId","seasonStartAt")
);

-- CreateIndex
CREATE INDEX "SeasonPassClaim_userId_idx" ON "SeasonPassClaim"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "SeasonPassClaim_communityId_userId_seasonStartAt_tier_key" ON "SeasonPassClaim"("communityId", "userId", "seasonStartAt", "tier");

-- AddForeignKey
ALTER TABLE "SeasonPassClaim" ADD CONSTRAINT "SeasonPassClaim_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

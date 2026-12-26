-- S02 : guerre des factions (FACTION_WAR_ENABLED, éteint). Additive : trois tables neuves, aucune ligne existante modifiée.
-- Appliquée automatiquement après fusion dans main par `migrate-production.yml` (docs/MIGRATIONS.md), jamais au build.
-- CreateTable
CREATE TABLE "FactionWar" (
    "communityId" TEXT NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "countsFrom" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),
    "standings" JSONB,

    CONSTRAINT "FactionWar_pkey" PRIMARY KEY ("communityId","startAt")
);

-- CreateTable
CREATE TABLE "FactionWarDeparture" (
    "id" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL,
    "leftAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FactionWarDeparture_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FactionWarReward" (
    "id" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "warStartAt" TIMESTAMP(3) NOT NULL,
    "points" INTEGER NOT NULL,
    "tier" INTEGER NOT NULL,
    "won" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FactionWarReward_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FactionWarDeparture_communityId_leftAt_idx" ON "FactionWarDeparture"("communityId", "leftAt");

-- CreateIndex
CREATE INDEX "FactionWarDeparture_userId_idx" ON "FactionWarDeparture"("userId");

-- CreateIndex
CREATE INDEX "FactionWarReward_userId_idx" ON "FactionWarReward"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "FactionWarReward_communityId_userId_warStartAt_key" ON "FactionWarReward"("communityId", "userId", "warStartAt");

-- AddForeignKey
ALTER TABLE "FactionWarDeparture" ADD CONSTRAINT "FactionWarDeparture_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FactionWarReward" ADD CONSTRAINT "FactionWarReward_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


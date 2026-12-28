-- R12/R03 : jeu affiché sur Discord (accord séparé) et parties vocales hors soirée. Migration additive.
-- CreateEnum
CREATE TYPE "DiscordGameNameStatus" AS ENUM ('PENDING', 'APPROVED', 'IGNORED');

-- AlterTable
ALTER TABLE "SteamPlayDay" ADD COLUMN     "discordSpans" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "steamSpans" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "discordPlayConsentedAt" TIMESTAMP(3),
ADD COLUMN     "discordPlayEnabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "DiscordPlayInterval" (
    "id" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "gameName" VARCHAR(128) NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiscordPlayInterval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiscordGameName" (
    "nameKey" VARCHAR(128) NOT NULL,
    "name" VARCHAR(128) NOT NULL,
    "gameId" TEXT,
    "status" "DiscordGameNameStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiscordGameName_pkey" PRIMARY KEY ("nameKey")
);

-- CreateTable
CREATE TABLE "DiscordVoiceEntry" (
    "id" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    "eveningId" TEXT NOT NULL,
    "gameName" VARCHAR(128),
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiscordVoiceEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiscordVoiceMember" (
    "communityId" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "DiscordVoiceMember_pkey" PRIMARY KEY ("entryId","userId")
);

-- CreateTable
CREATE TABLE "PartyMissionClaim" (
    "communityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dayKey" VARCHAR(10) NOT NULL,
    "gameKey" VARCHAR(64) NOT NULL,

    CONSTRAINT "PartyMissionClaim_pkey" PRIMARY KEY ("communityId","userId","dayKey","gameKey")
);

-- CreateIndex
CREATE INDEX "DiscordPlayInterval_communityId_userId_endedAt_idx" ON "DiscordPlayInterval"("communityId", "userId", "endedAt");

-- CreateIndex
CREATE INDEX "DiscordPlayInterval_userId_idx" ON "DiscordPlayInterval"("userId");

-- CreateIndex
CREATE INDEX "DiscordPlayInterval_endedAt_idx" ON "DiscordPlayInterval"("endedAt");

-- CreateIndex
CREATE UNIQUE INDEX "DiscordPlayInterval_communityId_userId_gameName_startedAt_key" ON "DiscordPlayInterval"("communityId", "userId", "gameName", "startedAt");

-- CreateIndex
CREATE INDEX "DiscordGameName_status_createdAt_idx" ON "DiscordGameName"("status", "createdAt");

-- CreateIndex
CREATE INDEX "DiscordVoiceEntry_communityId_endedAt_idx" ON "DiscordVoiceEntry"("communityId", "endedAt");

-- CreateIndex
CREATE INDEX "DiscordVoiceEntry_eveningId_idx" ON "DiscordVoiceEntry"("eveningId");

-- CreateIndex
CREATE INDEX "DiscordVoiceEntry_endedAt_idx" ON "DiscordVoiceEntry"("endedAt");

-- CreateIndex
CREATE INDEX "DiscordVoiceMember_communityId_userId_idx" ON "DiscordVoiceMember"("communityId", "userId");

-- CreateIndex
CREATE INDEX "DiscordVoiceMember_userId_idx" ON "DiscordVoiceMember"("userId");

-- CreateIndex
CREATE INDEX "PartyMissionClaim_userId_idx" ON "PartyMissionClaim"("userId");

-- CreateIndex
CREATE INDEX "PartyMissionClaim_dayKey_idx" ON "PartyMissionClaim"("dayKey");

-- AddForeignKey
ALTER TABLE "DiscordPlayInterval" ADD CONSTRAINT "DiscordPlayInterval_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscordPlayInterval" ADD CONSTRAINT "DiscordPlayInterval_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscordGameName" ADD CONSTRAINT "DiscordGameName_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscordVoiceEntry" ADD CONSTRAINT "DiscordVoiceEntry_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscordVoiceMember" ADD CONSTRAINT "DiscordVoiceMember_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "DiscordVoiceEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscordVoiceMember" ADD CONSTRAINT "DiscordVoiceMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscordVoiceMember" ADD CONSTRAINT "DiscordVoiceMember_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartyMissionClaim" ADD CONSTRAINT "PartyMissionClaim_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartyMissionClaim" ADD CONSTRAINT "PartyMissionClaim_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;

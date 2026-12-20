-- R08 : modèle des missions (attributions par membre et par période). Additive ; aucun effet tant que MISSIONS_ENABLED (PR4) n'existe pas.
-- CreateEnum
CREATE TYPE "MissionScope" AS ENUM ('DAILY', 'WEEKLY');

-- CreateEnum
CREATE TYPE "MissionStatus" AS ENUM ('ACTIVE', 'COMPLETED');

-- CreateTable
CREATE TABLE "MissionAssignment" (
    "id" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "scope" "MissionScope" NOT NULL,
    "periodKey" VARCHAR(10) NOT NULL,
    "slot" INTEGER NOT NULL,
    "missionType" VARCHAR(40) NOT NULL,
    "target" INTEGER NOT NULL,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "status" "MissionStatus" NOT NULL DEFAULT 'ACTIVE',
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MissionAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MissionAssignment_userId_idx" ON "MissionAssignment"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "MissionAssignment_communityId_userId_scope_periodKey_slot_key" ON "MissionAssignment"("communityId", "userId", "scope", "periodKey", "slot");

-- AddForeignKey
ALTER TABLE "MissionAssignment" ADD CONSTRAINT "MissionAssignment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

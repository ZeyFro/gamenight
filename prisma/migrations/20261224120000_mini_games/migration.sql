-- CreateEnum
CREATE TYPE "GameDuelStatus" AS ENUM ('PENDING', 'DONE', 'CANCELLED');

-- CreateTable
CREATE TABLE "GameQuizAnswer" (
    "communityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dayKey" VARCHAR(10) NOT NULL,
    "position" INTEGER NOT NULL,
    "questionId" VARCHAR(40) NOT NULL,
    "choice" INTEGER NOT NULL,
    "correct" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GameQuizAnswer_pkey" PRIMARY KEY ("communityId","userId","dayKey","position")
);

-- CreateTable
CREATE TABLE "GameDuel" (
    "id" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    "challengerId" TEXT NOT NULL,
    "opponentId" TEXT NOT NULL,
    "challengerHand" TEXT[],
    "opponentHand" TEXT[],
    "challengerRarities" TEXT[],
    "opponentRarities" TEXT[],
    "challengerOrder" INTEGER[],
    "opponentOrder" INTEGER[],
    "status" "GameDuelStatus" NOT NULL DEFAULT 'PENDING',
    "openKey" VARCHAR(200),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "GameDuel_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GameQuizAnswer_communityId_dayKey_idx" ON "GameQuizAnswer"("communityId", "dayKey");

-- CreateIndex
CREATE INDEX "GameQuizAnswer_userId_idx" ON "GameQuizAnswer"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "GameDuel_openKey_key" ON "GameDuel"("openKey");

-- CreateIndex
CREATE INDEX "GameDuel_communityId_challengerId_createdAt_idx" ON "GameDuel"("communityId", "challengerId", "createdAt");

-- CreateIndex
CREATE INDEX "GameDuel_communityId_opponentId_createdAt_idx" ON "GameDuel"("communityId", "opponentId", "createdAt");

-- CreateIndex
CREATE INDEX "GameDuel_challengerId_idx" ON "GameDuel"("challengerId");

-- CreateIndex
CREATE INDEX "GameDuel_opponentId_idx" ON "GameDuel"("opponentId");

-- AddForeignKey
ALTER TABLE "GameQuizAnswer" ADD CONSTRAINT "GameQuizAnswer_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameQuizAnswer" ADD CONSTRAINT "GameQuizAnswer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameDuel" ADD CONSTRAINT "GameDuel_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameDuel" ADD CONSTRAINT "GameDuel_challengerId_fkey" FOREIGN KEY ("challengerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameDuel" ADD CONSTRAINT "GameDuel_opponentId_fkey" FOREIGN KEY ("opponentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


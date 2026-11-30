-- C102 — rangs importés, sans toucher aux données de niveau déclaratif.
ALTER TABLE "User" ADD COLUMN "faceitNickname" VARCHAR(100);
ALTER TABLE "User" ADD COLUMN "hypixelUsername" VARCHAR(100);
ALTER TABLE "User" ADD COLUMN "gameRankImportCheckedAt" TIMESTAMP(3);

CREATE TABLE "UserGameRank" (
    "userId" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "provider" VARCHAR(20) NOT NULL,
    "rank" VARCHAR(100) NOT NULL,
    "division" VARCHAR(40),
    "points" INTEGER,
    "profileUrl" VARCHAR(500),
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserGameRank_pkey" PRIMARY KEY ("userId", "gameId", "provider")
);

CREATE INDEX "UserGameRank_gameId_rank_idx" ON "UserGameRank"("gameId", "rank");
CREATE INDEX "UserGameRank_userId_fetchedAt_idx" ON "UserGameRank"("userId", "fetchedAt");

ALTER TABLE "UserGameRank" ADD CONSTRAINT "UserGameRank_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserGameRank" ADD CONSTRAINT "UserGameRank_gameId_fkey"
    FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;

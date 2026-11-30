CREATE TABLE "DiscordActivityGameVote" (
    "instanceId" VARCHAR(100) NOT NULL,
    "communityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiscordActivityGameVote_pkey" PRIMARY KEY ("instanceId", "userId")
);

CREATE INDEX "DiscordActivityGameVote_communityId_instanceId_updatedAt_idx" ON "DiscordActivityGameVote"("communityId", "instanceId", "updatedAt");
CREATE INDEX "DiscordActivityGameVote_updatedAt_idx" ON "DiscordActivityGameVote"("updatedAt");

ALTER TABLE "DiscordActivityGameVote" ADD CONSTRAINT "DiscordActivityGameVote_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DiscordActivityGameVote" ADD CONSTRAINT "DiscordActivityGameVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DiscordActivityGameVote" ADD CONSTRAINT "DiscordActivityGameVote_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;

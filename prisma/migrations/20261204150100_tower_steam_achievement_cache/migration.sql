-- CreateTable
CREATE TABLE "TowerSteamAchievementCache" (
    "appId" INTEGER NOT NULL,
    "achievements" JSONB NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TowerSteamAchievementCache_pkey" PRIMARY KEY ("appId")
);

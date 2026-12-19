-- R01/E05 : XP gagnée en jouant sur Steam (désactivée par défaut, interrupteur STEAM_PLAY_XP_ENABLED). Additive.
-- La valeur d'enum n'est PAS utilisée dans cette migration (PostgreSQL l'interdit dans la transaction qui l'ajoute).
ALTER TYPE "XpReason" ADD VALUE IF NOT EXISTS 'STEAM_PLAY';

ALTER TABLE "User" ADD COLUMN "steamPlayXpEnabled" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "SteamPlayDay" (
    "communityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dayKey" VARCHAR(10) NOT NULL,
    "minutes" INTEGER NOT NULL DEFAULT 0,
    "lastSampleAt" TIMESTAMP(3),
    "lastGame" VARCHAR(200),
    "lastAppId" INTEGER,
    "streakStartedAt" TIMESTAMP(3),
    "paidHours" INTEGER NOT NULL DEFAULT 0,
    "playtimeBaselines" JSONB NOT NULL DEFAULT '{}',
    "playtimeDeltaMinutes" INTEGER,
    "playtimeCheckedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SteamPlayDay_pkey" PRIMARY KEY ("communityId","userId","dayKey")
);

CREATE INDEX "SteamPlayDay_dayKey_idx" ON "SteamPlayDay"("dayKey");

ALTER TABLE "SteamPlayDay" ADD CONSTRAINT "SteamPlayDay_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

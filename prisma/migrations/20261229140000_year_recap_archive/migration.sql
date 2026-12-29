-- A68 : archive minimale des soirées DONE (aucune reconstruction des lignes déjà supprimées).
ALTER TABLE "SessionResult" ADD COLUMN "yearRecapArchived" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "YearRecapParticipation" (
  "sessionKey" TEXT NOT NULL,
  "communityId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "sessionDate" TIMESTAMP(3) NOT NULL,
  "gameId" TEXT,
  "gameName" TEXT,
  CONSTRAINT "YearRecapParticipation_pkey" PRIMARY KEY ("sessionKey", "userId")
);
CREATE INDEX "YearRecapParticipation_communityId_sessionDate_idx" ON "YearRecapParticipation"("communityId", "sessionDate");
CREATE INDEX "YearRecapParticipation_sessionDate_idx" ON "YearRecapParticipation"("sessionDate");
CREATE INDEX "YearRecapParticipation_userId_idx" ON "YearRecapParticipation"("userId");
ALTER TABLE "YearRecapParticipation" ADD CONSTRAINT "YearRecapParticipation_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "YearRecapParticipation" ADD CONSTRAINT "YearRecapParticipation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- V05 : statut du moment (PROFILE_HIGHLIGHTS_ENABLED, éteint). Additive : une table neuve, aucune ligne existante modifiée.
-- Appliquée automatiquement après fusion dans main par `migrate-production.yml` (docs/MIGRATIONS.md), jamais au build.

-- CreateTable
CREATE TABLE "ProfileStatus" (
    "communityId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "text" VARCHAR(80) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProfileStatus_pkey" PRIMARY KEY ("communityId","userId")
);

-- CreateIndex
CREATE INDEX "ProfileStatus_userId_idx" ON "ProfileStatus"("userId");

-- AddForeignKey
ALTER TABLE "ProfileStatus" ADD CONSTRAINT "ProfileStatus_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProfileStatus" ADD CONSTRAINT "ProfileStatus_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

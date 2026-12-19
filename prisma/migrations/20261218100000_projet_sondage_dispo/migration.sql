-- Rattachement facultatif d'un sondage de disponibilités à un projet (audit 18/12, point 5, « design B »).
-- Colonne NULLABLE, aucune ligne existante modifiée ; supprimer un projet détache le sondage (SET NULL).
-- AlterTable
ALTER TABLE "SessionAvailabilityPoll" ADD COLUMN "projectId" TEXT;

-- CreateIndex
CREATE INDEX "SessionAvailabilityPoll_projectId_idx" ON "SessionAvailabilityPoll"("projectId");

-- AddForeignKey
ALTER TABLE "SessionAvailabilityPoll" ADD CONSTRAINT "SessionAvailabilityPoll_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

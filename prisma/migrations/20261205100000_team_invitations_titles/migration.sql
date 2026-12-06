-- /equipe : équipes créées par le nom seul (gameId facultatif), titres honorifiques des membres, invitations par MP.
-- Additif : aucune donnée existante n'est modifiée.

-- AlterTable
ALTER TABLE "CommunityTeam" ALTER COLUMN "gameId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "CommunityTeamMember" ADD COLUMN "title" VARCHAR(24);

-- CreateEnum
CREATE TYPE "TeamInvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'UNDELIVERED');

-- CreateTable
CREATE TABLE "CommunityTeamInvitation" (
    "id" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "inviteeId" TEXT NOT NULL,
    "invitedById" TEXT NOT NULL,
    "status" "TeamInvitationStatus" NOT NULL DEFAULT 'PENDING',
    "invitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "CommunityTeamInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CommunityTeamInvitation_teamId_inviteeId_key" ON "CommunityTeamInvitation"("teamId", "inviteeId");

-- CreateIndex
CREATE INDEX "CommunityTeamInvitation_communityId_inviteeId_status_idx" ON "CommunityTeamInvitation"("communityId", "inviteeId", "status");

-- CreateIndex
CREATE INDEX "CommunityTeamInvitation_teamId_status_idx" ON "CommunityTeamInvitation"("teamId", "status");

-- AddForeignKey
ALTER TABLE "CommunityTeamInvitation" ADD CONSTRAINT "CommunityTeamInvitation_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityTeamInvitation" ADD CONSTRAINT "CommunityTeamInvitation_teamId_communityId_fkey" FOREIGN KEY ("teamId", "communityId") REFERENCES "CommunityTeam"("id", "communityId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityTeamInvitation" ADD CONSTRAINT "CommunityTeamInvitation_inviteeId_fkey" FOREIGN KEY ("inviteeId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityTeamInvitation" ADD CONSTRAINT "CommunityTeamInvitation_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TYPE "TeamRecruitmentMode" AS ENUM ('OPEN', 'APPLICATION', 'INVITE_ONLY', 'CLOSED');

ALTER TABLE "CommunityTeam"
ADD COLUMN "recruitmentMode" "TeamRecruitmentMode" NOT NULL DEFAULT 'OPEN';

UPDATE "CommunityTeam"
SET "recruitmentMode" = 'CLOSED'
WHERE "isRecruiting" = false;

-- AlterTable
ALTER TABLE "Community" ADD COLUMN "gameRoleIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

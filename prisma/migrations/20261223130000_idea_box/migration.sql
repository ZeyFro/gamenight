-- V02 : boîte à idées (IDEA_BOX_ENABLED, éteint). Additive : deux tables et un enum neufs, une valeur d'enum ajoutée, aucune ligne existante modifiée.
-- 'IDEA_STATUS' n'est PAS utilisée ici : PostgreSQL interdit d'utiliser une valeur ajoutée dans la même transaction.
-- Appliquée automatiquement après fusion dans main par `migrate-production.yml` (docs/MIGRATIONS.md), jamais au build.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'IDEA_STATUS';

-- CreateEnum
CREATE TYPE "IdeaStatus" AS ENUM ('NEW', 'REVIEWING', 'ACCEPTED', 'DONE', 'REFUSED');

-- CreateTable
CREATE TABLE "Idea" (
    "id" TEXT NOT NULL,
    "communityId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "title" VARCHAR(80) NOT NULL,
    "body" VARCHAR(500) NOT NULL,
    "status" "IdeaStatus" NOT NULL DEFAULT 'NEW',
    "refusalReason" VARCHAR(300),
    "hiddenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Idea_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdeaSupport" (
    "communityId" TEXT NOT NULL,
    "ideaId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdeaSupport_pkey" PRIMARY KEY ("ideaId","userId")
);

-- CreateIndex
CREATE INDEX "Idea_communityId_createdAt_idx" ON "Idea"("communityId", "createdAt");

-- CreateIndex
CREATE INDEX "Idea_authorId_idx" ON "Idea"("authorId");

-- CreateIndex
CREATE UNIQUE INDEX "Idea_id_communityId_key" ON "Idea"("id", "communityId");

-- CreateIndex
CREATE INDEX "IdeaSupport_userId_idx" ON "IdeaSupport"("userId");

-- AddForeignKey
ALTER TABLE "Idea" ADD CONSTRAINT "Idea_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Idea" ADD CONSTRAINT "Idea_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdeaSupport" ADD CONSTRAINT "IdeaSupport_ideaId_communityId_fkey" FOREIGN KEY ("ideaId", "communityId") REFERENCES "Idea"("id", "communityId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdeaSupport" ADD CONSTRAINT "IdeaSupport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

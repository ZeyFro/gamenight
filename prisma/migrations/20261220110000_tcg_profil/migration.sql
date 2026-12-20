-- AlterTable : T06 PR 2, carte d'avatar et cartes de vitrine du profil (colonnes additives, sans clé étrangère vers "Card").
ALTER TABLE "ProfileCustomization" ADD COLUMN "avatarCardId" TEXT,
ADD COLUMN "showcaseCardIds" TEXT[];

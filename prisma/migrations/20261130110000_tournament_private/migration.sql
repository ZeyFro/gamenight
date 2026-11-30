-- Tournoi privé (C043) : visibilité et invités. Colonnes additives, défaut public = comportement actuel.
ALTER TABLE "Tournament" ADD COLUMN "isPrivate" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Tournament" ADD COLUMN "inviteeIds" JSONB;

-- R06 : mémoire, par compte, de l'information « ton activité Steam est partagée ». Aucune donnée modifiée : le partage ne
-- s'active qu'à l'affichage de l'information, jamais par la migration.
ALTER TABLE "User" ADD COLUMN     "steamShareInfoShownAt" TIMESTAMP(3);

-- R06 : mémoire, par compte, de la fenêtre « Partager mon activité Steam ».
ALTER TABLE "User" ADD COLUMN     "steamSharePromptShownAt" TIMESTAMP(3),
ADD COLUMN     "steamShareRefusedAt" TIMESTAMP(3);

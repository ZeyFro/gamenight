-- Retour arrière MANUEL de 20261227100000_steam_share_prompt : la fenêtre sera reproposée à ceux qui avaient refusé.
ALTER TABLE "User" DROP COLUMN IF EXISTS "steamSharePromptShownAt", DROP COLUMN IF EXISTS "steamShareRefusedAt";

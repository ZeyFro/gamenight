-- Retour arrière MANUEL de 20261228130000_steam_share_info : l'information sera remontrée. Les partages activés le restent.
ALTER TABLE "User" DROP COLUMN IF EXISTS "steamShareInfoShownAt";

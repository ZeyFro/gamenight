-- Retour arrière MANUEL de 20261220000000_steam_play_xp (jamais exécuté automatiquement).
-- Effet : supprime le compteur journalier et le réglage de profil (valeurs perdues). À jouer APRÈS être revenu à un code antérieur ;
-- éteindre d'abord STEAM_PLAY_XP_ENABLED (le code courant attend ces objets).
-- La valeur 'STEAM_PLAY' de l'enum "XpReason" n'est PAS retirée : PostgreSQL ne sait pas retirer une valeur d'enum proprement,
-- et les lignes XpEvent déjà écrites avec ce motif en dépendent. Elle est inoffensive (l'ancien code l'ignore) ; la migration
-- utilise ADD VALUE IF NOT EXISTS, donc elle se rejoue sans erreur.
DROP TABLE "SteamPlayDay";
ALTER TABLE "User" DROP COLUMN "steamPlayXpEnabled";
-- R12 (20261228100000_discord_play) a ajouté deux colonnes à "SteamPlayDay" : les recréer après avoir rejoué la migration.
-- puis : ALTER TABLE "SteamPlayDay" ADD COLUMN "steamSpans" JSONB NOT NULL DEFAULT '[]', ADD COLUMN "discordSpans" JSONB NOT NULL DEFAULT '[]';

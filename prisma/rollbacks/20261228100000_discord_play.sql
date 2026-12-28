-- Retour arrière MANUEL de 20261228100000_discord_play : efface les accords, les périodes Discord et les jours de parties.
DROP TABLE IF EXISTS "PartyMissionClaim", "DiscordVoiceMember", "DiscordVoiceEntry", "DiscordPlayInterval", "DiscordGameName";
DROP TYPE IF EXISTS "DiscordGameNameStatus";
ALTER TABLE "SteamPlayDay" DROP COLUMN IF EXISTS "steamSpans", DROP COLUMN IF EXISTS "discordSpans";
ALTER TABLE "User" DROP COLUMN IF EXISTS "discordPlayEnabled", DROP COLUMN IF EXISTS "discordPlayConsentedAt";

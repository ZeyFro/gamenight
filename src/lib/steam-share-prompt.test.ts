import { describe, expect, it } from "vitest";
import { canAskSteamShare, isSteamSharePromptEnabled, steamShareBenefits } from "./steam-share-prompt";

describe("fenêtre de partage Steam (R06) : règles", () => {
  it("éteinte par défaut, et sans clé Steam même allumée", () => {
    expect(isSteamSharePromptEnabled({})).toBe(false);
    expect(isSteamSharePromptEnabled({ STEAM_SHARE_PROMPT_ENABLED: "1", STEAM_API_KEY: "k" })).toBe(false);
    expect(isSteamSharePromptEnabled({ STEAM_SHARE_PROMPT_ENABLED: "true" })).toBe(false);
    expect(isSteamSharePromptEnabled({ STEAM_SHARE_PROMPT_ENABLED: "true", STEAM_API_KEY: "k" })).toBe(true);
  });

  it("n'annonce que ce que les interrupteurs font réellement", () => {
    expect(steamShareBenefits(true, {})).toEqual({ xp: false, tower: false, nowPlaying: false });
    const all = { STEAM_PLAY_XP_ENABLED: "true", TOWER_CHALLENGES_ENABLED: "true", TOWER_STEAM_AUTOVALIDATE_ENABLED: "true", STEAM_NOW_PLAYING_ENABLED: "true" };
    expect(steamShareBenefits(true, all)).toEqual({ xp: true, tower: true, nowPlaying: true });
    expect(steamShareBenefits(false, all).xp).toBe(false);
    expect(steamShareBenefits(true, { TOWER_STEAM_AUTOVALIDATE_ENABLED: "true" }).tower).toBe(false);
  });

  it("ne s'allume que pour les comptes liés, sans partage et sans refus", () => {
    const user = { steamId64: "76561198000000001", steamPlayXpEnabled: false, steamShareRefusedAt: null };
    expect(canAskSteamShare(user)).toBe(true);
    expect(canAskSteamShare({ ...user, steamId64: null })).toBe(false);
    expect(canAskSteamShare({ ...user, steamPlayXpEnabled: true })).toBe(false);
    expect(canAskSteamShare({ ...user, steamShareRefusedAt: new Date() })).toBe(false);
  });
});

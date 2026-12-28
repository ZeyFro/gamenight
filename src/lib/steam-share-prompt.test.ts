import { describe, expect, it } from "vitest";
import { isSteamShareDefaultEnabled, needsSteamShareNotice, steamShareBenefits } from "./steam-share-prompt";

describe("partage Steam actif par défaut (R06)", () => {
  it("exige l'interrupteur à « true » et la clé Steam", () => {
    expect(isSteamShareDefaultEnabled({})).toBe(false);
    expect(isSteamShareDefaultEnabled({ STEAM_SHARE_PROMPT_ENABLED: "true" })).toBe(false);
    expect(isSteamShareDefaultEnabled({ STEAM_SHARE_PROMPT_ENABLED: "1", STEAM_API_KEY: "k" })).toBe(false);
    expect(isSteamShareDefaultEnabled({ STEAM_SHARE_PROMPT_ENABLED: "true", STEAM_API_KEY: "k" })).toBe(true);
  });

  it("information : compte lié, jamais refusé, jamais montrée", () => {
    const user = { steamId64: "1", steamShareRefusedAt: null, steamShareInfoShownAt: null };
    expect(needsSteamShareNotice(user)).toBe(true);
    expect(needsSteamShareNotice({ ...user, steamId64: null })).toBe(false);
    expect(needsSteamShareNotice({ ...user, steamShareRefusedAt: new Date() })).toBe(false);
    expect(needsSteamShareNotice({ ...user, steamShareInfoShownAt: new Date() })).toBe(false);
  });

  it("n'annonce que ce qui est allumé, et l'XP seulement à un membre actif", () => {
    expect(steamShareBenefits(true, {})).toEqual({ xp: false, tower: false, nowPlaying: false });
    const env = { STEAM_PLAY_XP_ENABLED: "true", TOWER_CHALLENGES_ENABLED: "true", TOWER_STEAM_AUTOVALIDATE_ENABLED: "true", STEAM_NOW_PLAYING_ENABLED: "true" };
    expect(steamShareBenefits(true, env)).toEqual({ xp: true, tower: true, nowPlaying: true });
    expect(steamShareBenefits(false, env).xp).toBe(false);
  });
});

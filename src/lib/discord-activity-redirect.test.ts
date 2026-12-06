import { describe, expect, it } from "vitest";
import { discordActivityRedirectTarget } from "./discord-activity-redirect";

describe("discordActivityRedirectTarget", () => {
  it("redirige vers /discord/activity en gardant tous les paramètres, ordre et encodage", () => {
    const search = "?platform=desktop&instance_id=i%2Fd&x=a%20b&frame_id=f1&x=2";
    expect(discordActivityRedirectTarget("/", search)).toBe(`/discord/activity${search}`);
  });

  it("ne redirige pas avec un seul des deux identifiants", () => {
    expect(discordActivityRedirectTarget("/", "?frame_id=f1")).toBeNull();
    expect(discordActivityRedirectTarget("/", "?instance_id=i1&platform=mobile")).toBeNull();
  });

  it("ne redirige pas avec des valeurs vides ou sans paramètre", () => {
    expect(discordActivityRedirectTarget("/", "?frame_id=&instance_id=i1")).toBeNull();
    expect(discordActivityRedirectTarget("/", "?frame_id=f1&instance_id=")).toBeNull();
    expect(discordActivityRedirectTarget("/", "")).toBeNull();
    expect(discordActivityRedirectTarget("/", "?platform=desktop")).toBeNull();
  });

  it("ne concerne que le chemin / exact", () => {
    const search = "?frame_id=f1&instance_id=i1";
    expect(discordActivityRedirectTarget("/sessions", search)).toBeNull();
    expect(discordActivityRedirectTarget("/discord/activity", search)).toBeNull();
    expect(discordActivityRedirectTarget("//", search)).toBeNull();
  });

  it("la cible est un chemin relatif, jamais un hôte", () => {
    const target = discordActivityRedirectTarget("/", "?frame_id=f&instance_id=i&host=evil.com");
    expect(target?.startsWith("/discord/activity?")).toBe(true);
  });
});

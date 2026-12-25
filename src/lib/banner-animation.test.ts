import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bannerUrlForDiscord, bannerUrlForDisplay, DISCORD_BANNER_LINK_TTL_MS, stillBannerUrl, verifyDiscordBannerLink } from "./banner-animation";
import { xpForLevel } from "./xp";

const GIF = "https://static.klipy.com/anime.gif";
const level = (value: number) => xpForLevel(value);
const show = (bannerUrl: string | null, xpLifetime = level(4), userId = "moi") => bannerUrlForDisplay({ userId, bannerUrl, xpLifetime });

beforeEach(() => {
  vi.stubEnv("BANNER_ANIMATION_LEVEL_ENABLED", "true");
  vi.stubEnv("AUTH_SECRET", "x".repeat(32));
  vi.stubEnv("AUTH_URL", "https://app.example");
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", ["vercel", "blob", "rw", "NotreStore", "factice"].join("_"));
});
afterEach(() => vi.unstubAllEnvs());

describe("adresse affichée sur le site", () => {
  it("niveau 4 : image fixe, sans l'adresse d'origine", () => {
    const shown = show(GIF, level(5) - 1);
    expect(shown).toMatch(/^\/api\/profile-banner\/moi\?v=[\w-]{22}$/);
    expect(shown).not.toContain("klipy");
  });

  it("niveau 5 : adresse d'origine, animée", () => {
    expect(show(GIF, level(5))).toBe(GIF);
    expect(show(GIF, level(30))).toBe(GIF);
  });

  it.each([undefined, "", "TRUE", "1"])("interrupteur éteint (%j) : adresse d'origine à tout niveau, même ancien hôte", (value) => {
    vi.stubEnv("BANNER_ANIMATION_LEVEL_ENABLED", value);
    expect(show(GIF, 0)).toBe(GIF);
    expect(show("http://ancien.example/a.gif", 0)).toBe("http://ancien.example/a.gif");
    expect(show(null, 0)).toBeNull();
  });

  it("la version change avec la bannière et avec le profil, et reste stable sinon", () => {
    expect(show(GIF)).toBe(show(GIF));
    expect(show(`${GIF}?2`)).not.toBe(show(GIF));
    expect(show(GIF, 0, "autre")?.split("v=")[1]).not.toBe(show(GIF)?.split("v=")[1]);
  });

  it("dégradé (aucune adresse) si la route refuserait la bannière, ou sans secret", () => {
    for (const url of ["http://i.imgur.com/a.gif", "https://ancien.example/a.gif", "https://klipy.com/gifs/a", "pas une adresse"]) expect(show(url)).toBeNull();
    vi.stubEnv("AUTH_SECRET", "");
    expect(show(GIF)).toBeNull();
  });

  it("seul un .jpg de NOTRE stockage, dans le dossier du membre, évite la route", () => {
    const own = "https://notrestore.public.blob.vercel-storage.com/banners/moi/1700000000-abc.jpg";
    expect(show(own)).toBe(own);
    for (const url of [
      own.replace(".jpg", ".gif"), own.replace(".jpg", ".png"), own.replace("notrestore", "autrestore"), own.replace("/moi/", "/autre/"),
      "https://i.imgur.com/a.jpg", `${own.replace(".jpg", ".gif")}?x=.jpg`,
    ]) expect(show(url), url).toMatch(/^\/api\/profile-banner\//);
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    expect(show(own)).toMatch(/^\/api\/profile-banner\//);
  });
});

describe("lien signé pour Discord", () => {
  const now = Date.UTC(2026, 11, 22, 12);
  const link = (xpLifetime = level(4)) => bannerUrlForDiscord({ userId: "moi", communityId: "serveur", bannerUrl: GIF, xpLifetime }, now);
  const query = () => new URL(link()!).searchParams;

  it("même règle que le site : lien signé sous le niveau 5, adresse d'origine ensuite", () => {
    expect(link()).toMatch(/^https:\/\/app\.example\/api\/profile-banner\/moi\?v=/);
    expect(link()).not.toContain("klipy");
    expect(link(level(5))).toBe(GIF);
  });

  it("valable 10 minutes, pour ce profil, ce serveur, cette version et cette échéance", () => {
    expect(verifyDiscordBannerLink("moi", query(), now)).toEqual({ communityId: "serveur", version: query().get("v") });
    expect(verifyDiscordBannerLink("moi", query(), now + DISCORD_BANNER_LINK_TTL_MS)).toBeNull();
    expect(verifyDiscordBannerLink("autre", query(), now)).toBeNull();
    for (const [name, value] of [["v", "x"], ["c", "ailleurs"], ["e", String(Number(query().get("e")) + 3600)], ["e", "NaN"], ["s", ""], ["s", "A".repeat(43)]]) {
      const changed = query();
      changed.set(name, value);
      expect(verifyDiscordBannerLink("moi", changed, now), `${name}=${value}`).toBeNull();
    }
    const signed = query();
    vi.stubEnv("AUTH_SECRET", "y".repeat(32));
    expect(verifyDiscordBannerLink("moi", signed, now)).toBeNull();
    vi.stubEnv("AUTH_SECRET", "");
    expect(verifyDiscordBannerLink("moi", signed, now)).toBeNull();
  });

  it.each(["", "http://localhost:3000"])("sans origine HTTPS (%j) : pas d'image plutôt qu'un embed refusé", (origin) => {
    vi.stubEnv("AUTH_URL", origin);
    expect(link()).toBeNull();
  });
});

it("image fixe pour « réduire les animations » : à tout niveau, interrupteur allumé ou non, jamais l'original animé", () => {
  vi.stubEnv("AUTH_SECRET", "x".repeat(32));
  for (const on of ["", "true"]) {
    vi.stubEnv("BANNER_ANIMATION_LEVEL_ENABLED", on);
    expect(stillBannerUrl({ userId: "moi", bannerUrl: GIF })).toMatch(/^\/api\/profile-banner\/moi\?v=[\w-]{22}$/);
    for (const bannerUrl of [null, "https://ancien.example/a.gif", "pas une adresse"]) expect(stillBannerUrl({ userId: "moi", bannerUrl })).toBeNull();
  }
});

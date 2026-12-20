import { describe, expect, it } from "vitest";
import { STEAM_ACTIVITY_SHARED_WHERE, sharesSteamActivity } from "@/lib/steam-privacy";

describe("réglage de confidentialité Steam unique", () => {
  it("ne partage que si Steam est lié ET le réglage activé", () => {
    expect(sharesSteamActivity({ steamId64: "7656", steamPlayXpEnabled: true })).toBe(true);
    expect(sharesSteamActivity({ steamId64: "7656", steamPlayXpEnabled: false })).toBe(false);
    expect(sharesSteamActivity({ steamId64: null, steamPlayXpEnabled: true })).toBe(false);
    expect(sharesSteamActivity({ steamId64: "", steamPlayXpEnabled: true })).toBe(false);
  });

  it("le filtre Prisma exige le même couple", () => {
    expect(STEAM_ACTIVITY_SHARED_WHERE).toEqual({ steamId64: { not: null }, steamPlayXpEnabled: true });
  });
});

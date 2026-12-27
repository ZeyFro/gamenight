import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { FRIEND_TIERS } from "./friend-card-rules";
import { getProfileCosmetic } from "./profile-cosmetics";
import { isClosedReward } from "./reward-gates";
import { isTowerCosmeticsEnabled } from "./tower-cosmetics-flag";

const closed = (id: string, day = "2027-01-10T12:00:00Z") => isClosedReward(getProfileCosmetic(id)!, new Date(day));
beforeEach(() => { vi.stubEnv("TOWER_COSMETICS_ENABLED", ""); vi.stubEnv("SEASON_PASS_ENABLED", ""); vi.stubEnv("FRIEND_CARD_ENABLED", ""); });
afterEach(() => vi.unstubAllEnvs());

describe("récompenses fermées", () => {
  it.each([undefined, "", "1", "TRUE"])("TOWER_COSMETICS_ENABLED=%j : éteint", (value) => expect(isTowerCosmeticsEnabled({ TOWER_COSMETICS_ENABLED: value })).toBe(false));

  it("Tour : fermée tant que l'interrupteur est éteint ; les pièces existantes ne changent pas", () => {
    expect([closed("name-engraved"), closed("aura-lucioles"), closed("card-tower")]).toEqual([true, false, false]);
    vi.stubEnv("TOWER_COSMETICS_ENABLED", "true");
    expect([closed("name-engraved"), closed("aura-comete")]).toEqual([false, true]);
  });

  it("pass : ouvert pendant la saison 1 seulement", () => {
    vi.stubEnv("SEASON_PASS_ENABLED", "true");
    expect([closed("aura-comete"), closed("aura-comete", "2027-03-31T21:00:00Z"), closed("aura-comete", "2027-04-01T12:00:00Z"), closed("aura-comete", "2027-12-10T12:00:00Z")]).toEqual([false, false, true, true]);
    expect(closed("name-engraved")).toBe(true);
  });

  it("carte d'amitié : les titres en duo sont fermés tant que la carte est éteinte (ni proposés, ni annoncés)", () => {
    const duo = FRIEND_TIERS.flatMap((tier) => tier.titleId ?? []);
    expect(duo.length).toBeGreaterThan(0);
    expect(duo.map((id) => closed(id))).toEqual(duo.map(() => true));
    vi.stubEnv("FRIEND_CARD_ENABLED", "true");
    vi.stubEnv("POTES_FRIENDS_ENABLED", "true"); // la carte dépend des amis
    expect(duo.map((id) => closed(id))).toEqual(duo.map(() => false));
  });
});

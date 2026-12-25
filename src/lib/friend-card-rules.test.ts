import { describe, expect, it } from "vitest";
import { FRIEND_TIERS, friendTierIndex, isClosedDuoReward, isFriendCardEnabled, sharedEveningDays, type PlayedResult } from "./friend-card-rules";
import { earnedKeysFor, getProfileCosmetic, profileRotationItems } from "./profile-cosmetics";

const on = { FRIEND_CARD_ENABLED: "true", POTES_FRIENDS_ENABLED: "true" } as unknown as NodeJS.ProcessEnv;
const result = (sessionId: string | null, iso: string | null, gameId = "g"): PlayedResult => ({ sessionId, gameId, at: iso ? new Date(iso) : null });
const titleIds = FRIEND_TIERS.flatMap((tier) => tier.titleId ?? []);

describe("carte d'amitié (R09)", () => {
  it("éteinte par défaut ; exige les deux interrupteurs à la valeur exacte true", () => {
    expect(isFriendCardEnabled({} as NodeJS.ProcessEnv)).toBe(false);
    for (const value of ["TRUE", "1", "true "]) expect(isFriendCardEnabled({ ...on, FRIEND_CARD_ENABLED: value })).toBe(false);
    expect(isFriendCardEnabled({ ...on, POTES_FRIENDS_ENABLED: "false" })).toBe(false);
    expect(isFriendCardEnabled(on)).toBe(true);
  });

  it("paliers aux seuils 3, 10 et 25", () => {
    expect([0, 2, 3, 9, 10, 24, 25, 400].map(friendTierIndex)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });

  it("ne compte que les soirées communes, une fois par jour, soirées effacées comprises", () => {
    const mine = [
      result("s1", "2026-03-01T20:00:00Z"),
      result("s2", "2026-03-01T23:30:00Z"), // même jour : ne compte pas double
      result("s3", "2026-03-02T00:10:00Z"),
      result("seul", "2026-03-05T20:00:00Z"),
      result(null, "2026-01-10T20:00:00Z", "valheim"), // effacée, commune
      result(null, "2026-01-11T20:00:00Z", "valheim"), // effacée, autre jeu chez l'ami
      result(null, null),
    ];
    const theirs = [
      result("s1", "2026-03-01T20:00:00Z"), result("s2", "2026-03-01T23:30:00Z"), result("s3", "2026-03-02T00:10:00Z"),
      result(null, "2026-01-10T20:00:00Z", "valheim"), result(null, "2026-01-11T20:00:00Z", "rust"), result(null, null),
    ];
    expect(sharedEveningDays(mine, theirs)).toEqual(["2026-01-10", "2026-03-01", "2026-03-02"]);
  });

  it("titres en duo : gagnés seulement, jamais en vente ni donnés par la synchronisation générale", () => {
    const generous = { floors: 999, grade: "High Ranker" as const, seasonsCompleted: 99, tournamentWins: 99, challengesValidated: 99, completedAlbums: 99 };
    for (const id of titleIds) {
      const item = getProfileCosmetic(id)!;
      expect(item).toMatchObject({ kind: "PROFILE_TITLE", acquisition: { mode: "EARNED", rule: { type: "duoEvenings" } } });
      expect(earnedKeysFor(generous)).not.toContain(id);
      expect(profileRotationItems().map((entry) => entry.id)).not.toContain(id);
      expect(isClosedDuoReward(item, {} as NodeJS.ProcessEnv)).toBe(true);
      expect(isClosedDuoReward(item, on)).toBe(false);
    }
    expect(isClosedDuoReward(getProfileCosmetic("ptitle-climber")!, {} as NodeJS.ProcessEnv)).toBe(false);
  });
});

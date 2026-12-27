import { describe, expect, it } from "vitest";
import { FRIEND_TIERS, friendTierIndex, isClosedDuoReward, isFriendCardEnabled, sharedEveningDays, type PlayedResult } from "./friend-card-rules";
import { earnedKeysFor, getProfileCosmetic, profileRotationItems } from "./profile-cosmetics";

const on = { FRIEND_CARD_ENABLED: "true", POTES_FRIENDS_ENABLED: "true" } as unknown as NodeJS.ProcessEnv;
const DAY = 24 * 60 * 60 * 1000;
/** Saisi le lendemain de la soirée, sauf date de saisie imposée. */
const result = (sessionId: string | null, iso: string | null, gameId = "g", entered?: string): PlayedResult => {
  const at = iso ? new Date(iso) : null;
  return { sessionId, gameId, at, enteredAt: entered ? new Date(entered) : new Date((at?.getTime() ?? 0) + DAY) };
};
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

  it("#1075 : les soirées saisies le soir même comptent toutes, même à cheval sur minuit", () => {
    // Vendredi 21 h saisie samedi 0 h 30, samedi 21 h saisie samedi 23 h 50, vendredi suivant saisi le soir même (heure d'hiver, Paris).
    const rows = [
      result("v1", "2026-01-09T21:00:00Z", "g", "2026-01-09T23:30:00Z"),
      result("s1", "2026-01-10T21:00:00Z", "g", "2026-01-10T22:50:00Z"),
      result("v2", "2026-01-16T21:00:00Z", "g", "2026-01-16T22:00:00Z"),
    ];
    expect(sharedEveningDays(rows, rows)).toEqual(["2026-01-09", "2026-01-10", "2026-01-16"]);
    // Jouée en avance : prévue 23 h, saisie 22 h (heure de Paris).
    const early = [result("e", "2026-01-09T23:00:00Z", "g", "2026-01-09T21:00:00Z")];
    expect(sharedEveningDays(early, early)).toEqual(["2026-01-09"]);
  });

  it("#1076 : deux soirées séparées puis effacées (même jeu, même heure) ne font pas une soirée commune", () => {
    const days = ["2026-01-09", "2026-01-10", "2026-01-11"];
    const mine = days.map((day) => result(null, `${day}T21:00:00Z`, "g", `${day}T22:00:00Z`));
    const theirs = days.map((day) => result(null, `${day}T21:00:00Z`, "g", `${day}T22:30:00Z`));
    expect(sharedEveningDays(mine, theirs)).toEqual([]);
    // Même soirée : les deux lignes naissent du même enregistrement, à quelques secondes près.
    const together = days.map((day) => result(null, `${day}T21:00:00Z`, "g", `${day}T22:00:30Z`));
    expect(sharedEveningDays(mine, together)).toEqual(days);
  });

  it("date future à la saisie = 0, jugée à l'heure de Paris", () => {
    const rows = (at: string, entered: string) => [result("s", at, "g", entered)];
    const count = (at: string, entered: string) => sharedEveningDays(rows(at, entered), rows(at, entered)).length;
    expect(count("2026-06-20T20:00:00Z", "2026-06-01T12:00:00Z")).toBe(0);
    // 20 h à Paris en juin : la saisie ouvre 2 h avant, soit 18 h à Paris (16 h UTC).
    expect(count("2026-06-20T20:00:00Z", "2026-06-20T15:59:00Z")).toBe(0);
    expect(count("2026-06-20T20:00:00Z", "2026-06-20T16:00:00Z")).toBe(1);
  });

  it("saisies en retard groupées : un seul jour compté par jour de saisie, le même pour les deux", () => {
    const batch = Array.from({ length: 36 }, (_, i) => result(`b${i}`, new Date(Date.UTC(2026, 0, i + 1, 20)).toISOString(), "g", "2026-03-01T10:00:00Z"));
    expect(sharedEveningDays(batch, batch)).toEqual(["2026-02-05"]);
    // Résultats du même enregistrement à cheval sur minuit (Paris) : la saisie la plus tardive fait foi, dans les deux sens.
    const a = [result("x", "2026-01-01T20:00:00Z", "g", "2026-03-01T22:59:59Z"), result("y", "2026-01-02T20:00:00Z", "g", "2026-03-01T23:00:00Z")];
    const b = [result("x", "2026-01-01T20:00:00Z", "g", "2026-03-01T23:00:00Z"), result("y", "2026-01-02T20:00:00Z", "g", "2026-03-01T23:00:00Z")];
    expect(sharedEveningDays(a, b)).toEqual(sharedEveningDays(b, a));
    expect(sharedEveningDays(a, b)).toEqual(["2026-01-02"]);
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

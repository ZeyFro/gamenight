import { describe, expect, it } from "vitest";
import { dailyChestSourceId, dailyChestView, weeklyChestSourceId, weeklyChestView, weeklyTierRules } from "./chest-rules";
import { missionDayKey, missionWeekKey } from "./rules";

const done = { status: "COMPLETED" as const };
const todo = { status: "ACTIVE" as const };

describe("coffre quotidien : règles pures", () => {
  it("verrouillé sans mission ou avec une mission non terminée", () => {
    expect(dailyChestView({ missions: [], claimed: false, tcgUsable: true })).toEqual({ state: "LOCKED", missionsDone: false });
    expect(dailyChestView({ missions: [done, done, todo], claimed: false, tcgUsable: true })).toEqual({ state: "LOCKED", missionsDone: false });
  });
  it("ouvrable quand toutes les missions existantes sont terminées (3, mais aussi 1 ou 2)", () => {
    for (const n of [1, 2, 3]) {
      expect(dailyChestView({ missions: Array(n).fill(done), claimed: false, tcgUsable: true }).state).toBe("CLAIMABLE");
    }
  });
  it("verrouillé si le TCG n'est pas utilisable, même missions faites", () => {
    expect(dailyChestView({ missions: [done], claimed: false, tcgUsable: false })).toEqual({ state: "LOCKED", missionsDone: true });
  });
  it("ouvert dès qu'une ligne du registre existe, quoi qu'il arrive ensuite", () => {
    expect(dailyChestView({ missions: [done], claimed: true, tcgUsable: true }).state).toBe("CLAIMED");
    expect(dailyChestView({ missions: [], claimed: true, tcgUsable: false }).state).toBe("CLAIMED");
  });
  it("clé de registre = jour civil Paris, frontière minuit Paris", () => {
    expect(dailyChestSourceId("2026-12-21")).toBe("daily:2026-12-21");
    expect(dailyChestSourceId(missionDayKey(new Date("2026-12-21T22:59:59Z")))).toBe("daily:2026-12-21");
    expect(dailyChestSourceId(missionDayKey(new Date("2026-12-21T23:00:00Z")))).toBe("daily:2026-12-22");
  });
});

describe("coffre hebdomadaire par paliers : règles pures", () => {
  it("paliers selon le nombre de missions : 0 = aucun, 1 = un seul palier, 2 = 1 puis 2, 3 = 2 puis 3", () => {
    expect(weeklyTierRules(0)).toEqual([]);
    expect(weeklyTierRules(1)).toEqual([{ tier: 1, required: 1 }]);
    expect(weeklyTierRules(2)).toEqual([{ tier: 1, required: 1 }, { tier: 2, required: 2 }]);
    expect(weeklyTierRules(3)).toEqual([{ tier: 1, required: 2 }, { tier: 2, required: 3 }]);
  });
  it("valeurs hors plage : traitées comme zéro", () => {
    expect(weeklyTierRules(-1)).toEqual([]);
    expect(weeklyTierRules(Number.NaN)).toEqual([]);
  });
  it("sans mission : aucune vue de palier", () => {
    expect(weeklyChestView({ missions: [], claimedTiers: [], tcgUsable: true })).toEqual({ total: 0, completed: 0, tiers: [] });
  });
  it("3 missions : verrouillé, palier 1 ouvrable à 2/3, palier 2 à 3/3", () => {
    const view = (missions: { status: "ACTIVE" | "COMPLETED" }[], claimedTiers: (1 | 2)[] = []) => weeklyChestView({ missions, claimedTiers, tcgUsable: true });
    expect(view([done, todo, todo]).tiers).toEqual([
      { tier: 1, required: 2, progress: 1, state: "LOCKED" }, { tier: 2, required: 3, progress: 1, state: "LOCKED" },
    ]);
    expect(view([done, done, todo]).tiers.map(t => t.state)).toEqual(["CLAIMABLE", "LOCKED"]);
    expect(view([done, done, done]).tiers.map(t => t.state)).toEqual(["CLAIMABLE", "CLAIMABLE"]);
    expect(view([done, done, done], [1]).tiers.map(t => t.state)).toEqual(["CLAIMED", "CLAIMABLE"]);
    expect(view([done, done, todo], [1]).tiers.map(t => t.state)).toEqual(["CLAIMED", "LOCKED"]);
  });
  it("une mission : un seul palier (1 sur 1)", () => {
    expect(weeklyChestView({ missions: [done], claimedTiers: [], tcgUsable: true }).tiers).toEqual([{ tier: 1, required: 1, progress: 1, state: "CLAIMABLE" }]);
  });
  it("TCG inutilisable : verrouillé tant que rien n'est ouvert ; un palier ouvert reste ouvert", () => {
    expect(weeklyChestView({ missions: [done, done, done], claimedTiers: [], tcgUsable: false }).tiers.map(t => t.state)).toEqual(["LOCKED", "LOCKED"]);
    expect(weeklyChestView({ missions: [done, done, done], claimedTiers: [1], tcgUsable: false }).tiers.map(t => t.state)).toEqual(["CLAIMED", "LOCKED"]);
  });
  it("clés de registre par semaine ISO Paris, W53 et changement d'heure compris", () => {
    expect(weeklyChestSourceId("2026-W52", 1)).toBe("weekly:2026-W52:p1");
    expect(weeklyChestSourceId(missionWeekKey(new Date("2026-12-28T10:00:00Z")), 2)).toBe("weekly:2026-W53:p2");
    expect(weeklyChestSourceId(missionWeekKey(new Date("2027-01-03T22:59:00Z")), 1)).toBe("weekly:2026-W53:p1"); // dimanche 23:59 Paris
    expect(weeklyChestSourceId(missionWeekKey(new Date("2027-01-03T23:00:00Z")), 1)).toBe("weekly:2027-W01:p1"); // lundi 00:00 Paris
    expect(weeklyChestSourceId(missionWeekKey(new Date("2027-01-04T10:00:00Z")), 1)).toBe("weekly:2027-W01:p1");
    expect(weeklyChestSourceId("2026-W53", 2).length).toBeLessThanOrEqual(120);
  });
  it("changement d'heure d'été : la semaine reste continue (lundi 29/03/2027 = W13)", () => {
    expect(missionWeekKey(new Date("2027-03-28T00:30:00Z"))).toBe("2027-W12"); // dimanche, jour de 23 h
    expect(missionWeekKey(new Date("2027-03-28T21:59:59Z"))).toBe("2027-W12"); // dimanche 23:59:59 Paris (UTC+2)
    expect(missionWeekKey(new Date("2027-03-28T22:00:00Z"))).toBe("2027-W13"); // lundi 00:00 Paris
  });
});

import { describe, expect, it } from "vitest";
import { dailyChestSourceId, dailyChestView } from "./chest-rules";
import { missionDayKey } from "./rules";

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

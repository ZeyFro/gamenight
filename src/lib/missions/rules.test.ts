import { describe, expect, it } from "vitest";
import { allMissionsCompleted, applyMissionProgress, missionDayKey, missionPercent, missionPeriodKey, missionWeekKey, weekKeyOfDayKey } from "./rules";

describe("clés de période", () => {
  it("jour civil Paris : minuit Paris, pas minuit UTC", () => {
    expect(missionDayKey(new Date("2026-12-20T22:59:59Z"))).toBe("2026-12-20");
    expect(missionDayKey(new Date("2026-12-20T23:00:00Z"))).toBe("2026-12-21");
  });

  it("changements d'heure : le jour de 23 h et celui de 25 h gardent une clé par jour civil", () => {
    // Printemps 2026 : 29/03 (23 h). Passage à l'heure d'été à 01:00 UTC.
    expect(missionDayKey(new Date("2026-03-28T22:59:59Z"))).toBe("2026-03-28");
    expect(missionDayKey(new Date("2026-03-28T23:00:00Z"))).toBe("2026-03-29");
    expect(missionDayKey(new Date("2026-03-29T21:59:59Z"))).toBe("2026-03-29");
    expect(missionDayKey(new Date("2026-03-29T22:00:00Z"))).toBe("2026-03-30");
    // Automne 2026 : 25/10 (25 h).
    expect(missionDayKey(new Date("2026-10-24T21:59:59Z"))).toBe("2026-10-24");
    expect(missionDayKey(new Date("2026-10-24T22:00:00Z"))).toBe("2026-10-25");
    expect(missionDayKey(new Date("2026-10-25T22:59:59Z"))).toBe("2026-10-25");
    expect(missionDayKey(new Date("2026-10-25T23:00:00Z"))).toBe("2026-10-26");
  });

  it("semaine ISO : lundi → dimanche, bascule à minuit Paris", () => {
    expect(weekKeyOfDayKey("2026-12-20")).toBe("2026-W51"); // dimanche
    expect(weekKeyOfDayKey("2026-12-21")).toBe("2026-W52"); // lundi
    expect(missionWeekKey(new Date("2026-12-20T22:59:59Z"))).toBe("2026-W51");
    expect(missionWeekKey(new Date("2026-12-20T23:00:00Z"))).toBe("2026-W52");
  });

  it("frontière d'année : semaines 52, 53 et 01", () => {
    expect(weekKeyOfDayKey("2026-12-31")).toBe("2026-W53");
    expect(weekKeyOfDayKey("2027-01-01")).toBe("2026-W53");
    expect(weekKeyOfDayKey("2027-01-03")).toBe("2026-W53");
    expect(weekKeyOfDayKey("2027-01-04")).toBe("2027-W01");
    expect(weekKeyOfDayKey("2025-12-28")).toBe("2025-W52");
    expect(weekKeyOfDayKey("2025-12-29")).toBe("2026-W01");
    expect(weekKeyOfDayKey("2024-12-30")).toBe("2025-W01");
    expect(weekKeyOfDayKey("2021-01-03")).toBe("2020-W53");
  });

  it("une semaine entière partage la même clé, la suivante en change", () => {
    const keys = ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"].map(weekKeyOfDayKey);
    expect(new Set(keys).size).toBe(1);
    expect(weekKeyOfDayKey("2026-12-28")).not.toBe(keys[0]);
  });

  it("rejette une clé de jour invalide", () => {
    expect(() => weekKeyOfDayKey("20/12/2026")).toThrow();
  });

  it("missionPeriodKey choisit la clé selon la portée", () => {
    const d = new Date("2026-12-20T12:00:00Z");
    expect(missionPeriodKey("DAILY", d)).toBe("2026-12-20");
    expect(missionPeriodKey("WEEKLY", d)).toBe("2026-W51");
  });
});

describe("progression", () => {
  const active = (progress: number, target = 3) => ({ target, progress, status: "ACTIVE" as const });

  it("avance sans dépasser la cible", () => {
    expect(applyMissionProgress(active(0), 1)).toEqual({ progress: 1, status: "ACTIVE", completedNow: false });
    expect(applyMissionProgress(active(2), 5)).toEqual({ progress: 3, status: "COMPLETED", completedNow: true });
  });

  it("termine exactement à la cible", () => {
    expect(applyMissionProgress(active(2), 1)).toEqual({ progress: 3, status: "COMPLETED", completedNow: true });
  });

  it("ignore un incrément négatif, nul ou non fini : jamais de régression", () => {
    for (const delta of [-4, 0, Number.NaN, Number.NEGATIVE_INFINITY]) {
      expect(applyMissionProgress(active(2), delta)).toEqual({ progress: 2, status: "ACTIVE", completedNow: false });
    }
    expect(applyMissionProgress(active(1), Number.POSITIVE_INFINITY)).toEqual({ progress: 1, status: "ACTIVE", completedNow: false });
  });

  it("arrondit à l'entier inférieur", () => {
    expect(applyMissionProgress(active(0, 5), 1.9).progress).toBe(1);
  });

  it("une mission terminée ne bouge plus et n'annonce plus rien (idempotent)", () => {
    const done = { target: 3, progress: 3, status: "COMPLETED" as const };
    expect(applyMissionProgress(done, 10)).toEqual({ progress: 3, status: "COMPLETED", completedNow: false });
    const first = applyMissionProgress(active(2), 1);
    const replay = applyMissionProgress({ target: 3, progress: first.progress, status: first.status }, 1);
    expect(first.completedNow).toBe(true);
    expect(replay.completedNow).toBe(false);
    expect(replay.status).toBe("COMPLETED");
  });

  it("une mission non terminée n'a aucune conséquence : pas d'état d'échec", () => {
    // Le seul état autre que COMPLETED est ACTIVE : il n'existe ni FAILED ni série à casser.
    expect(applyMissionProgress(active(0), 0).status).toBe("ACTIVE");
  });

  it("pourcentage borné", () => {
    expect(missionPercent(1, 3)).toBe(33);
    expect(missionPercent(9, 3)).toBe(100);
    expect(missionPercent(-1, 3)).toBe(0);
    expect(missionPercent(1, 0)).toBe(0);
  });

  it("coffre : toutes les missions terminées, liste vide jamais complète", () => {
    expect(allMissionsCompleted([])).toBe(false);
    expect(allMissionsCompleted([{ status: "COMPLETED" }, { status: "ACTIVE" }])).toBe(false);
    expect(allMissionsCompleted([{ status: "COMPLETED" }, { status: "COMPLETED" }])).toBe(true);
  });
});

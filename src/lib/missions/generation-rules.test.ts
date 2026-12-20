import { describe, expect, it } from "vitest";
import { MISSION_TYPES, eligibleMissionTypes, getMissionType, targetChoices } from "./catalog";
import { drawMissions, drawTarget, missionCountForScope, pickWeighted } from "./generation-rules";
import { missionPeriodKey } from "./rules";

const ALL = { steamShared: true, tcgUsable: true };
const NONE = { steamShared: false, tcgUsable: false };

/** Générateur déterministe (LCG) : mêmes graines → mêmes suites. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

describe("missions : tirage pondéré pur", () => {
  it("pickWeighted respecte les poids aux bornes et renvoie null si rien à tirer", () => {
    const items = [{ id: "a", w: 1 }, { id: "b", w: 3 }];
    expect(pickWeighted(items, i => i.w, () => 0)?.id).toBe("a");
    expect(pickWeighted(items, i => i.w, () => 0.24)?.id).toBe("a");
    expect(pickWeighted(items, i => i.w, () => 0.25)?.id).toBe("b");
    expect(pickWeighted(items, i => i.w, () => 0.999999)?.id).toBe("b");
    expect(pickWeighted([], () => 1, () => 0)).toBeNull();
  });

  it("3 missions du jour et 3 de la semaine, sans doublon de type, emplacements 0..2", () => {
    for (let seed = 1; seed <= 200; seed++) {
      for (const scope of ["DAILY", "WEEKLY"] as const) {
        const drawn = drawMissions(scope, ALL, seeded(seed));
        expect(drawn).toHaveLength(missionCountForScope(scope));
        expect(new Set(drawn.map(d => d.missionType)).size).toBe(drawn.length);
        expect(drawn.map(d => d.slot)).toEqual([0, 1, 2]);
      }
    }
  });

  it("la cible est toujours dans la plage du type et de la portée", () => {
    for (let seed = 1; seed <= 200; seed++) {
      for (const scope of ["DAILY", "WEEKLY"] as const) {
        for (const d of drawMissions(scope, ALL, seeded(seed))) {
          const def = getMissionType(d.missionType)!;
          expect(targetChoices(def, scope)).toContain(d.target);
          const range = def.targets[scope]!;
          expect(d.target).toBeGreaterThanOrEqual(range.min);
          expect(d.target).toBeLessThanOrEqual(range.max);
        }
      }
    }
  });

  it("drawTarget : extrêmes du générateur = première et dernière cible ; null si le type n'a pas cette portée", () => {
    const steam = getMissionType("STEAM_PLAY_MINUTES")!;
    expect(drawTarget(steam, "DAILY", () => 0)).toBe(30);
    expect(drawTarget(steam, "DAILY", () => 0.999999)).toBe(120);
    expect(drawTarget(getMissionType("CARD_CRAFTED")!, "DAILY", () => 0)).toBeNull();
  });

  it("déterministe : même graine, mêmes missions", () => {
    expect(drawMissions("WEEKLY", ALL, seeded(42))).toEqual(drawMissions("WEEKLY", ALL, seeded(42)));
  });

  it("peu de types éligibles : moins de 3 missions, jamais d'invention (sans Steam ni TCG : 1 du jour)", () => {
    const daily = drawMissions("DAILY", NONE, seeded(1));
    expect(daily.map(d => d.missionType)).toEqual(["SESSION_VALIDATED"]);
    expect(drawMissions("WEEKLY", NONE, seeded(1)).map(d => d.missionType)).toEqual(["SESSION_VALIDATED"]);
    const steamOnly = drawMissions("DAILY", { steamShared: true, tcgUsable: false }, seeded(1));
    expect(steamOnly).toHaveLength(3);
    for (const d of steamOnly) expect(["STEAM_PLAY_MINUTES", "STEAM_PARTY", "SESSION_VALIDATED"]).toContain(d.missionType);
  });

  it("n'utilise que des types éligibles", () => {
    const ctx = { steamShared: false, tcgUsable: true };
    const allowed = new Set(eligibleMissionTypes("DAILY", ctx).map(d => d.id));
    for (let seed = 1; seed <= 100; seed++) for (const d of drawMissions("DAILY", ctx, seeded(seed))) expect(allowed.has(d.missionType)).toBe(true);
  });

  it("le catalogue contient assez de types pour 3 missions par portée avec tout allumé", () => {
    expect(eligibleMissionTypes("DAILY", ALL).length).toBeGreaterThanOrEqual(3);
    expect(eligibleMissionTypes("WEEKLY", ALL).length).toBeGreaterThanOrEqual(3);
    expect(MISSION_TYPES.length).toBeGreaterThan(0);
  });
});

describe("missions : frontières de période (Europe/Paris)", () => {
  it("passage à minuit Paris (hiver et été) change la clé du jour", () => {
    expect(missionPeriodKey("DAILY", new Date("2026-12-20T22:59:59Z"))).toBe("2026-12-20");
    expect(missionPeriodKey("DAILY", new Date("2026-12-20T23:00:00Z"))).toBe("2026-12-21");
    expect(missionPeriodKey("DAILY", new Date("2026-06-20T21:59:59Z"))).toBe("2026-06-20");
    expect(missionPeriodKey("DAILY", new Date("2026-06-20T22:00:00Z"))).toBe("2026-06-21");
  });

  it("changement d'heure d'automne (jour de 25 h) : un seul jour, une seule clé", () => {
    const keys = new Set([new Date("2026-10-24T22:00:00Z"), new Date("2026-10-25T10:00:00Z"), new Date("2026-10-25T22:59:00Z")].map(d => missionPeriodKey("DAILY", d)));
    expect([...keys]).toEqual(["2026-10-25"]);
  });

  it("la semaine ISO bascule le lundi 00:00 Paris ; la fin d'année suit l'ISO", () => {
    expect(missionPeriodKey("WEEKLY", new Date("2026-12-20T12:00:00Z"))).toBe("2026-W51");
    expect(missionPeriodKey("WEEKLY", new Date("2026-12-20T22:59:59Z"))).toBe("2026-W51");
    expect(missionPeriodKey("WEEKLY", new Date("2026-12-20T23:00:00Z"))).toBe("2026-W52");
    expect(missionPeriodKey("WEEKLY", new Date("2025-12-29T12:00:00Z"))).toBe("2026-W01");
    expect(missionPeriodKey("WEEKLY", new Date("2027-01-01T12:00:00Z"))).toBe("2026-W53");
  });
});

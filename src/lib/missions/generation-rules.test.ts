import { describe, expect, it } from "vitest";
import { EMPTY_MISSION_CONTEXT, MISSION_TYPES, eligibleMissionTypes, getMissionType, targetChoices } from "./catalog";
import { drawMissions, drawTarget, missionCountForScope, pickWeighted } from "./generation-rules";
import { missionPeriodKey } from "./rules";

const ALL = { steamShared: true, tcgUsable: true, cardsAvailable: true, recyclableCopies: 30, canCraft: true, canTrade: true, unvotedWishlistGames: 5, libraryGames: 5 };
const NONE = EMPTY_MISSION_CONTEXT;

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
        if (scope === "DAILY") for (const d of drawn) expect(["BOOSTER_OPENED", "CARD_RECYCLED", "STEAM_PLAY_MINUTES", "WISHLIST_VOTED"]).toContain(d.missionType);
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
    expect(drawTarget(steam, "DAILY", ALL, () => 0)).toBe(30);
    expect(drawTarget(steam, "DAILY", ALL, () => 0.999999)).toBe(120);
    expect(drawTarget(getMissionType("CARD_CRAFTED")!, "DAILY", ALL, () => 0)).toBeNull();
  });

  it("recyclage : sans carte tirable, la cible ne dépasse jamais les doublons du joueur ; avec des cartes, toute la plage reste ouverte", () => {
    const recycle = getMissionType("CARD_RECYCLED")!;
    const highest = (scope: "DAILY" | "WEEKLY", recyclableCopies: number, cardsAvailable = false) =>
      drawTarget(recycle, scope, { ...ALL, cardsAvailable, recyclableCopies }, () => 0.999999);
    expect([2, 3, 4, 5, 6, 50].map(copies => highest("DAILY", copies))).toEqual([2, 2, 4, 4, 6, 6]);
    expect([6, 7, 13, 20, 50].map(copies => highest("WEEKLY", copies))).toEqual([6, 6, 12, 20, 20]);
    expect(highest("DAILY", 2, true)).toBe(6);
    expect(highest("WEEKLY", 6, true)).toBe(20);
    for (let copies = 0; copies <= 21; copies++) {
      for (const scope of ["DAILY", "WEEKLY"] as const) {
        for (let seed = 1; seed <= 50; seed++) {
          const drawn = drawMissions(scope, { ...NONE, tcgUsable: true, recyclableCopies: copies }, seeded(seed)).find(d => d.missionType === "CARD_RECYCLED");
          expect(drawn?.target ?? 0).toBeLessThanOrEqual(copies);
        }
      }
    }
  });

  it("déterministe : même graine, mêmes missions", () => {
    expect(drawMissions("WEEKLY", ALL, seeded(42))).toEqual(drawMissions("WEEKLY", ALL, seeded(42)));
  });

  it("cartes éteintes, sans Steam ni jeu à voter : trois missions du jour quand même, avec les réserves", () => {
    for (let seed = 1; seed <= 100; seed++) {
      const daily = drawMissions("DAILY", { ...NONE, libraryGames: 2 }, seeded(seed));
      expect(daily.map(d => d.missionType).sort()).toEqual(["AVAILABILITY_SET", "TIERLIST_RANKED", "WISHLIST_PROPOSED"]);
      expect(daily.map(d => d.slot)).toEqual([0, 1, 2]);
    }
  });

  it("les réserves ne prennent que les places libres : les autres types passent toujours devant", () => {
    const reserves = ["AVAILABILITY_SET", "TIERLIST_RANKED", "WISHLIST_PROPOSED"];
    for (let seed = 1; seed <= 100; seed++) {
      const steamOnly = drawMissions("DAILY", { ...NONE, steamShared: true, libraryGames: 2 }, seeded(seed)).map(d => d.missionType);
      expect(steamOnly[0]).toBe("STEAM_PLAY_MINUTES");
      expect(steamOnly).toHaveLength(3);
      for (const d of drawMissions("DAILY", ALL, seeded(seed))) expect(reserves).not.toContain(d.missionType);
    }
  });

  it("bibliothèque vide : la tierlist est impossible, on accepte 2 missions ; la semaine reste inchangée", () => {
    expect(drawMissions("DAILY", NONE, seeded(1)).map(d => d.missionType).sort()).toEqual(["AVAILABILITY_SET", "WISHLIST_PROPOSED"]);
    expect(drawMissions("WEEKLY", NONE, seeded(1)).map(d => d.missionType).sort()).toEqual(["SESSION_VALIDATED", "WISHLIST_PROPOSED"]);
  });

  it("simulation : sur 5 000 tirages du jour, jamais « soirée validée » ni « partie avec des potes », quel que soit le profil", () => {
    const profiles = [NONE, { ...NONE, steamShared: true }, { ...NONE, tcgUsable: true, cardsAvailable: true, recyclableCopies: 9 }, ALL];
    for (const ctx of profiles) {
      for (let seed = 1; seed <= 1250; seed++) {
        for (const d of drawMissions("DAILY", ctx, seeded(seed))) expect(["SESSION_VALIDATED", "STEAM_PARTY"]).not.toContain(d.missionType);
      }
    }
  });

  it("simulation : en semaine, « soirée validée » et « partie » restent tirés avec leurs poids (3 sur 3+3+4+4+3+2+2+3 = 24)", () => {
    const counts: Record<string, number> = {};
    const N = 6000;
    const rng = seeded(2026); // un seul générateur pour tous les tirages (des graines consécutives sont corrélées)
    for (let i = 0; i < N; i++) {
      const first = drawMissions("WEEKLY", ALL, rng, 1)[0];
      counts[first.missionType] = (counts[first.missionType] ?? 0) + 1;
    }
    for (const type of ["SESSION_VALIDATED", "STEAM_PARTY", "WISHLIST_PROPOSED"]) { // attendu : 0,125
      expect(counts[type] / N).toBeGreaterThan(0.1);
      expect(counts[type] / N).toBeLessThan(0.15);
    }
    expect(counts.WISHLIST_VOTED).toBeUndefined();
  });

  it("simulation : au jour, « voter pour la wishlist » sort en premier avec son poids (3 sur 4+4+2+3 = 13)", () => {
    const N = 6000;
    const rng = seeded(2027);
    let first = 0;
    for (let i = 0; i < N; i++) if (drawMissions("DAILY", ALL, rng, 1)[0].missionType === "WISHLIST_VOTED") first += 1;
    expect(first / N).toBeGreaterThan(0.2); // attendu : 0,231
    expect(first / N).toBeLessThan(0.26);
  });

  it("trois missions du jour pour chaque profil, cartes allumées ou éteintes (docs/MISSIONS_MOTEUR.md)", () => {
    for (const tcgUsable of [false, true]) {
      for (const steamShared of [false, true]) {
        for (const unvotedWishlistGames of [0, 2]) {
          const ctx = { ...NONE, tcgUsable, cardsAvailable: tcgUsable, steamShared, unvotedWishlistGames, libraryGames: 2 };
          for (let seed = 1; seed <= 50; seed++) {
            const daily = drawMissions("DAILY", ctx, seeded(seed));
            expect(daily).toHaveLength(3);
            expect(new Set(daily.map(d => d.missionType)).size).toBe(3);
            if (unvotedWishlistGames < 2) expect(daily.map(d => d.missionType)).not.toContain("WISHLIST_VOTED");
          }
        }
      }
    }
  });

  it("n'utilise que des types éligibles", () => {
    const ctx = { ...ALL, steamShared: false };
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

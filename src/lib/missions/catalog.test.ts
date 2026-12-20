import { describe, expect, it } from "vitest";
import {
  DAILY_MISSION_COUNT, MISSION_TYPES, WEEKLY_MISSION_COUNT, eligibleMissionTypes, getMissionType, missionLabel, targetChoices,
  validateCatalog, type MissionContext, type MissionTypeDef,
} from "./catalog";

const NONE: MissionContext = { steamShared: false, tcgUsable: false };
const ALL: MissionContext = { steamShared: true, tcgUsable: true };
const ids = (defs: readonly MissionTypeDef[]) => defs.map(d => d.id);

describe("catalogue des missions", () => {
  it("est cohérent (clés uniques, cibles et poids valides, signal documenté)", () => {
    expect(validateCatalog()).toEqual([]);
  });

  it("détecte les incohérences", () => {
    const base = MISSION_TYPES[0];
    const errors = validateCatalog([
      base, base,
      { ...base, id: "BAD", targets: { DAILY: { min: 5, max: 2, step: 1 } }, weights: { DAILY: 0 }, template: "x" },
      { ...base, id: "NOSCOPE", targets: {}, weights: {} },
      { ...base, id: "LONE", targets: { DAILY: { min: 1, max: 1, step: 1 } }, weights: {} },
    ]);
    expect(errors.some(e => e.includes("en double"))).toBe(true);
    expect(errors.some(e => e.includes("max < min"))).toBe(true);
    expect(errors.some(e => e.includes("poids invalide"))).toBe(true);
    expect(errors.some(e => e.includes("{n}"))).toBe(true);
    expect(errors.some(e => e.includes("aucune portée"))).toBe(true);
    expect(errors.some(e => e.includes("doivent aller ensemble"))).toBe(true);
  });

  it("n'utilise que les signaux existants annoncés (R01, R02, R04, T04, T05)", () => {
    for (const def of MISSION_TYPES) expect(def.signal).toMatch(/^(R01|R02|R04|T04|T05) /);
  });

  it("chaque cible tirable reste dans [min, max]", () => {
    for (const def of MISSION_TYPES) {
      for (const scope of ["DAILY", "WEEKLY"] as const) {
        const range = def.targets[scope];
        const choices = targetChoices(def, scope);
        if (!range) { expect(choices).toEqual([]); continue; }
        expect(choices.length).toBeGreaterThan(0);
        for (const n of choices) { expect(n).toBeGreaterThanOrEqual(range.min); expect(n).toBeLessThanOrEqual(range.max); }
      }
    }
  });

  it("masque les missions Steam sans partage d'activité, et les missions TCG quand le TCG n'est pas utilisable", () => {
    const noSteam = ids(eligibleMissionTypes("WEEKLY", { steamShared: false, tcgUsable: true }));
    expect(noSteam.some(id => id.startsWith("STEAM_"))).toBe(false);
    expect(noSteam).toContain("BOOSTER_OPENED");
    const noTcg = ids(eligibleMissionTypes("WEEKLY", { steamShared: true, tcgUsable: false }));
    expect(noTcg.some(id => id.startsWith("CARD_") || id === "BOOSTER_OPENED")).toBe(false);
    expect(noTcg).toContain("STEAM_PLAY_MINUTES");
    expect(ids(eligibleMissionTypes("DAILY", NONE))).toEqual(["SESSION_VALIDATED"]);
  });

  it("n'expose que les types définis pour la portée (fabrication et échange : semaine seulement)", () => {
    expect(ids(eligibleMissionTypes("DAILY", ALL))).not.toContain("CARD_CRAFTED");
    expect(ids(eligibleMissionTypes("DAILY", ALL))).not.toContain("CARD_TRADED");
    expect(ids(eligibleMissionTypes("WEEKLY", ALL))).toEqual(expect.arrayContaining(["CARD_CRAFTED", "CARD_TRADED"]));
  });

  it("offre assez de types pour tirer les missions quand tout est disponible", () => {
    expect(eligibleMissionTypes("DAILY", ALL).length).toBeGreaterThanOrEqual(DAILY_MISSION_COUNT);
    expect(eligibleMissionTypes("WEEKLY", ALL).length).toBeGreaterThanOrEqual(WEEKLY_MISSION_COUNT);
  });

  it("retrouve un type par identifiant", () => {
    expect(getMissionType("BOOSTER_OPENED")?.signal).toMatch(/^T04/);
    expect(getMissionType("INCONNU")).toBeNull();
  });

  it("accorde le libellé français", () => {
    const booster = getMissionType("BOOSTER_OPENED")!;
    expect(missionLabel(booster, 1)).toBe("Ouvrir 1 booster");
    expect(missionLabel(booster, 3)).toBe("Ouvrir 3 boosters");
    expect(missionLabel(getMissionType("STEAM_PLAY_MINUTES")!, 60)).toBe("Jouer 60 minutes sur Steam");
    expect(missionLabel(getMissionType("SESSION_VALIDATED")!, 2)).toBe("Faire 2 soirées validées");
  });
});

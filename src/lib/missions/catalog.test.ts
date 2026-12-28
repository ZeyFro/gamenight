import { describe, expect, it } from "vitest";
import {
  DAILY_MISSION_COUNT, EMPTY_MISSION_CONTEXT, MISSION_TYPES, WEEKLY_MISSION_COUNT, eligibleMissionTypes, getMissionType, missionLabel, targetChoices,
  validateCatalog, type MissionContext, type MissionTypeDef,
} from "./catalog";

const NONE: MissionContext = EMPTY_MISSION_CONTEXT;
const ALL: MissionContext = { steamShared: true, tcgUsable: true, cardsAvailable: true, recyclableCopies: 30, canCraft: true, canTrade: true, unvotedWishlistGames: 5, libraryGames: 5 };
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

  it("n'utilise que les signaux existants annoncés (R01, R02, R04, T04, T05, wishlist, J01, disponibilités, tierlist)", () => {
    for (const def of MISSION_TYPES) expect(def.signal).toMatch(/^(R01|R02|R04|T04|T05|Wishlist|J01|Disponibilités|Tierlist) /);
  });

  it("sans aucune carte : Steam, wishlist et quiz donnent les trois missions du jour", () => {
    const ctx = { ...NONE, steamShared: true, unvotedWishlistGames: 2, quizOpen: true };
    expect(ids(eligibleMissionTypes("DAILY", ctx).filter(def => !def.reserve))).toEqual(["STEAM_PLAY_MINUTES", "WISHLIST_VOTED", "QUIZ_FINISHED"]);
    expect(ids(eligibleMissionTypes("DAILY", { ...ctx, quizOpen: false }))).not.toContain("QUIZ_FINISHED");
    expect(ids(eligibleMissionTypes("WEEKLY", ctx))).not.toContain("QUIZ_FINISHED");
    expect(missionLabel(getMissionType("QUIZ_FINISHED")!, 1)).toBe("Finir 1 quiz du jour");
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
    const noSteam = ids(eligibleMissionTypes("WEEKLY", { ...ALL, steamShared: false }));
    expect(noSteam.some(id => id.startsWith("STEAM_"))).toBe(false);
    expect(noSteam).toContain("BOOSTER_OPENED");
    const noTcg = ids(eligibleMissionTypes("WEEKLY", { ...ALL, tcgUsable: false }));
    expect(noTcg.some(id => id.startsWith("CARD_") || id === "BOOSTER_OPENED")).toBe(false);
    expect(noTcg).toContain("STEAM_PLAY_MINUTES");
    // Aucune carte tirable : seule l'ouverture disparaît, les doublons déjà possédés restent recyclables et échangeables.
    const noCards = ids(eligibleMissionTypes("WEEKLY", { ...ALL, cardsAvailable: false }));
    expect(ids(eligibleMissionTypes("WEEKLY", ALL)).filter(id => !noCards.includes(id))).toEqual(["BOOSTER_OPENED"]);
    expect(ids(eligibleMissionTypes("DAILY", NONE))).toEqual(["WISHLIST_PROPOSED", "AVAILABILITY_SET"]);
    expect(ids(eligibleMissionTypes("WEEKLY", NONE))).toEqual(["SESSION_VALIDATED", "WISHLIST_PROPOSED"]);
  });

  it("wishlist : « voter » au jour seulement (cible 2, poids 3), « proposer » en semaine (cible 1, poids 3), au jour en réserve seulement", () => {
    const vote = getMissionType("WISHLIST_VOTED")!;
    const propose = getMissionType("WISHLIST_PROPOSED")!;
    expect(vote.targets).toEqual({ DAILY: { min: 2, max: 2, step: 1 } });
    expect(vote.weights).toEqual({ DAILY: 3 });
    expect(propose.targets).toEqual({ DAILY: { min: 1, max: 1, step: 1 }, WEEKLY: { min: 1, max: 1, step: 1 } });
    expect(propose.weights).toEqual({ DAILY: 1, WEEKLY: 3 });
    expect(propose.reserve).toEqual(["DAILY"]);
    expect(ids(eligibleMissionTypes("DAILY", ALL))).toContain("WISHLIST_VOTED");
    expect(ids(eligibleMissionTypes("WEEKLY", ALL))).toContain("WISHLIST_PROPOSED");
    expect(ids(eligibleMissionTypes("WEEKLY", ALL))).not.toContain("WISHLIST_VOTED");
  });

  it("vote wishlist : proposé à partir de 2 jeux sans vote, sans Steam ni TCG ; proposer un jeu : toujours", () => {
    const withGames = (n: number) => ids(eligibleMissionTypes("DAILY", { ...NONE, unvotedWishlistGames: n }));
    expect(withGames(0)).not.toContain("WISHLIST_VOTED");
    expect(withGames(1)).not.toContain("WISHLIST_VOTED");
    expect(withGames(2)).toContain("WISHLIST_VOTED");
    for (const n of [0, 1, 2]) expect(ids(eligibleMissionTypes("WEEKLY", { ...NONE, unvotedWishlistGames: n }))).toContain("WISHLIST_PROPOSED");
  });

  it("DU JOUR : ni « soirée validée » ni « partie avec des potes » ; HEBDOMADAIRE : ils restent, poids inchangés", () => {
    expect(ids(eligibleMissionTypes("DAILY", ALL))).not.toContain("SESSION_VALIDATED");
    expect(ids(eligibleMissionTypes("DAILY", ALL))).not.toContain("STEAM_PARTY");
    expect(getMissionType("SESSION_VALIDATED")!.weights).toEqual({ WEEKLY: 3 });
    expect(getMissionType("STEAM_PARTY")!.weights).toEqual({ WEEKLY: 3 });
    expect(getMissionType("SESSION_VALIDATED")!.targets).toEqual({ WEEKLY: { min: 1, max: 2, step: 1 } });
    expect(getMissionType("STEAM_PARTY")!.targets).toEqual({ WEEKLY: { min: 2, max: 4, step: 1 } });
    expect(ids(eligibleMissionTypes("WEEKLY", ALL))).toEqual(expect.arrayContaining(["SESSION_VALIDATED", "STEAM_PARTY"]));
  });

  it("recyclage : au moins autant de doublons que la cible minimale de la portée (2 du jour, 6 de la semaine)", () => {
    const withCopies = (n: number) => ({ ...ALL, recyclableCopies: n });
    expect(ids(eligibleMissionTypes("DAILY", withCopies(1)))).not.toContain("CARD_RECYCLED");
    expect(ids(eligibleMissionTypes("DAILY", withCopies(2)))).toContain("CARD_RECYCLED");
    expect(ids(eligibleMissionTypes("WEEKLY", withCopies(5)))).not.toContain("CARD_RECYCLED");
    expect(ids(eligibleMissionTypes("WEEKLY", withCopies(6)))).toContain("CARD_RECYCLED");
    expect(ids(eligibleMissionTypes("DAILY", { ...withCopies(50), tcgUsable: false }))).not.toContain("CARD_RECYCLED");
  });

  it("fabrication : seulement si une carte manquante est à la portée du joueur, une seule à fabriquer ; échange : seulement avec un ami et un doublon échangeable", () => {
    expect(ids(eligibleMissionTypes("WEEKLY", { ...ALL, canCraft: false }))).not.toContain("CARD_CRAFTED");
    expect(ids(eligibleMissionTypes("WEEKLY", ALL))).toContain("CARD_CRAFTED");
    // `canCraft` ne garantit qu'UNE fabrication : la cible ne doit pas dépasser 1.
    expect(getMissionType("CARD_CRAFTED")!.targets).toEqual({ WEEKLY: { min: 1, max: 1, step: 1 } });
    expect(ids(eligibleMissionTypes("WEEKLY", { ...ALL, canTrade: false }))).not.toContain("CARD_TRADED");
    expect(ids(eligibleMissionTypes("WEEKLY", ALL))).toContain("CARD_TRADED");
    expect(ids(eligibleMissionTypes("WEEKLY", { ...ALL, tcgUsable: false }))).not.toContain("CARD_TRADED");
  });

  it("faisabilité : nombre de types DU JOUR hors réserve éligibles par profil", () => {
    const dup = { recyclableCopies: 4 };
    const vote = { unvotedWishlistGames: 2 };
    const count = (ctx: MissionContext) => eligibleMissionTypes("DAILY", ctx).filter(def => !def.reserve?.includes("DAILY")).length;
    const TCG = { ...NONE, tcgUsable: true, cardsAvailable: true };
    expect(count(NONE)).toBe(0); // sans Steam ni TCG
    expect(count({ ...NONE, steamShared: true })).toBe(1); // Steam seul
    expect(count(TCG)).toBe(1); // TCG seul, sans doublon
    expect(count({ ...TCG, ...dup })).toBe(2); // TCG avec doublons
    expect(count({ ...TCG, steamShared: true })).toBe(2); // Steam + TCG sans doublon
    expect(count({ ...TCG, steamShared: true, ...dup })).toBe(3); // Steam + TCG avec doublons
    // Avec au moins 2 jeux de wishlist à voter : un type de plus pour chaque profil.
    expect(count({ ...NONE, ...vote })).toBe(1);
    expect(count({ ...TCG, ...vote })).toBe(2);
    expect(count({ ...TCG, ...dup, ...vote })).toBe(3);
    expect(count({ ...TCG, steamShared: true, ...vote })).toBe(3);
    expect(count({ ...TCG, steamShared: true, ...dup, ...vote })).toBe(4); // 3 tirées parmi 4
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
    expect(missionLabel(getMissionType("WISHLIST_VOTED")!, 2)).toBe("Voter pour 2 jeux de la wishlist");
    expect(missionLabel(getMissionType("WISHLIST_PROPOSED")!, 1)).toBe("Proposer 1 jeu à la wishlist");
  });
});

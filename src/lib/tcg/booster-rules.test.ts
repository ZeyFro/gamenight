import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BOOSTER_DAILY_PURCHASE_CAP, BOOSTER_RARITY_WEIGHTS, BOOSTER_SIZE, BOOSTER_WEIGHT_TOTAL, BOOSTER_XP_PRICE, RARITIES, availableRarities,
  boosterDayKey, DAILY_PLAY_MAX_LATE_DAYS, drawBooster, drawRarity, resolveRarity, sessionPlayedInstant, tallyDraw, type DrawableCard, type Rng,
} from "@/lib/tcg/booster-rules";
import { isTcgEnabled } from "@/lib/tcg/config";

const card = (id: string, rarity: DrawableCard["rarity"]): DrawableCard => ({ id, code: id, name: id, rarity });
const FULL = [card("c1", "COMMON"), card("c2", "COMMON"), card("r1", "RARE"), card("e1", "EPIC"), card("l1", "LEGENDARY")];

/** Générateur déterministe (LCG) : pas d'aléa réel dans les tests. */
function seeded(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

describe("constantes proposées", () => {
  it("les poids (pour mille) font exactement 1 000 = 100 % et la taille, le prix et le plafond sont positifs", () => {
    expect(Object.values(BOOSTER_RARITY_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(BOOSTER_WEIGHT_TOTAL);
    expect(BOOSTER_WEIGHT_TOTAL).toBe(1000);
    expect(BOOSTER_SIZE).toBeGreaterThan(0);
    expect(BOOSTER_XP_PRICE).toBeGreaterThan(0);
    expect(BOOSTER_DAILY_PURCHASE_CAP).toBeGreaterThan(0);
  });
});

describe("barème de tirage par carte (décision du propriétaire)", () => {
  it("Sommet 0,1 % · Mythique 0,2 % · Légendaire 2 % · Épique 6 % · Rare 22 % · Commune 69,7 %", () => {
    const percent = Object.fromEntries(Object.entries(BOOSTER_RARITY_WEIGHTS).map(([rarity, weight]) => [rarity, weight / 10]));
    expect(percent).toEqual({ COMMON: 69.7, RARE: 22, EPIC: 6, LEGENDARY: 2, MYTHIC: 0.2, SUMMIT: 0.1 });
  });
  it("une clé de poids par rareté, dans l'ordre croissant (celui de l'enum et de l'album)", () => {
    expect(RARITIES).toEqual(["COMMON", "RARE", "EPIC", "LEGENDARY", "MYTHIC", "SUMMIT"]);
    expect(Object.keys(BOOSTER_RARITY_WEIGHTS)).toEqual([...RARITIES]);
  });
});

describe("isTcgEnabled", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("éteint par défaut, allumé seulement par la valeur exacte « true »", () => {
    vi.stubEnv("TCG_ENABLED", "");
    expect(isTcgEnabled()).toBe(false);
    vi.stubEnv("TCG_ENABLED", "1");
    expect(isTcgEnabled()).toBe(false);
    vi.stubEnv("TCG_ENABLED", "true");
    expect(isTcgEnabled()).toBe(true);
  });
});

describe("drawRarity", () => {
  it("respecte les bornes cumulées des poids (697 / 220 / 60 / 20 / 2 / 1 pour mille)", () => {
    const at = (permille: number) => drawRarity(() => permille / 1000);
    expect(at(0)).toBe("COMMON");
    expect(at(696.9)).toBe("COMMON");
    expect(at(697)).toBe("RARE");
    expect(at(916.9)).toBe("RARE");
    expect(at(917)).toBe("EPIC");
    expect(at(976.9)).toBe("EPIC");
    expect(at(977)).toBe("LEGENDARY");
    expect(at(996.9)).toBe("LEGENDARY");
    expect(at(997)).toBe("MYTHIC");
    expect(at(998.9)).toBe("MYTHIC");
    expect(at(999)).toBe("SUMMIT");
    expect(drawRarity(() => 0.999999999)).toBe("SUMMIT");
  });
  it("les fréquences observées sur 100 000 tirages restent proches des probabilités", () => {
    const rng = seeded(42);
    const counts: Record<string, number> = Object.fromEntries(RARITIES.map((r) => [r, 0]));
    const n = 100_000;
    for (let i = 0; i < n; i += 1) counts[drawRarity(rng)] += 1;
    for (const rarity of RARITIES) {
      const p = BOOSTER_RARITY_WEIGHTS[rarity] / BOOSTER_WEIGHT_TOTAL;
      // 5 écarts-types binomiaux : faux positif négligeable, mais détecte un poids décalé d'un cran.
      expect(Math.abs(counts[rarity] / n - p)).toBeLessThan(5 * Math.sqrt((p * (1 - p)) / n));
    }
  });
});

describe("resolveRarity : repli de rareté", () => {
  it("rareté disponible : inchangée", () => {
    expect(resolveRarity("EPIC", ["COMMON", "RARE", "EPIC"])).toBe("EPIC");
  });
  it("rareté vide : la rareté juste en dessous, puis plus bas si elle est vide aussi", () => {
    expect(resolveRarity("SUMMIT", ["COMMON", "RARE", "EPIC", "LEGENDARY"])).toBe("LEGENDARY");
    expect(resolveRarity("MYTHIC", ["COMMON", "RARE", "EPIC", "LEGENDARY"])).toBe("LEGENDARY");
    expect(resolveRarity("LEGENDARY", ["COMMON", "RARE"])).toBe("RARE");
    expect(resolveRarity("SUMMIT", ["COMMON"])).toBe("COMMON");
  });
  it("plus rien en dessous : remonte à la plus proche rareté disponible", () => {
    expect(resolveRarity("COMMON", ["EPIC", "SUMMIT"])).toBe("EPIC");
    expect(resolveRarity("RARE", ["LEGENDARY"])).toBe("LEGENDARY");
    expect(resolveRarity("COMMON", ["MYTHIC", "SUMMIT"])).toBe("MYTHIC");
  });
  it("aucune rareté disponible : null", () => {
    expect(resolveRarity("COMMON", [])).toBeNull();
  });
});

describe("drawBooster", () => {
  it("tire BOOSTER_SIZE cartes, toutes du pool, de façon reproductible", () => {
    const a = drawBooster(FULL, seeded(7));
    const b = drawBooster(FULL, seeded(7));
    expect(a).toHaveLength(BOOSTER_SIZE);
    expect(a).toEqual(b);
    for (const drawn of a) expect(FULL.map((c) => c.id)).toContain(drawn.id);
  });
  it("un pool vide ne tire rien", () => {
    expect(drawBooster([], seeded(1))).toEqual([]);
  });
  it("catalogue partiel : une rareté sans carte ne sort jamais, son tirage replie sur la rareté du dessous", () => {
    const pool = [card("c1", "COMMON"), card("r1", "RARE")];
    expect(availableRarities(pool)).toEqual(["COMMON", "RARE"]);
    const rng = seeded(3);
    let rares = 0;
    let total = 0;
    for (let i = 0; i < 2000; i += 1) for (const drawn of drawBooster(pool, rng)) {
      expect(["COMMON", "RARE"]).toContain(drawn.rarity);
      total += 1;
      if (drawn.rarity === "RARE") rares += 1;
    }
    // Rare reçoit les tirages Rare + Épique + Légendaire + Mythique + Sommet = 30,3 % (plus de renormalisation des poids).
    expect(Math.abs(rares / total - 0.303)).toBeLessThan(0.02);
  });
  it("catalogue sans Commune : le tirage Commune remonte à la plus proche rareté disponible", () => {
    const drawn = drawBooster([card("e1", "EPIC")], () => 0, 1);
    expect(drawn.map((c) => c.id)).toEqual(["e1"]);
  });
  it("une seule carte au catalogue : tous les emplacements la reçoivent, la quantité s'agrège", () => {
    const drawn = drawBooster([card("solo", "EPIC")], seeded(9), 4);
    expect(drawn.map((c) => c.id)).toEqual(["solo", "solo", "solo", "solo"]);
    expect(tallyDraw(drawn).get("solo")).toBe(4);
  });
  it("le choix dans une rareté est uniforme et reste dans les bornes avec un rng à 0.999…", () => {
    const drawn = drawBooster(FULL, () => 0.9999999, 1);
    expect(drawn[0].id).toBe("l1");
  });
});

describe("boosterDayKey", () => {
  const parisKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  it("jour civil Europe/Paris, au format AAAA-MM-JJ, sur toute l'année (changements d'heure compris)", () => {
    const start = Date.now();
    for (let offset = 0; offset <= 400; offset += 1) {
      const d = new Date(start + offset * 24 * 3600 * 1000);
      expect(boosterDayKey(d)).toBe(parisKey(d));
      expect(boosterDayKey(d)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
  it("deux instants à plus de 25 h d'écart ne partagent jamais le même jour", () => {
    const d = new Date();
    expect(boosterDayKey(d)).not.toBe(boosterDayKey(new Date(d.getTime() + 25 * 3600 * 1000)));
  });
});

/** Dernier minuit Europe/Paris avant `nowMs` (instant du premier changement de jour Paris), trouvé à la minute près. */
function lastParisMidnightMs(nowMs: number): number {
  let ms = Math.floor(nowMs / 60_000) * 60_000;
  const today = boosterDayKey(new Date(ms));
  while (boosterDayKey(new Date(ms - 60_000)) === today) ms -= 60_000;
  return ms;
}

describe("sessionPlayedInstant : jour joué d'une soirée", () => {
  const DAY = 24 * 3600_000;
  it("une soirée passée récente compte le jour de sa tenue, pas celui de la saisie", () => {
    const now = new Date();
    const held = new Date(now.getTime() - 3 * DAY);
    expect(sessionPlayedInstant(held, now)).toBe(held);
  });

  it("une soirée dans le futur ne dépasse pas aujourd'hui", () => {
    const now = new Date();
    const result = sessionPlayedInstant(new Date(now.getTime() + 5 * DAY), now);
    expect(result).toBe(now);
    expect(boosterDayKey(result!)).toBe(boosterDayKey(now));
  });

  it("au-delà de DAILY_PLAY_MAX_LATE_DAYS jours civils Paris de retard : aucun jour joué", () => {
    const now = new Date();
    const edge = new Date(now.getTime() - DAILY_PLAY_MAX_LATE_DAYS * DAY);
    expect(sessionPlayedInstant(edge, now)).toBe(edge);
    const tooOld = new Date(now.getTime() - (DAILY_PLAY_MAX_LATE_DAYS + 1) * DAY);
    expect(sessionPlayedInstant(tooOld, now)).toBeNull();
  });

  it("saisie à cheval sur minuit Paris : une soirée de 23 h 30 saisie à 0 h 10 reste du jour de la soirée", () => {
    const midnight = lastParisMidnightMs(Date.now());
    const held = new Date(midnight - 30 * 60_000);
    const entered = new Date(midnight + 10 * 60_000);
    const result = sessionPlayedInstant(held, entered);
    expect(result).toBe(held);
    expect(boosterDayKey(result!)).not.toBe(boosterDayKey(entered));
  });
});

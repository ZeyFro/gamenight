import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BOOSTER_DAILY_PURCHASE_CAP, BOOSTER_RARITY_WEIGHTS, BOOSTER_SIZE, BOOSTER_XP_PRICE, availableRarities, boosterDayKey,
  DAILY_PLAY_MAX_LATE_DAYS, drawBooster, drawRarity, sessionPlayedInstant, tallyDraw, type DrawableCard, type Rng,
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
  it("les poids font 100 et la taille, le prix et le plafond sont positifs", () => {
    expect(Object.values(BOOSTER_RARITY_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
    expect(BOOSTER_SIZE).toBeGreaterThan(0);
    expect(BOOSTER_XP_PRICE).toBeGreaterThan(0);
    expect(BOOSTER_DAILY_PURCHASE_CAP).toBeGreaterThan(0);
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
  const all = ["COMMON", "RARE", "EPIC", "LEGENDARY"] as const;
  it("respecte les bornes cumulées des poids (70 / 22 / 6 / 2)", () => {
    expect(drawRarity(all, () => 0)).toBe("COMMON");
    expect(drawRarity(all, () => 0.699)).toBe("COMMON");
    expect(drawRarity(all, () => 0.7)).toBe("RARE");
    expect(drawRarity(all, () => 0.919)).toBe("RARE");
    expect(drawRarity(all, () => 0.92)).toBe("EPIC");
    expect(drawRarity(all, () => 0.979)).toBe("EPIC");
    expect(drawRarity(all, () => 0.98)).toBe("LEGENDARY");
    expect(drawRarity(all, () => 0.999999)).toBe("LEGENDARY");
  });
  it("renormalise sur les raretés disponibles et renvoie null sans rareté", () => {
    expect(drawRarity(["COMMON", "LEGENDARY"], () => 0.99)).toBe("LEGENDARY");
    expect(drawRarity(["COMMON", "LEGENDARY"], () => 0.95)).toBe("COMMON");
    expect(drawRarity([], () => 0.5)).toBeNull();
  });
  it("les fréquences observées sur 20 000 tirages restent proches des probabilités", () => {
    const rng = seeded(42);
    const counts: Record<string, number> = { COMMON: 0, RARE: 0, EPIC: 0, LEGENDARY: 0 };
    const n = 20_000;
    for (let i = 0; i < n; i += 1) counts[drawRarity(all, rng) as string] += 1;
    for (const rarity of all) expect(Math.abs(counts[rarity] / n - BOOSTER_RARITY_WEIGHTS[rarity] / 100)).toBeLessThan(0.01);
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
  it("ignore une rareté sans carte : un catalogue sans légendaire ne tire jamais de légendaire", () => {
    const pool = [card("c1", "COMMON"), card("r1", "RARE")];
    expect(availableRarities(pool)).toEqual(["COMMON", "RARE"]);
    const rng = seeded(3);
    for (let i = 0; i < 200; i += 1) for (const drawn of drawBooster(pool, rng)) expect(["COMMON", "RARE"]).toContain(drawn.rarity);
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

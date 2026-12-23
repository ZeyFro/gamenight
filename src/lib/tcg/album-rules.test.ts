import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ALBUM_DEFAULT_LIMIT,
  ALBUM_RARITY_ORDER,
  ALBUM_MAX_LIMIT,
  buildAlbumTotals,
  compareAlbumEntries,
  completionPercent,
  groupAlbumByRarity,
  isAlbumRarity,
  normalizeAlbumPaging,
  rarityRank,
  type AlbumEntry,
} from "@/lib/tcg/album-rules";
import { isTcgUsagesActive, isTcgUsagesEnabled } from "@/lib/tcg/config";

const entry = (code: string, rarity: AlbumEntry["rarity"]): AlbumEntry => ({
  cardId: code, code, name: code, rarity, setCode: "", active: true, quantity: 0, owned: false, metadata: {},
});

describe("interrupteur TCG_USAGES_ENABLED", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("éteint par défaut, vide ou absent", () => {
    vi.stubEnv("TCG_USAGES_ENABLED", "");
    expect(isTcgUsagesEnabled()).toBe(false);
    vi.unstubAllEnvs();
    delete process.env.TCG_USAGES_ENABLED;
    expect(isTcgUsagesEnabled()).toBe(false);
  });

  it("n'accepte que exactement « true »", () => {
    for (const v of ["1", "TRUE", "yes", " true"]) {
      vi.stubEnv("TCG_USAGES_ENABLED", v);
      expect(isTcgUsagesEnabled()).toBe(false);
    }
    vi.stubEnv("TCG_USAGES_ENABLED", "true");
    expect(isTcgUsagesEnabled()).toBe(true);
  });

  it("n'est actif que si TCG_ENABLED ET TCG_USAGES_ENABLED sont allumés", () => {
    vi.stubEnv("TCG_ENABLED", "true");
    vi.stubEnv("TCG_USAGES_ENABLED", "");
    expect(isTcgUsagesActive()).toBe(false);
    vi.stubEnv("TCG_ENABLED", "");
    vi.stubEnv("TCG_USAGES_ENABLED", "true");
    expect(isTcgUsagesActive()).toBe(false);
    vi.stubEnv("TCG_ENABLED", "true");
    expect(isTcgUsagesActive()).toBe(true);
  });
});

describe("complétion", () => {
  it("arrondit vers le bas : 100 % = complet", () => {
    expect(completionPercent(0, 10)).toBe(0);
    expect(completionPercent(1, 3)).toBe(33);
    expect(completionPercent(2, 3)).toBe(66);
    expect(completionPercent(299, 300)).toBe(99);
    expect(completionPercent(3, 3)).toBe(100);
  });

  it("0 si le catalogue est vide, jamais plus de 100", () => {
    expect(completionPercent(0, 0)).toBe(0);
    expect(completionPercent(5, 0)).toBe(0);
    expect(completionPercent(9, 3)).toBe(100);
  });

  it("totaux par rareté et global", () => {
    const totals = buildAlbumTotals({ COMMON: 14, RARE: 8, EPIC: 4, LEGENDARY: 3 }, { COMMON: 7, RARE: 8, LEGENDARY: 1 });
    expect(totals.byRarity.COMMON).toEqual({ owned: 7, total: 14, percent: 50 });
    expect(totals.byRarity.RARE).toEqual({ owned: 8, total: 8, percent: 100 });
    expect(totals.byRarity.EPIC).toEqual({ owned: 0, total: 4, percent: 0 });
    expect(totals.byRarity.LEGENDARY).toEqual({ owned: 1, total: 3, percent: 33 });
    expect(totals.overall).toEqual({ owned: 16, total: 29, percent: 55 });
  });

  it("catalogue vide : tout à zéro", () => {
    const totals = buildAlbumTotals({}, {});
    expect(totals.overall).toEqual({ owned: 0, total: 0, percent: 0 });
    expect(totals.byRarity.COMMON).toEqual({ owned: 0, total: 0, percent: 0 });
  });

  it("les possédées sont bornées par le catalogue actif", () => {
    expect(buildAlbumTotals({ COMMON: 2 }, { COMMON: 5 }).byRarity.COMMON).toEqual({ owned: 2, total: 2, percent: 100 });
  });
});

describe("tri et groupes", () => {
  it("rareté croissante puis code", () => {
    const sorted = [entry("b", "EPIC"), entry("z", "COMMON"), entry("a", "LEGENDARY"), entry("a2", "COMMON"), entry("c", "RARE")].sort(compareAlbumEntries);
    expect(sorted.map((e) => e.code)).toEqual(["a2", "z", "c", "b", "a"]);
  });

  it("groupe par rareté, sans modifier l'entrée, en omettant les raretés vides", () => {
    const input = [entry("b", "EPIC"), entry("z", "COMMON"), entry("a", "COMMON")];
    const groups = groupAlbumByRarity(input);
    expect(groups.map((g) => [g.rarity, g.entries.map((e) => e.code)])).toEqual([["COMMON", ["a", "z"]], ["EPIC", ["b"]]]);
    expect(input.map((e) => e.code)).toEqual(["b", "z", "a"]);
  });
});

describe("pagination et raretés", () => {
  it("valeurs par défaut et bornes", () => {
    expect(normalizeAlbumPaging()).toEqual({ limit: ALBUM_DEFAULT_LIMIT, offset: 0 });
    expect(normalizeAlbumPaging(10_000, 5)).toEqual({ limit: ALBUM_MAX_LIMIT, offset: 5 });
    expect(normalizeAlbumPaging(0, -3)).toEqual({ limit: 1, offset: 0 });
    expect(normalizeAlbumPaging(Number.NaN, Number.NaN)).toEqual({ limit: ALBUM_DEFAULT_LIMIT, offset: 0 });
    expect(normalizeAlbumPaging(12.9, 3.7)).toEqual({ limit: 12, offset: 3 });
  });

  it("reconnaît les raretés du catalogue", () => {
    expect(isAlbumRarity("RARE")).toBe(true);
    expect(isAlbumRarity("MYTHIC")).toBe(true);
    expect(isAlbumRarity("SUMMIT")).toBe(true);
    expect(isAlbumRarity("LEGENDAIRE")).toBe(false);
    expect(isAlbumRarity(undefined)).toBe(false);
  });

  it("ordre croissant des raretés : Mythique et Sommet en dernier", () => {
    expect(ALBUM_RARITY_ORDER).toEqual(["COMMON", "RARE", "EPIC", "LEGENDARY", "MYTHIC", "SUMMIT"]);
    expect(rarityRank("SUMMIT")).toBeGreaterThan(rarityRank("MYTHIC"));
    expect(rarityRank("MYTHIC")).toBeGreaterThan(rarityRank("LEGENDARY"));
    expect(compareAlbumEntries({ rarity: "MYTHIC", code: "a" }, { rarity: "LEGENDARY", code: "z" })).toBeGreaterThan(0);
    expect(compareAlbumEntries({ rarity: "SUMMIT", code: "a" }, { rarity: "MYTHIC", code: "z" })).toBeGreaterThan(0);
  });

  it("totaux par rareté : six raretés, Mythique et Sommet comprises", () => {
    const totals = buildAlbumTotals({ MYTHIC: 2, SUMMIT: 1 }, { MYTHIC: 1 });
    expect(Object.keys(totals.byRarity)).toEqual([...ALBUM_RARITY_ORDER]);
    expect(totals.byRarity.MYTHIC).toEqual({ owned: 1, total: 2, percent: 50 });
    expect(totals.byRarity.SUMMIT).toEqual({ owned: 0, total: 1, percent: 0 });
    expect(totals.overall).toEqual({ owned: 1, total: 3, percent: 33 });
  });
});

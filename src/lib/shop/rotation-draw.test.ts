import { describe, expect, it, vi } from "vitest";

// L'import du catalogue tire `xp-shop` (donc Prisma) : aucune base n'est utilisée ici.
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { getProfileCosmetic, isRotationOnly, profileShopPrice } from "@/lib/profile-cosmetics";
import { BOOSTER_XP_PRICE } from "@/lib/tcg/booster-rules";
import { getShopItem } from "@/lib/xp-shop";
import { WEEKLY_BOOSTER_LIMIT, WEEKLY_CARD_PRICE_XP, WEEKLY_CARD_RARITY, WEEKLY_COSMETIC_COUNT, weeklyPurchaseLimit } from "./config";
import { SHOP_COSMETIC_POOL } from "./rotation-catalogue";
import { drawWeeklyCard, drawWeeklyCosmetics, isEligibleWeeklyCard, type WeeklyCardCandidate } from "./rotation-draw";
import { planShopWeek } from "./rotation-plan";
import type { ShopOfferInput } from "./rotation-rules";
import { getNextShopWeek, getShopWeek } from "./rotation-week";

const NONE = new Set<string>();
const ids = (items: readonly { id: string }[]) => items.map((item) => item.id);
const card = (code: string, over: Partial<WeeklyCardCandidate> = {}): WeeklyCardCandidate => ({ id: `id-${code}`, code, rarity: "LEGENDARY", active: true, metadata: {}, ...over });
const CARDS = ["leg-a", "leg-b", "leg-c"].map((code) => card(code));

function weekKeys(from: string, count: number): string[] {
  const keys: string[] = [];
  let at = new Date(from);
  for (let i = 0; i < count; i += 1) {
    keys.push(getShopWeek(at).weekKey);
    at = getNextShopWeek(at).startsAt;
  }
  return keys;
}

describe("réglages (décisions de Maxime)", () => {
  it("5 cosmétiques, carte Légendaire à 1 500 XP, booster à 150 XP", () => {
    expect([WEEKLY_COSMETIC_COUNT, WEEKLY_CARD_RARITY, WEEKLY_CARD_PRICE_XP, BOOSTER_XP_PRICE]).toEqual([5, "LEGENDARY", 1_500, 150]);
  });

  it("par joueur et par semaine : 3 boosters, 1 carte, 1 de chaque cosmétique", () => {
    expect(WEEKLY_BOOSTER_LIMIT).toBe(3);
    expect((["BOOSTER", "WEEKLY_CARD", "COSMETIC"] as const).map(weeklyPurchaseLimit)).toEqual([3, 1, 1]);
  });
});

describe("drawWeeklyCosmetics", () => {
  it("stable, et indépendant de l'ordre de la réserve", () => {
    const first = ids(drawWeeklyCosmetics("2027-W01", SHOP_COSMETIC_POOL, NONE));
    expect(ids(drawWeeklyCosmetics("2027-W01", SHOP_COSMETIC_POOL, NONE))).toEqual(first);
    expect(ids(drawWeeklyCosmetics("2027-W01", [...SHOP_COSMETIC_POOL].reverse(), NONE))).toEqual(first);
    // Valeur figée : un changement d'algorithme changerait une semaine déjà montrée en aperçu.
    expect(first).toMatchInlineSnapshot(`
      [
        "ptitle-explorer",
        "fx-shine",
        "name-frost",
        "aura-pixels",
        "font-racing",
      ]
    `);
  });

  it("104 semaines : 5 articles, 5 types distincts, aucune reprise de la semaine précédente, y compris 2026-W53 vers 2027-W01", () => {
    const keys = weekKeys("2026-12-22T10:00:00Z", 104);
    expect(keys.slice(0, 3)).toEqual(["2026-W52", "2026-W53", "2027-W01"]);
    expect(new Set(keys).size).toBe(104);
    let previous: ReadonlySet<string> = NONE;
    const seen = new Set<string>();
    for (const weekKey of keys) {
      const drawn = drawWeeklyCosmetics(weekKey, SHOP_COSMETIC_POOL, previous);
      expect(drawn, weekKey).toHaveLength(5);
      expect(new Set(drawn.map((item) => item.kind)).size, weekKey).toBe(5);
      expect(drawn.map((item) => item.kind), weekKey).not.toContain("BANNER_FX");
      expect(drawn.filter((item) => previous.has(item.id)), weekKey).toEqual([]);
      previous = new Set(ids(drawn));
      previous.forEach((id) => seen.add(id));
    }
    expect(seen.size).toBe(SHOP_COSMETIC_POOL.length); // les articles reviennent et tous passent
  });

  it("réserve trop petite : reprise d'abord, puis type en double, puis moins de 5 articles", () => {
    const pool = ["A", "B", "C", "D", "E"].map((kind) => ({ id: kind.toLowerCase(), kind }));
    // Reprendre « a » garde 5 types : préféré au doublon de type « e2 ».
    expect(ids(drawWeeklyCosmetics("2027-W01", [...pool, { id: "e2", kind: "E" }], new Set(["a"]))).sort()).toEqual(expect.arrayContaining(["a", "b", "c", "d"]));
    expect(new Set(drawWeeklyCosmetics("2027-W01", [...pool, { id: "e2", kind: "E" }], new Set(["a"])).map((item) => item.kind)).size).toBe(5);
    // Quatre types seulement : le cinquième article double un type, un nouveau passant avant une reprise.
    const four = [...pool.slice(0, 4), { id: "a2", kind: "A" }, { id: "b2", kind: "B" }];
    const drawn = ids(drawWeeklyCosmetics("2027-W01", four, new Set(["a", "b"])));
    expect(drawn).toHaveLength(5);
    expect(drawn).toEqual(expect.arrayContaining(["a2", "b2", "c", "d"]));
    expect(ids(drawWeeklyCosmetics("2027-W01", pool.slice(0, 3), new Set(["a", "b", "c"]))).sort()).toEqual(["a", "b", "c"]);
    expect(drawWeeklyCosmetics("2027-W01", [], NONE)).toEqual([]);
  });
});

describe("carte de la semaine", () => {
  it("rareté EXACTE, active, non exclusive : Mythique et Sommet exclues même quand l'enum les aura", () => {
    expect(isEligibleWeeklyCard(card("ok"))).toBe(true);
    for (const rarity of ["COMMON", "RARE", "EPIC", "MYTHIC", "SUMMIT", "MYTHIQUE", "SOMMET"]) expect(isEligibleWeeklyCard(card("x", { rarity })), rarity).toBe(false);
    expect(isEligibleWeeklyCard(card("x", { active: false }))).toBe(false);
    expect(isEligibleWeeklyCard(card("x", { metadata: { exclusive: true } }))).toBe(false);
  });

  it("aucune éligible : pas de carte ; une seule : elle revient ; plusieurs : jamais deux semaines de suite", () => {
    expect(drawWeeklyCard("2027-W01", [card("m", { rarity: "MYTHIC" }), card("i", { active: false }), card("e", { metadata: { exclusive: true } })], NONE)).toBeNull();
    expect(drawWeeklyCard("2027-W01", [CARDS[0]], new Set([CARDS[0].id]))).toBe(CARDS[0]);
    let previous: ReadonlySet<string> = NONE;
    for (const weekKey of weekKeys("2026-12-22T10:00:00Z", 60)) {
      const drawn = drawWeeklyCard(weekKey, CARDS, previous)!;
      expect(drawWeeklyCard(weekKey, [...CARDS].reverse(), previous)).toBe(drawn);
      expect(previous.has(drawn.id)).toBe(false);
      previous = new Set([drawn.id]);
    }
  });
});

describe("planShopWeek", () => {
  const plan = (over: Partial<Parameters<typeof planShopWeek>[0]> = {}) => planShopWeek({ weekKey: "2027-W01", catalogue: [], cards: CARDS, previousItemIds: NONE, ...over });

  it("semaine automatique : 5 cosmétiques, 1 booster, 1 carte (stockée par Card.id), positions 0 à 6", () => {
    const { offers, rejected } = plan();
    expect(offers.map((offer) => offer.kind)).toEqual([...Array(5).fill("COSMETIC"), "BOOSTER", "WEEKLY_CARD"]);
    expect(offers.map((offer) => offer.position)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(offers[5]).toMatchObject({ itemId: "tcg-booster", priceXp: 150 });
    expect(offers[6]).toMatchObject({ itemId: expect.stringMatching(/^id-leg-/), priceXp: 1_500 });
    expect(rejected).toEqual([]);
  });

  it("aucune Légendaire disponible : 6 offres, sans carte", () => {
    expect(plan({ cards: [] }).offers.map((offer) => offer.kind)).toEqual([...Array(5).fill("COSMETIC"), "BOOSTER"]);
  });

  it("prix de rotation = prix permanent, pour CHAQUE article vendu dans les deux boutiques (les auras n'ont que la rotation)", () => {
    const catalogue: ShopOfferInput[] = SHOP_COSMETIC_POOL.map((item, position) => ({ weekKey: "2027-W01", kind: "COSMETIC", itemId: item.id, position }));
    const { offers } = plan({ catalogue });
    expect(offers).toHaveLength(SHOP_COSMETIC_POOL.length);
    for (const offer of offers) {
      const cosmetic = getProfileCosmetic(offer.itemId);
      if (cosmetic && isRotationOnly(cosmetic)) {
        expect(profileShopPrice(offer.itemId), offer.itemId).toBeNull();
        expect(offer.priceXp, offer.itemId).toBeGreaterThan(0);
        continue;
      }
      const permanent = getProfileCosmetic(offer.itemId) ? profileShopPrice(offer.itemId) : getShopItem(offer.itemId)!.price;
      expect(offer.priceXp, offer.itemId).toBe(permanent);
    }
  });

  it("semaine manuelle : remplace TOUTE la semaine, sans complément ; les autres semaines restent automatiques", () => {
    const catalogue: ShopOfferInput[] = [
      { weekKey: "2027-W01", kind: "WEEKLY_CARD", itemId: "leg-b", position: 1 },
      { weekKey: "2027-W01", kind: "COSMETIC", itemId: "color-mint", position: 0 },
    ];
    expect(plan({ catalogue }).offers).toEqual([
      { weekKey: "2027-W01", kind: "COSMETIC", itemId: "color-mint", priceXp: 200, position: 0 },
      { weekKey: "2027-W01", kind: "WEEKLY_CARD", itemId: "id-leg-b", priceXp: 1_500, position: 1 },
    ]);
    expect(plan({ weekKey: "2027-W02", catalogue }).offers).toHaveLength(7);
  });

  it("bannière saisie à la main : rejetée, le reste de la semaine est gardé", () => {
    const catalogue: ShopOfferInput[] = [{ weekKey: "2027-W01", kind: "COSMETIC", itemId: "color-mint", position: 0 }, { weekKey: "2027-W01", kind: "COSMETIC", itemId: "banner-aurora", position: 1 }];
    const { offers, rejected } = plan({ catalogue });
    expect(offers.map((offer) => offer.itemId)).toEqual(["color-mint"]);
    expect(rejected).toEqual(["banner-aurora"]);
  });

  it("carte manuelle non éligible : rejetée, sans carte de remplacement", () => {
    const cards = [...CARDS, card("mythe", { rarity: "MYTHIC" }), card("off", { active: false }), card("exclu", { metadata: { exclusive: true } })];
    for (const code of ["mythe", "off", "exclu", "inconnue"]) {
      const catalogue: ShopOfferInput[] = [{ weekKey: "2027-W01", kind: "BOOSTER", itemId: "tcg-booster", position: 0 }, { weekKey: "2027-W01", kind: "WEEKLY_CARD", itemId: code, position: 1 }];
      const { offers, rejected } = plan({ catalogue, cards });
      expect(offers.map((offer) => offer.kind), code).toEqual(["BOOSTER"]);
      expect(rejected).toEqual([code]);
    }
  });
});

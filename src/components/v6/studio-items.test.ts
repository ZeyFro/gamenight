import { describe, expect, it } from "vitest";
import { PROFILE_COSMETICS, farFloorTitleIds, isAwaitingRule, isRotationOnly } from "@/lib/profile-cosmetics";
import type { ShopCurrentOffer } from "@/lib/shop/screen-reads";
import { buildStudioItems, shelfFromView, studioTabs, UNAVAILABLE_HINT, type StudioInput } from "./studio-items";

const offer = (itemId: string, extra: Partial<ShopCurrentOffer> = {}): ShopCurrentOffer => ({
  id: `offre-${itemId}`, kind: "COSMETIC", itemId, typeLabel: "Aura", name: itemId, description: "", rarity: null, priceXp: 321,
  cosmetic: { itemId, cosmeticKind: "FRAME_FX", typeLabel: "Aura", name: itemId, description: "", value: null }, card: null,
  owned: false, purchased: 0, limit: 1, affordable: true, buyBlocker: null, ...extra,
});
const week = (...offers: ShopCurrentOffer[]) => ({ current: { weekKey: "2030-W01", endsAt: "2030-01-07T00:00:00.000Z", msRemaining: 1, offers } });
const build = (input: Partial<StudioInput> = {}) => {
  const items = buildStudioItems({ customizationOpen: true, week: null, ownedIds: new Set(), equipped: {}, isClosedReward: () => false, ...input });
  return { items, get: (id: string) => items.find((item) => item.id === id) };
};

describe("rayons de la boutique V6", () => {
  it("rayon fermé par le grade : plus de prix ni d'offre, l'essai reste ; ce qui est à soi ne change pas", () => {
    const closedShelf = (kind: string) => (kind === "NAME_STYLE" || kind === "FRAME_FX" ? { grade: "Or", level: 10 } : null);
    const { items, get } = build({ closedShelf, week: week(offer("aura-prisme")), ownedIds: new Set(["name-aurora"]), equipped: { NAME_STYLE: "name-aurora" } });
    for (const id of ["name-lagoon", "aura-prisme", "aura-aube"]) expect(get(id), id).toMatchObject({ status: "locked", price: null, offer: null, milestone: "Grade Or" });
    expect(get("name-lagoon")?.hint).toBe("S’ouvre au grade Or (niveau 10). Tu peux déjà l’essayer.");
    expect(get("name-aurora")).toMatchObject({ status: "worn" });
    expect(get("font-arcade")).toMatchObject({ status: "sale", price: 550 });
    expect(get("aura-orage")).toMatchObject({ status: "earn" });
    expect(studioTabs(items, closedShelf).filter((tab) => tab.locked).map((tab) => tab.id)).toEqual(["auras", "pseudos"]);
    expect(studioTabs(items).every((tab) => tab.locked === null)).toBe(true);
  });

  it("article permanent : en vente à son prix ; possédé puis porté, plus aucun prix", () => {
    expect(build().get("name-lagoon")).toMatchObject({ status: "sale", price: 400, offer: null });
    expect(build({ ownedIds: new Set(["name-lagoon"]) }).get("name-lagoon")).toMatchObject({ status: "owned", price: null, canEquip: true });
    expect(build({ ownedIds: new Set(["name-lagoon"]), equipped: { NAME_STYLE: "name-lagoon" } }).get("name-lagoon")).toMatchObject({ status: "worn", price: null });
  });

  it("aura de la semaine : le prix et l'offre viennent du serveur ; les autres s'essaient sans prix", () => {
    const { get } = build({ week: week(offer("aura-prisme")) });
    expect(get("aura-prisme")).toMatchObject({ status: "sale", price: 321, inWeek: true, offer: { id: "offre-aura-prisme", purchased: 0, limit: 1 } });
    expect(get("aura-aube")).toMatchObject({ status: "later", price: null, offer: null });
  });

  it("rotation éteinte : aucune aura de rotation n'est annoncée, sauf à qui la possède", () => {
    const { items, get } = build({ ownedIds: new Set(["aura-aube"]) });
    expect(items.some((item) => item.status === "later" || item.inWeek)).toBe(false);
    for (const item of PROFILE_COSMETICS.filter((entry) => isRotationOnly(entry) && entry.id !== "aura-aube")) expect(get(item.id), item.id).toBeUndefined();
    expect(get("aura-aube")).toMatchObject({ status: "owned" });
  });

  it("règle pas encore décidée : rien n'est promis ; avec une règle, la vraie condition s'affiche", () => {
    const { get } = build();
    for (const item of PROFILE_COSMETICS) {
      if (item.acquisition.mode === "SHOP" || farFloorTitleIds(new Set()).has(item.id)) continue;
      expect(get(item.id), item.id).toMatchObject(isAwaitingRule(item) ? { status: "unavailable", hint: UNAVAILABLE_HINT, price: null } : { status: "earn", hint: item.acquisition.hint, price: null });
    }
  });

  it("pièces de la Tour : l'étage est écrit tant qu'elles ne sont pas gagnées, puis plus rien", () => {
    expect(build().get("name-engraved")).toMatchObject({ status: "earn", milestone: "Étage 40 de la Tour", price: null });
    expect(build({ ownedIds: new Set(["name-engraved"]) }).get("name-engraved")).toMatchObject({ status: "owned", hint: null });
  });

  it("titres d'étage : après les autres titres, et seul le prochain à gagner est annoncé (#1158)", () => {
    const titles = (owned: string[] = []) => build({ ownedIds: new Set(owned) }).items.filter((item) => item.kind === "PROFILE_TITLE");
    const floors = (owned?: string[]) => titles(owned).filter((item) => item.id.startsWith("ptitle-etage-")).map((item) => [item.name, item.status]);
    expect(floors()).toEqual([["Premier de cordée", "earn"]]);
    expect(floors(["ptitle-etage-110", "ptitle-etage-120"])).toEqual([["Premier de cordée", "owned"], ["Souffle d’altitude", "owned"], ["Franchisseur de brumes", "earn"]]);
    expect(titles().at(-1)?.id).toBe("ptitle-etage-110");
    expect(titles().find(({ id }) => !id.startsWith("theme-"))?.id).toBe("ptitle-climber");
  });

  it("album fermé : la récompense est tue, sauf pour qui l'a déjà", () => {
    const isClosedReward = (item: { id: string }) => item.id === "ptitle-album";
    expect(build({ isClosedReward }).get("ptitle-album")).toBeUndefined();
    expect(build({ isClosedReward, ownedIds: new Set(["ptitle-album"]) }).get("ptitle-album")).toMatchObject({ status: "owned" });
  });

  it("objets retirés de la vente : jamais proposés, mais leurs possesseurs les portent et les retirent", () => {
    const retired = ["banner-aurora", "banner-nebula", "frame-pulse", "frame-orbit"];
    for (const id of retired) {
      expect(build().get(id), id).toBeUndefined();
      expect(build({ ownedIds: new Set([id]) }).get(id), id).toMatchObject({ status: "owned", canEquip: true, price: null });
    }
  });

  it("anciens titres et couleurs : visibles si possédés ou dans la semaine ; toute la boutique quand la personnalisation est éteinte", () => {
    expect(build().get("title-strategist")).toBeUndefined();
    expect(build({ ownedIds: new Set(["title-strategist"]), equipped: { TITLE: "title-strategist" } }).get("title-strategist")).toMatchObject({ status: "worn", tab: "titres", canEquip: true });
    expect(build({ week: week(offer("color-mint")) }).get("color-mint")).toMatchObject({ status: "sale", price: 321, inWeek: true });
    expect(build({ customizationOpen: false }).get("title-strategist")).toMatchObject({ status: "sale" });
  });

  it("choix en pause (C089) : il reste visible et peut être retiré", () => {
    expect(build({ equipped: { FRAME_FX: "frame-nitro" } }).get("frame-nitro")).toMatchObject({ status: "paused", canEquip: true, price: null });
  });

  it("personnalisation éteinte : rien de nouveau n'est vendu, les objets acquis restent montrés sans pouvoir être changés", () => {
    const { items, get } = build({ customizationOpen: false, ownedIds: new Set(["aura-aube"]) });
    expect(get("name-lagoon")).toBeUndefined();
    expect(get("aura-aube")).toMatchObject({ status: "owned", canEquip: false });
    expect(items.filter((item) => item.status === "sale").every((item) => ["TITLE", "COLOR", "FRAME"].includes(item.kind))).toBe(true);
  });

  it("booster : compteur de la semaine, puis « acheté » une fois la limite atteinte", () => {
    const booster = offer("tcg-booster", { kind: "BOOSTER", cosmetic: null, limit: 3 });
    expect(build({ week: week({ ...booster, purchased: 1 }) }).get(booster.id)).toMatchObject({ kind: "WEEKLY_EXTRA", status: "sale", offer: { purchased: 1, limit: 3 } });
    expect(build({ week: week({ ...booster, purchased: 3 }) }).get(booster.id)).toMatchObject({ status: "sold", price: null });
    const buyBlocker = { code: "no_cards" as const, message: "Les cartes arrivent bientôt." };
    expect(build({ week: week({ ...booster, buyBlocker }) }).get(booster.id)).toMatchObject({ status: "soon", price: booster.priceXp, hint: buyBlocker.message });
  });

  it("n'affiche que les rayons qui contiennent quelque chose, et aucun article en double", () => {
    expect(studioTabs(build().items).map(({ label }) => label)).toEqual(["Auras", "Couleurs", "Polices", "Titres", "Effets", "Thèmes"]);
    expect(studioTabs([])).toEqual([]);
    const ids = build({ week: week(offer("aura-prisme")) }).items.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("Vitrine du profil", () => {
  const tabs = ["auras", "pseudos", "titres", "polices", "effets"].map(id => ({ id }));
  it.each(tabs)("ouvre directement le rayon $id", ({ id }) => {
    expect(shelfFromView(id, tabs)).toBe(id);
  });
  it("préserve les filtres existants et ignore les rayons absents", () => {
    for (const view of [undefined, "moi", "semaine", "inconnu"]) expect(shelfFromView(view, tabs)).toBeUndefined();
    expect(shelfFromView("titres", [])).toBeUndefined();
  });
});

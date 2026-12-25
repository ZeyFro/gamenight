import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { buildIdentity } from "@/lib/identity";
import type { ShopCurrentOffer, ShopInventoryEntry, WeeklyShopScreen } from "@/lib/shop/screen-reads";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/profil/boutique/rotation-actions", () => ({ buyShopOfferAction: vi.fn(), equipShopCosmeticAction: vi.fn(), unequipShopCosmeticAction: vi.fn() }));
import { WeeklyShop } from "./WeeklyShop";

const cosmetic = { itemId: "aura-aube", cosmeticKind: "FRAME_FX" as const, typeLabel: "Aura", name: "Aube", description: "Soleil.", value: null };
const offer: ShopCurrentOffer = {
  id: "o1", kind: "COSMETIC", itemId: "aura-aube", typeLabel: "Aura", name: "Aube", description: "Soleil.", rarity: null, priceXp: 400, cosmetic, card: null,
  owned: false, purchased: 0, limit: 1, affordable: true, buyBlocker: null,
};
const identity = buildIdentity({ user: { discordName: "Moi", discordAvatar: null, bannerUrl: null, xpLifetime: 0 }, presentation: null, equipped: null });
const render = (offers: ShopCurrentOffer[], inventory: ShopInventoryEntry[] = []) => {
  const screen: WeeklyShopScreen = {
    xpBalance: 500, current: { weekKey: "2030-W01", endsAt: "2030-01-07T00:00:00.000Z", msRemaining: 90 * 60_000, offers },
    next: { weekKey: "2030-W02", startsAt: "2030-01-07T00:00:00.000Z", notice: "Aperçu", offers: [] }, inventory, equipped: [],
  };
  return renderToStaticMarkup(<WeeklyShop screen={screen} identity={identity} />);
};

describe("boutique de la semaine", () => {
  it("montre solde, temps restant, prix, rareté et l'aura essayée derrière la photo", () => {
    const html = render([offer]);
    expect(html).toContain("500 XP");
    expect(html).toContain("1 h 30 min");
    expect(html).toContain("Aura · Commune");
    expect(html).toContain('aria-label="Aube, Aura, 400 XP"');
    expect(html).toContain("aura-aube");
  });

  it("rien n'est vendu avant un choix, et un article possédé n'affiche plus son prix", () => {
    expect(render([offer])).not.toContain("Acheter ·");
    const owned = render([{ ...offer, owned: true, buyBlocker: { code: "already_owned", message: "Tu possèdes déjà cet article." } }], [{ ...cosmetic, source: "EARNED", acquiredAt: null, equipped: false, canEquip: true }]);
    expect(owned).toContain('aria-label="Aube, Aura, Possédé"');
    expect(owned).toContain("À moi · 1");
  });

  it("booster : compteur de la semaine tant que la limite n'est pas atteinte", () => {
    const booster: ShopCurrentOffer = { ...offer, id: "o2", kind: "BOOSTER", itemId: "tcg-booster", typeLabel: "Booster", name: "Booster de cartes", priceXp: 150, cosmetic: null, purchased: 1, limit: 3 };
    expect(render([booster])).toContain('aria-label="Booster de cartes, Booster, 150 XP · 1/3"');
    expect(render([{ ...booster, purchased: 3 }])).toContain('aria-label="Booster de cartes, Booster, Acheté"');
    expect(render([{ ...booster, buyBlocker: { code: "no_cards", message: "Les cartes arrivent bientôt." } }])).toContain('aria-label="Booster de cartes, Booster, Bientôt"');
  });

  it("semaine sans offre : message, pas de grille vide", () => {
    expect(render([])).toContain("Aucune offre pour le moment.");
  });
});

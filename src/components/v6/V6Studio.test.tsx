// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildIdentity } from "@/lib/identity";

const mocks = vi.hoisted(() => ({
  buyItem: vi.fn(), equipItem: vi.fn(), buyOffer: vi.fn(), equip: vi.fn(), unequip: vi.fn(), save: vi.fn(), success: vi.fn(), error: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  unstable_rethrow: (error: unknown) => { if ((error as { digest?: string })?.digest?.startsWith("NEXT_REDIRECT")) throw error; },
}));
vi.mock("sonner", () => ({ toast: { success: mocks.success, error: mocks.error } }));
vi.mock("@/app/profil/boutique/actions", () => ({ buyShopItemAction: mocks.buyItem, equipShopItemAction: mocks.equipItem }));
vi.mock("@/app/profil/boutique/rotation-actions", () => ({ buyShopOfferAction: mocks.buyOffer, equipShopCosmeticAction: mocks.equip, unequipShopCosmeticAction: mocks.unequip }));
vi.mock("@/app/profil/personnalisation/actions", () => ({ saveCustomizationAction: mocks.save }));

import { buildStudioItems, studioTabs, type StudioInput } from "./studio-items";
import { V6Studio, type V6StudioProps } from "./V6Studio";

const identity = buildIdentity({ user: { discordName: "Joueuse", discordAvatar: null, bannerUrl: null, xpLifetime: 0 }, presentation: null, equipped: null });
const offer = {
  id: "o1", kind: "COSMETIC" as const, itemId: "aura-prisme", typeLabel: "Aura", name: "Prisme", description: "", rarity: null, priceXp: 750, card: null,
  cosmetic: { itemId: "aura-prisme", cosmeticKind: "FRAME_FX" as const, typeLabel: "Aura", name: "Prisme", description: "", value: null },
  owned: false, purchased: 0, limit: 1, affordable: true, buyBlocker: null,
};
const show = (input: Partial<StudioInput> = {}, props: Partial<V6StudioProps> = {}) => {
  const items = buildStudioItems({ customizationOpen: true, week: { current: { weekKey: "w", endsAt: "", msRemaining: 0, offers: [offer] } }, ownedIds: new Set(), equipped: {}, isClosedReward: () => false, ...input });
  return render(<V6Studio identity={identity} balance={1000} items={items} tabs={studioTabs(items)} weekEndsAt={Date.now() + 90 * 60_000} renderedAt={Date.now()} rotationOpen initialFilter="all" notice={null} {...props} />);
};
const tile = (name: RegExp) => screen.getByRole("button", { name });
const redirected = () => Promise.reject(Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;push;/profil/boutique" }));
const sent = (mock: ReturnType<typeof vi.fn>) => Object.fromEntries(mock.mock.calls[0][0] as FormData);

describe("boutique V6", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() }));
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("essayer n'appelle rien ; acheter demande une confirmation, et « Annuler » n'achète pas", async () => {
    const user = userEvent.setup();
    show();
    await user.click(tile(/^Cette semaine.*Prisme/));
    await user.click(tile(/^Couleurs$/));
    await user.click(tile(/Lagon/));
    expect(tile(/Annuler l’essai \(2\)/)).toBeTruthy();
    await user.click(tile(/^Acheter Lagon pour 400.XP$/));
    expect(screen.getByRole("dialog", { name: "Acheter Lagon ?" }).textContent).toContain("Il te restera 600 XP");
    await user.click(tile(/^Annuler$/));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    for (const action of [mocks.buyItem, mocks.buyOffer, mocks.equip, mocks.save]) expect(action).not.toHaveBeenCalled();
  });

  it("bouton d'achat : « Acheter · 12 500 XP », sans coupure possible dans le prix", async () => {
    const user = userEvent.setup();
    show({ week: { current: { weekKey: "w", endsAt: "", msRemaining: 0, offers: [{ ...offer, priceXp: 12_500 }] } } }, { balance: 20_000 });
    await user.click(tile(/Prisme/));
    const button = tile(/^Acheter Prisme pour 12.500.XP$/).cloneNode(true) as HTMLElement;
    button.querySelector(".sr-only")!.remove();
    expect(button.textContent).toMatch(/^Acheter · 12[\u00a0\u202f]500\u00a0XP$/);
  });

  it("double clic sur « Confirmer » : un seul appel, avec le nombre affiché", async () => {
    let finish: (result: { ok: true }) => void = () => {};
    mocks.buyOffer.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const user = userEvent.setup();
    show();
    await user.click(tile(/Prisme/));
    await user.click(tile(/^Acheter Prisme pour 750.XP$/));
    await user.dblClick(tile(/^Confirmer$/));
    expect(mocks.buyOffer.mock.calls).toEqual([[{ offerId: "o1", alreadyPurchased: 0 }]]);
    finish({ ok: true });
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith("Prisme est à toi."));
  });

  it("article retiré de la semaine entre-temps : le refus du serveur est montré, aucun succès", async () => {
    mocks.buyOffer.mockResolvedValue({ ok: false, reason: "refused", error: "Cette offre n'est plus en vente." });
    const user = userEvent.setup();
    show();
    await user.click(tile(/Prisme/));
    await user.click(tile(/^Acheter Prisme pour 750.XP$/));
    await user.click(tile(/^Confirmer$/));
    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith("Cette offre n'est plus en vente."));
    expect(mocks.success).not.toHaveBeenCalled();
  });

  it("réseau coupé : aucun succès annoncé, et le bouton redevient utilisable", async () => {
    mocks.buyOffer.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const user = userEvent.setup();
    show();
    await user.click(tile(/Prisme/));
    await user.click(tile(/^Acheter Prisme pour 750.XP$/));
    await user.click(tile(/^Confirmer$/));
    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith(expect.stringContaining("Connexion perdue")));
    expect(mocks.success).not.toHaveBeenCalled();
    await waitFor(() => expect(tile(/^Acheter Prisme pour 750.XP$/)).toHaveProperty("disabled", false));
  });

  it("solde insuffisant ou aura absente de la semaine : aucun bouton d'achat", async () => {
    const user = userEvent.setup();
    show({}, { balance: 100 });
    await user.click(tile(/Prisme/));
    expect(screen.getByText("Il te manque 650 XP.")).toBeTruthy();
    await user.click(tile(/Aube/));
    expect(screen.queryByRole("button", { name: /^Acheter/ })).toBeNull();
  });

  it("booster sans aucune carte tirable : le bouton est là, inactif, avec la raison", async () => {
    const user = userEvent.setup();
    const booster = { ...offer, kind: "BOOSTER" as const, itemId: "tcg-booster", typeLabel: "Booster", name: "Booster de cartes", priceXp: 150, cosmetic: null, limit: 3, buyBlocker: { code: "no_cards" as const, message: "Les cartes arrivent bientôt." } };
    show({ week: { current: { weekKey: "w", endsAt: "", msRemaining: 0, offers: [booster] } } }, { initialFilter: "week" });
    await user.click(tile(/Booster de cartes/));
    expect(screen.getByText("Les cartes arrivent bientôt.")).toBeTruthy();
    expect(tile(/^Acheter Booster de cartes/)).toHaveProperty("disabled", true);
    await user.click(tile(/^Acheter Booster de cartes/));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("rotation éteinte : ni compte à rebours ni filtre, et porter n'envoie que le choix concerné", async () => {
    mocks.save.mockImplementation(redirected);
    const user = userEvent.setup();
    show({ week: null, ownedIds: new Set(["name-lagoon"]) }, { weekEndsAt: null, rotationOpen: false });
    expect(screen.queryByText(/Nouvelle sélection/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Cette semaine" })).toBeNull();
    await user.click(tile(/^Couleurs$/));
    await user.click(tile(/Lagon/));
    await user.click(tile(/^Porter$/));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
    expect(sent(mocks.save)).toEqual({ only: "nameStyleId", nameStyleId: "name-lagoon" });
    expect(mocks.error).not.toHaveBeenCalled();
  });

  it("anciens objets : un ancien titre porté se retire par l'action historique", async () => {
    mocks.equipItem.mockImplementation(redirected);
    const user = userEvent.setup();
    show({ week: null, ownedIds: new Set(["title-strategist"]), equipped: { TITLE: "title-strategist" } }, { weekEndsAt: null, rotationOpen: false, initialFilter: "mine" });
    await user.click(tile(/Stratège/));
    await user.click(tile(/^Retirer$/));
    await waitFor(() => expect(mocks.equipItem).toHaveBeenCalledTimes(1));
    expect(sent(mocks.equipItem)).toEqual({ kind: "TITLE", itemId: "" });
  });

  it("personnalisation éteinte : un objet acquis n'offre ni « Porter » ni « Retirer »", async () => {
    const user = userEvent.setup();
    show({ customizationOpen: false, week: null, ownedIds: new Set(["aura-aube"]) }, { weekEndsAt: null, rotationOpen: false });
    await user.click(tile(/Aube/));
    expect(screen.queryByRole("button", { name: /^(Porter|Retirer)$/ })).toBeNull();
    expect(screen.getByText(/n’est pas ouverte pour le moment/)).toBeTruthy();
  });

  const discord = "https://cdn.discordapp.com/avatars/1/a_abc.gif";
  const photos = () => [...document.querySelectorAll<HTMLImageElement>("img.aura-portrait-photo")].map((image) => decodeURIComponent(image.src));

  it("photo Discord dans l'essayage et les tuiles : GIF animé, ou la même photo figée si les animations sont réduites", () => {
    show({}, { identity: { ...identity, avatar: discord } });
    expect(photos().length).toBeGreaterThan(5);
    expect(photos().every((src) => src.includes("a_abc.gif"))).toBe(true);
    const stills = [...document.querySelectorAll<HTMLSourceElement>("picture:has(> img.aura-portrait-photo) > source")];
    expect(stills).toHaveLength(photos().length);
    expect(stills.every((source) => source.media === "(prefers-reduced-motion: reduce)" && decodeURIComponent(source.srcset).includes("a_abc.png"))).toBe(true);
  });

  it("photo injoignable : les initiales la remplacent partout ; sans photo, aucune image", () => {
    show({}, { identity: { ...identity, avatar: discord } });
    document.querySelectorAll("img.aura-portrait-photo").forEach((image) => fireEvent.error(image));
    expect(photos()).toEqual([]);
    expect(document.querySelectorAll(".aura-portrait-photo").length).toBeGreaterThan(5);
  });

  it("bannière importée : visible dans l'essayage et les cartes miniatures, et l'on prévient qu'elle passe devant un thème", async () => {
    const user = userEvent.setup();
    show({}, { identity: { ...identity, bannerUrl: "https://static.klipy.com/b.gif" } });
    expect(document.querySelector(".v6-try img.gn-identity-banner")).toBeTruthy();
    await user.click(tile(/^Thèmes$/));
    expect(document.querySelectorAll(".v6-tiles img.gn-identity-banner").length).toBeGreaterThan(0);
    await user.click(document.querySelector<HTMLElement>(".v6-tile")!);
    expect(screen.getByText(/Ta bannière importée passe devant/)).toBeTruthy();
  });

  // Téléphone : sous l’essayage collé en haut, tout ce qui est dans le rayon finit caché. Le compte à rebours est au-dessus.
  it("« Nouvelle sélection dans… » est dans l’en-tête, hors de portée de l’aperçu collé", () => {
    show();
    const countdown = screen.getByText(/Nouvelle sélection dans/);
    expect(countdown.closest("header.v6-title")).toBeTruthy();
    expect(countdown.closest(".v6-studio")).toBeNull();
  });

  // Le rendu réel (halo entier, six onglets visibles) se vérifie au navigateur ; ici, on garde les surcharges de v6.css.
  it("la case ne confine pas sa peinture, l'image si ; onglets en rangées de trois quand le rayon est étroit", () => {
    const css = readFileSync("src/components/v6/v6-boutique.css", "utf8");
    expect(css).toMatch(/\.v6-shop-item \{[^}]*content-visibility: visible/);
    expect(css).toMatch(/\.v6-shop-item \.v6-object \{[^}]*content-visibility: auto/);
    expect(css).toMatch(/@container \(width < 524px\) \{\s*html\.gn-v5 \.v6-shelf \.v6-tabs \{ display: grid;[^}]*minmax\(30%, 1fr\)/);
    show();
    expect(document.querySelectorAll(".v6-tiles > li:not(.v6-shop-item)")).toHaveLength(0);
    expect(document.querySelector(".v6-shelf .v6-tabs")).toBeTruthy();
  });
});

describe("aperçu de la boutique sur téléphone", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() }));
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("se réduit une fois collé en haut et défilé, puis reprend sa taille en remontant", () => {
    show();
    const aside = screen.getByRole("complementary", { name: "Essayage" });
    let top = 300;
    Object.defineProperty(aside, "offsetHeight", { get: () => (aside.hasAttribute("data-compact") ? 64 : 200) });
    aside.parentElement!.getBoundingClientRect = () => ({ top } as DOMRect);
    const scrollTo = (value: number) => { top = value; fireEvent.scroll(window); };
    scrollTo(72); // vient de se coller : encore en grand
    expect(aside.hasAttribute("data-compact")).toBe(false);
    scrollTo(-100);
    expect(aside.hasAttribute("data-compact")).toBe(true);
    // La place libérée est rendue au rayon : la page ne saute pas.
    expect(aside.parentElement!.style.getPropertyValue("--v6-try-freed")).toBe("136px");
    scrollTo(72);
    expect(aside.hasAttribute("data-compact")).toBe(false);
    expect(aside.parentElement!.style.getPropertyValue("--v6-try-freed")).toBe("0px");
  });
});

it("téléphone : pas d'ancrage de défilement dans la boutique, sinon la page revient en boucle quand l'essayage se réduit", () => {
  // jsdom ne fait pas défiler : la règle est gardée ici, le comportement a été essayé dans Chromium (molette et doigt).
  expect(readFileSync("src/components/v6/v6-boutique.css", "utf8")).toContain("html.gn-v5 .v6-studio { overflow-anchor: none; }");
});

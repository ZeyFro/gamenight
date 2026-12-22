// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OwnedCard, ProfileCardsScreen, WorkshopScreen, XpBoostScreen } from "@/lib/tcg/screen-reads";

const mocks = vi.hoisted(() => ({ recycle: vi.fn(), craft: vi.fn(), boost: vi.fn(), avatar: vi.fn(), clear: vi.fn(), showcase: vi.fn(), refresh: vi.fn() }));
vi.mock("@/app/cartes/actions", () => ({
  recycleCardAction: mocks.recycle, craftCardAction: mocks.craft, activateXpBoostAction: mocks.boost,
  setAvatarCardAction: mocks.avatar, clearAvatarCardAction: mocks.clear, setShowcaseAction: mocks.showcase,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
import { CardShowcase } from "./CardShowcase";
import { ProfileCardsEditor } from "./ProfileCardsEditor";
import { WorkshopView } from "./WorkshopView";
import { XpBoostPanel } from "./XpBoostPanel";

const card = (id: string, extra: Partial<OwnedCard> = {}): OwnedCard => ({
  cardId: id, code: id, name: `Carte ${id}`, rarity: "RARE", setCode: "zz", game: "Jeu fictif", number: 1, image: null, imageAlt: id, quote: null,
  exclusive: false, quantity: 4, spare: 3, recyclable: true, retired: false, ...extra,
});
const workshop: WorkshopScreen = {
  scales: [{ rarity: "RARE", fragments: 65, recycleGain: 5, craftCost: 50 }], raritiesWithoutScale: ["MYTHIC", "SUMMIT"],
  recyclable: [{ ...card("a"), fragmentsPerCopy: 5 }],
  craft: [
    { key: "vide", name: "Jeu bloqué", missingExclusive: 1, rarities: [{ rarity: "RARE", missing: 0, cost: 50, fragments: 65, blocker: { code: "nothing_missing", message: "Rien ne manque ici." } }] },
    { key: "zz", name: "Jeu fictif", missingExclusive: 0, rarities: [{ rarity: "RARE", missing: 3, cost: 50, fragments: 65, blocker: null }] },
  ],
  missing: { total: 4, exclusive: 1, byRarity: [] },
};
const dialog = () => screen.getByRole("dialog");
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
/** Deux clics dans le même geste, avant tout nouveau rendu. */
const doubleClick = (node: HTMLElement) => act(async () => { node.click(); node.click(); });

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("fabrication", () => {
  const made = { ok: true, card: card("neuve", { name: "La Surprise" }), cost: 50, fragments: 15 };

  it("propose d'abord un jeu possible, explique un jeu bloqué", () => {
    render(<WorkshopView screen={workshop} albumOpen />);
    expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Jeu" }).value).toBe("zz");
    expect(button("Fabriquer une carte Rare").disabled).toBe(false);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "vide" } });
    expect(button("Fabriquer une carte Rare").disabled).toBe(true);
    expect(screen.getByText("Rien ne manque ici.")).toBeTruthy();
    expect(screen.getByText(/ne se fabriquent pas : il t'en manque 1 dans ce jeu/)).toBeTruthy();
  });

  it("annonce coût et solde, ne débite qu'après confirmation, une seule fois au double clic", async () => {
    mocks.craft.mockResolvedValue(made);
    render(<WorkshopView screen={workshop} albumOpen />);
    fireEvent.click(button("Fabriquer une carte Rare"));
    expect(mocks.craft).not.toHaveBeenCalled();
    expect(dialog().textContent).toMatch(/50 fragments de rareté Rare.*15 fragments.*parmi les 3/);
    await doubleClick(button("Fabriquer pour 50"));
    expect(mocks.craft.mock.calls).toEqual([[{ gameKey: "zz", rarity: "RARE" }]]);
    expect(within(dialog()).getByRole("status").textContent).toBe("Tu obtiens La Surprise, Rare.");
    expect(within(dialog()).getByRole("link", { name: "Voir dans l'album" }).getAttribute("href")).toBe("/cartes/album/zz");
    expect(document.activeElement?.textContent).toBe("Terminé");
  });

  it("album fermé : aucun lien vers lui", async () => {
    mocks.craft.mockResolvedValue(made);
    render(<WorkshopView screen={workshop} albumOpen={false} />);
    fireEvent.click(button("Fabriquer une carte Rare"));
    await doubleClick(button("Fabriquer pour 50"));
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("pendant l'attente, Échap ne ferme pas ; un refus s'affiche tel quel et relit la page", async () => {
    let answer: (value: unknown) => void = () => undefined;
    mocks.craft.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    render(<WorkshopView screen={workshop} albumOpen />);
    fireEvent.click(button("Fabriquer une carte Rare"));
    fireEvent.click(button("Fabriquer pour 50"));
    fireEvent(dialog(), new Event("cancel", { cancelable: true }));
    expect(dialog()).toBeTruthy();
    await act(async () => answer({ ok: false, reason: "refused", error: "Phrase du serveur." }));
    expect(screen.getByRole("alert").textContent).toBe("Phrase du serveur.");
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    expect(button("Fabriquer pour 50")).toBeTruthy();
  });

  it("réponse perdue : le dit, relit la page", async () => {
    mocks.craft.mockRejectedValue(new Error("réseau"));
    render(<WorkshopView screen={workshop} albumOpen />);
    fireEvent.click(button("Fabriquer une carte Rare"));
    await doubleClick(button("Fabriquer pour 50"));
    expect(screen.getByRole("alert").textContent).toContain("La réponse n'est pas arrivée");
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });
});

describe("recyclage", () => {
  it("annonce le gain, garde toujours un exemplaire, une seule demande au double clic", async () => {
    mocks.recycle.mockResolvedValue({ ok: true, recycled: 3, fragmentsGained: 15, rarity: "RARE", fragments: 80, copiesLeft: 1 });
    render(<WorkshopView screen={workshop} albumOpen />);
    fireEvent.click(button(/Carte a/));
    expect(button("Un de moins").disabled).toBe(true);
    fireEvent.click(button("Tous (3)"));
    expect(button("Un de plus").disabled).toBe(true);
    expect(dialog().textContent).toMatch(/\+15 fragments.*Il te restera 1 exemplaire/);
    await doubleClick(button("Recycler 3 doublons"));
    expect(mocks.recycle.mock.calls).toEqual([[{ cardId: "a", count: 3 }]]);
    expect(dialog().textContent).toMatch(/Tu as maintenant 80 fragments/);
  });

  it("rien à recycler, rien à fabriquer : phrases claires", () => {
    render(<WorkshopView screen={{ ...workshop, recyclable: [], craft: [] }} albumOpen />);
    expect(screen.getByText("Aucun doublon à recycler pour l'instant.")).toBeTruthy();
    expect(screen.getByText("Aucune carte à fabriquer pour l'instant.")).toBeTruthy();
  });

  it("carte partie après coup : le focus va au titre, pas en haut de page", async () => {
    mocks.recycle.mockResolvedValue({ ok: true, recycled: 1, fragmentsGained: 5, rarity: "RARE", fragments: 70, copiesLeft: 1 });
    const { rerender } = render(<WorkshopView screen={workshop} albumOpen />);
    button(/Carte a/).focus();
    fireEvent.click(button(/Carte a/));
    await doubleClick(button("Recycler 1 doublon"));
    rerender(<WorkshopView screen={{ ...workshop, recyclable: [] }} albumOpen />);
    fireEvent.click(button("Terminé"));
    expect(document.activeElement?.id).toBe("titre-recycler");
  });
});

describe("boost d'XP", () => {
  const at = new Date("2026-12-22T17:00:00Z");
  const boost: XpBoostScreen = {
    active: null, dailyCap: 2, usedToday: 1, remainingToday: 1, resetsAt: new Date("2026-12-22T23:00:00Z"), scale: [{ rarity: "RARE", percent: 10, durationMs: 3 * 3_600_000 }],
    usable: [{ ...card("a"), percent: 10, durationMs: 3 * 3_600_000 }], blocker: null,
  };

  it("prévient que le doublon est détruit, puis donne l'heure de fin", async () => {
    mocks.boost.mockResolvedValue({ ok: true, rarity: "RARE", percent: 10, startsAt: at, expiresAt: new Date("2026-12-22T20:00:00Z"), copiesLeft: 3 });
    render(<XpBoostPanel screen={boost} renderedAt={at} />);
    fireEvent.click(button(/Carte a/));
    expect(dialog().textContent).toMatch(/\+10 % d'XP pendant 3 h.*sera détruit.*dernier boost du jour/);
    await doubleClick(button("Activer le boost"));
    expect(mocks.boost.mock.calls).toEqual([[{ cardId: "a" }]]);
    expect(dialog().textContent).toContain("mardi 21:00");
  });

  it("boost actif : sa fin, et aucune carte proposée", () => {
    render(<XpBoostPanel renderedAt={at} screen={{ ...boost, active: { percent: 10, rarity: "RARE", startsAt: at, expiresAt: new Date("2026-12-22T20:00:00Z") }, blocker: { code: "boost_active", message: "Déjà actif." } }} />);
    expect(screen.getByText(/Actif jusqu'à mardi 21:00/)).toBeTruthy();
    expect(screen.getByText("Déjà actif.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("avatar et vitrine", () => {
  const profile: ProfileCardsScreen = { avatar: null, showcase: [card("a"), card("b")], showcaseMax: 3, eligible: [card("a"), card("b"), card("c"), card("d", { setCode: "yy", game: "Autre jeu" })] };
  const editor = (screenData = profile) => render(<ProfileCardsEditor screen={screenData} member={{ name: "Moi", discordAvatar: null }} />);
  const order = () => [...document.querySelectorAll("[data-card]")].map((node) => (node as HTMLElement).dataset.card);

  it("change l'ordre au clavier en gardant le focus, puis enregistre une fois", async () => {
    mocks.showcase.mockResolvedValue({ ok: true, showcaseCardIds: ["b", "a"] });
    editor();
    await doubleClick(button("Enregistrer la vitrine"));
    expect(mocks.showcase).not.toHaveBeenCalled();
    fireEvent.click(button("Avancer Carte b"));
    expect(order()).toEqual(["b", "a"]);
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Reculer Carte b");
    expect(screen.getByRole("status").textContent).toBe("Carte b : position 1 sur 2.");
    await doubleClick(button("Enregistrer la vitrine"));
    expect(mocks.showcase.mock.calls).toEqual([[{ cardIds: ["b", "a"] }]]);
    expect(screen.queryByText("Modifications non enregistrées.")).toBeNull();
  });

  it("ajoute une carte pas encore choisie, filtrée par jeu, 3 au plus ; en retire une", () => {
    editor();
    fireEvent.click(button("Ajouter une carte"));
    expect(within(dialog()).queryByRole("button", { name: /Carte a/ })).toBeNull();
    fireEvent.change(within(dialog()).getByRole("combobox"), { target: { value: "yy" } });
    expect(within(dialog()).queryByRole("button", { name: /Carte c/ })).toBeNull();
    fireEvent.click(within(dialog()).getByRole("button", { name: /Carte d/ }));
    expect(order()).toEqual(["a", "b", "d"]);
    expect(screen.queryByRole("button", { name: "Ajouter une carte" })).toBeNull();
    fireEvent.click(button("Retirer Carte a"));
    expect(order()).toEqual(["b", "d"]);
  });

  it("choisit une carte d'avatar, puis reprend l'avatar Discord", async () => {
    mocks.avatar.mockResolvedValue({ ok: true, avatarCardId: "c" });
    mocks.clear.mockResolvedValue({ ok: true });
    editor();
    fireEvent.click(button("Choisir une carte"));
    await doubleClick(within(dialog()).getByRole("button", { name: /Carte c/ }));
    expect(mocks.avatar.mock.calls).toEqual([[{ cardId: "c" }]]);
    expect(screen.queryByRole("dialog")).toBeNull();
    await doubleClick(button("Reprendre mon avatar Discord"));
    expect(mocks.clear).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Ton avatar Discord")).toBeTruthy();
  });

  it("un refus reste visible dans la fenêtre de choix", async () => {
    mocks.avatar.mockResolvedValue({ ok: false, reason: "refused", error: "Carte non possédée." });
    editor();
    fireEvent.click(button("Choisir une carte"));
    await doubleClick(within(dialog()).getByRole("button", { name: /Carte c/ }));
    expect(within(dialog()).getByRole("alert").textContent).toBe("Carte non possédée.");
  });

  it("aucune carte : une phrase, aucun bouton", () => {
    editor({ avatar: null, showcase: [], showcaseMax: 3, eligible: [] });
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("vitrine en lecture seule", () => {
  it("rien de choisi : rien du tout", () => {
    expect(render(<CardShowcase cards={{ avatar: null, showcase: [] }} />).container.innerHTML).toBe("");
  });
  it("avatar et vitrine dans l'ordre, sans aucun contrôle", () => {
    const { container } = render(<CardShowcase cards={{ avatar: card("a"), showcase: [card("c"), card("b")] }} />);
    expect(screen.getAllByRole("figure").map((node) => node.querySelector("figcaption")?.textContent)).toEqual(["Avatar", "Vitrine"]);
    expect(screen.getAllByRole("listitem").map((node) => node.textContent?.match(/Carte \w/)?.[0])).toEqual(["Carte c", "Carte b"]);
    expect(container.querySelector("button, a, input")).toBeNull();
  });
});

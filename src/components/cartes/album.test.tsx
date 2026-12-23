// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AlbumGame } from "@/lib/tcg/album-game-rules";
import type { AlbumRewardsScreen, OwnedCard } from "@/lib/tcg/screen-reads";
import { albumGameHref, missingSentence } from "./album-format";
import { AlbumCards } from "./AlbumCards";
import { AlbumGames } from "./AlbumGames";
import { AlbumRewards } from "./AlbumRewards";

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(cleanup);

const owned = (extra: Partial<OwnedCard> = {}): OwnedCard => ({
  cardId: "c1", code: "zz-1", name: "Le Gardien", rarity: "RARE", setCode: "zz", game: "Jeu fictif", number: 4, image: null, imageAlt: "Le Gardien",
  quote: "Nul ne passe.", exclusive: false, quantity: 3, spare: 2, recyclable: true, retired: false, ...extra,
});
const count = (own: number, total: number) => ({ owned: own, total, missing: total - own, percent: Math.floor((own * 100) / total) });
const game = (extra: Partial<AlbumGame> = {}): AlbumGame => ({
  key: "zz", name: "Jeu fictif", completion: count(3, 9), missingExclusive: 2, retiredOwned: 0,
  byRarity: [{ rarity: "COMMON", ...count(2, 5) }, { rarity: "RARE", ...count(1, 4) }], ...extra,
});

describe("ce qui manque : des nombres, en français", () => {
  it.each([
    [0, 0, "Complet : il ne te manque aucune carte."],
    [1, 0, "Il te manque 1 carte."],
    [1, 1, "Il te manque 1 carte, exclusive, à gagner par des exploits ou dans la Tour."],
    [2, 2, "Il te manque 2 cartes, toutes exclusives, à gagner par des exploits ou dans la Tour."],
    [6, 2, "Il te manque 6 cartes, dont 2 exclusives, à gagner par des exploits ou dans la Tour."],
  ])("%i manquantes dont %i exclusives", (missing, exclusive, text) => expect(missingSentence(missing, exclusive)).toBe(text));

  it("le lien d'un jeu encode sa clé", () => expect(albumGameHref("clé a/b")).toBe("/cartes/album/cl%C3%A9%20a%2Fb"));
});

describe("liste des jeux", () => {
  it("progression par jeu et par rareté, exclusives comptées", () => {
    render(<AlbumGames games={[game()]} />);
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("/cartes/album/zz");
    for (const text of ["3 sur 9 · 33 %", "Commune : 2 sur 5", "Rare : 1 sur 4", "6 manquantes, dont 2 exclusives"]) expect(link.textContent).toContain(text);
  });

  it("jeu complet, puis jeu entièrement hors catalogue", () => {
    render(<AlbumGames games={[game({ completion: count(9, 9), missingExclusive: 0 }), game({ key: "vieux", completion: { owned: 0, total: 0, missing: 0, percent: 0 }, byRarity: [], retiredOwned: 2 })]} />);
    const [full, old] = screen.getAllByRole("link");
    expect(full.textContent).toContain("Complet");
    expect(old.textContent).toContain("2 cartes hors catalogue");
    expect(old.textContent).not.toContain("Complet");
  });
});

describe("cartes d'un jeu", () => {
  const cards = [owned(), owned({ cardId: "c2", name: "Vieille Affiche", retired: true, recyclable: false, quantity: 1, spare: 0, quote: null })];

  it("montre une case par carte possédée, aucune pour celles qui manquent", () => {
    render(<AlbumCards rarities={game().byRarity} cards={cards} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    const rare = screen.getByRole("region", { name: "Rare" });
    expect(rare.textContent).toContain("1 sur 4 · 3 manquantes");
    expect(within(rare).getAllByRole("listitem")).toHaveLength(1);
    expect(within(screen.getByRole("region", { name: "Commune" })).queryAllByRole("listitem")).toHaveLength(0);
    expect(within(screen.getByRole("region", { name: "Hors catalogue" })).getByText("Vieille Affiche")).toBeTruthy();
  });

  it("ouvre la carte en grand, puis rend le focus à la carte", () => {
    render(<AlbumCards rarities={game().byRarity} cards={cards} />);
    const button = screen.getByRole("button", { name: /Le Gardien/ });
    button.focus();
    fireEvent.click(button);
    const dialog = screen.getByRole("dialog", { name: "Le Gardien" });
    expect(dialog.querySelector("blockquote")?.textContent).toBe("« Nul ne passe. »");
    expect(dialog.textContent).toContain("3 exemplaires");
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("explique une carte hors catalogue ou exclusive", () => {
    render(<AlbumCards rarities={[]} cards={[owned({ retired: true, exclusive: true })]} />);
    fireEvent.click(screen.getByRole("button", { name: /Le Gardien/ }));
    expect(screen.getByRole("dialog").textContent).toMatch(/exclusive : elle se gagne.*hors catalogue : tu la gardes/);
  });
});

describe("récompense d'un jeu complet", () => {
  const at = new Date("2026-12-22T10:00:00Z");
  const rewards = (obtainedAt: Date | null, missing = 0): AlbumRewardsScreen => ({
    completedGames: obtainedAt ? [{ key: "zz", name: "Jeu fictif", completedAt: obtainedAt, missing }] : [],
    badges: [{ id: "b", name: "Album complet", icon: "📖", description: "Un jeu complet.", rarity: "LEGENDARY", obtainedAt }],
    cosmetics: [{ id: "t", kind: "PROFILE_TITLE", name: "Maître de l'album", description: "Titre.", obtainedAt }, { id: "aura-poussiere-cosmique", kind: "FRAME_FX", name: "Poussière cosmique", description: "Aura.", obtainedAt }],
  });

  it("à gagner : le dit, sans lien vers le profil", () => {
    render(<AlbumRewards rewards={rewards(null)} customizationOpen />);
    expect(screen.getAllByText("À gagner")).toHaveLength(3);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("montre le vrai dessin de l’aura, obtenue ou non", () => {
    const { container } = render(<AlbumRewards rewards={rewards(null)} customizationOpen />);
    expect(container.querySelector('svg[data-aura="aura-poussiere-cosmique"]')).not.toBeNull();
    expect(container.querySelectorAll("svg[data-aura]")).toHaveLength(1);
  });

  it("gagnée : dates, jeu, cartes ajoutées depuis, lien seulement si la page existe", () => {
    const { container, rerender } = render(<AlbumRewards rewards={rewards(at, 2)} customizationOpen />);
    expect(screen.getAllByText("Obtenu le 22 décembre 2026")).toHaveLength(3);
    expect(container.textContent).toContain("2 cartes à trouver depuis");
    expect(screen.getByRole("link", { name: /Équiper/ }).getAttribute("href")).toBe("/profil/personnalisation");
    rerender(<AlbumRewards rewards={rewards(at)} customizationOpen={false} />);
    expect(screen.queryByRole("link", { name: /Équiper/ })).toBeNull();
  });
});

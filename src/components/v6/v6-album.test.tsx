// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AlbumGame } from "@/lib/tcg/album-game-rules";
import type { AlbumRewardsScreen, OwnedCard } from "@/lib/tcg/screen-reads";
import { defaultAlbumGame, V6AlbumPage } from "./V6AlbumPage";

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

const card = (id: string, extra: Partial<OwnedCard> = {}): OwnedCard => ({
  cardId: id, code: id, name: `Carte ${id}`, rarity: "COMMON", setCode: "zz", game: "Jeu fictif", number: 1, image: null, imageAlt: id,
  quote: null, exclusive: false, quantity: 1, spare: 0, recyclable: false, retired: false, ...extra,
});
const count = (owned: number, total: number) => ({ owned, total, missing: total - owned, percent: total ? Math.floor((owned * 100) / total) : 100 });
const game = (extra: Partial<AlbumGame> = {}): AlbumGame => ({
  key: "zz", name: "Jeu fictif", completion: count(2, 9), missingExclusive: 0, retiredOwned: 0,
  byRarity: [{ rarity: "COMMON", ...count(1, 5) }, { rarity: "RARE", ...count(1, 4) }], ...extra,
});
const cards = [card("a", { quantity: 3, spare: 2 }), card("b", { rarity: "RARE" }), card("vieille", { rarity: "RARE", retired: true })];
const show = (props: Partial<Parameters<typeof V6AlbumPage>[0]> = {}) => render(<V6AlbumPage game={game()} games={[game()]} cards={cards} cardsAvailable rewards={null} {...props} />);
const cardNames = () => screen.getAllByRole("button", { name: /^Carte / }).map((node) => node.getAttribute("aria-label")!.split(",")[0]);
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

it("les plus rares d'abord ; le hors catalogue est à part et ce qui manque reste un nombre", () => {
  const { container } = show();
  expect(cardNames()).toEqual(["Carte b", "Carte a", "Carte vieille"]);
  expect(within(screen.getByRole("region", { name: "Hors catalogue" })).getAllByRole("listitem")).toHaveLength(1);
  expect(container.textContent).toContain("2 / 9 cartes");
  expect(container.textContent).toContain("Encore 7 à trouver");
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
});

it("filtre par rareté et par doublons, jusqu'à la liste vide", () => {
  show();
  press(/^\d+\/\d+\s*Rare$/);
  expect(cardNames()).toEqual(["Carte b", "Carte vieille"]);
  press("Mes doublons");
  expect(screen.getByRole("status").textContent).toBe("0 carte affichée");
  expect(screen.getByRole("link", { name: "Ouvrir un booster" }).getAttribute("href")).toBe("/cartes");
  press(/^\d+\/\d+\s*Rare$/);
  expect(cardNames()).toEqual(["Carte a"]);
});

it("aucune carte tirable pour ce jeu : la liste vide n'invite pas à ouvrir un booster", () => {
  show({ cards: [], cardsAvailable: false });
  expect(screen.getByText("Aucune carte ici pour l’instant.")).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Ouvrir un booster" })).toBeNull();
});

it("ouvre une carte : exemplaires, lien vers l'atelier seulement s'il y a un doublon", () => {
  show();
  press(/^Carte a/);
  const dialog = screen.getByRole("dialog", { name: "Carte a" });
  expect(dialog.textContent).toContain("Commune · 3 exemplaires");
  expect(within(dialog).getByRole("link", { name: "Utiliser mes 2 doublons" }).getAttribute("href")).toBe("/cartes/atelier?outil=recycler");
  fireEvent(dialog, new Event("cancel", { cancelable: true }));
  press(/^Carte vieille/);
  expect(within(screen.getByRole("dialog")).queryByRole("link")).toBeNull();
  expect(screen.getByRole("dialog").textContent).toContain("hors catalogue");
});

it("choix du jeu : simple nom avec un seul jeu, liste avec progression sinon", () => {
  const { container, rerender } = show();
  expect(container.querySelector("details")).toBeNull();
  const other = game({ key: "autre jeu", name: "Autre", completion: count(4, 6) });
  rerender(<V6AlbumPage game={game()} games={[other, game()]} cards={cards} cardsAvailable rewards={null} />);
  const picker = container.querySelector("details")!;
  picker.open = true;
  const [first, second] = within(picker).getAllByRole("link");
  expect([first.getAttribute("href"), first.textContent]).toEqual(["/cartes/album/autre%20jeu", "Autre4/6"]);
  expect(second.getAttribute("aria-current")).toBe("page");
  fireEvent.keyDown(first, { key: "Escape" });
  expect(picker.open).toBe(false);
  expect(document.activeElement).toBe(picker.querySelector("summary"));
});

it("les récompenses d'album restent visibles, avec un raccourci quand le jeu est complété", () => {
  const badge = { id: "b1", icon: "★", name: "Collectionneur", description: "Un jeu complet", obtainedAt: null };
  const pending = { completedGames: [], badges: [badge], cosmetics: [] } as unknown as AlbumRewardsScreen;
  const { rerender } = show({ rewards: pending });
  expect(screen.getByText("Collectionneur")).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Voir ma récompense" })).toBeNull();
  const completed = { key: "zz", name: "Jeu fictif", completedAt: new Date("2026-12-01T12:00:00Z"), missing: 0 };
  rerender(<V6AlbumPage game={game({ completion: count(9, 9) })} games={[game()]} cards={cards} cardsAvailable rewards={{ ...pending, completedGames: [completed] } as AlbumRewardsScreen} />);
  expect(screen.getByText(/Album complet !/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Voir ma récompense" }).getAttribute("href")).toBe("#album-recompenses");
});

it("précise les exclusives manquantes ; un jeu sorti du catalogue n'est pas annoncé complet", () => {
  const { container, rerender } = show({ game: game({ missingExclusive: 2 }) });
  expect(container.textContent).toContain("Encore 7 à trouver, dont 2 exclusives");
  rerender(<V6AlbumPage game={game({ completion: count(0, 0), byRarity: [] })} games={[game()]} cards={[cards[2]]} cardsAvailable={false} rewards={null} />);
  expect(container.textContent).toContain("Ce jeu n’est plus au catalogue.");
  expect(container.textContent).not.toContain("Album complet");
});

it("jeu ouvert par défaut : celui qui a le plus de cartes possédées, puis le premier de la liste", () => {
  const [a, b, c] = [game({ key: "a", completion: count(1, 2) }), game({ key: "b", completion: count(5, 9) }), game({ key: "c", completion: count(5, 5) })];
  expect(defaultAlbumGame([a, b, c])?.key).toBe("b");
  expect(defaultAlbumGame([])).toBeUndefined();
});

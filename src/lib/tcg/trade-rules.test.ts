import { expect, it } from "vitest";
import { spareCopies } from "@/lib/tcg/duplicate-rules";
import { matchFriend, type StockCard } from "@/lib/tcg/trade-rules";

const card = (cardId: string, extra: Partial<StockCard> = {}): StockCard => ({ cardId, setCode: "zelda", game: "Zelda", rarity: "RARE", spare: 1, ...extra });

it("ça colle : il a ce qui me manque ET il lui manque un de mes doublons, dans la même rareté", () => {
  const match = matchFriend([card("a")], [card("b")]);
  expect(match).toEqual({ wishes: [{ gameKey: "zelda", game: "Zelda", rarity: "RARE", count: 1 }], wantedCardIds: ["a"], rarities: ["RARE"] });
});

it("aucune carte manquante n'est nommée ni identifiée", () => {
  expect(JSON.stringify(matchFriend([card("a")], [card("secrete-b"), card("secrete-c")]))).not.toContain("secrete");
});

it("ça ne colle pas : raretés différentes, sens unique, dernier exemplaire ou carte déjà possédée", () => {
  expect(matchFriend([card("a", { rarity: "EPIC" })], [card("b")]).rarities).toEqual([]);
  expect(matchFriend([card("a", { spare: 0 })], [card("b")])).toMatchObject({ rarities: [], wantedCardIds: [], wishes: [{ count: 1 }] });
  expect(matchFriend([card("a")], [card("b", { spare: 0 })])).toMatchObject({ rarities: [], wishes: [], wantedCardIds: ["a"] });
  expect(matchFriend([card("a"), card("b", { spare: 0 })], [card("b")])).toMatchObject({ rarities: [], wishes: [] });
});

it("regroupe par jeu et rareté, les plus rares d'abord", () => {
  const { wishes } = matchFriend([], [card("b"), card("c"), card("d", { rarity: "SUMMIT" }), card("e", { setCode: "", game: null })]);
  expect(wishes.map((wish) => [wish.rarity, wish.game, wish.count])).toEqual([["SUMMIT", "Zelda", 1], ["RARE", "Autres cartes", 1], ["RARE", "Zelda", 2]]);
});

it("carte engagée : le dernier exemplaire et les doublons promis ne sont jamais libres", () => {
  expect([spareCopies(1), spareCopies(3), spareCopies(3, 1), spareCopies(3, 2), spareCopies(2, 5)]).toEqual([0, 2, 1, 0, 0]);
});

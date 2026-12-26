// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { CardView } from "@/lib/tcg/card-view";
import type { TradeFriend, TradeOffer, TradeScreen } from "@/lib/tcg/trade-service";

const api = vi.hoisted(() => ({
  proposeTradeAction: vi.fn(), acceptTradeAction: vi.fn(), closeTradeAction: vi.fn(), reportTradeAction: vi.fn(), blockPlayerAction: vi.fn(), unblockPlayerAction: vi.fn(), refresh: vi.fn(),
}));
vi.mock("@/app/cartes/echanges/actions", () => api);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: api.refresh }) }));
import { V6Trades } from "./V6Trades";

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const card = (id: string, extra: Partial<CardView> = {}): CardView => ({ cardId: id, code: id, name: `Carte ${id}`, rarity: "RARE", setCode: "zz", game: "Jeu ZZ", number: 1, image: null, imageAlt: id, quote: null, exclusive: false, ...extra });
const friend = (extra: Partial<TradeFriend> = {}): TradeFriend => ({
  userId: "u-ami", name: "Léa", avatar: null, pending: false, rarities: ["RARE"], wantedCardIds: ["b"], wishes: [{ gameKey: "zz", game: "Jeu ZZ", rarity: "RARE", count: 2 }], ...extra,
});
const offer = (extra: Partial<TradeOffer> = {}): TradeOffer => ({
  id: "o1", mine: false, friend: { userId: "u-ami", name: "Léa", avatar: null }, give: { rarity: "RARE", game: "Jeu ZZ", card: card("a") }, receive: { rarity: "RARE", game: "Jeu ZZ", card: null },
  status: "PENDING", createdAt: new Date(), expiresAt: new Date(), reported: false, soleAdmin: false, ...extra,
});
const view = (extra: Partial<TradeScreen> = {}) => <V6Trades screen={{
  cardsAvailable: true, dailyCap: 3, leftToday: 3, resetsAt: new Date(), pendingMax: 5, received: [], sent: [], history: [], friends: [friend()],
  duplicates: [{ ...card("a"), spare: 1 }, { ...card("b"), spare: 1 }, { ...card("c", { rarity: "EPIC" }), spare: 1 }], blocked: [], ...extra,
}} />;
const show = (extra: Partial<TradeScreen> = {}) => render(view(extra));
const press = (name: string | RegExp, scope = screen as Pick<typeof screen, "getByRole">) => fireEvent.click(scope.getByRole("button", { name }));

it("proposer : même rareté seulement, la carte qui manque à l'ami d'abord ; double clic = une seule offre", async () => {
  api.proposeTradeAction.mockResolvedValue({ ok: true, tradeId: "t" });
  show();
  press("Proposer un échange à Léa");
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.queryByText("Carte c")).toBeNull();
  expect((dialog.getByRole("radio", { name: /Carte b/ }) as HTMLInputElement).checked).toBe(true);
  press("Envoyer l’offre", dialog);
  press(/Envo/, dialog);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(api.proposeTradeAction.mock.calls).toEqual([[{ friendId: "u-ami", gameKey: "zz", rarity: "RARE", offeredCardId: "b" }]]);
  expect(screen.getByRole("status").textContent).toBe("Offre envoyée à Léa.");
});

it("proposer : le doublon disparaît pendant que la fenêtre est ouverte (autre onglet), la page tient", () => {
  const page = show();
  press("Proposer un échange à Léa");
  page.rerender(view({ duplicates: [], friends: [friend({ rarities: [], pending: true })] }));
  expect(within(screen.getByRole("dialog")).getByRole("alert").textContent).toBe("Plus aucun doublon libre à proposer pour cet échange.");
  press("Retour", within(screen.getByRole("dialog")));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("accepter : la carte reçue reste une surprise jusqu'à la réponse du serveur ; un refus s'affiche", async () => {
  api.acceptTradeAction.mockResolvedValueOnce({ ok: false, reason: "refused", error: "Ton ami a atteint sa limite." }).mockResolvedValueOnce({ ok: true, card: card("secret") });
  show({ received: [offer()] });
  expect(screen.getByText("Carte surprise")).toBeTruthy();
  press("Accepter");
  press("Échanger", within(screen.getByRole("dialog")));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Ton ami a atteint sa limite."));
  press("Échanger", within(screen.getByRole("dialog")));
  await waitFor(() => expect(within(screen.getByRole("dialog")).getByRole("status").textContent).toBe("Tu as reçu Carte secret."));
});

it("limite du jour : accepter est fermé et expliqué, refuser reste possible", () => {
  show({ received: [offer()], leftToday: 0 });
  expect((screen.getByRole("button", { name: "Accepter" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText("Tu as fait tes 3 échanges du jour. Reviens demain.")).toBeTruthy();
  expect((screen.getByRole("button", { name: "Refuser" }) as HTMLButtonElement).disabled).toBe(false);
});

it("signaler et bloquer", async () => {
  api.reportTradeAction.mockResolvedValue({ ok: true });
  api.blockPlayerAction.mockResolvedValue({ ok: true });
  show({ received: [offer()], friends: [] });
  press("Signaler l’échange avec Léa");
  fireEvent.click(screen.getByRole("radio", { name: "Échange malhonnête" }));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Note" } });
  press("Envoyer", within(screen.getByRole("dialog")));
  await waitFor(() => expect(api.reportTradeAction).toHaveBeenCalledWith({ tradeId: "o1", reason: "UNFAIR", note: "Note" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  press("Bloquer Léa");
  press("Bloquer", within(screen.getByRole("dialog")));
  await waitFor(() => expect(api.blockPlayerAction).toHaveBeenCalledWith({ playerId: "u-ami" }));
});

it("états vides et empêchements : chacun a sa phrase", () => {
  show({ friends: [] });
  expect(screen.getByRole("link", { name: "Voir les potes" })).toBeTruthy();
  cleanup();
  show({ duplicates: [], friends: [friend({ rarities: [] })] });
  expect(screen.getByText("Il te faut au moins un doublon libre pour échanger.")).toBeTruthy();
  cleanup();
  show({ friends: [friend({ pending: true }), friend({ userId: "2", rarities: [], wishes: [] }), friend({ userId: "3", rarities: [], wishes: [{ gameKey: "zz", game: "Jeu ZZ", rarity: "SUMMIT", count: 1 }] })] });
  for (const text of ["Offre déjà envoyée", "Aucun doublon qui te manque", "Tu n’as pas de doublon de la même rareté"]) expect(screen.getByText(text)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Proposer/ })).toBeNull();
});

it("v6-echanges.css ne vise que des classes v6 sous la V5", () => {
  const css = readFileSync("src/components/v6/v6-echanges.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/@media[^{]*\{/g, "");
  for (const [selector] of css.matchAll(/[^{}]+(?=\{)/g)) {
    expect(selector.trim()).toMatch(/^html\.gn-v5 /);
    expect(selector).toContain(".v6-");
  }
});

it("signaler la seule personne admin : la fenêtre dit que personne ne peut encore le lire", () => {
  show({ received: [offer({ soleAdmin: true })] });
  press("Signaler l’échange avec Léa");
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText(/Léa est la seule personne admin/)).toBeTruthy();
  expect(dialog.queryByText(/Seuls les admins le lisent/)).toBeNull();
});

it("sans doublon : inviter à ouvrir un booster seulement s'il existe une carte à tirer", () => {
  const invite = () => screen.queryByRole("link", { name: "Ouvrir un booster" });
  const empty = { duplicates: [], friends: [friend({ rarities: [] })] };
  const page = show(empty);
  expect(invite()).not.toBeNull();
  page.rerender(view({ ...empty, cardsAvailable: false }));
  expect(invite()).toBeNull();
  expect(screen.getByText("Il te faut au moins un doublon libre pour échanger.")).toBeTruthy();
  page.rerender(view({ cardsAvailable: false, friends: [friend({ rarities: [] })] }));
  expect(screen.queryByText(/prochains boosters/)).toBeNull();
});

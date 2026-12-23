import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ games: vi.fn(), game: vi.fn(), rewards: vi.fn() }));
vi.mock("../reads", () => ({ getAlbumGamesScreen: mocks.games, getAlbumGameScreen: mocks.game, getAlbumRewardsScreen: mocks.rewards }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (path: string) => { throw new Error(`REDIRECT ${path}`); },
  useRouter: () => ({ refresh: vi.fn() }),
}));
import AlbumGamePage from "./[jeu]/page";
import AlbumPage from "./page";

const gamePage = (jeu: string) => AlbumGamePage({ params: Promise.resolve({ jeu }) });
beforeEach(() => vi.clearAllMocks());

describe.each<[string, ReturnType<typeof vi.fn>, () => Promise<unknown>]>([
  ["album", mocks.games, AlbumPage],
  ["un jeu", mocks.game, () => gamePage("zz")],
])("%s", (_, read, page) => {
  it("interrupteur éteint : la page n'existe pas, aucune récompense lue", async () => {
    read.mockResolvedValue({ state: "disabled" });
    await expect(page()).rejects.toThrow("NOT_FOUND");
    expect(mocks.rewards).not.toHaveBeenCalled();
  });
  it.each(["signed_out", "not_member"])("%s : retour à l'accueil", async (state) => {
    read.mockResolvedValue({ state });
    await expect(page()).rejects.toThrow("REDIRECT /");
  });
});

it("l'album lit toujours les récompenses : c'est là qu'une récompense due est donnée", async () => {
  mocks.games.mockResolvedValue({ state: "ok", games: [], overall: { owned: 0, total: 0, missing: 0, percent: 0 }, missingExclusive: 0 });
  mocks.rewards.mockResolvedValue({ state: "ok", completedGames: [], badges: [], cosmetics: [] });
  await expect(AlbumPage()).resolves.toBeTruthy();
  expect(mocks.rewards).toHaveBeenCalledTimes(1);
});

it("jeu inconnu : page introuvable", async () => {
  mocks.game.mockResolvedValue({ state: "ok", game: null, cards: [] });
  await expect(gamePage("inconnu")).rejects.toThrow("NOT_FOUND");
});

it("adresse mal encodée : page introuvable, sans lecture", async () => {
  await expect(gamePage("%E0%A4%A")).rejects.toThrow("NOT_FOUND");
  expect(mocks.game).not.toHaveBeenCalled();
});

it("la clé est décodée une fois", async () => {
  mocks.game.mockResolvedValue({ state: "disabled" });
  await expect(gamePage("cl%C3%A9%20sp%C3%A9ciale")).rejects.toThrow("NOT_FOUND");
  expect(mocks.game).toHaveBeenCalledWith("clé spéciale");
});

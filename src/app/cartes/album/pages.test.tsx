import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  mocks.game.mockResolvedValue({ state: "ok", game: null, cards: [], cardsAvailable: true });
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

describe("V6", () => {
  const completion = { owned: 1, total: 2, missing: 1, percent: 50 };
  const game = (key: string) => ({ key, name: `Jeu ${key}`, completion, missingExclusive: 0, byRarity: [], retiredOwned: 0 });
  const rewards = { state: "ok", completedGames: [], badges: [], cosmetics: [] };
  beforeEach(() => {
    vi.stubEnv("NEW_DESIGN_ENABLED", "true");
    vi.stubEnv("V6_ENABLED", "true");
    mocks.rewards.mockResolvedValue(rewards);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("l'album ouvre un jeu et propose les autres ; une récompense due est toujours donnée", async () => {
    mocks.games.mockResolvedValue({ state: "ok", games: [game("a"), game("b")], overall: completion, missingExclusive: 0 });
    mocks.game.mockResolvedValue({ state: "ok", game: game("a"), cards: [], cardsAvailable: true });
    const html = renderToString(await AlbumPage());
    expect(mocks.game).toHaveBeenCalledWith("a");
    expect(mocks.rewards).toHaveBeenCalledTimes(1);
    expect(html).toContain("v6-album");
    expect(html).toContain('href="/cartes/album/b"');
  });

  it("la page d'un jeu garde le choix des autres jeux", async () => {
    mocks.games.mockResolvedValue({ state: "ok", games: [game("a"), game("b")], overall: completion, missingExclusive: 0 });
    mocks.game.mockResolvedValue({ state: "ok", game: game("b"), cards: [], cardsAvailable: true });
    const html = renderToString(await gamePage("b"));
    expect(html).toContain('href="/cartes/album/a"');
    expect(html).toContain("v6-album");
  });

  it("catalogue vide : un message, aucune lecture de jeu", async () => {
    mocks.games.mockResolvedValue({ state: "ok", games: [], overall: completion, missingExclusive: 0 });
    expect(renderToString(await AlbumPage())).toContain("Aucune carte à collectionner");
    expect(mocks.game).not.toHaveBeenCalled();
  });

  it("éteinte, album vide : invite à ouvrir un booster seulement si une carte est tirable", async () => {
    vi.stubEnv("V6_ENABLED", "");
    const page = async (cardsAvailable: boolean) => {
      mocks.games.mockResolvedValue({ state: "ok", games: [game("a")], overall: { ...completion, owned: 0 }, missingExclusive: 0, cardsAvailable });
      return renderToString(await AlbumPage());
    };
    expect(await page(true)).toContain("ouvre un premier booster");
    const none = await page(false);
    expect(none).toContain("Ton album est vide pour l");
    expect(none).not.toContain("Voir mes boosters");
  });

  it("éteinte, jeu sans carte possédée : « Voir mes boosters » seulement si une carte est tirable", async () => {
    vi.stubEnv("V6_ENABLED", "");
    const page = async (cardsAvailable: boolean) => {
      mocks.game.mockResolvedValue({ state: "ok", game: game("a"), cards: [], cardsAvailable });
      return renderToString(await gamePage("a"));
    };
    expect(await page(true)).toContain("Voir mes boosters");
    expect(await page(false)).not.toContain("Voir mes boosters");
  });

  it("éteinte : l'écran actuel", async () => {
    vi.stubEnv("V6_ENABLED", "");
    mocks.game.mockResolvedValue({ state: "ok", game: game("a"), cards: [], cardsAvailable: true });
    expect(renderToString(await gamePage("a"))).not.toContain("v6-");
  });
});

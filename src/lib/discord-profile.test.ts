import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Cron de rafraîchissement des avatars/pseudos Discord
 * (`refreshAllDiscordProfiles`) — Prisma, chiffrement et `fetch` simulés,
 * aucun appel réseau réel. Cible : ne jamais marteler l'API Discord quand
 * elle répond 429 (le lot s'arrête, le reste est repris au passage horaire
 * suivant), et ne jamais enchaîner le repli bot derrière un 429 OAuth.
 */

const { prismaMock, fetchMock, loggerMock } = vi.hoisted(() => ({
  prismaMock: { user: { findMany: vi.fn(), update: vi.fn(), updateMany: vi.fn() } },
  fetchMock: vi.fn(),
  loggerMock: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/logger", () => ({ logger: loggerMock }));
vi.mock("@/lib/discord-token-crypto", () => ({
  DiscordTokenEncryptionKeyError: class extends Error {},
  getEncryptionKey: () => Buffer.alloc(32),
  encryptToken: (value: string) => value,
  isLegacyToken: () => false,
  resolveStoredToken: (value: string) => ({ ok: true, value }),
}));

import { refreshAllDiscordProfiles } from "./discord-profile";

function oauthUser(id: string) {
  return {
    discordId: id,
    discordName: `old-${id}`,
    discordAvatar: null,
    discordAccessToken: `access-${id}`,
    discordRefreshToken: `refresh-${id}`,
    discordTokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
  };
}

const profileOk = (id: string) =>
  new Response(
    JSON.stringify({ id, username: `new-${id}`, global_name: null, discriminator: "0", avatar: "abc" }),
    { status: 200 }
  );
const rateLimited = () =>
  new Response(JSON.stringify({ message: "rate limited", retry_after: 30 }), {
    status: 429,
    headers: { "Retry-After": "30" },
  });

describe("refreshAllDiscordProfiles", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("DISCORD_CLIENT_ID", "cid");
    vi.stubEnv("DISCORD_CLIENT_SECRET", "secret");
    vi.stubEnv("DISCORD_BOT_TOKEN", "bot-token");
  });

  function stubUsers(oauth: ReturnType<typeof oauthUser>[], withoutToken: { discordId: string }[] = []) {
    prismaMock.user.findMany.mockImplementation(async (args: { where: { discordRefreshToken: unknown } }) =>
      args.where.discordRefreshToken === null
        ? withoutToken.map((u) => ({ ...u, discordName: "x", discordAvatar: null }))
        : oauth
    );
  }

  it("chemin nominal : chaque profil modifié est mis à jour (1 appel Discord par user)", async () => {
    stubUsers([oauthUser("1"), oauthUser("2")]);
    fetchMock.mockImplementation(async (url: string) => profileOk(String(url).includes("users/@me") ? "1" : "2"));

    const result = await refreshAllDiscordProfiles();

    expect(result.oauth).toMatchObject({ checked: 2, updated: 2, failed: 0, rateLimited: false });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

it("compte anonymisé (discordId « deleted:… ») : exclu des deux requêtes et aucun appel Discord, le compte normal reste traité", async () => {
    const tombstoneOauth = oauthUser("deleted:u1");
    prismaMock.user.findMany.mockImplementation(async (args: { where: { discordRefreshToken: unknown; discordId?: unknown } }) => {
      // Le filtre doit exclure les identifiants « deleted: » dans les DEUX requêtes (OAuth et repli bot).
      expect(args.where.discordId).toEqual({ not: { startsWith: "deleted:" } });
      return args.where.discordRefreshToken === null
        ? [
            { discordId: "deleted:u2", discordName: "Ancien membre", discordAvatar: null },
            { discordId: "7", discordName: "x", discordAvatar: null },
          ]
        : [tombstoneOauth, oauthUser("1")];
    });
    fetchMock.mockImplementation(async (url: string) => profileOk(String(url).includes("users/7") ? "7" : "1"));

    const result = await refreshAllDiscordProfiles();

    const urls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes("deleted"))).toBe(false);
    expect(urls).toHaveLength(2); // 1 appel OAuth (/users/@me) + 1 appel bot (/users/7)
    expect(result.oauth.checked).toBe(1);
    expect(result.bot.checked).toBe(1);
    expect(prismaMock.user.update).not.toHaveBeenCalledWith(expect.objectContaining({ where: { discordId: "deleted:u1" } }));
  });

  it("compte anonymisé seul : aucun fetch du tout", async () => {
    stubUsers([oauthUser("deleted:u1")], [{ discordId: "deleted:u2" }]);

    const result = await refreshAllDiscordProfiles();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.oauth.checked).toBe(0);
    expect(result.bot.checked).toBe(0);
  });

  it("429 sur /users/@me : le lot OAuth s'arrête (aucun appel pour les users suivants) et le repli bot n'est PAS lancé", async () => {
    stubUsers([oauthUser("1"), oauthUser("2"), oauthUser("3")], [{ discordId: "9" }]);
    fetchMock.mockResolvedValue(rateLimited());

    const result = await refreshAllDiscordProfiles();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.oauth.rateLimited).toBe(true);
    expect(result.oauth.updated).toBe(0);
    expect(result.bot.checked).toBe(0);
    expect(result.bot.rateLimited).toBe(false);
  });

  it("429 sur le renouvellement du jeton : le lot s'arrête aussi", async () => {
    const expired = (id: string) => ({ ...oauthUser(id), discordTokenExpiresAt: new Date(Date.now() - 1000) });
    stubUsers([expired("1"), expired("2")]);
    fetchMock.mockResolvedValue(rateLimited());

    const result = await refreshAllDiscordProfiles();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/oauth2/token");
    expect(result.oauth.rateLimited).toBe(true);
  });

  it("429 dans le repli bot : le lot bot s'arrête", async () => {
    stubUsers([], [{ discordId: "7" }, { discordId: "8" }, { discordId: "9" }]);
    fetchMock.mockResolvedValue(rateLimited());

    const result = await refreshAllDiscordProfiles();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.bot.rateLimited).toBe(true);
  });
  it("invalid_grant au renouvellement : jetons effacés (compare-and-set), compté révoqué et pas en échec", async () => {
    const expired = { ...oauthUser("1"), discordTokenExpiresAt: new Date(Date.now() - 1000) };
    stubUsers([expired]);
    fetchMock.mockImplementation(async (url: string) =>
      String(url).includes("/oauth2/token")
        ? new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 })
        : profileOk("1")
    );

    const result = await refreshAllDiscordProfiles();

    expect(result.oauth).toMatchObject({ revoked: 1, failed: 0, updated: 0 });
    expect(prismaMock.user.updateMany).toHaveBeenCalledWith({
      where: { discordId: "1", discordRefreshToken: "refresh-1" },
      data: { discordAccessToken: null, discordRefreshToken: null, discordTokenExpiresAt: null },
    });
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/users/@me"))).toBe(false);
  });

  it("erreur transitoire au renouvellement (500) : compté en échec, jetons conservés", async () => {
    const expired = { ...oauthUser("1"), discordTokenExpiresAt: new Date(Date.now() - 1000) };
    stubUsers([expired]);
    fetchMock.mockResolvedValue(new Response("oops", { status: 500 }));

    const result = await refreshAllDiscordProfiles();

    expect(result.oauth).toMatchObject({ revoked: 0, failed: 1 });
    expect(prismaMock.user.updateMany).not.toHaveBeenCalled();
  });

  it("400 sans invalid_grant (ex. invalid_request) : jamais traité comme révoqué", async () => {
    const expired = { ...oauthUser("1"), discordTokenExpiresAt: new Date(Date.now() - 1000) };
    stubUsers([expired]);
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: "invalid_request" }), { status: 400 }));

    const result = await refreshAllDiscordProfiles();

    expect(result.oauth).toMatchObject({ revoked: 0, failed: 1 });
    expect(prismaMock.user.updateMany).not.toHaveBeenCalled();
  });
  it("chaque appel Discord porte un délai maximal (signal d'abandon)", async () => {
    const expired = { ...oauthUser("1"), discordTokenExpiresAt: new Date(Date.now() - 1000) };
    stubUsers([expired], [{ discordId: "9" }]);
    fetchMock.mockImplementation(async (url: string) =>
      String(url).includes("/oauth2/token")
        ? new Response(JSON.stringify({ access_token: "a2", refresh_token: "r2", expires_in: 3600 }), { status: 200 })
        : profileOk(String(url).includes("@me") ? "1" : "9")
    );

    await refreshAllDiscordProfiles();

    expect(fetchMock).toHaveBeenCalledTimes(3);
    for (const [, init] of fetchMock.mock.calls) {
      expect((init as RequestInit).signal).toBeInstanceOf(AbortSignal);
    }
  });

  it("délai dépassé sur un compte : compté en échec, le lot continue", async () => {
    stubUsers([oauthUser("1"), oauthUser("2")]);
    fetchMock
      .mockRejectedValueOnce(new DOMException("The operation was aborted due to timeout", "TimeoutError"))
      .mockResolvedValueOnce(profileOk("2"));

    const result = await refreshAllDiscordProfiles();

    expect(result.oauth).toMatchObject({ failed: 1, updated: 1, rateLimited: false });
  });

  it("rotation réussie mais écriture en base échouée : log distinct « rotation perdue », compté en échec", async () => {
    const expired = { ...oauthUser("1"), discordTokenExpiresAt: new Date(Date.now() - 1000) };
    stubUsers([expired]);
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ access_token: "a2", refresh_token: "r2", expires_in: 3600 }), { status: 200 })
    );
    prismaMock.user.update.mockRejectedValueOnce(new Error("db down"));

    const result = await refreshAllDiscordProfiles();

    expect(result.oauth).toMatchObject({ failed: 1, updated: 0 });
    expect(loggerMock.error).toHaveBeenCalledWith(
      "discord-profile",
      expect.stringContaining("Rotation du jeton OAuth perdue"),
      { discordId: "1" }
    );
  });
});

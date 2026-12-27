import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertLocalTestDatabase } from "./test-local-database";

/** Action d'administration → file réelle (PostgreSQL local) → executor réel → Discord SIMULÉ (`fetch` mocké, aucun appel réel). */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const admin = vi.hoisted(() => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
vi.mock("@/lib/admin", () => admin);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect:${to}`); } }));

const GUILDS = { a: "111111111111111111", b: "333333333333333333", c: "555555555555555555" };
const CHANNELS = { a: "222222222222222222", b: "444444444444444444" };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe.skipIf(!TEST_DATABASE_URL)("annonce des nouveautés : action → executor → Discord simulé", () => {
  let db: import("@prisma/client").PrismaClient;
  let posts: { channel: string; body: Record<string, unknown> }[];
  let refuseMessages: boolean;
  let adminId = 0;
  const lib = () => import("./app-update-announce");
  const announcement = async () => {
    const value = (await lib()).currentAppUpdateAnnouncement();
    if (typeof value === "string") throw new Error(value);
    return value;
  };
  const click = async (communityId = "a", fingerprint?: string) => {
    const form = new FormData();
    form.set("communityId", communityId);
    form.set("fingerprint", fingerprint ?? (await announcement()).fingerprint);
    return (await import("@/app/admin/nouveautes/actions")).announceAppUpdateAction(null, form);
  };
  const retry = async (communityId = "a", deliveryId?: string) => {
    const form = new FormData();
    form.set("communityId", communityId);
    form.set("deliveryId", deliveryId ?? (await db.notificationDelivery.findFirstOrThrow()).id);
    return (await import("@/app/admin/nouveautes/actions")).retryAppUpdateAction(null, form);
  };
  const send = async () => {
    const [{ runExecutorBatch }, { DISPATCH_RESOLVER }] = await Promise.all([import("./notification-executor"), import("./notification-dispatch")]);
    return runExecutorBatch({ resolver: DISPATCH_RESOLVER, owner: "test", now: new Date() });
  };
  const servers = async () => Object.fromEntries((await (await lib()).listAppUpdateServers((await announcement()).updateId)).map((row) => [row.id, row]));

  beforeAll(async () => { assertLocalTestDatabase(TEST_DATABASE_URL); db = (await import("@/lib/prisma")).prisma as typeof db; });
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "NotificationEvent", "Community", "User", "SensitiveOperationLog", "RateLimitWindow" CASCADE');
    for (const name of ["APP_UPDATE_ANNOUNCE_ENABLED", "V6_ENABLED", "NEW_DESIGN_ENABLED", "COMMUNITY_CHANNELS_ENABLED", "DISCORD_BOT_SESSION_ANNOUNCE_ENABLED", "NOTIFICATION_EXECUTOR_ENABLED"]) vi.stubEnv(name, "true");
    vi.stubEnv("DISCORD_BOT_TOKEN", "bot-simule");
    vi.stubEnv("WHATS_NEW_LAUNCH_DATE", "2027-01-01"); // date du lancement (#1102)
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "gamenight.example");
    // Un admin par test : la limite en mémoire est gardée d'un test à l'autre.
    admin.requireAdmin.mockReset().mockResolvedValue({ id: `admin-${++adminId}` });
    for (const id of ["a", "b", "c"] as const) {
      await db.community.create({ data: {
        id, slug: `serveur-${id}`, name: id.toUpperCase(), status: "ACTIVE", discordGuildId: GUILDS[id],
        ...(id === "c" ? {} : { channelConfigs: { create: { category: "SESSION", discordChannelId: CHANNELS[id], enabled: true } } }),
      } });
    }
    posts = [];
    refuseMessages = false;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
      const [, channel, messages] = new URL(url).pathname.match(/\/channels\/(\d+)(\/messages)?$/) ?? [];
      const side = channel === CHANNELS.a ? "a" : channel === CHANNELS.b ? "b" : null;
      if (side && !messages && (init.method ?? "GET") === "GET") return json(200, { id: channel, guild_id: GUILDS[side], type: 0 });
      if (side && messages && init.method === "POST") {
        if (refuseMessages) return json(403, { message: "Missing Permissions", code: 50013 });
        posts.push({ channel, body: JSON.parse(init.body as string) });
        return json(200, { id: `m${posts.length}`, channel_id: channel });
      }
      throw new Error("Appel inattendu (aucun Discord réel) : " + url);
    }));
  });

  it("envoie exactement l'aperçu, dans le salon du serveur choisi, sans mention ; une relance après l'envoi ne renvoie rien", async () => {
    const { embed, updateId } = await announcement();
    expect(await click()).toBe("announced");
    expect((await servers()).a.announced).toMatchObject({ status: "PENDING", sentAt: null });
    expect(await send()).toMatchObject({ sent: 1, failed: 0 });
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ channel: CHANNELS.a, body: { embeds: [embed], allowed_mentions: { parse: [] } } });
    expect(posts[0].body.content ?? "").toBe("");
    const state = await servers();
    expect(state.a.announced).toMatchObject({ status: "SENT", sentAt: expect.any(Date) });
    expect(state.b).toMatchObject({ announced: null, channelReady: true });
    expect(state.c).toMatchObject({ announced: null, channelReady: false });

    expect(await click()).toBe("already");
    await send();
    expect(posts).toHaveLength(1);
    // Livraison effacée à la main : l'événement suffit à refuser.
    await db.notificationDelivery.deleteMany();
    expect(await click()).toBe("already");
    expect(await db.notificationDelivery.count()).toBe(0);
    expect((await servers()).a.announced).toMatchObject({ status: null });
    expect(await db.sensitiveOperationLog.findMany({ orderBy: { createdAt: "asc" }, select: { action: true, outcome: true, communityRef: true, target: true } }))
      .toEqual(["announced", "already", "already"].map((outcome) => ({ action: "discord.app_update_announce", outcome, communityRef: "a", target: updateId })));
  });

  it("clics simultanés : une seule annonce ; l'autre serveur garde la sienne", async () => {
    const codes = await Promise.all(Array.from({ length: 5 }, () => click()));
    expect(codes.filter((code) => code === "announced")).toHaveLength(1);
    expect(codes.filter((code) => code === "already")).toHaveLength(4);
    expect(await click("b")).toBe("announced");
    await send();
    expect(posts.map(({ channel }) => channel).sort()).toEqual([CHANNELS.a, CHANNELS.b]);
  });

  it("refuse sans rien enfiler : salon absent, serveur inactif ou inconnu, valeurs falsifiées, aperçu périmé, bot ou adresse manquants", async () => {
    const { fingerprint } = await announcement();
    await db.community.update({ where: { id: "b" }, data: { status: "SUSPENDED" } });
    expect(await click("c")).toBe("no_channel");
    expect(await click("b")).toBe("unavailable");
    expect(await click("inconnu")).toBe("unavailable");
    expect(await click("")).toBe("invalid");
    expect(await click("a", "faux")).toBe("invalid");
    expect(await click("a", "0".repeat(64))).toBe("changed");
    vi.stubEnv("TCG_ENABLED", "true");
    expect(await click("a", fingerprint)).toBe("changed");
    vi.stubEnv("DISCORD_BOT_SESSION_ANNOUNCE_ENABLED", "");
    expect(await click("a", fingerprint)).toBe("bot_off");
    vi.stubEnv("DISCORD_BOT_SESSION_ANNOUNCE_ENABLED", "true");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    expect(await click("a", fingerprint)).toBe("no_origin");
    expect(await db.notificationEvent.count()).toBe(0);
  });

  it("envoi en échec : relance de la même livraison par un admin qui n'est pas membre, une seule fois, jamais après l'envoi", async () => {
    const { embed } = await announcement();
    await click();
    const { id } = await db.notificationDelivery.findFirstOrThrow();
    expect(await retry()).toBe("not_failed"); // en attente
    await db.notificationDelivery.update({ where: { id }, data: { status: "RESERVED" } });
    expect(await retry()).toBe("not_failed"); // en cours
    await db.notificationDelivery.update({ where: { id }, data: { status: "PENDING" } });
    refuseMessages = true;
    expect(await send()).toMatchObject({ sent: 0, failed: 1 });
    expect((await servers()).a.announced).toMatchObject({ status: "FAILED", retry: { deliveryId: id, message: { title: embed.title, description: embed.description } } });

    expect(await click()).toBe("already");
    expect(await retry("b", id)).toBe("not_failed"); // livraison d'un autre serveur
    expect(await retry("a", "")).toBe("invalid");
    admin.requireAdmin.mockResolvedValueOnce(null);
    await expect(retry()).rejects.toThrow("redirect:/");
    vi.stubEnv("APP_UPDATE_ANNOUNCE_ENABLED", "");
    expect(await retry()).toBe("disabled");
    vi.stubEnv("APP_UPDATE_ANNOUNCE_ENABLED", "true");
    vi.stubEnv("DISCORD_BOT_TOKEN", "");
    expect(await retry()).toBe("bot_off");
    vi.stubEnv("DISCORD_BOT_TOKEN", "bot-simule");
    expect((await db.notificationDelivery.findUniqueOrThrow({ where: { id } })).status).toBe("FAILED");

    // Une fonction allumée depuis : c'est le message d'origine qui repart.
    vi.stubEnv("TCG_ENABLED", "true");
    refuseMessages = false;
    expect((await Promise.all([retry(), retry(), retry()])).sort()).toEqual(["not_failed", "not_failed", "retried"]);
    expect(await send()).toMatchObject({ sent: 1, failed: 0 });
    expect(posts).toHaveLength(1);
    expect(posts[0].body.embeds).toEqual([embed]);
    expect(await retry()).toBe("not_failed");
    await send();
    expect(posts).toHaveLength(1);
    expect(await db.notificationDelivery.count()).toBe(1);
    expect((await servers()).a.announced).toMatchObject({ status: "SENT", retry: null });
    expect(await db.sensitiveOperationLog.count({ where: { action: "discord.app_update_retry", outcome: "retried", communityRef: "a" } })).toBe(1);
  });

  it("interrupteur éteint, non-admin ou trop de demandes : aucune écriture", async () => {
    vi.stubEnv("APP_UPDATE_ANNOUNCE_ENABLED", "");
    expect(await click()).toBe("disabled");
    vi.stubEnv("APP_UPDATE_ANNOUNCE_ENABLED", "true");
    admin.requireAdmin.mockResolvedValue(null);
    await expect(click()).rejects.toThrow("redirect:/");
    expect(await db.sensitiveOperationLog.count()).toBe(0);
    admin.requireAdmin.mockResolvedValue({ id: "admin-presse" });
    for (let i = 0; i < 10; i++) expect(await click("inconnu")).toBe("unavailable");
    expect(await click()).toBe("rate");
    expect(await db.notificationEvent.count()).toBe(0);
  });
});

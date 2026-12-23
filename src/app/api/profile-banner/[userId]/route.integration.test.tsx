import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (!url) console.warn("[profile-banner] TEST_DATABASE_URL absente : tests Postgres ignorés.");
const viewer = vi.hoisted(() => ({ id: null as string | null }));

vi.mock("@/lib/prisma", async () => {
  const url = process.env.TEST_DATABASE_URL;
  if (url && new URL(url).hostname !== "127.0.0.1") throw new Error("Postgres local uniquement");
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : {} };
});
// Session simulée, tout le reste (accès, visibilité, amitié, niveau) lit la vraie base.
vi.mock("@/lib/current-user", () => ({
  getCurrentUser: async () => {
    if (!viewer.id) return null;
    const { prisma } = await import("@/lib/prisma");
    return { ...(await prisma.user.findUniqueOrThrow({ where: { id: viewer.id } })), xpLifetime: 0, xpTotal: 0, xpBalance: 0, streakCount: 0 };
  },
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`REDIRECT:${to}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/potes",
  useSearchParams: () => new URLSearchParams(),
}));

import { bannerUrlForDisplay } from "@/lib/banner-animation";
import { clearStillBannerCache } from "@/lib/banner-source";
import { toStillBanner } from "@/lib/banner-still";
import { animatedGif } from "@/lib/banner-still-fixtures";
import { xpForLevel } from "@/lib/xp";
import { GET } from "./route";

const GIF = "https://static.klipy.com/anime.gif";
const fetchMock = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>();

/** Tout texte présent dans un arbre React, props des composants clients comprises (ce que Next sérialise dans la page). */
function strings(node: unknown, seen = new Set<object>()): string[] {
  if (typeof node === "string") return [node];
  if (typeof node !== "object" || node === null || seen.has(node)) return [];
  seen.add(node);
  return Object.values(node).flatMap((value) => strings(value, seen));
}

describe.skipIf(!url)("GET /api/profile-banner/[userId] (PostgreSQL)", () => {
  let db: import("@prisma/client").PrismaClient;
  const ids = {} as Record<"community" | "other" | "viewer" | "owner" | "outsider", string>;

  beforeAll(async () => {
    const { PrismaClient } = await import("@prisma/client");
    db = new PrismaClient({ datasourceUrl: url });
  });
  afterAll(async () => { await db?.$disconnect(); });

  beforeEach(async () => {
    vi.stubEnv("BANNER_ANIMATION_LEVEL_ENABLED", "true");
    vi.stubEnv("PROFILE_VISIBILITY_ENABLED", "true");
    vi.stubEnv("POTES_FRIENDS_ENABLED", "");
    vi.stubEnv("AUTH_SECRET", "x".repeat(32));
    vi.stubEnv("AUTH_URL", "https://app.example");
    vi.stubEnv("DISCORD_PROFILE_VISUALS_ENABLED", "true");
    clearStillBannerCache();
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (target) => new Response(animatedGif(target.href === GIF ? 1 : 2).slice(), { status: 200, headers: { "set-cookie": "piste=1", "x-source": GIF } }));
    vi.stubGlobal("fetch", fetchMock); // aucun appel réseau réel
    await db.$executeRawUnsafe(`TRUNCATE "Friendship", "UserProfileVisibility", "CommunityMemberStats", "Membership", "User", "Community" CASCADE`);
    ids.community = (await db.community.create({ data: { slug: "pb", name: "PB", status: "ACTIVE", discordGuildId: "987654321098765400" } })).id;
    ids.other = (await db.community.create({ data: { slug: "pb2", name: "PB2", status: "ACTIVE" } })).id;
    const user = async (discordId: string, bannerUrl: string | null = null) => (await db.user.create({ data: { discordId, discordName: `Joueur ${discordId.at(-1)}`, bannerUrl } })).id;
    ids.viewer = await user("800000000000000001");
    ids.owner = await user("800000000000000002", GIF);
    ids.outsider = await user("800000000000000003");
    await db.membership.createMany({ data: [
      { communityId: ids.community, userId: ids.viewer, status: "ACTIVE" },
      { communityId: ids.community, userId: ids.owner, status: "ACTIVE" },
      { communityId: ids.other, userId: ids.outsider, status: "ACTIVE" },
    ] });
    await setLevel(4);
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
    viewer.id = ids.viewer;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const setLevel = (level: number) => {
    const xp = { xpTotal: xpForLevel(level), xpLifetime: xpForLevel(level) };
    return db.communityMemberStats.upsert({
      where: { communityId_userId: { communityId: ids.community, userId: ids.owner } },
      create: { communityId: ids.community, userId: ids.owner, ...xp }, update: xp,
    });
  };
  const hide = () => db.userProfileVisibility.upsert({ where: { userId: ids.owner }, create: { userId: ids.owner, visibility: "HIDDEN" }, update: { visibility: "HIDDEN" } });
  const get = (userId = ids.owner, query = "", headers: HeadersInit = {}) =>
    GET(new Request(`https://app.example/api/profile-banner/${userId}${query}`, { headers }), { params: Promise.resolve({ userId }) });
  const bytesOf = async (response: Response) => new Uint8Array(await response.arrayBuffer());
  const expectHidden = async (response: Response) => {
    expect(response.status).toBe(404);
    expect((await bytesOf(response)).byteLength).toBe(0);
    expect([...response.headers]).toEqual([["cache-control", "private, no-store"]]);
  };

  it("sert la première image, sans rien révéler de l'original ni toucher la base", async () => {
    const before = await db.user.findUniqueOrThrow({ where: { id: ids.owner } });
    const response = await get();
    expect(response.status).toBe(200);
    expect(await bytesOf(response)).toEqual(toStillBanner(animatedGif(1)).bytes);
    expect(Object.fromEntries(response.headers)).toEqual({
      "cache-control": "private, no-cache", "content-disposition": "inline", "content-type": "image/gif",
      etag: expect.stringMatching(/^"[\w-]{22}"$/), "x-content-type-options": "nosniff",
    });
    expect(fetchMock.mock.calls[0][0].href).toBe(GIF);
    expect(fetchMock.mock.calls.every(([, init]) => (init.method ?? "GET") === "GET")).toBe(true);
    expect(await db.user.findUniqueOrThrow({ where: { id: ids.owner } })).toEqual(before);
  });

  it("ignore toute adresse passée dans la requête", async () => {
    await get(ids.owner, "?url=https://evil.example/a.gif&v=nimporte");
    expect(fetchMock.mock.calls.map(([target]) => target.href)).toEqual([GIF]);
    await expectHidden(await get("https%3A%2F%2Fevil.example"));
  });

  it("interrupteur éteint : 404, sans lecture", async () => {
    vi.stubEnv("BANNER_ANIMATION_LEVEL_ENABLED", "");
    await expectHidden(await get());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("règle de niveau éteinte, V6 allumée : chacun ne reçoit que sa propre bannière figée, jamais par lien signé", async () => {
    vi.stubEnv("BANNER_ANIMATION_LEVEL_ENABLED", "");
    vi.stubEnv("V6_ENABLED", "true");
    vi.stubEnv("NEW_DESIGN_ENABLED", "true");
    await expectHidden(await get());
    await expectHidden(await get(ids.owner, "?s=x"));
    expect(fetchMock).not.toHaveBeenCalled();
    viewer.id = ids.owner;
    expect(await bytesOf(await get())).toEqual(toStillBanner(animatedGif(1)).bytes);
  });

  it.each(["", "true"])("identité de la V6, règle de niveau « %s » : image fixe toujours fournie, l'original seulement s'il peut être montré", async (rule) => {
    vi.stubEnv("BANNER_ANIMATION_LEVEL_ENABLED", rule);
    const load = async () => (await import("@/lib/home-v5")).loadOwnIdentity({ ...(await db.user.findUniqueOrThrow({ where: { id: ids.owner } })), xpLifetime: xpForLevel(4) });
    expect(await load()).not.toHaveProperty("stillBannerUrl");
    vi.stubEnv("V6_ENABLED", "true");
    vi.stubEnv("NEW_DESIGN_ENABLED", "true");
    const identity = await load();
    expect(identity.stillBannerUrl).toMatch(/^\/api\/profile-banner\//);
    expect(identity.bannerUrl).toBe(rule ? identity.stillBannerUrl : GIF);
  });

  it("visiteur non connecté, profil inconnu, sans bannière, autre communauté : même 404, hébergeur jamais appelé", async () => {
    viewer.id = null;
    await expectHidden(await get());
    viewer.id = ids.viewer;
    await expectHidden(await get("inconnu"));
    await expectHidden(await get(ids.viewer));
    viewer.id = ids.outsider;
    await expectHidden(await get());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("Potes = amis : un membre non ami n'y a pas droit, un ami oui", async () => {
    vi.stubEnv("POTES_FRIENDS_ENABLED", "true");
    await expectHidden(await get());
    const { friendPairKey } = await import("@/lib/friends-rules");
    const friendship = { requesterId: ids.viewer, addresseeId: ids.owner, pairKey: friendPairKey(ids.viewer, ids.owner) };
    await db.friendship.create({ data: { ...friendship, status: "PENDING" } });
    await expectHidden(await get());
    await db.friendship.update({ where: { pairKey: friendship.pairKey }, data: { status: "ACCEPTED" } });
    expect((await get()).status).toBe(200);
  });

  it("profil masqué : 404 pour les autres, visible par son propriétaire", async () => {
    await hide();
    await expectHidden(await get());
    expect(fetchMock).not.toHaveBeenCalled();
    viewer.id = ids.owner;
    expect((await get()).status).toBe(200);
  });

  it("profil masqué APRÈS mise en cache : 404, même avec If-None-Match ; visible, 304", async () => {
    const etag = (await get()).headers.get("etag")!;
    const cached = await get(ids.owner, "", { "if-none-match": `W/"x", ${etag}` });
    expect(cached.status).toBe(304);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await hide();
    await expectHidden(await get());
    await expectHidden(await get(ids.owner, "", { "if-none-match": etag }));
    await db.userProfileVisibility.deleteMany();
    await db.membership.updateMany({ where: { userId: ids.viewer }, data: { status: "REMOVED" } });
    await expectHidden(await get(ids.owner, "", { "if-none-match": etag }));
  });

  it("changement de bannière : nouvelle adresse, nouvelle image, l'ancien ETag ne vaut plus", async () => {
    const shown = (bannerUrl: string) => bannerUrlForDisplay({ userId: ids.owner, bannerUrl, xpLifetime: 0 });
    const first = await get();
    const next = "https://media.tenor.com/autre.gif";
    await db.user.update({ where: { id: ids.owner }, data: { bannerUrl: next } });
    expect(shown(next)).not.toBe(shown(GIF));
    const second = await get(ids.owner, "", { "if-none-match": first.headers.get("etag")! });
    expect(second.status).toBe(200);
    expect(second.headers.get("etag")).not.toBe(first.headers.get("etag"));
    expect(await bytesOf(second)).toEqual(toStillBanner(animatedGif(2)).bytes);
  });

  it("GIF abîmé ou hébergeur en panne : 502 vide, journal sans adresse ni profil, puis nouvel essai", async () => {
    const logged: string[] = [];
    for (const method of ["log", "warn", "error"] as const) vi.spyOn(console, method).mockImplementation((...args) => { logged.push(args.join(" ")); });
    fetchMock.mockResolvedValueOnce(new Response(animatedGif().slice(0, 40), { status: 200 }));
    fetchMock.mockRejectedValueOnce(new TypeError(`fetch failed ${GIF}`));
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await get();
      expect(response.status).toBe(502);
      expect((await bytesOf(response)).byteLength).toBe(0);
      expect(JSON.stringify([...response.headers])).not.toContain("klipy");
    }
    expect(logged.join()).toMatch(/CORRUPT.*NETWORK/);
    expect(logged.join()).not.toMatch(new RegExp(`klipy|${ids.owner}|${ids.viewer}`));
    expect((await get()).status).toBe(200);
  });

  it("envoie en flux un fichier de près de 5 Mo", async () => {
    const jpeg = new Uint8Array(4_900_000).fill(7);
    jpeg.set([0xff, 0xd8, 0xff]);
    fetchMock.mockResolvedValue(new Response(jpeg.slice(), { status: 200 }));
    const response = await get();
    expect(response.headers.has("content-length")).toBe(false);
    expect(Buffer.from(await bytesOf(response)).equals(Buffer.from(jpeg))).toBe(true);
  });

  it("limite de débit par visiteur", async () => {
    const statuses = [];
    viewer.id = ids.outsider;
    for (let i = 0; i < 301; i += 1) statuses.push((await get()).status);
    expect(statuses.slice(0, 300).every((status) => status === 404)).toBe(true);
    expect(statuses[300]).toBe(429);
  });

  describe("page /potes", () => {
    const render = async () => {
      const { default: PotesPage } = await import("@/app/potes/page");
      const tree = await PotesPage();
      return { html: renderToStaticMarkup(tree), props: strings(tree).join("\n") };
    };

    it("niveau 4 : image fixe, adresse d'origine absente du HTML et des props clientes", async () => {
      const { html, props } = await render();
      for (const output of [html, props]) {
        expect(output).toContain(`/api/profile-banner/${ids.owner}?v=`);
        expect(output).not.toContain("klipy");
      }
    });

    it("niveau 5, ou interrupteur éteint : adresse d'origine", async () => {
      await setLevel(5);
      expect((await render()).html).toContain(`src="${GIF}"`);
      await setLevel(1);
      vi.stubEnv("BANNER_ANIMATION_LEVEL_ENABLED", "");
      const { html } = await render();
      expect(html).toContain(`src="${GIF}"`);
      expect(html).not.toContain("profile-banner/");
    });
  });

  describe("Discord", () => {
    const banner = async () => {
      const { loadCommunityProfile } = await import("@/lib/discord-community-profile");
      const result = await loadCommunityProfile({ guildId: "987654321098765400", discordId: "800000000000000002" });
      if (result.status !== "PROFILE") throw new Error(result.status);
      return result.profile.visuals!.bannerUrl;
    };
    const follow = (link: string) => get(ids.owner, new URL(link).search);

    it("niveau 4 : lien signé lisible sans session ; niveau 5 ou éteint : adresse d'origine", async () => {
      const link = (await banner())!;
      expect(link).not.toContain("klipy");
      viewer.id = null;
      const response = await follow(link);
      expect(response.status).toBe(200);
      expect(await bytesOf(response)).toEqual(toStillBanner(animatedGif(1)).bytes);
      await setLevel(5);
      expect(await banner()).toBe(GIF);
      await setLevel(4);
      vi.stubEnv("BANNER_ANIMATION_LEVEL_ENABLED", "");
      expect(await banner()).toBe(GIF);
    });

    it("profil masqué, départ du serveur ou bannière changée : l'ancien lien ne vaut plus, même avec une session", async () => {
      const link = (await banner())!;
      expect((await follow(link)).status).toBe(200);
      await db.user.update({ where: { id: ids.owner }, data: { bannerUrl: "https://media.tenor.com/autre.gif" } });
      await expectHidden(await follow(link));
      await db.user.update({ where: { id: ids.owner }, data: { bannerUrl: GIF } });
      await db.membership.updateMany({ where: { userId: ids.owner }, data: { status: "REMOVED" } });
      await expectHidden(await follow(link));
      await db.membership.updateMany({ where: { userId: ids.owner }, data: { status: "ACTIVE" } });
      await hide();
      await expectHidden(await follow(link));
      expect(await banner()).toBeNull();
      await setLevel(5);
      expect(await banner()).toBeNull();
    });
  });
});

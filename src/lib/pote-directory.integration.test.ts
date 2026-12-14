import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

/**
 * Évolution sociale de Potes (C128 conservé) : favoris personnels et recherche paginée côté serveur, sur PostgreSQL
 * jetable. Reproduit le cas réel du serveur The Tower : quelques amis et favoris au milieu de 5 644 membres — la
 * page ne charge jamais ces milliers de lignes, seule une page de 50 est lue. Suite entièrement SKIPPÉE sans
 * `TEST_DATABASE_URL` (aucune base Neon, jamais).
 */
const url = process.env.TEST_DATABASE_URL;
if (url) {
  const target = new URL(url);
  if (!["postgres:", "postgresql:"].includes(target.protocol) || target.hostname !== "127.0.0.1" || target.searchParams.has("host")) {
    throw new Error("PostgreSQL loopback isolé requis");
  }
}
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : {} };
});
if (!url) console.warn("[pote-directory] TEST_DATABASE_URL absente : favoris et recherche paginée NON validés sur SQL réel.");

describe.skipIf(!url)("Potes : favoris et recherche paginée (Postgres)", () => {
  let db: PrismaClient;
  let directory: typeof import("./pote-directory");
  let favorites: typeof import("./pote-favorites");
  let access: typeof import("./community-isolation");
  let friends: typeof import("./friends");

  const scope = "potes-" + randomUUID();
  const id = (name: string) => `${scope}-${name}`;
  const community = `${scope}-c1`;
  const otherCommunity = `${scope}-c2`;
  const baseNames = ["me", "you", "third", "hidden", "outsider", "pote1", "pote2", "pote3", "pote4", "pote5"];
  const FILLERS = 5644;

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as PrismaClient;
    directory = await import("./pote-directory");
    favorites = await import("./pote-favorites");
    access = await import("./community-isolation");
    friends = await import("./friends");
  });

  async function clean() {
    await db.friendship.deleteMany({ where: { OR: [{ requesterId: { startsWith: scope } }, { addresseeId: { startsWith: scope } }] } });
    await db.poteFavorite.deleteMany({ where: { OR: [{ ownerId: { startsWith: scope } }, { targetId: { startsWith: scope } }] } });
    await db.session.deleteMany({ where: { createdById: { startsWith: scope } } });
    await db.userProfileVisibility.deleteMany({ where: { userId: { startsWith: scope } } });
    await db.membership.deleteMany({ where: { userId: { startsWith: scope } } });
    await db.user.deleteMany({ where: { id: { startsWith: scope } } });
    await db.community.deleteMany({ where: { id: { in: [community, otherCommunity] } } });
  }

  afterAll(async () => {
    if (db) { await clean(); await db.$disconnect(); }
    vi.unstubAllEnvs();
  }, 120_000);

  beforeEach(async () => {
    vi.stubEnv("POTES_FRIENDS_ENABLED", "true");
    vi.stubEnv("POTE_FAVORITES_ENABLED", "true");
    vi.stubEnv("PROFILE_VISIBILITY_ENABLED", "true");
    vi.stubEnv("SESSION_VISIBILITY_ENABLED", "true");
    await clean();
    await db.community.create({ data: { id: community, slug: community, name: "Serveur 1", status: "ACTIVE" } });
    await db.community.create({ data: { id: otherCommunity, slug: otherCommunity, name: "Serveur 2", status: "ACTIVE" } });
    await db.user.createMany({
      data: baseNames.map((name) => ({
        id: id(name),
        discordId: id(name),
        discordName: name === "you" ? "Zey Fro" : name,
      })),
    });
    for (const name of baseNames.filter((name) => name !== "outsider")) {
      await db.membership.create({ data: { userId: id(name), communityId: community, status: "ACTIVE" } });
    }
    await db.membership.create({ data: { userId: id("outsider"), communityId: otherCommunity, status: "ACTIVE" } });
    await db.userProfileVisibility.create({ data: { userId: id("hidden"), visibility: "HIDDEN" } });
  }, 120_000);

  it("5 amis et 5 favoris retrouvés parmi 5 644 membres, sans jamais charger les 5 644 lignes", async () => {
    const rulers = Array.from({ length: FILLERS }, (_, index) => ({
      id: `${scope}-f${index}`,
      discordId: `${scope}-d${index}`,
      discordName: `Membre ${String(index).padStart(4, "0")}`,
    }));
    const chunk = 1000;
    for (let start = 0; start < rulers.length; start += chunk) {
      await db.user.createMany({ data: rulers.slice(start, start + chunk) });
    }
    for (let start = 0; start < rulers.length; start += chunk) {
      await db.membership.createMany({
        data: rulers.slice(start, start + chunk).map((user) => ({ userId: user.id, communityId: community, status: "ACTIVE" })),
      });
    }
    // Les potes comptent : 5 amis GameNight, 5 favoris (dont des non-amis).
    for (const name of ["pote1", "pote2", "pote3", "pote4", "pote5"]) {
      await db.friendship.create({ data: { requesterId: id("me"), addresseeId: id(name), pairKey: [id("me"), id(name)].sort().join(":"), status: "ACCEPTED" } });
    }
    expect(await friends.listFriendIds(id("me"))).toHaveLength(5);
    for (const name of ["pote1", "pote2", "you", "third"]) {
      expect(await favorites.addPoteFavorite(id("me"), id(name))).toBe("added");
    }
    expect((await favorites.listPoteFavorites(id("me"))).map((row) => row.id).sort()).toEqual([id("pote1"), id("pote2"), id("third"), id("you")].sort());

    // Recherche « membre » : 5 644 correspondances, mais une SEULE page de 50 lue par requête.
    const first = await directory.searchCommunityMembers(id("me"), "membre", 1);
    expect(first.total).toBe(FILLERS);
    expect(first.pageCount).toBe(113);
    expect(first.hits).toHaveLength(50);
    const second = await directory.searchCommunityMembers(id("me"), "membre", 2);
    expect(second.hits).toHaveLength(50);
    expect(second.hits[0].id).not.toBe(first.hits[0].id);
    const last = await directory.searchCommunityMembers(id("me"), "membre", 113);
    expect(last.hits).toHaveLength(44);
    // Page au-delà de la fin : vide, sans erreur.
    expect((await directory.searchCommunityMembers(id("me"), "membre", 500)).hits).toEqual([]);

    // Recherche ciblée : mes 5 potes, avec relation et favori, sans aucun autre membre.
    const potes = await directory.searchCommunityMembers(id("me"), "pote", 1);
    expect(potes.total).toBe(5);
    expect(potes.hits.every((hit) => hit.relation === "friend")).toBe(true);
    expect(potes.hits.filter((hit) => hit.favorite).map((hit) => hit.id).sort()).toEqual([id("pote1"), id("pote2")].sort());
  }, 120_000);

  it("liste par défaut (sans recherche) : tous les membres actifs triés par pseudo, sans moi, sans profil masqué, sans autre serveur", async () => {
    await db.user.update({ where: { id: id("third") }, data: { discordName: "Alice" } });
    await db.user.update({ where: { id: id("you") }, data: { discordName: "Bravo" } });
    await db.user.update({ where: { id: id("pote1") }, data: { discordName: "Charlie" } });
    await db.user.update({ where: { id: id("pote2") }, data: { discordName: "Delta" } });
    await db.user.update({ where: { id: id("pote3") }, data: { discordName: "Echo" } });
    await db.user.update({ where: { id: id("pote4") }, data: { discordName: "Foxtrot" } });
    await db.user.update({ where: { id: id("pote5") }, data: { discordName: "Golf" } });
    const page = await directory.searchCommunityMembers(id("me"), "", 1);
    expect(page.query).toBe("");
    expect(page.total).toBe(7);
    expect(page.hits.map((hit) => hit.name)).toEqual(["Alice", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf"]);
    const hitIds = page.hits.map((hit) => hit.id);
    expect(hitIds).not.toContain(id("me"));
    // Profil masqué : jamais listé, même sans recherche.
    expect(hitIds).not.toContain(id("hidden"));
    // Autre serveur : jamais listé, même sans recherche (isolation communautaire).
    expect(hitIds).not.toContain(id("outsider"));
    expect(page.hits.every((hit) => typeof hit.discordId === "string" && hit.discordId.length > 0)).toBe(true);
  });

  it("un favori se pose sans demande d'ami et sans notification, puis se retire", async () => {
    expect(await favorites.addPoteFavorite(id("me"), id("you"))).toBe("added");
    expect(await favorites.addPoteFavorite(id("me"), id("you"))).toBe("already");
    // Aucune amitié créée, aucune notification : un favori est un classement personnel.
    expect(await db.friendship.count({ where: { OR: [{ requesterId: id("me") }, { addresseeId: id("me") }] } })).toBe(0);
    expect(await friends.getFriendRelation(id("me"), id("you"))).toBe("none");
    expect(await favorites.listPoteFavoriteIds(id("me"))).toEqual([id("you")]);
    expect(await favorites.removePoteFavorite(id("me"), id("you"))).toBe(true);
    expect(await favorites.removePoteFavorite(id("me"), id("you"))).toBe(false);
    expect(await favorites.listPoteFavoriteIds(id("me"))).toEqual([]);
  });

  it("un favori ne débloque ni fiche complète ni données : la personne reste une inconnue", async () => {
    await favorites.addPoteFavorite(id("me"), id("you"));
    expect(await access.getPoteAccess(id("me"), id("you"))).toBe("stranger");
    expect(await access.canViewPote(id("me"), id("you"))).toBe(false);
  });

  it("refuse soi-même, un autre serveur et un profil masqué ; un favori devenu masqué disparaît de la liste", async () => {
    expect(await favorites.addPoteFavorite(id("me"), id("me"))).toBe("self");
    expect(await favorites.addPoteFavorite(id("me"), id("outsider"))).toBe("not_found");
    expect(await favorites.addPoteFavorite(id("me"), id("hidden"))).toBe("not_found");
    await favorites.addPoteFavorite(id("me"), id("third"));
    await db.userProfileVisibility.upsert({ where: { userId: id("third") }, create: { userId: id("third"), visibility: "HIDDEN" }, update: { visibility: "HIDDEN" } });
    expect(await favorites.listPoteFavoriteIds(id("me"))).toEqual([]);
    expect(await favorites.listPoteFavorites(id("me"))).toEqual([]);
  });

  it("recherche : insensible à la casse, identifiant Discord complet accepté, jamais soi, jamais un autre serveur ni un profil masqué", async () => {
    await db.user.update({ where: { id: id("third") }, data: { discordName: "Zeyna" } });
    await db.user.update({ where: { id: id("outsider") }, data: { discordName: "Zeyo" } });
    await db.user.update({ where: { id: id("hidden") }, data: { discordName: "Zeyh" } });
    const hits = await directory.searchCommunityMembers(id("me"), "zey", 1);
    expect(hits.hits.map((hit) => hit.name)).toEqual(["Zey Fro", "Zeyna"]);
    const byDiscordId = await directory.searchCommunityMembers(id("me"), id("third"), 1);
    expect(byDiscordId.hits.map((hit) => hit.id)).toEqual([id("third")]);
    expect((await directory.searchCommunityMembers(id("me"), "me", 1)).hits.map((hit) => hit.id)).not.toContain(id("me"));
  });

  it("interrupteur des favoris éteint : aucun favori lu ni écrit, la recherche reste utilisable", async () => {
    vi.stubEnv("POTE_FAVORITES_ENABLED", "false");
    expect(await favorites.addPoteFavorite(id("me"), id("you"))).toBe("disabled");
    expect(await db.poteFavorite.count({ where: { ownerId: id("me") } })).toBe(0);
    expect(await favorites.listPoteFavoriteIds(id("me"))).toEqual([]);
    const page = await directory.searchCommunityMembers(id("me"), "zey", 1);
    expect(page.hits.every((hit) => !hit.favorite)).toBe(true);
  });

  it("conserve les amitiés existantes : épingler puis retirer un favori ne touche pas à l'amitié (C128 sans régression)", async () => {
    await friends.sendFriendRequest(id("me"), id("you"));
    await friends.sendFriendRequest(id("you"), id("me"));
    expect(await friends.listFriendIds(id("me"))).toEqual([id("you")]);
    await favorites.addPoteFavorite(id("me"), id("you"));
    await favorites.removePoteFavorite(id("me"), id("you"));
    expect(await friends.listFriendIds(id("me"))).toEqual([id("you")]);
    expect(await directory.searchCommunityMembers(id("me"), "zey", 1)).toMatchObject({ total: 1 });
  });
});

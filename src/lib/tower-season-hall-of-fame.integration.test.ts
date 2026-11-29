import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

/**
 * Hall of Fame permanent (C050, PR 1) sur PostgreSQL réel : fin de la saison S1 · 2026-2027 simulée au
 * 1er avril 2027 à minuit (heure de Paris, soit 2027-03-31T22:00:00Z), six comptes, classement figé, ex æquo,
 * rejeu sans doublon, garde de lancement (S3 · 2026 jamais récompensée), contestation retardant l'attribution
 * 7 jours au plus, badge et Hall of Fame à vie, affichage sur son propre profil. Nécessite `TEST_DATABASE_URL` :
 * suite SKIPPÉE sinon. Aucun appel Discord : la fonction n'en fait aucun.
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
if (!url) console.warn("[tower-season-hall-of-fame.integration.test] TEST_DATABASE_URL absente : suite SKIPPÉE, Hall of Fame NON validé sur SQL réel.");

const HOUR = 3600000;
const DAY = 24 * HOUR;
/** 1er avril 2027 à 00:00, heure de Paris (heure d'été) : fin exclusive de S1 · 2026-2027. */
const S1_END = new Date("2027-03-31T22:00:00Z");
/** Fin exclusive de S2 · 2027 (1er juillet 2027 à 00:00, Paris) : expiration du titre et du cadre de S1. */
const S2_END = new Date("2027-06-30T22:00:00Z");

describe.skipIf(!url)("Hall of Fame permanent The Tower (PostgreSQL)", () => {
  let db: PrismaClient;
  let lib: typeof import("./tower-season-awards");
  const scope = "hof-" + randomUUID();
  const communityId = scope + "-c";
  const id = (name: string) => scope + "-" + name;
  const NAMES = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot"] as const;
  let sequence = 0;

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as PrismaClient;
    lib = await import("./tower-season-awards");
  });
  async function cleanup() {
    await db.towerChallengeAppeal.deleteMany({ where: { communityId } });
    await db.community.deleteMany({ where: { id: communityId } });
    await db.user.deleteMany({ where: { id: { startsWith: scope } } });
  }
  afterAll(async () => {
    if (db) { await cleanup(); await db.$disconnect(); }
    vi.unstubAllEnvs();
  });
  /** Crédite `floors` étages à `name`, validés (rewardedAt) à l'instant `when`. */
  async function credit(name: string, floors: number, when: string) {
    const assignedAt = new Date(new Date(when).getTime() - 2 * HOUR);
    return db.towerChallengeAttempt.create({
      data: {
        communityId, userId: id(name), definitionId: communityId + "-def", requestKey: "hof-" + sequence++, title: "Défi", instructions: "Consigne",
        rewardFloors: floors, status: "APPROVED", assignedAt, expiresAt: new Date(assignedAt.getTime() + 48 * HOUR), rewardedAt: new Date(when),
      },
    });
  }
  const awards = () => db.towerSeasonAward.findMany({ where: { communityId }, orderBy: [{ place: "asc" }, { userId: "asc" }] });

  beforeEach(async () => {
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
    vi.stubEnv("TOWER_SEASON_AWARDS_ENABLED", "true");
    await cleanup();
    await db.community.create({
      data: { id: communityId, name: communityId, slug: communityId, status: "ACTIVE", discordGuildId: scope + "-g", towerChallengesEnabled: true },
    });
    await db.user.createMany({ data: NAMES.map(name => ({ id: id(name), discordId: id(name), discordName: name })) });
    // echo a quitté le serveur avant l'attribution : exclu du podium.
    await db.membership.createMany({
      data: NAMES.map(name => ({ communityId, userId: id(name), status: name === "echo" ? "LEFT" as const : "ACTIVE" as const })),
    });
    await db.towerChallengeDefinition.create({ data: { id: communityId + "-def", communityId, title: "Défi", instructions: "Consigne", rewardFloors: 1 } });
    // S1 · 2026-2027 (1er décembre 2026 → 31 mars 2027 inclus, heure de Paris).
    await credit("alpha", 3, "2027-01-10T10:00:00Z");
    await credit("alpha", 3, "2027-02-10T10:00:00Z");
    // bravo et charlie : strictement à égalité (4 étages, 1 défi difficile, même heure d'arrivée au total).
    await credit("bravo", 3, "2027-01-11T10:00:00Z");
    await credit("bravo", 1, "2027-02-11T10:00:00Z");
    await credit("charlie", 3, "2027-01-12T10:00:00Z");
    await credit("charlie", 1, "2027-02-11T10:00:00Z");
    await credit("delta", 3, "2027-03-01T10:00:00Z");
    // echo serait premier, mais n'est plus membre actif.
    for (const day of ["2027-01-05", "2027-01-06", "2027-01-07"]) await credit("echo", 3, day + "T10:00:00Z");
    // foxtrot : preuves validées après la fin de S1 (31/03 à 22:30 UTC = 1er avril 00:30 à Paris) : comptent pour S2.
    for (const minute of ["30", "31", "32"]) await credit("foxtrot", 3, "2027-03-31T22:" + minute + ":00Z");
  });

  it("fin de S1 simulée : podium figé, ex æquo à la même place, membre parti et preuve tardive écartés", async () => {
    const summary = await lib.awardTowerSeasonTitles(S1_END);
    expect(summary).toMatchObject({ failed: 0, delayed: 0, awarded: 3 });
    const rows = await awards();
    expect(rows.map(row => [row.userId, row.place])).toEqual([[id("alpha"), 1], [id("bravo"), 2], [id("charlie"), 2]]);
    for (const row of rows) {
      expect(row.seasonName).toBe("S1 · 2026-2027");
      expect(row.expiresAt.getTime()).toBe(S2_END.getTime());
      expect(row.announcedAt).toBeNull();
    }
    // Classement figé à l'attribution.
    expect(rows.map(row => [row.floors, row.difficultWins, row.reachedAt?.toISOString()])).toEqual([
      [6, 2, "2027-02-10T10:00:00.000Z"], [4, 1, "2027-02-11T10:00:00.000Z"], [4, 1, "2027-02-11T10:00:00.000Z"],
    ]);
    // delta est 4e (après deux 2es ex æquo) : non récompensé ; echo et foxtrot jamais.
    expect(await db.towerSeasonAward.count({ where: { userId: { in: [id("delta"), id("echo"), id("foxtrot")] } } })).toBe(0);
  });

  it("rejeu (et exécutions simultanées) sans doublon ni modification du classement figé", async () => {
    await Promise.all([lib.awardTowerSeasonTitles(S1_END), lib.awardTowerSeasonTitles(S1_END)]);
    const before = await awards();
    const again = await lib.awardTowerSeasonTitles(new Date(S1_END.getTime() + 6 * HOUR));
    expect(again.awarded).toBe(0);
    // Le classement change après l'attribution (crédit enregistré dans la saison, puis départ du champion) :
    // le podium figé ne reçoit aucun nouveau lauréat et ne change pas.
    await credit("delta", 3, "2027-03-15T10:00:00Z");
    await db.membership.updateMany({ where: { communityId, userId: id("alpha") }, data: { status: "LEFT" } });
    expect((await lib.awardTowerSeasonTitles(new Date(S1_END.getTime() + DAY))).awarded).toBe(0);
    const after = await awards();
    expect(after).toHaveLength(3);
    expect(after.map(row => [row.userId, row.place, row.floors, row.awardedAt.getTime()]))
      .toEqual(before.map(row => [row.userId, row.place, row.floors, row.awardedAt.getTime()]));
  });

  it("garde de lancement : la saison S3 · 2026 n'est jamais récompensée", async () => {
    await db.towerChallengeAttempt.deleteMany({ where: { communityId } });
    await credit("alpha", 3, "2026-10-10T10:00:00Z");
    await credit("bravo", 1, "2026-11-10T10:00:00Z");
    // 1er décembre 2026 à 00:00, heure de Paris (heure d'hiver) : S3 · 2026 vient de se terminer.
    for (const current of ["2026-11-30T23:00:00Z", "2026-12-05T12:00:00Z", "2027-02-28T12:00:00Z"]) {
      expect(await lib.awardTowerSeasonTitles(new Date(current))).toEqual({ communities: 0, awarded: 0, delayed: 0, failed: 0 });
    }
    expect(await db.towerSeasonAward.count({ where: { communityId } })).toBe(0);
  });

  it("contestation ouverte : attribution retardée, 7 jours au plus après la fin de la saison", async () => {
    const contested = await credit("delta", 1, "2027-03-20T10:00:00Z");
    await db.towerChallengeAppeal.create({
      data: { communityId, attemptId: contested.id, authorUserId: id("delta"), reason: "Contestation", dueAt: new Date(S1_END.getTime() + 30 * DAY), status: "OPEN" },
    });
    expect((await lib.awardTowerSeasonTitles(S1_END)).delayed).toBe(1);
    expect((await lib.awardTowerSeasonTitles(new Date(S1_END.getTime() + 7 * DAY - 60_000))).delayed).toBe(1);
    expect(await awards()).toHaveLength(0);
    const late = await lib.awardTowerSeasonTitles(new Date(S1_END.getTime() + 7 * DAY));
    expect(late).toMatchObject({ delayed: 0, awarded: 3 });
  });

  it("son propre profil : titre et cadre valables jusqu'à la fin de S2, badge gardé à vie", async () => {
    await lib.awardTowerSeasonTitles(S1_END);
    const during = await lib.getTowerSeasonHonoursForProfile(id("alpha"), id("alpha"), new Date("2027-04-15T12:00:00Z"));
    expect(during.active.map(award => award.title)).toEqual(["Champion · S1 · 2026-2027"]);
    expect(during.badges.map(badge => [badge.emoji, badge.label])).toEqual([["🥇", "Champion · S1 · 2026-2027"]]);
    const later = await lib.getTowerSeasonHonoursForProfile(id("alpha"), id("alpha"), new Date("2027-08-01T12:00:00Z"));
    expect(later.active).toEqual([]);
    expect(later.badges.map(badge => badge.label)).toEqual(["Champion · S1 · 2026-2027"]);
    // Un autre membre voit les mêmes badges ; un membre parti ne voit rien.
    expect((await lib.getTowerSeasonHonoursForProfile(id("delta"), id("charlie"), new Date("2027-08-01T12:00:00Z"))).badges.map(badge => badge.emoji)).toEqual(["🥈"]);
    expect(await lib.getTowerSeasonHonoursForProfile(id("echo"), id("alpha"))).toEqual({ active: [], badges: [] });
  });

  it("Hall of Fame permanent : lisible par les membres actifs, gardé après l'expiration et après un départ", async () => {
    await lib.awardTowerSeasonTitles(S1_END);
    // bravo quitte le serveur après l'attribution : il reste au Hall of Fame.
    await db.membership.updateMany({ where: { communityId, userId: id("bravo") }, data: { status: "LEFT" } });
    const hall = await lib.getTowerHallOfFame({ userId: id("delta"), communityId });
    expect(hall.status).toBe("HALL");
    if (hall.status !== "HALL") return;
    expect(hall.seasons.map(season => season.seasonName)).toEqual(["S1 · 2026-2027"]);
    expect(hall.seasons[0].entries).toEqual([
      { place: 1, displayName: "alpha", floors: 6, difficultWins: 2, emoji: "🥇", exAequo: false },
      { place: 2, displayName: "bravo", floors: 4, difficultWins: 1, emoji: "🥈", exAequo: true },
      { place: 2, displayName: "charlie", floors: 4, difficultWins: 1, emoji: "🥈", exAequo: true },
    ]);
    expect(await lib.getTowerHallOfFame({ userId: id("echo"), communityId })).toEqual({ status: "UNAVAILABLE" });
    vi.stubEnv("TOWER_SEASON_AWARDS_ENABLED", "false");
    expect(await lib.getTowerHallOfFame({ userId: id("delta"), communityId })).toEqual({ status: "DISABLED" });
  });
});

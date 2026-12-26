import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { wallClockNow } from "./wallclock";

/** R03 : données simulées écrites par le vrai chemin (accord, bail, intervalle). Aucune connexion à Discord. */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
if (!TEST_DATABASE_URL) console.warn("[voice-party] TEST_DATABASE_URL absent : test IGNORÉ (skipped).");

const GUILD = "123456789012345901";
const CHANNEL = "223456789012345901";
const COMMUNITY = "voice-party-community";
const OTHER = "voice-party-other";
const SESSION = "voice-party-session";
const PEOPLE = ["alice", "bob", "chloe", "outsider"] as const;
const id = (name: string) => `voice-party-${name}`;
const discordId = (name: (typeof PEOPLE)[number]) => `32345678901234590${PEOPLE.indexOf(name)}`;
const MIN = 60_000;

describe.skipIf(!TEST_DATABASE_URL)("partie détectée en vocal (Postgres)", () => {
  let db: import("@prisma/client").PrismaClient;
  let presence: typeof import("./session-voice-presence");
  let coordination: typeof import("./voice-presence-coordination");
  let generation = 0;
  const now = Date.now();

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    presence = await import("./session-voice-presence");
    coordination = await import("./voice-presence-coordination");
  });
  afterAll(async () => { await db.$disconnect(); });

  async function cleanup() {
    await db.session.deleteMany({ where: { id: SESSION } });
    await db.communityChannelConfig.deleteMany({ where: { communityId: COMMUNITY } });
    await db.membership.deleteMany({ where: { communityId: { in: [COMMUNITY, OTHER] } } });
    await db.community.deleteMany({ where: { id: { in: [COMMUNITY, OTHER] } } });
    await db.user.deleteMany({ where: { id: { in: PEOPLE.map(id) } } });
  }

  beforeEach(async () => {
    vi.stubEnv("VOICE_PRESENCE_ENABLED", "true");
    vi.stubEnv("VOICE_PARTY_ENABLED", "true");
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true");
    vi.stubEnv("PROFILE_VISIBILITY_ENABLED", "true");
    await cleanup();
    await db.community.create({ data: { id: COMMUNITY, slug: COMMUNITY, name: "Vocal", discordGuildId: GUILD, status: "ACTIVE" } });
    await db.community.create({ data: { id: OTHER, slug: OTHER, name: "Autre", status: "ACTIVE" } });
    for (const name of PEOPLE) {
      await db.user.create({ data: { id: id(name), discordId: discordId(name), discordName: name } });
      await db.membership.create({ data: { userId: id(name), communityId: name === "outsider" ? OTHER : COMMUNITY, status: "ACTIVE" } });
    }
    await db.communityChannelConfig.create({ data: { communityId: COMMUNITY, category: "VOICE", discordChannelId: CHANNEL, enabled: true } });
    await db.session.create({ data: {
      id: SESSION, communityId: COMMUNITY, createdById: id("alice"), status: "SCHEDULED",
      date: new Date(wallClockNow().getTime() - 3 * 60 * MIN),
      invites: { create: ["bob", "chloe"].map(name => ({ userId: id(name), invitedById: id("alice"), status: "ACTIVE" as const })) },
    } });
  });
  afterEach(async () => { vi.unstubAllEnvs(); await cleanup(); });

  const consent = (name: string) => presence.grantSessionVoiceConsent(SESSION, id(name), new Date(now - 120 * MIN));
  const visit = (name: (typeof PEOPLE)[number], from: number, to: number) => presence.storeSessionVoiceInterval(
    { guildId: GUILD, channelIds: [CHANNEL], sessionId: SESSION, workerId: "voice-party-worker", generation },
    { memberKey: discordId(name), channelId: CHANNEL, startedAt: now - from * MIN, endedAt: now - to * MIN },
  );
  const parties = async (viewer: string) => (await presence.readSessionVoicePresence(SESSION, id(viewer)))?.parties;

  async function evening() {
    await consent("alice");
    await consent("bob");
    const lease = await coordination.claimSessionVoicePresenceLease(SESSION, "voice-party-worker", wallClockNow());
    if (!lease.claimed) throw new Error("bail refusé");
    generation = lease.generation;
    expect(await visit("alice", 60, 10)).toBe(true);
    expect(await visit("bob", 50, 20)).toBe(true);
  }

  it("détecte la partie, sans XP ni doublon au rejeu, et sans la personne non consentante", async () => {
    await evening();
    expect(await visit("chloe", 50, 20)).toBe(false);
    await Promise.all([visit("alice", 60, 10), visit("alice", 60, 10)]);
    expect(await parties("alice")).toEqual([{ startedAt: new Date(now - 50 * MIN), seconds: 1800, players: 2, names: ["alice", "bob"] }]);
    expect(await db.xpEvent.count({ where: { userId: { in: PEOPLE.map(id) } } })).toBe(0);
  });

  it("interrupteur éteint : réponse identique à avant", async () => {
    await evening();
    vi.stubEnv("VOICE_PARTY_ENABLED", "");
    expect(await presence.readSessionVoicePresence(SESSION, id("alice"))).not.toHaveProperty("parties");
    vi.stubEnv("VOICE_PARTY_ENABLED", "true");
    vi.stubEnv("VOICE_PRESENCE_ENABLED", "false");
    expect(await parties("alice")).toBeUndefined();
  });

  it("un invité ne voit que ses parties, sans noms ; un autre serveur ne voit rien", async () => {
    await evening();
    expect(await parties("bob")).toMatchObject([{ players: 2, names: [] }]);
    expect(await parties("chloe")).toEqual([]);
    expect(await presence.readSessionVoicePresence(SESSION, id("outsider"))).toBeNull();
  });

  it("arrivée tardive : l'invité ne lit rien d'avant son arrivée", async () => {
    await consent("chloe");
    await evening();
    expect(await visit("chloe", 35, 15)).toBe(true);
    expect(await parties("chloe")).toEqual([{ startedAt: new Date(now - 35 * MIN), seconds: 1200, players: 3, names: [] }]);
    expect(await parties("alice")).toMatchObject([{ startedAt: new Date(now - 50 * MIN), seconds: 2100, players: 3 }]);
  });

  it("retrait de l'accord : la partie disparaît pour tout le monde", async () => {
    await evening();
    expect(await presence.withdrawSessionVoiceConsent(SESSION, id("bob"))).toBe(true);
    expect(await parties("alice")).toEqual([]);
    expect(await parties("bob")).toEqual([]);
  });

  it("profil masqué : ne compte pas pour les autres, reste visible de soi", async () => {
    await evening();
    await db.userProfileVisibility.create({ data: { userId: id("bob"), visibility: "HIDDEN" } });
    expect(await parties("alice")).toEqual([]);
    expect(await parties("bob")).toMatchObject([{ players: 2, names: [] }]);
  });

  it("membre retiré du serveur ou compte supprimé : ne compte plus", async () => {
    await evening();
    await db.membership.updateMany({ where: { userId: id("bob"), communityId: COMMUNITY }, data: { status: "REMOVED" } });
    expect(await parties("alice")).toEqual([]);
    await db.membership.updateMany({ where: { userId: id("bob"), communityId: COMMUNITY }, data: { status: "ACTIVE" } });
    expect(await parties("alice")).toHaveLength(1);
    await db.user.delete({ where: { id: id("bob") } });
    expect(await parties("alice")).toEqual([]);
  });
});

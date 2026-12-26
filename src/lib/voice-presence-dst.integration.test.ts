import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * #1101 : les deux nuits de changement d'heure, sur le vrai worker (horloge simulée, Gateway factice). Une coupure de
 * 70 s doit donner une lacune de 70 s ; aucune coupure, aucune lacune.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const GUILD_ID = "123456789012345888";
const CHANNEL_ID = "223456789012345888";
const COMMUNITY_ID = "voice-dst-community";
const SESSION_ID = "voice-dst-session";
const USER_ID = "voice-dst-alice";

const gateway = vi.hoisted(() => ({ callbacks: [] as Array<{ onGap: (reason: string) => void; onGapRecovered: (at: number) => void }> }));
vi.mock("@/lib/session-voice-collector", () => ({
  createSessionVoiceCollector: (_env: unknown, callbacks: (typeof gateway.callbacks)[number]) => {
    gateway.callbacks.push(callbacks);
    return { start: () => undefined, stop: () => undefined };
  },
}));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
vi.mock("@/lib/current-user", () => ({ getCurrentUser: vi.fn() }));

describe.skipIf(!TEST_DATABASE_URL)("lacunes vocales aux changements d'heure", () => {
  let db: import("@prisma/client").PrismaClient;
  let runtime: typeof import("./voice-presence-worker-runtime");
  let wallclock: typeof import("./wallclock");

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    runtime = await import("./voice-presence-worker-runtime");
    wallclock = await import("./wallclock");
  });
  afterAll(async () => { await cleanup(); await db.$disconnect(); });

  async function cleanup() {
    await db.sessionVoicePresenceGap.deleteMany({ where: { sessionId: SESSION_ID } });
    await db.sessionVoicePresenceControl.deleteMany({ where: { sessionId: SESSION_ID } });
    await db.sessionVoicePresenceConsent.deleteMany({ where: { sessionId: SESSION_ID } });
    await db.session.deleteMany({ where: { id: SESSION_ID } });
    await db.communityChannelConfig.deleteMany({ where: { communityId: COMMUNITY_ID } });
    await db.community.deleteMany({ where: { id: COMMUNITY_ID } });
    await db.user.deleteMany({ where: { id: USER_ID } });
  }

  beforeEach(async () => {
    vi.useRealTimers();
    vi.stubEnv("VOICE_PRESENCE_ENABLED", "true");
    gateway.callbacks.length = 0;
    await cleanup();
    await db.community.create({ data: { id: COMMUNITY_ID, slug: COMMUNITY_ID, name: "Voice dst", discordGuildId: GUILD_ID, status: "ACTIVE" } });
    await db.user.create({ data: { id: USER_ID, discordId: "323456789012345888", discordName: "Alice" } });
    await db.communityChannelConfig.create({ data: { communityId: COMMUNITY_ID, category: "VOICE", discordChannelId: CHANNEL_ID, enabled: true } });
  });

  let running: { stop: () => Promise<void> } | null = null;
  afterEach(async () => { await running?.stop(); running = null; });

  async function start(instant: number) {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(instant);
    // La date d'une soirée, elle, reste saisie à l'heure de Paris.
    const date = new Date(wallclock.toWallClock(new Date(instant)).getTime() - 3600_000);
    await db.session.create({ data: { id: SESSION_ID, communityId: COMMUNITY_ID, createdById: USER_ID, date, status: "SCHEDULED" } });
    await db.sessionVoicePresenceConsent.create({ data: { sessionId: SESSION_ID, userId: USER_ID } });
    const worker = await runtime.startVoicePresenceWorkerRuntime(
      { token: "synthetic-token", pollIntervalMs: 3_600_000 },
      { processLike: { once: vi.fn(), removeListener: vi.fn() }, onFatal: vi.fn() },
    );
    running = worker;
    return worker;
  }
  const gaps = () => db.sessionVoicePresenceGap.findMany({ where: { sessionId: SESSION_ID }, orderBy: { startedAt: "asc" } });

  it.each([
    ["25/10/2026, retour à l'heure d'hiver", "2026-10-25T00:59:20.000Z"],
    ["28/03/2027, passage à l'heure d'été", "2027-03-28T00:59:20.000Z"],
  ])("%s : aucune coupure, aucune lacune ni reprise de bail", async (_label, iso) => {
    const at = Date.parse(iso);
    const worker = await start(at);
    for (let step = 1; step <= 7; step++) {
      vi.setSystemTime(at + step * 10_000);
      await worker.refresh();
    }
    expect(await gaps()).toEqual([]);
    expect(await db.sessionVoicePresenceControl.findUnique({ where: { sessionId: SESSION_ID }, select: { generation: true } })).toEqual({ generation: 1 });
    expect(gateway.callbacks).toHaveLength(1);
  });

  it.each([
    ["25/10/2026", "2026-10-25T00:59:20.000Z"],
    ["28/03/2027", "2027-03-28T00:59:20.000Z"],
  ])("%s : une coupure de 70 s donne une lacune de 70 s", async (_label, iso) => {
    const at = Date.parse(iso);
    const worker = await start(at);
    gateway.callbacks[0].onGap("transport_closed");
    // Écriture terminée avant d'avancer l'horloge : une transaction ne doit pas voir un saut de 10 s.
    await vi.waitFor(async () => expect(await gaps()).toHaveLength(1), { timeout: 5_000 });
    for (let step = 1; step <= 7; step++) {
      vi.setSystemTime(at + step * 10_000);
      await worker.refresh();
    }
    gateway.callbacks[0].onGapRecovered(Date.now());
    await vi.waitFor(async () => expect((await gaps())[0]?.resumedAt).toBeTruthy());
    const [gap, ...others] = await gaps();
    expect(others).toEqual([]);
    expect(gap.resumedAt!.getTime() - gap.startedAt.getTime()).toBe(70_000);
    // Horodatage réel : l'écran l'affiche à l'heure de Paris.
    expect(gap.startedAt.toISOString()).toBe(iso);
  });
});

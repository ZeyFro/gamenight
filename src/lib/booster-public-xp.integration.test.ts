import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";

/**
 * C089/D15 (relevé réel du 29-30/11/2026) et B07 (décision du 30/11/2026), PostgreSQL jetable
 * (`TEST_DATABASE_URL`, 127.0.0.1 uniquement), jamais Neon ni Production. Ignorée sans `TEST_DATABASE_URL` :
 * à signaler « skipped », jamais présentée comme passée. Aucun appel Discord.
 *
 * Scénario réel : ZeyFro booste (BoosterSupport.boosting = true) et a enregistré une fois son réglage de visibilité
 * (ligne UserProfileVisibility COMMUNITY, profil visible). Melah, autre membre actif, doit voir le badge, le halo,
 * l'exclusif booster équipé et ZeyFro sur le Mur des soutiens.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

vi.mock("@/lib/prisma", async () => {
  const { PrismaClient: Client } = await import("@prisma/client");
  if (TEST_DATABASE_URL && new URL(TEST_DATABASE_URL).hostname !== "127.0.0.1") throw new Error("Postgres local uniquement");
  return { prisma: TEST_DATABASE_URL ? new Client({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
vi.mock("@/lib/notification-executor-kick", () => ({ kickNotificationExecutor: vi.fn() }));
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn() }));
vi.mock("@/lib/community-announce", () => ({ postToCommunity: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/notifications", () => ({ createNotification: vi.fn() }));

describe.skipIf(!TEST_DATABASE_URL)("PostgreSQL isolé — boosters visibles par les autres membres et +10 % d'XP", () => {
  let db: PrismaClient;
  const ids: Record<"community" | "zeyfro" | "melah" | "alex" | "hidden", string> = {} as never;

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as PrismaClient;
  });
  afterAll(async () => {
    await db?.$disconnect();
  });
  afterEach(() => vi.unstubAllEnvs());

  beforeEach(async () => {
    await db.$executeRawUnsafe(
      `TRUNCATE "BoosterSupport", "BoosterSupportSpace", "ProfileEntitlement", "ProfileCustomization", "UserProfileEffectsPreference", "UserProfileVisibility", "XpEvent", "LevelUpEvent", "CommunityMemberStats", "Membership", "User", "Community" CASCADE`,
    );
    ids.community = (await db.community.create({ data: { slug: "tower", name: "The Tower", status: "ACTIVE", discordGuildId: "100000000000000001" } })).id;
    for (const [key, discordId, name] of [
      ["zeyfro", "100000000000000021", "ZeyFro"],
      ["melah", "100000000000000022", "Melah"],
      ["alex", "100000000000000023", "AlexGG"],
      ["hidden", "100000000000000024", "Anna"],
    ] as const) {
      ids[key] = (await db.user.create({ data: { discordId, discordName: name } })).id;
      await db.membership.create({ data: { userId: ids[key], communityId: ids.community, status: "ACTIVE", joinedAt: new Date() } });
    }
    const since = new Date("2026-11-28T10:00:00.000Z");
    for (const key of ["zeyfro", "alex", "hidden"] as const) {
      await db.boosterSupport.create({ data: { communityId: ids.community, userId: ids[key], discordId: key, boosting: true, since, checkedAt: new Date() } });
    }
    // ZeyFro a enregistré son réglage une fois : profil VISIBLE (COMMUNITY). Anna a masqué le sien.
    await db.userProfileVisibility.create({ data: { userId: ids.zeyfro, visibility: "COMMUNITY" } });
    await db.userProfileVisibility.create({ data: { userId: ids.hidden, visibility: "HIDDEN" } });
    vi.stubEnv("DISCORD_BOOSTERS_ENABLED", "true");
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true");
    vi.stubEnv("PROFILE_VISIBILITY_ENABLED", "true");
    (await import("./default-community")).resetDefaultCommunityIdCache();
  });

  it("C089 : le Mur des soutiens montre un booster au profil visible (ligne COMMUNITY), jamais un profil masqué", async () => {
    const { loadSupportWall } = await import("./booster-support");
    expect((await loadSupportWall(ids.community)).map((entry) => entry.name).sort()).toEqual(["AlexGG", "ZeyFro"]);
  });

  it("C089 : un autre membre lit la distinction Booster de ZeyFro (badge + halo), et plus rien après la fin du boost", async () => {
    const { loadMemberBoosterState } = await import("./booster-profile");
    expect(await loadMemberBoosterState({ userId: ids.zeyfro, communityId: ids.community })).toEqual({ kind: "ACTIVE", since: "2026-11-28T10:00:00.000Z" });
    expect(await loadMemberBoosterState({ userId: ids.melah, communityId: ids.community })).toEqual({ kind: "INACTIVE" });
    await db.boosterSupport.updateMany({ where: { userId: ids.zeyfro }, data: { boosting: false, endedAt: new Date() } });
    expect(await loadMemberBoosterState({ userId: ids.zeyfro, communityId: ids.community })).toEqual({ kind: "INACTIVE" });
    vi.stubEnv("DISCORD_BOOSTERS_ENABLED", "");
    expect(await loadMemberBoosterState({ userId: ids.alex, communityId: ids.community })).toEqual({ kind: "DISABLED" });
  });

  it("C089 : un booster actif équipe un exclusif booster, visible par Melah ; la fin du boost l'éteint sans effacer le choix", async () => {
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "true");
    const lib = await import("./profile-customization");
    expect((await lib.getCustomizationState(ids.zeyfro, ids.community)).boosterEligible).toBe(true);
    expect(await lib.saveCustomization(ids.zeyfro, ids.community, { frameFxId: "frame-nitro" })).toBe("saved");
    expect((await lib.loadProfilePresentation(ids.melah, ids.zeyfro))?.frameFx?.id).toBe("frame-nitro");

    await db.boosterSupport.updateMany({ where: { userId: ids.zeyfro }, data: { boosting: false, endedAt: new Date() } });
    expect((await lib.loadProfilePresentation(ids.melah, ids.zeyfro))?.frameFx).toBeNull();
    expect(await db.profileCustomization.count({ where: { userId: ids.zeyfro, frameFxId: "frame-nitro" } })).toBe(1);
    // Un non-booster ne peut pas équiper l'exclusif.
    expect(await lib.saveCustomization(ids.melah, ids.community, { frameFxId: "frame-nitro" })).toBe("not_owned");
  });

  it("B07 : booster actif = +10 % (arrondi demi vers le haut), boost terminé = rien, non-booster = rien, flag éteint = rien", async () => {
    const { awardXp } = await import("./xp-actions");
    const total = async (userId: string) =>
      (await db.communityMemberStats.findUnique({ where: { communityId_userId: { communityId: ids.community, userId } } }))?.xpTotal ?? 0;

    expect(await awardXp(ids.zeyfro, ids.community, "VOTE", "b07-a", 15, { applyStreak: false })).toMatchObject({ awarded: true });
    expect(await total(ids.zeyfro)).toBe(17);
    expect((await db.xpEvent.findFirstOrThrow({ where: { userId: ids.zeyfro, sourceId: "b07-a" } })).amount).toBe(17);

    expect(await awardXp(ids.melah, ids.community, "VOTE", "b07-b", 15, { applyStreak: false })).toMatchObject({ awarded: true });
    expect(await total(ids.melah)).toBe(15);

    // Fin du boost : aucun bonus sur les gains suivants, et le gain déjà crédité n'est pas repris (aucune rétroactivité).
    await db.boosterSupport.updateMany({ where: { userId: ids.zeyfro }, data: { boosting: false, endedAt: new Date() } });
    expect(await awardXp(ids.zeyfro, ids.community, "VOTE", "b07-c", 15, { applyStreak: false })).toMatchObject({ awarded: true });
    expect(await total(ids.zeyfro)).toBe(32);

    vi.stubEnv("DISCORD_BOOSTERS_ENABLED", "false");
    expect(await awardXp(ids.alex, ids.community, "VOTE", "b07-d", 15, { applyStreak: false })).toMatchObject({ awarded: true });
    expect(await total(ids.alex)).toBe(15);
  });
});

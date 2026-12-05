import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";

/**
 * D5 : balayage des équipes DISSOUTES dont les salons existent encore (cron des rappels). PostgreSQL local jetable ; aucun appel Discord (file
 * seulement). Suite SKIPPÉE sans `TEST_DATABASE_URL`.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

vi.mock("@/lib/notification-executor-kick", () => ({ kickNotificationExecutor: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient: Client } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new Client({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
if (!TEST_DATABASE_URL) console.warn("[discord-team-space-sweep] TEST_DATABASE_URL absente : suite SKIPPÉE.");

describe.skipIf(!TEST_DATABASE_URL)("balayage des espaces d'équipe dissous (D5)", () => {
  let db: PrismaClient;
  let sweep: typeof import("./discord-team-space-sweep");
  let hooks: typeof import("./discord-team-space-hooks");
  let delivery: typeof import("./notification-delivery");
  let loggerModule: typeof import("./logger");
  const ids: Record<string, string> = {};
  const GUILD = "444444444444444444";

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as PrismaClient;
    sweep = await import("./discord-team-space-sweep");
    hooks = await import("./discord-team-space-hooks");
    delivery = await import("./notification-delivery");
    loggerModule = await import("./logger");
  });
  afterAll(async () => { await db?.$disconnect(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.stubEnv("DISCORD_TEAM_SPACES_ENABLED", "true");
    vi.stubEnv("NOTIFICATION_EXECUTOR_ENABLED", "true");
    vi.stubEnv("DISCORD_BOT_TOKEN", "faux-jeton-de-test");
    await db.$executeRawUnsafe('TRUNCATE "DiscordTeamSpace", "NotificationDelivery", "NotificationEvent", "CommunityTeamMember", "CommunityTeam", "Membership", "User", "Game", "Community" CASCADE');
    ids.community = (await db.community.create({ data: { slug: "sweep", name: "Balayage", status: "ACTIVE", communityTeamsEnabled: true, discordGuildId: GUILD } })).id;
    ids.user = (await db.user.create({ data: { discordId: "855555555555555555", discordName: "membre" } })).id;
    await db.membership.create({ data: { userId: ids.user, communityId: ids.community, status: "ACTIVE" } });
    ids.game = (await db.game.create({ data: { name: "Valheim", source: "MANUAL", addedById: ids.user } })).id;
  });

  const team = async (name: string, opts: { members?: string[]; recruiting?: boolean; deleted?: boolean } = {}) => {
    const created = await db.communityTeam.create({ data: { communityId: ids.community, gameId: ids.game, createdById: ids.user, captainId: ids.user, name, description: "Équipe de test.",
      platform: "PC", maxMembers: 4, isRecruiting: opts.recruiting ?? false } });
    for (const userId of opts.members ?? []) await db.communityTeamMember.create({ data: { communityId: ids.community, teamId: created.id, userId } });
    await db.discordTeamSpace.create({ data: { teamId: created.id, communityId: ids.community, guildId: GUILD, channelId: `${name}-chan`, voiceChannelId: `${name}-voice`, deletedAt: opts.deleted ? new Date() : null } });
    return created;
  };
  const events = (teamId: string) => db.notificationEvent.findMany({ where: { eventType: "TEAM_SPACE_SYNC", sourceId: teamId } });

  it("I5 : un échec d'enfilement après la dissolution ne lève jamais, est journalisé, puis le balayage rattrape la suppression des salons", async () => {
    const dissolved = await team("Dissoute");
    const error = vi.spyOn(loggerModule.logger, "error").mockImplementation(() => undefined);
    vi.spyOn(delivery, "createNotificationEvent").mockRejectedValueOnce(new Error("base indisponible"));
    // La dissolution est déjà faite : la mise en file ne doit pas lever (sinon 500 côté web) mais ne doit pas non plus passer inaperçue.
    await expect(hooks.requestTeamSpaceAfterDissolution({ communityId: ids.community, teamId: dissolved.id, actorUserId: ids.user, formerMemberDiscordIds: [] })).resolves.toBeUndefined();
    expect(await events(dissolved.id)).toHaveLength(0);
    expect(error).toHaveBeenCalledWith("discord-team-space", expect.stringContaining("Suppression des salons non enfilée"), expect.anything());
    // Rattrapage.
    expect(await sweep.sweepDissolvedTeamSpaces()).toEqual({ enabled: true, checked: 1, queued: 1, blocked: 0, failed: 0 });
    const [event] = await events(dissolved.id);
    expect(event.payload).toMatchObject({ intent: "delete" });
  });

  it("I5 : un échec d'enfilement DANS le balayage est compté, journalisé, et réessayé au passage suivant", async () => {
    await team("Coincee");
    const error = vi.spyOn(loggerModule.logger, "error").mockImplementation(() => undefined);
    const failing = vi.spyOn(delivery, "createNotificationEvent").mockRejectedValueOnce(new Error("base indisponible"));
    expect(await sweep.sweepDissolvedTeamSpaces()).toMatchObject({ checked: 1, queued: 0, failed: 1 });
    expect(error).toHaveBeenCalled();
    failing.mockRestore();
    expect(await sweep.sweepDissolvedTeamSpaces()).toMatchObject({ checked: 1, queued: 1, failed: 0 });
  });

  it("idempotent : une suppression déjà demandée récemment n'est pas redemandée à chaque passage", async () => {
    const t = await team("Une fois");
    expect(await sweep.sweepDissolvedTeamSpaces()).toMatchObject({ queued: 1 });
    expect(await sweep.sweepDissolvedTeamSpaces()).toMatchObject({ checked: 0, queued: 0 });
    expect(await events(t.id)).toHaveLength(1);
  });

  it("ne touche que les équipes réellement dissoutes : membres présents (même inactifs), recrutement ouvert, salons déjà supprimés : jamais enfilés", async () => {
    const withMember = await team("AvecMembre", { members: [ids.user] });
    await db.membership.update({ where: { communityId_userId: { communityId: ids.community, userId: ids.user } }, data: { status: "LEFT" } });
    // Une seule équipe par joueur et par communauté : un second joueur porte la seconde équipe.
    const second = await db.user.create({ data: { discordId: "866666666666666666", discordName: "second" } });
    await db.membership.create({ data: { userId: second.id, communityId: ids.community, status: "ACTIVE" } });
    const recruitingWithMember = await team("RecruteAvecMembre", { recruiting: true, members: [second.id] });
    const alreadyDeleted = await team("Supprimee", { deleted: true });
    expect(await sweep.sweepDissolvedTeamSpaces()).toMatchObject({ enabled: true, checked: 0, queued: 0 });
    for (const t of [withMember, recruitingWithMember, alreadyDeleted]) expect(await events(t.id)).toHaveLength(0);
  });

  it("M1 : une équipe VIDÉE mais restée en recrutement (deux départs simultanés) est quand même balayée, et son recrutement est fermé", async () => {
    const t = await team("VideeOuverte", { recruiting: true });
    expect(await sweep.sweepDissolvedTeamSpaces()).toMatchObject({ checked: 1, queued: 1 });
    expect(await events(t.id)).toHaveLength(1);
    expect((await db.communityTeam.findUniqueOrThrow({ where: { id: t.id } })).isRecruiting).toBe(false);
  });

  it("M2 : 26 équipes bloquées (en tête du tri) n'empêchent pas une équipe libre d'être balayée", async () => {
    for (let i = 0; i < 26; i++) {
      const blocked = await team(`Bloquee${i}`);
      await db.moderationReport.create({ data: { communityId: ids.community, guildId: GUILD, channelId: `Bloquee${i}-chan`, messageId: `m${i}`, authorDiscordId: "a", reporterDiscordId: "r",
        messageUrl: `https://discord.com/channels/${GUILD}/Bloquee${i}-chan/m${i}`, excerpt: "message signalé" } });
      // Les bloquées sont les plus anciennes dans l'ordre du balayage.
      await db.discordTeamSpace.update({ where: { teamId: blocked.id }, data: { updatedAt: new Date(Date.now() - 86_400_000 - i * 1000) } });
    }
    const free = await team("Libre");
    expect(await sweep.sweepDissolvedTeamSpaces()).toMatchObject({ checked: 1, queued: 1 });
    expect(await events(free.id)).toHaveLength(1);
  });

  it("sans la file des espaces d'équipe (drapeau fermé) : aucune lecture ni écriture", async () => {
    await team("Fermee");
    expect(await sweep.sweepDissolvedTeamSpaces(25, { DISCORD_TEAM_SPACES_ENABLED: "false" } as unknown as NodeJS.ProcessEnv)).toEqual({ enabled: false, checked: 0, queued: 0, blocked: 0, failed: 0 });
    expect(await db.notificationEvent.count()).toBe(0);
  });

  it("branché sur le cron des rappels existant (aucune nouvelle route, aucun nouvel interrupteur)", () => {
    const route = readFileSync("src/app/api/cron/reminders/route.ts", "utf8");
    expect(route).toContain('from "@/lib/discord-team-space-sweep"');
    expect(route).toContain("sweepDissolvedTeamSpaces()");
    expect(route).toContain("sweepPendingTeamSpaces()");
  });

  describe("reprise des équipes sans espace quand une place se libère", () => {
    let seq = 0;
    const HOUR = 3_600_000;
    /** Équipe SANS espace, créée il y a `ageHours` heures, avec son propre membre actif (un joueur = une équipe). */
    const bare = async (name: string, ageHours: number, opts: { membership?: "ACTIVE" | "LEFT"; noMember?: boolean } = {}) => {
      seq += 1;
      const owner = await db.user.create({ data: { discordId: `87000000000000${String(seq).padStart(4, "0")}`, discordName: `joueur-${seq}` } });
      await db.membership.create({ data: { userId: owner.id, communityId: ids.community, status: opts.membership ?? "ACTIVE" } });
      const created = await db.communityTeam.create({ data: { communityId: ids.community, gameId: ids.game, createdById: owner.id, captainId: owner.id, name, description: "Équipe en attente.",
        platform: "PC", maxMembers: 4, createdAt: new Date(Date.now() - ageHours * HOUR) } });
      if (!opts.noMember) await db.communityTeamMember.create({ data: { communityId: ids.community, teamId: created.id, userId: owner.id } });
      return { ...created, ownerId: owner.id };
    };
    const space = async (name: string, opts: { archived?: boolean; deleted?: boolean } = {}) => {
      const t = await team(name);
      await db.discordTeamSpace.update({ where: { teamId: t.id }, data: { archived: opts.archived ?? false, deletedAt: opts.deleted ? new Date() : null } });
      return t;
    };
    const provisionEvents = async (teamId: string) => (await events(teamId)).filter((event) => (event.payload as { intent?: string }).intent === "provision");

    it("quota : seuls les espaces ACTIFS comptent ; la plus ancienne équipe est reprise la première, sans doublon au passage suivant", async () => {
      vi.stubEnv("DISCORD_TEAM_SPACES_MAX_PER_COMMUNITY", "2");
      await space("Active");
      await space("Archivee", { archived: true });
      await space("Supprimee", { deleted: true });
      const oldest = await bare("Ancienne", 10);
      const middle = await bare("Moyenne", 5);
      const newest = await bare("Recente", 1);
      // 1 actif sur 2 : une seule place libre, pour la plus ancienne.
      expect(await sweep.sweepPendingTeamSpaces()).toEqual({ enabled: true, checked: 1, queued: 1, failed: 0 });
      expect(await provisionEvents(oldest.id)).toHaveLength(1);
      expect(await provisionEvents(middle.id)).toHaveLength(0);
      expect(await provisionEvents(newest.id)).toHaveLength(0);
      // Passage suivant : la demande en cours occupe la place, aucun doublon ni dépassement du quota.
      expect(await sweep.sweepPendingTeamSpaces()).toEqual({ enabled: true, checked: 0, queued: 0, failed: 0 });
      expect(await provisionEvents(oldest.id)).toHaveLength(1);
    });

    it("quota atteint : rien n'est demandé ; dès qu'un espace est archivé (ou supprimé), la plus ancienne équipe sans espace est reprise", async () => {
      vi.stubEnv("DISCORD_TEAM_SPACES_MAX_PER_COMMUNITY", "1");
      const holder = await space("Occupe");
      const waiting = await bare("Attente", 3);
      expect(await sweep.sweepPendingTeamSpaces()).toMatchObject({ checked: 0, queued: 0 });
      expect(await provisionEvents(waiting.id)).toHaveLength(0);
      await db.discordTeamSpace.update({ where: { teamId: holder.id }, data: { archived: true } });
      expect(await sweep.sweepPendingTeamSpaces()).toMatchObject({ checked: 1, queued: 1 });
      expect(await provisionEvents(waiting.id)).toHaveLength(1);
    });

    it("plafonne les créations par passage et les enchaîne par ancienneté, sans rafale ni doublon", async () => {
      expect(sweep.TEAM_SPACE_PENDING_BATCH).toBe(3);
      const teams = [];
      for (let i = 0; i < 5; i++) teams.push(await bare(`Equipe${i}`, 50 - i)); // Equipe0 = la plus ancienne
      expect(await sweep.sweepPendingTeamSpaces()).toMatchObject({ checked: 3, queued: 3 });
      expect((await Promise.all(teams.map((t) => provisionEvents(t.id)))).map((e) => e.length)).toEqual([1, 1, 1, 0, 0]);
      expect(await sweep.sweepPendingTeamSpaces()).toMatchObject({ checked: 2, queued: 2 });
      expect((await Promise.all(teams.map((t) => provisionEvents(t.id)))).map((e) => e.length)).toEqual([1, 1, 1, 1, 1]);
      expect(await sweep.sweepPendingTeamSpaces()).toMatchObject({ checked: 0, queued: 0 });
      // Seulement la file des espaces : aucun autre type d'événement, donc aucune notification Discord supplémentaire.
      expect(await db.notificationEvent.findMany({ where: { eventType: { not: "TEAM_SPACE_SYNC" } } })).toHaveLength(0);
      expect(await db.notificationDelivery.count()).toBe(5);
    });

    it("rotation : une demande plus ancienne que le délai de reprise peut être refaite (équipe refusée au quota, puis place libérée)", async () => {
      const t = await bare("Refusee", 8);
      expect(await sweep.sweepPendingTeamSpaces()).toMatchObject({ queued: 1 });
      expect(await sweep.sweepPendingTeamSpaces()).toMatchObject({ checked: 0, queued: 0 });
      // La demande vieillit au-delà du délai de reprise : l'équipe redevient candidate (la file dédoublonne par créneau).
      await db.notificationEvent.updateMany({ where: { sourceId: t.id }, data: { createdAt: new Date(Date.now() - (sweep.TEAM_SPACE_PENDING_RETRY_MINUTES + 1) * 60_000) } });
      expect(await sweep.sweepPendingTeamSpaces()).toMatchObject({ checked: 1, queued: 1 });
    });

    it("n'enfile ni équipe vide, ni équipe dont les membres ne sont plus actifs, ni équipe qui a déjà un espace, ni communauté non reliée", async () => {
      await bare("Vide", 9, { noMember: true });
      await bare("Partie", 9, { membership: "LEFT" });
      const has = await space("ADejaUnEspace");
      expect(await sweep.sweepPendingTeamSpaces()).toMatchObject({ checked: 0, queued: 0 });
      await bare("Libre", 2);
      await db.community.update({ where: { id: ids.community }, data: { discordGuildId: null } });
      expect(await sweep.sweepPendingTeamSpaces()).toMatchObject({ checked: 0, queued: 0 });
      expect(await provisionEvents(has.id)).toHaveLength(0);
    });

    it("sans la file des espaces d'équipe (drapeau fermé) : aucune lecture ni écriture", async () => {
      await bare("Fermee", 4);
      expect(await sweep.sweepPendingTeamSpaces(3, { DISCORD_TEAM_SPACES_ENABLED: "false" } as unknown as NodeJS.ProcessEnv)).toEqual({ enabled: false, checked: 0, queued: 0, failed: 0 });
      expect(await db.notificationEvent.count()).toBe(0);
    });

    it("alerte du capitaine : quota atteint, erreur après le délai de grâce, rien si l'équipe a son espace", async () => {
      const alert = await import("./team-space-captain-alert");
      vi.stubEnv("DISCORD_TEAM_SPACES_MAX_PER_COMMUNITY", "1");
      const fresh = await bare("Neuve", 0);
      const old = await bare("Vieille", 3);
      await space("Occupe");
      // Quota atteint : le capitaine est prévenu (même pour une équipe neuve), la raison est « quota ».
      const full = await alert.loadTeamSpaceCaptainAlerts(fresh.ownerId, ids.community, [fresh.id]);
      expect(full.get(fresh.id)?.reason).toBe("quota");
      expect(full.get(fresh.id)?.message).toContain("dès qu’une place se libère");
      expect(full.get(fresh.id)?.message).not.toMatch(/DISCORD_|quota|variable/i);
      // Place libre : équipe neuve = création en cours (rien) ; ancienne = erreur de création.
      await db.discordTeamSpace.updateMany({ data: { archived: true } });
      expect((await alert.loadTeamSpaceCaptainAlerts(fresh.ownerId, ids.community, [fresh.id])).size).toBe(0);
      expect((await alert.loadTeamSpaceCaptainAlerts(old.ownerId, ids.community, [old.id])).get(old.id)?.reason).toBe("error");
      // Une équipe qui a son espace n'alerte pas.
      await db.discordTeamSpace.create({ data: { teamId: old.id, communityId: ids.community, guildId: GUILD, channelId: "old-chan", voiceChannelId: "old-voice" } });
      expect((await alert.loadTeamSpaceCaptainAlerts(old.ownerId, ids.community, [old.id])).size).toBe(0);
      // Fonctionnalité éteinte : jamais d'alerte.
      expect((await alert.loadTeamSpaceCaptainAlerts(fresh.ownerId, ids.community, [fresh.id], new Date(), false)).size).toBe(0);
    });
  });
});

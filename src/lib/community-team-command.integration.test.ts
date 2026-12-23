import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";

/**
 * `/equipe creer | inviter | quitter | dissoudre | titre | infos` : PostgreSQL jetable (`TEAM_DATABASE_URL` = `TEST_DATABASE_URL`),
 * jamais Neon ni Production. Aucun appel Discord réel : `editSetupResponse` est un double, le client Discord des espaces aussi ;
 * la file passe par les vraies tables `NotificationEvent` / `NotificationDelivery`. Ignorée sans `TEST_DATABASE_URL` (à signaler « skipped »).
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const mocks = vi.hoisted(() => ({ edit: vi.fn() }));

vi.mock("@/lib/prisma", async () => {
  const { PrismaClient: Client } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new Client({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
vi.mock("@/lib/rate-limit", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/rate-limit")>()), checkRateLimit: () => true }));
vi.mock("@/lib/notification-executor-kick", () => ({ kickNotificationExecutor: vi.fn() }));
vi.mock("@/lib/discord-rest", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/discord-rest")>()), editSetupResponse: mocks.edit }));

const GUILD = "100000000000000001";
const APP = "300000000000000001";
const did = (n: number) => `2000000000000${String(n).padStart(5, "0")}`;
const CREATOR = did(1);

describe.skipIf(!TEST_DATABASE_URL)("/equipe : gestion d'équipe (PostgreSQL isolé)", () => {
  let db: PrismaClient;
  let manage: typeof import("./discord-team-manage");
  let components: typeof import("./discord-team-components");
  let teams: typeof import("./community-teams");
  let queue: typeof import("./discord-team-space-queue");
  let runner: typeof import("./discord-team-space-runner");
  let welcome: typeof import("./discord-team-space-welcome");
  let notify: typeof import("./team-invitation-notify");
  let dispatch: typeof import("./notification-dispatch");
  let spaces: typeof import("./discord-team-spaces");
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as PrismaClient;
    manage = await import("./discord-team-manage");
    components = await import("./discord-team-components");
    teams = await import("./community-teams");
    queue = await import("./discord-team-space-queue");
    runner = await import("./discord-team-space-runner");
    welcome = await import("./discord-team-space-welcome");
    notify = await import("./team-invitation-notify");
    dispatch = await import("./notification-dispatch");
    spaces = await import("./discord-team-spaces");
  });
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => { vi.unstubAllEnvs(); });

  const enableDelivery = () => {
    vi.stubEnv("NOTIFICATION_EXECUTOR_ENABLED", "true");
    vi.stubEnv("DISCORD_BOT_TOKEN", "faux-jeton-de-test");
  };
  const enableSpaces = () => {
    enableDelivery();
    vi.stubEnv("DISCORD_TEAM_SPACES_ENABLED", "true");
  };

  const addUser = async (n: number, name = `Joueur ${n}`) => {
    const user = await db.user.create({ data: { discordId: did(n), discordName: name } });
    await db.membership.create({ data: { userId: user.id, communityId: ids.community, status: "ACTIVE", joinedAt: new Date("2026-01-01T00:00:00Z") } });
    return user.id;
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    mocks.edit.mockResolvedValue({ ok: true, data: { messageId: "m" } });
    await db.$executeRawUnsafe(
      `TRUNCATE "CommunityTeamInvitation", "DiscordTeamSpace", "NotificationDelivery", "NotificationEvent", "RateLimitWindow", "CommunityTeamMember", "CommunityTeam", "Membership", "User", "Game", "Community" CASCADE`,
    );
    ids.community = (await db.community.create({ data: { slug: "tower-equipe", name: "The Tower", status: "ACTIVE", communityTeamsEnabled: true, discordGuildId: GUILD } })).id;
    ids.other = (await db.community.create({ data: { slug: "autre-equipe", name: "Autre", status: "ACTIVE", communityTeamsEnabled: true, discordGuildId: "100000000000000002" } })).id;
    ids.creator = await addUser(1, "Maxime");
    ids.bob = await addUser(2, "Bob");
    ids.carl = await addUser(3, "Carl");
    ids.dina = await addUser(4, "Dina");
  });

  const run = (subcommand: Parameters<typeof manage.runTeamManageCommand>[0]["subcommand"], discordId: string, options: Array<{ name: string; value?: unknown }> = [], extra: { targetIsBot?: boolean } = {}) =>
    manage.runTeamManageCommand({ guildId: GUILD, discordId, subcommand, options, ...extra });
  const text = (reply: Awaited<ReturnType<typeof run>>) => (typeof reply === "string" ? reply : reply.content);
  const create = async (name = "Apex Squad", discordId = CREATOR) => text(await run("creer", discordId, [{ name: "nom", value: name }]));
  const teamOf = () => db.communityTeam.findFirstOrThrow({ where: { communityId: ids.community }, include: { members: true } });
  const invite = async (inviter: string, invitee: string) => text(await run("inviter", inviter, [{ name: "membre", value: invitee }]));
  const invitationFor = (userId: string) => db.communityTeamInvitation.findFirstOrThrow({ where: { inviteeId: userId } });
  const timestamp = () => String(Math.floor(Date.now() / 1000));
  const click = (customId: string, discordId: string, dm = false) => ({
    type: 3, id: "400000000000000001", application_id: APP, token: "jeton-prive", message: { id: "500000000000000001" },
    data: { custom_id: customId, component_type: 2 },
    ...(dm ? { user: { id: discordId } } : { guild_id: GUILD, member: { user: { id: discordId } } }),
  });
  const press = async (customId: string, discordId: string) => {
    vi.stubEnv("DISCORD_CLIENT_ID", APP);
    const output = components.handleSignedTeamComponent(click(customId, discordId, true), timestamp());
    expect(output.status).toBe(200);
    expect(output.body).toEqual({ type: 6 });
    mocks.edit.mockClear();
    await output.runTeam?.();
    const call = mocks.edit.mock.calls.at(-1)?.[0] as { content: string; components: unknown[] };
    expect(call.components).toEqual([]);
    return call.content;
  };
  const join = async (userId: string, discordId: string) => {
    // Un membre de l'équipe invite, la personne accepte par le bouton.
    const reply = await invite(CREATOR, discordId);
    expect(reply).toContain("Invitation envoyée");
    return press(`gn:equipe:acc:${(await invitationFor(userId)).id}`, discordId);
  };

  describe("création par le nom seul", () => {
    it("crée l'équipe avec le seul nom : créateur chef, 50 places, sans jeu, un seul événement de provisionnement", async () => {
      enableSpaces();
      expect(await create("Apex Squad")).toContain("Famille **Apex Squad** créée");
      const team = await teamOf();
      expect(team).toMatchObject({ name: "Apex Squad", gameId: null, createdById: ids.creator, captainId: ids.creator, maxMembers: 50, isRecruiting: true });
      expect(team.members.map((m) => m.userId)).toEqual([ids.creator]);
      const events = await db.notificationEvent.findMany({ where: { eventType: "TEAM_SPACE_SYNC" } });
      expect(events.map((event) => event.payload)).toEqual([{ intent: "provision" }]);
    });

    it("rejouer la création ne crée rien de plus (une équipe par joueur)", async () => {
      expect(await create("Apex Squad")).toContain("créée");
      expect(await create("Apex Squad")).toContain("fais déjà partie");
      expect(await create("Autre nom")).toContain("fais déjà partie");
      expect(await db.communityTeam.count()).toBe(1);
    });

    it.each([["trop court", "ab"], ["mention", "@everyone"], ["lien", "https://discord.gg/x"], ["salon", "#hall"]])("refuse un nom invalide (%s) sans rien écrire", async (_label, name) => {
      const reply = await create(name);
      expect(reply).toMatch(/nom de la famille/);
      expect(await db.communityTeam.count()).toBe(0);
    });

    it("refuse un nom déjà pris dans la communauté (sans tenir compte de la casse), mais pas dans une autre", async () => {
      expect(await create("Apex Squad")).toContain("créée");
      expect(await create("APEX squad", did(2))).toContain("porte déjà ce nom");
      expect(await db.communityTeam.count()).toBe(1);
      // Une autre communauté n'est pas concernée.
      await db.membership.create({ data: { userId: ids.dina, communityId: ids.other, status: "ACTIVE" } });
      expect(await teams.createCommunityTeam({ userId: ids.dina, communityId: ids.other, gameId: null, name: "Apex Squad", description: "Équipe créée depuis Discord.", platform: "Multiplateforme", maxMembers: 50 })).not.toBe("duplicate_name");
    });

    it("une équipe dissoute libère son nom", async () => {
      expect(await create("Apex Squad")).toContain("créée");
      const team = await teamOf();
      expect(await teams.dissolveCommunityTeam(ids.creator, ids.community, team.id, { authority: "creator" })).toBe("dissolved");
      expect(await create("Apex Squad", did(2))).toContain("créée");
    });

    it("compte, plafond et reste : 3 créations par 24 h (règle existante du service), sans nouveau plafond", async () => {
      for (let i = 0; i < 3; i++) {
        await db.communityTeam.create({ data: { communityId: ids.community, gameId: null, createdById: ids.creator, captainId: ids.creator, name: `Ancienne ${i}`, description: "Équipe historique.", platform: "PC", maxMembers: 4, isRecruiting: false } });
      }
      expect(await create("Quatrième")).toContain("3 familles ces dernières 24 h");
    });
  });

  describe("invitations", () => {
    beforeEach(async () => {
      enableDelivery();
      await create("Apex Squad");
    });

    it("un simple membre (sans titre) peut inviter ; l'invité reçoit UN MP avec Accepter / Refuser, sans mention", async () => {
      await join(ids.bob, did(2));
      expect(await invite(did(2), did(3))).toContain("Invitation envoyée");
      const invitation = await invitationFor(ids.carl);
      expect(invitation).toMatchObject({ status: "PENDING", invitedById: ids.bob });
      expect(invitation.expiresAt.getTime() - invitation.invitedAt.getTime()).toBe(7 * 24 * 60 * 60 * 1000);

      const delivery = await db.notificationDelivery.findFirstOrThrow({ where: { recipientKey: `user:${ids.carl}` }, include: { event: true } });
      expect(delivery).toMatchObject({ channel: "DISCORD_DM", transport: "BOT", operation: "SEND", status: "PENDING" });
      expect(delivery.event).toMatchObject({ category: "ADMIN", eventType: "TEAM_INVITE", communityId: ids.community, sourceId: invitation.id });
      const resolution = await dispatch.DISPATCH_RESOLVER.resolve({ delivery: delivery as never, event: delivery.event, now: new Date() });
      expect(resolution).toMatchObject({ eligible: true, action: { kind: "send_direct_message", userId: did(3) } });
      const message = (resolution as { action: { message: { content: string; components: Array<{ components: Array<{ custom_id: string; label: string }> }>; allowedMentions: unknown } } }).action.message;
      expect(message.allowedMentions).toEqual({ parse: [] });
      expect(message.content).toContain("Apex Squad");
      expect(message.content).not.toMatch(/@everyone|@here|<@/);
      expect(message.components[0].components.map((c) => c.label)).toEqual(["Accepter", "Refuser"]);
      expect(message.components[0].components.map((c) => c.custom_id)).toEqual([`gn:equipe:acc:${invitation.id}`, `gn:equipe:ref:${invitation.id}`]);
    });

    it("refuse : non-membre de l'équipe, invité non connecté, hors communauté, déjà membre, dans une autre équipe, soi-même, bot", async () => {
      // Bob n'a pas d'équipe : il ne peut pas inviter.
      expect(await invite(did(2), did(3))).toContain("pas de famille");
      // Compte GameNight inconnu.
      expect(await invite(CREATOR, did(99))).toContain("doit d’abord se connecter à GameNight");
      // Compte connu mais sans Membership ACTIVE dans cette communauté.
      await db.user.create({ data: { discordId: did(50), discordName: "Étranger" } });
      expect(await invite(CREATOR, did(50))).toContain("doit d’abord se connecter à GameNight");
      // Soi-même, bot.
      expect(await invite(CREATOR, CREATOR)).toContain("fais déjà partie");
      expect(await run("inviter", CREATOR, [{ name: "membre", value: did(3) }], { targetIsBot: true })).toContain("bot");
      // Déjà membre.
      await join(ids.bob, did(2));
      expect(await invite(CREATOR, did(2))).toContain("fait déjà partie de ta famille");
      // Dans une autre équipe.
      await teams.createCommunityTeam({ userId: ids.carl, communityId: ids.community, gameId: null, name: "Les Loups", description: "Équipe créée depuis Discord.", platform: "Multiplateforme", maxMembers: 50 });
      expect(await invite(CREATOR, did(3))).toContain("fait déjà partie d’une famille");
      expect(await db.communityTeamInvitation.count({ where: { inviteeId: { in: [ids.carl, ids.dina] } } })).toBe(0);
    });

    it("refuse si la personne vient de quitter une équipe (délai de 7 jours) ou a coupé les MP", async () => {
      await db.membership.update({ where: { communityId_userId: { communityId: ids.community, userId: ids.carl } }, data: { lastTeamLeftAt: new Date() } });
      expect(await invite(CREATOR, did(3))).toMatch(/Cette personne ne peut pas rejoindre de famille jusqu’au \p{L}+\. \d{1,2} \p{L}+\.? à \d{2}:\d{2}/u);
      await db.user.update({ where: { id: ids.dina }, data: { silenceReminders: true } });
      expect(await invite(CREATOR, did(4))).toContain("pas recevoir de messages privés");
      expect(await db.communityTeamInvitation.count()).toBe(0);
    });

    it("sans l'executor et le bot, aucune invitation n'est créée (jamais d'invitation fantôme)", async () => {
      vi.stubEnv("NOTIFICATION_EXECUTOR_ENABLED", "false");
      expect(await invite(CREATOR, did(2))).toContain("pas encore activées");
      expect(await db.communityTeamInvitation.count()).toBe(0);
      expect(await db.notificationEvent.count()).toBe(0);
    });

    it("idempotent : réinviter une invitation valable ne crée ni second événement ni second MP", async () => {
      expect(await invite(CREATOR, did(2))).toContain("Invitation envoyée");
      expect(await invite(CREATOR, did(2))).toContain("déjà une invitation en attente");
      expect(await db.communityTeamInvitation.count()).toBe(1);
      expect(await db.notificationEvent.count({ where: { eventType: "TEAM_INVITE" } })).toBe(1);
      expect(await db.notificationDelivery.count({ where: { recipientKey: `user:${ids.bob}` } })).toBe(1);
    });

    it("le MP respecte le plafond de MP reçus par destinataire (20 par jour) : au-delà, la livraison est conservée en SKIPPED", async () => {
      // 20 MP déjà reçus aujourd'hui par Bob (compteur partagé), puis une invitation.
      const { DM_RECEIVED_DAILY_LIMIT } = await import("./notification-delivery");
      const { checkSharedRateLimit } = await import("./shared-rate-limit");
      for (let i = 0; i < DM_RECEIVED_DAILY_LIMIT; i++) await checkSharedRateLimit(`user:${ids.bob}`, "dmReceivedDaily", { limit: DM_RECEIVED_DAILY_LIMIT, windowMs: 86_400_000 });
      expect(await invite(CREATOR, did(2))).toContain("Invitation envoyée");
      expect(await db.notificationDelivery.findFirstOrThrow({ where: { recipientKey: `user:${ids.bob}` } })).toMatchObject({ status: "SKIPPED", errorClass: "dm_quota" });
    });

    it("MP fermé : l'invitation passe à « non remise » et l'inviteur reçoit un MP ; /equipe infos le signale", async () => {
      expect(await invite(CREATOR, did(2))).toContain("Invitation envoyée");
      const invitation = await invitationFor(ids.bob);
      const delivery = await db.notificationDelivery.findFirstOrThrow({ where: { recipientKey: `user:${ids.bob}` }, include: { event: true } });
      const { event, ...claimed } = delivery;
      await notify.handleTeamInvitationTerminalFailure({ delivery: claimed as never, event, errorClass: "discord:dm_unavailable", db: db as never });
      // Rejeu : aucun second message.
      await notify.handleTeamInvitationTerminalFailure({ delivery: claimed as never, event, errorClass: "discord:dm_unavailable", db: db as never });
      expect((await db.communityTeamInvitation.findUniqueOrThrow({ where: { id: invitation.id } })).status).toBe("UNDELIVERED");
      const notice = await db.notificationDelivery.findFirstOrThrow({ where: { recipientKey: `user:${ids.creator}` }, include: { event: true } });
      expect(await db.notificationDelivery.count({ where: { recipientKey: `user:${ids.creator}` } })).toBe(1);
      const resolution = await dispatch.DISPATCH_RESOLVER.resolve({ delivery: notice as never, event: notice.event, now: new Date() });
      expect(resolution).toMatchObject({ eligible: true, action: { kind: "send_direct_message", userId: did(1) } });
      expect(JSON.stringify(resolution)).toContain("messages privés sont fermés");
      expect(text(await run("infos", CREATOR))).toContain("non remises");
      // Une autre erreur d'envoi ne change rien.
      await notify.handleTeamInvitationTerminalFailure({ delivery: claimed as never, event, errorClass: "discord:server_error", db: db as never });
      // Réinviter réarme l'invitation avec un nouveau MP.
      expect(await invite(CREATOR, did(2))).toContain("Invitation envoyée");
      expect((await db.communityTeamInvitation.findUniqueOrThrow({ where: { id: invitation.id } })).status).toBe("PENDING");
      expect(await db.notificationDelivery.count({ where: { recipientKey: `user:${ids.bob}` } })).toBe(2);
    });
  });

  describe("réponse à une invitation (boutons)", () => {
    beforeEach(async () => {
      enableSpaces();
      await create("Apex Squad");
    });

    it("accepter : l'invité devient membre, son accès au salon est demandé à la file ; rejouer ne change rien", async () => {
      await invite(CREATOR, did(2));
      const id = (await invitationFor(ids.bob)).id;
      const message = await press(`gn:equipe:acc:${id}`, did(2));
      expect(message).toContain("Bienvenue dans la famille **Apex Squad**");
      expect((await teamOf()).members.map((m) => m.userId).sort()).toEqual([ids.creator, ids.bob].sort());
      expect((await invitationFor(ids.bob)).status).toBe("ACCEPTED");
      const sync = await db.notificationEvent.findMany({ where: { eventType: "TEAM_SPACE_SYNC" } });
      expect(sync.map((e) => e.payload)).toEqual(expect.arrayContaining([{ intent: "member", discordId: did(2) }]));
      // Rejeu du clic : déjà membre, aucun doublon.
      expect(await press(`gn:equipe:acc:${id}`, did(2))).toContain("fais déjà partie");
      expect((await teamOf()).members).toHaveLength(2);
    });

    it("refuser : rien d'autre ne se passe ; accepter ensuite est refusé ; réinviter est possible", async () => {
      await invite(CREATOR, did(2));
      const id = (await invitationFor(ids.bob)).id;
      expect(await press(`gn:equipe:ref:${id}`, did(2))).toContain("Invitation refusée");
      expect((await teamOf()).members).toHaveLength(1);
      expect(await db.notificationEvent.count({ where: { eventType: "TEAM_SPACE_SYNC", payload: { path: ["intent"], equals: "member" } } })).toBe(0);
      expect(await press(`gn:equipe:acc:${id}`, did(2))).toContain("déjà refusé");
      expect(await invite(CREATOR, did(2))).toContain("Invitation envoyée");
      expect((await invitationFor(ids.bob)).status).toBe("PENDING");
      expect(await press(`gn:equipe:acc:${id}`, did(2))).toContain("Bienvenue");
    });

    it("le cliqueur doit être l'invité : un autre membre qui clique n'obtient rien et l'invitation reste intacte", async () => {
      await invite(CREATOR, did(2));
      const id = (await invitationFor(ids.bob)).id;
      expect(await press(`gn:equipe:acc:${id}`, did(3))).toContain("ne t’est pas destinée");
      expect(await press(`gn:equipe:acc:${id}`, CREATOR)).toContain("ne t’est pas destinée");
      expect(await press(`gn:equipe:ref:${id}`, did(3))).toContain("ne t’est pas destinée");
      expect((await invitationFor(ids.bob)).status).toBe("PENDING");
      expect((await teamOf()).members).toHaveLength(1);
      // Même avec un identifiant d'invitation inventé.
      expect(await press("gn:equipe:acc:inconnu", did(2))).toContain("ne t’est pas destinée");
    });

    it("expiration : une invitation de plus de 7 jours est refusée ; elle se réarme par une nouvelle invitation", async () => {
      await invite(CREATOR, did(2));
      const id = (await invitationFor(ids.bob)).id;
      await db.communityTeamInvitation.update({ where: { id }, data: { expiresAt: new Date(Date.now() - 1000) } });
      expect(await press(`gn:equipe:acc:${id}`, did(2))).toContain("expiré");
      expect((await teamOf()).members).toHaveLength(1);
      expect(await invite(CREATOR, did(2))).toContain("Invitation envoyée");
      expect(await press(`gn:equipe:acc:${id}`, did(2))).toContain("Bienvenue");
    });

    it("une équipe dissoute ne peut plus être rejointe par une invitation encore ouverte", async () => {
      await invite(CREATOR, did(2));
      const id = (await invitationFor(ids.bob)).id;
      expect(await teams.dissolveCommunityTeam(ids.creator, ids.community, (await teamOf()).id, { authority: "creator" })).toBe("dissolved");
      expect(await press(`gn:equipe:acc:${id}`, did(2))).toContain("n’existe plus");
    });

    it("quelqu'un déjà dans une équipe ne peut pas accepter une seconde invitation", async () => {
      await invite(CREATOR, did(2));
      const id = (await invitationFor(ids.bob)).id;
      await teams.createCommunityTeam({ userId: ids.bob, communityId: ids.community, gameId: null, name: "Les Loups", description: "Équipe créée depuis Discord.", platform: "Multiplateforme", maxMembers: 50 });
      expect(await press(`gn:equipe:acc:${id}`, did(2))).toContain("fais déjà partie d’une famille");
    });

    it("les boutons refusent un corps périmé ou d'une autre application", () => {
      vi.stubEnv("DISCORD_CLIENT_ID", APP);
      expect(components.handleSignedTeamComponent(click("gn:equipe:acc:x", did(2), true), String(Math.floor(Date.now() / 1000) - 3600)).status).toBe(400);
      expect(components.handleSignedTeamComponent({ ...click("gn:equipe:acc:x", did(2), true), application_id: "399999999999999999" }, timestamp()).status).toBe(400);
      expect(components.handleSignedTeamComponent(click("gn:equipe:zzz:x", did(2), true), timestamp()).status).toBe(400);
    });
  });

  describe("titres honorifiques", () => {
    beforeEach(async () => {
      enableDelivery();
      await create("Apex Squad");
      await join(ids.bob, did(2));
      await join(ids.carl, did(3));
    });

    it("le créateur donne, change et retire un titre ; chef/adjoint/membre ou texte libre", async () => {
      expect(text(await run("titre", CREATOR, [{ name: "membre", value: did(2) }, { name: "titre", value: "adjoint" }]))).toContain("« Adjoint »");
      expect((await db.communityTeamMember.findFirstOrThrow({ where: { userId: ids.bob } })).title).toBe("Adjoint");
      expect(text(await run("titre", CREATOR, [{ name: "membre", value: did(3) }, { name: "titre", value: "Maître des quêtes" }]))).toContain("Maître des quêtes");
      expect(text(await run("infos", CREATOR))).toMatch(/Bob — Adjoint/);
      expect(text(await run("infos", CREATOR))).toMatch(/Maxime — Chef/);
      expect(text(await run("titre", CREATOR, [{ name: "membre", value: did(2) }, { name: "titre", value: "membre" }]))).toContain("retiré");
      expect((await db.communityTeamMember.findFirstOrThrow({ where: { userId: ids.bob } })).title).toBeNull();
    });

    it("refuse : titre invalide, non-membre, membre qui n'est pas le créateur (même titulaire de « Chef »)", async () => {
      for (const bad of ["@everyone", "https://x.fr/y", "x".repeat(25)]) {
        expect(text(await run("titre", CREATOR, [{ name: "membre", value: did(2) }, { name: "titre", value: bad }]))).toMatch(/titre/i);
      }
      expect(text(await run("titre", CREATOR, [{ name: "membre", value: did(4) }, { name: "titre", value: "Chef" }]))).toContain("ne fait pas partie");
      expect(text(await run("titre", did(2), [{ name: "membre", value: did(3) }, { name: "titre", value: "Boss" }]))).toContain("Seul le créateur");
      expect((await db.communityTeamMember.findFirstOrThrow({ where: { userId: ids.carl } })).title).toBeNull();
    });

    it("un titre ne donne AUCUN droit : un membre « Chef » ne peut ni titrer, ni dissoudre, ni gérer le recrutement ; il invite comme n'importe quel membre", async () => {
      expect(text(await run("titre", CREATOR, [{ name: "membre", value: did(2) }, { name: "titre", value: "Chef" }]))).toContain("« Chef »");
      const team = await teamOf();
      // Ni titre, ni dissolution (commande puis service), ni recrutement, ni identité, ni passation.
      expect(text(await run("titre", did(2), [{ name: "membre", value: did(3) }, { name: "titre", value: "Adjoint" }]))).toContain("Seul le créateur");
      expect(text(await run("dissoudre", did(2)))).toContain("Seul le créateur");
      expect(await teams.dissolveCommunityTeam(ids.bob, ids.community, team.id, { authority: "creator" })).toBe("invalid");
      expect(await teams.dissolveCommunityTeam(ids.bob, ids.community, team.id)).toBe("invalid");
      expect(await teams.setCommunityTeamRecruitment(ids.bob, ids.community, team.id, false)).toBe("missing");
      expect(await teams.setCommunityTeamIdentity(ids.bob, ids.community, team.id, { color: "#112233", emblem: null } as never)).toBe("missing");
      expect(await teams.transferCommunityTeamCaptain(ids.bob, ids.community, team.id, ids.carl)).toBe("invalid");
      // Même chose avec le titre « Adjoint » pour tout le monde : aucune règle ne lit le titre.
      await db.communityTeamMember.updateMany({ data: { title: "Adjoint" } });
      expect(await teams.dissolveCommunityTeam(ids.carl, ids.community, team.id)).toBe("invalid");
      expect(await invite(did(2), did(4))).toContain("Invitation envoyée");
      // À l'inverse, le créateur sans titre garde tous ses droits.
      await db.communityTeamMember.updateMany({ data: { title: null } });
      expect(await teams.setCommunityTeamRecruitment(ids.creator, ids.community, team.id, false)).toBe("saved");
    });

    it("aucun code d'autorisation ne lit le titre", async () => {
      const { readFileSync } = await import("node:fs");
      for (const file of ["src/lib/community-teams.ts", "src/lib/community-team-invitations.ts", "src/lib/team-recruiters.ts", "src/lib/team-applications.ts", "src/lib/team-application-approvers.ts"]) {
        const lines = readFileSync(file, "utf8").split("\n").filter((line) => /\btitle\b/.test(line) && !/^\s*(\/\/|\*|\/\*)/.test(line));
        // Seul `setTeamMemberTitle` écrit le champ ; aucune condition de droit ne le compare.
        expect(lines.filter((line) => /(===|!==|includes|where)/.test(line) && !/data: \{ title \}/.test(line)), file).toEqual([]);
      }
    });
  });

  describe("quitter et dissoudre", () => {
    beforeEach(async () => {
      enableSpaces();
      await create("Apex Squad");
      await join(ids.bob, did(2));
    });

    it("quitter : retire le membre, demande le retrait de son accès au salon, impose le délai de 7 jours", async () => {
      expect(text(await run("quitter", did(2)))).toContain("accès à son salon est retiré");
      expect((await teamOf()).members.map((m) => m.userId)).toEqual([ids.creator]);
      const sync = await db.notificationEvent.findMany({ where: { eventType: "TEAM_SPACE_SYNC", payload: { path: ["discordId"], equals: did(2) } } });
      expect(sync.length).toBeGreaterThan(0);
      expect(text(await run("quitter", did(2)))).toContain("pas de famille");
      expect(await invite(CREATOR, did(2))).toContain("jusqu’au");
    });

    it("le dernier membre ne peut pas quitter sans dissoudre : message qui dit quoi faire (créateur : /famille dissoudre)", async () => {
      await run("quitter", did(2));
      expect(text(await run("quitter", CREATOR))).toContain("`/famille dissoudre`");
      expect((await teamOf()).members).toHaveLength(1);
    });

    it("un défi en cours bloque le départ du dernier membre : message de la fonction partagée, rien n'est changé", async () => {
      await run("quitter", did(2));
      const assignedAt = new Date();
      const definition = await db.towerChallengeDefinition.create({ data: { communityId: ids.community, title: "Défi", instructions: "Réaliser le défi.", rewardFloors: 1 } });
      await db.towerChallengeAttempt.create({ data: { communityId: ids.community, userId: ids.creator, teamId: (await teamOf()).id, definitionId: definition.id, requestKey: "k-quit",
        title: "Défi", instructions: "Réaliser le défi.", rewardFloors: 1, assignedAt, expiresAt: new Date(assignedAt.getTime() + 48 * 3_600_000), status: "ASSIGNED" } });
      const { teamLeaveBlockMessage } = await import("./community-team-command-rules");
      // Le message NOMME le défi qui bloque et dit à qui s'adresser.
      expect(text(await run("quitter", CREATOR))).toBe(teamLeaveBlockMessage("active_challenges", { challengeTitle: "Défi" }));
      expect(text(await run("quitter", CREATOR))).toContain("« Défi »");
      expect(text(await run("quitter", CREATOR))).toContain("/tower-admin retirer-defi");
      // La dissolution est bloquée de la même façon, avant même de demander la confirmation.
      expect(text(await run("dissoudre", CREATOR))).toBe(teamLeaveBlockMessage("active_challenges", { isCreator: true, challengeTitle: "Défi" }));
      expect((await teamOf()).members).toHaveLength(1);
    });

    it("dissoudre : réservé au créateur, avec confirmation par bouton ; rien n'est fait avant le clic", async () => {
      expect(text(await run("dissoudre", did(2)))).toContain("Seul le créateur");
      const reply = await run("dissoudre", CREATOR);
      expect(typeof reply).not.toBe("string");
      const { content, components: rows } = reply as { content: string; components: Array<{ components: Array<{ custom_id: string; label: string }> }> };
      expect(content).toContain("Confirme");
      expect(rows[0].components.map((c) => c.label)).toEqual(["Dissoudre la famille", "Annuler"]);
      expect((await teamOf()).members).toHaveLength(2);
      const [confirm, cancel] = rows[0].components.map((c) => c.custom_id);
      // Annuler : rien ne change.
      expect(await press(cancel, CREATOR)).toContain("annulée");
      expect((await teamOf()).members).toHaveLength(2);
      // Un membre qui forge le clic n'est pas le créateur : refusé.
      expect(await press(confirm, did(2))).toContain("Seul le créateur");
      expect((await teamOf()).members).toHaveLength(2);
      // Confirmation périmée.
      const teamId = (await teamOf()).id;
      expect(await press(`gn:equipe:dis:${teamId}:${(Date.now() - 1000).toString(36)}`, CREATOR)).toContain("expiré");
      expect((await teamOf()).members).toHaveLength(2);
      // Le créateur confirme : équipe dissoute, membres libérés, suppression du salon et retrait des accès demandés.
      expect(await press(confirm, CREATOR)).toContain("est dissoute");
      expect(await db.communityTeamMember.count()).toBe(0);
      const deletion = await db.notificationEvent.findFirstOrThrow({ where: { eventType: "TEAM_SPACE_SYNC", payload: { path: ["intent"], equals: "delete" } } });
      expect((deletion.payload as { formerMemberDiscordIds: string[] }).formerMemberDiscordIds.sort()).toEqual([CREATOR, did(2)].sort());
      // Rejeu du clic : sans effet.
      expect(await press(confirm, CREATOR)).toContain("déjà dissoute");
      expect(await db.notificationEvent.count({ where: { eventType: "TEAM_SPACE_SYNC", payload: { path: ["intent"], equals: "delete" } } })).toBe(1);
    });

    it("la passation du capitaine ne donne pas le droit de dissoudre : le créateur reste le seul", async () => {
      const team = await teamOf();
      expect(await teams.transferCommunityTeamCaptain(ids.creator, ids.community, team.id, ids.bob)).toBe("transferred");
      expect(text(await run("dissoudre", did(2)))).toContain("Seul le créateur");
      expect(typeof (await run("dissoudre", CREATOR))).not.toBe("string");
    });
  });

  describe("salon unique, accès, message de bienvenue", () => {
    const fakeApi = () => {
      const created: Array<{ id: string; name: string; type: number }> = [];
      const log = { created: [] as Array<{ name: string; type: number; parentId?: string | null }>, allowed: [] as string[], removed: [] as string[], deleted: [] as string[] };
      return {
        created, log,
        api: {
          snapshot: async () => ({ channels: [...created], roles: [] }),
          createChannel: async (_guild: string, name: string, type: number, _overwrites: unknown[], _role: string | null, parentId?: string | null) => {
            const id = `chan-${created.length + 1}`;
            created.push({ id, name, type });
            log.created.push({ name, type, parentId });
            return id;
          },
          setMemberPermission: async (channelId: string, userId: string, _allow: string, action: string) => { (action === "remove" ? log.removed : log.allowed).push(`${channelId}:${userId}`); },
          renameChannel: async () => undefined,
          deleteChannel: async (channelId: string) => { log.deleted.push(channelId); created.splice(created.findIndex((c) => c.id === channelId), 1); },
          createRole: async () => "legacy", addMemberRole: async () => undefined, removeMemberRole: async () => undefined,
        },
      };
    };
    const runSpace = (api: unknown, input: Parameters<typeof runner.runTeamSpaceAction>[0]) => runner.runTeamSpaceAction(input, new Date(Date.now() + 20_000), api as never);

    beforeEach(async () => {
      enableSpaces();
      await create("Apex Squad");
      await join(ids.bob, did(2));
    });

    it("UN seul salon texte privé, nommé d'après l'équipe, aucun vocal ; accès donné à l'arrivée, retiré au départ, salon supprimé à la dissolution", async () => {
      const { api, log, created } = fakeApi();
      const base = { teamId: (await teamOf()).id, communityId: ids.community };
      expect(await runSpace(api, { ...base, intent: "provision" })).toEqual({ ok: true, data: {} });
      expect(await runSpace(api, { ...base, intent: "provision" })).toEqual({ ok: true, data: {} });
      expect(log.created).toEqual([{ name: "apex-squad", type: 0, parentId: null }]);
      expect(created.some((channel) => channel.type === 2)).toBe(false);
      const link = await db.discordTeamSpace.findUniqueOrThrow({ where: { teamId: base.teamId } });
      expect(link).toMatchObject({ channelId: "chan-1", voiceChannelId: null });
      expect([...new Set(log.allowed)].sort()).toEqual([`chan-1:${CREATOR}`, `chan-1:${did(2)}`]);

      // Arrivée d'un troisième membre (acceptation) : son accès est donné.
      await join(ids.carl, did(3));
      expect(await runSpace(api, { ...base, intent: "member", discordId: did(3) })).toEqual({ ok: true, data: {} });
      expect(log.allowed).toContain(`chan-1:${did(3)}`);
      // Départ : accès retiré.
      await run("quitter", did(3));
      expect(await runSpace(api, { ...base, intent: "member", discordId: did(3) })).toEqual({ ok: true, data: {} });
      expect(log.removed).toContain(`chan-1:${did(3)}`);
      // /equipe infos : lien du salon de l'équipe.
      expect(text(await run("infos", CREATOR))).toContain(`https://discord.com/channels/${GUILD}/chan-1`);

      // Dissolution : le salon enregistré (et lui seul) est supprimé.
      await db.communityTeamMember.deleteMany({ where: { teamId: base.teamId } });
      expect(await runSpace(api, { ...base, intent: "delete", actorUserId: ids.creator, formerMemberDiscordIds: [CREATOR, did(2)] })).toEqual({ ok: true, data: {} });
      expect(log.deleted).toEqual(["chan-1"]);
    });

    it("bienvenue : un seul message par équipe, à la création du salon, sans mention ; jamais de doublon au rejeu", async () => {
      const { api } = fakeApi();
      const base = { teamId: (await teamOf()).id, communityId: ids.community };
      await runSpace(api, { ...base, intent: "provision" });
      await runSpace(api, { ...base, intent: "provision" });
      expect(await welcome.enqueueTeamSpaceWelcome(base)).toBe("queued");
      expect(await db.notificationEvent.count({ where: { eventType: "TEAM_SPACE_WELCOME" } })).toBe(1);
      expect(await db.notificationDelivery.count({ where: { event: { eventType: "TEAM_SPACE_WELCOME" } } })).toBe(1);

      const delivery = await db.notificationDelivery.findFirstOrThrow({ where: { event: { eventType: "TEAM_SPACE_WELCOME" } }, include: { event: true } });
      expect(delivery).toMatchObject({ channel: "DISCORD_CHANNEL", transport: "BOT", operation: "SEND", targetSlot: `${GUILD}:ADMIN:${base.teamId}:team-space-welcome` });
      const resolution = await dispatch.DISPATCH_RESOLVER.resolve({ delivery: delivery as never, event: delivery.event, now: new Date() });
      expect(resolution).toMatchObject({ eligible: true, action: { kind: "send_channel_message", channelId: "chan-1" } });
      const message = (resolution as { action: { message: { content: string; allowedMentions: unknown } } }).action.message;
      expect(message.content).toContain("Bienvenue dans la famille **Apex Squad**");
      expect(message.content).toContain("/famille inviter");
      expect(message.content).toContain("/soiree creer");
      expect(message.content).toContain("TempVoice");
      expect(message.content).not.toMatch(/@everyone|@here|<@/);
      expect(message.allowedMentions).toEqual({ parse: [] });

      // Salon supprimé ou équipe dissoute avant l'envoi : rien n'est posté.
      await db.discordTeamSpace.update({ where: { teamId: base.teamId }, data: { deletedAt: new Date(), archived: true } });
      expect(await dispatch.DISPATCH_RESOLVER.resolve({ delivery: delivery as never, event: delivery.event, now: new Date() })).toMatchObject({ eligible: false });
    });

    it("espace EXISTANT (lié avant cette commande, avec un vocal) : la réconciliation ne le recrée pas, ne le renomme pas et ne poste aucune bienvenue", async () => {
      const team = await teamOf();
      await db.discordTeamSpace.create({ data: { teamId: team.id, communityId: ids.community, guildId: GUILD, channelId: "vieux-texte", voiceChannelId: "vieux-vocal" } });
      const { api, log, created } = fakeApi();
      created.push({ id: "vieux-texte", name: "apex-squad", type: 0 }, { id: "vieux-vocal", name: "🔊 Apex Squad", type: 2 });
      expect(await runSpace(api, { teamId: team.id, communityId: ids.community, intent: "provision" })).toEqual({ ok: true, data: {} });
      expect(log.created).toEqual([]);
      expect(await db.notificationEvent.count({ where: { eventType: "TEAM_SPACE_WELCOME" } })).toBe(0);
      expect(await db.discordTeamSpace.findUniqueOrThrow({ where: { teamId: team.id } })).toMatchObject({ channelId: "vieux-texte", voiceChannelId: "vieux-vocal" });
    });
  });

  describe("équipe de 50 joueurs", () => {
    it("invitation en série de 49 membres, acceptations, salon et accès pour 50, plafond atteint ; limites réelles", async () => {
      enableSpaces();
      await create("Grande Guilde");
      const team = await teamOf();
      expect(team.maxMembers).toBe(50);

      // 49 invités + 11 autres : 60 invitations par minute au maximum (une par seconde sans blocage).
      const extraStart = 10;
      const everyone: number[] = [];
      for (let n = extraStart; n < extraStart + 60; n++) { await addUser(n); everyone.push(n); }
      const lastExtra = 70;
      // Une rafale peut franchir une minute civile, même en quelques millisecondes.
      // Fixer uniquement l'horloge du quota teamInvite, sans simuler le compteur SQL
      // ni l'horloge réelle qui mesure les 49 premières invitations.
      const limits = await import("./shared-rate-limit");
      const check = limits.checkSharedRateLimit;
      const minute = limits.rateLimitWindowStart(Date.now(), 60_000).getTime();
      const quota = vi.spyOn(limits, "checkSharedRateLimit").mockImplementation(
        (userId, action, options, now, client) =>
          check(userId, action, options, action === "teamInvite" ? minute : now, client),
      );
      try {
        const started = Date.now();
        for (const n of everyone.slice(0, 49)) expect(await invite(CREATOR, did(n)), `invitation ${n}`).toContain("Invitation envoyée");
        // Rafale : bien plus rapide qu'une invitation par seconde, sans blocage.
        expect(Date.now() - started).toBeLessThan(49_000);
        expect(await db.communityTeamInvitation.count({ where: { status: "PENDING" } })).toBe(49);
        expect(await db.notificationDelivery.count({ where: { channel: "DISCORD_DM", status: "PENDING" } })).toBe(49);
        // Chaque destinataire reçoit UN MP : très loin du plafond de 20 MP par jour et par destinataire.
        expect(await db.notificationDelivery.count({ where: { status: "SKIPPED" } })).toBe(0);
        // Le 51e (un dernier invité) est encore invitable tant que l'équipe n'est pas pleine, puis la limite de débit (60 par minute) s'applique.
        for (const n of everyone.slice(49, 60)) expect(await invite(CREATOR, did(n))).toContain("Invitation envoyée");
        await addUser(lastExtra);
        expect(await invite(CREATOR, did(lastExtra))).toContain("Trop d’invitations");
      } finally {
        quota.mockRestore();
      }

      // 49 acceptations par bouton : chacune demande l'accès au salon (un événement « member » par personne).
      for (const n of everyone.slice(0, 49)) {
        const user = await db.user.findUniqueOrThrow({ where: { discordId: did(n) } });
        expect(await press(`gn:equipe:acc:${(await invitationFor(user.id)).id}`, did(n)), `acceptation ${n}`).toContain("Bienvenue");
      }
      expect(await db.communityTeamMember.count({ where: { teamId: team.id } })).toBe(50);
      expect(await db.notificationEvent.count({ where: { eventType: "TEAM_SPACE_SYNC", payload: { path: ["intent"], equals: "member" } } })).toBe(49);

      // Équipe complète : une invitation encore ouverte ne peut plus être acceptée, une nouvelle est refusée.
      const late = await db.user.findUniqueOrThrow({ where: { discordId: did(everyone[55]) } });
      expect(await press(`gn:equipe:acc:${(await invitationFor(late.id)).id}`, did(everyone[55]))).toContain("complète");
      expect(await invite(CREATOR, did(lastExtra))).toMatch(/complète|Trop d’invitations/);

      // Le planificateur accepte 50 membres : un salon, 51 surcharges (50 membres + @everyone), très sous les 100 de Discord.
      const members = await db.communityTeamMember.findMany({ where: { teamId: team.id }, include: { user: true }, orderBy: { joinedAt: "asc" } });
      const plan = spaces.planTeamSpace({
        team: { id: team.id, name: team.name, communityId: ids.community, createdById: ids.creator, captainId: ids.creator, members: members.map((m) => ({ userId: m.userId, discordId: m.user.discordId })) },
        existing: { channels: [], roles: [] },
      });
      expect(plan.status).toBe("planned");
      if (plan.status === "planned") {
        expect(plan.textOverwrites).toHaveLength(51);
        expect(plan.textOverwrites.length).toBeLessThan(100);
        expect(plan.steps.filter((step) => step.kind === "channel")).toHaveLength(1);
      }

      // Provisionnement réel (client simulé) : UN salon, l'accès des 50 membres (pas de plafond de créations par passage qui s'applique aux accès).
      const log = { created: 0, allowed: new Set<string>() };
      const api = {
        snapshot: async () => ({ channels: [], roles: [] }),
        createChannel: async () => { log.created += 1; return "chan-grande"; },
        setMemberPermission: async (_c: string, userId: string) => { log.allowed.add(userId); },
        renameChannel: async () => undefined, deleteChannel: async () => undefined, createRole: async () => "r", addMemberRole: async () => undefined, removeMemberRole: async () => undefined,
      };
      expect(await runner.runTeamSpaceAction({ teamId: team.id, communityId: ids.community, intent: "provision" }, new Date(Date.now() + 20_000), api as never)).toEqual({ ok: true, data: {} });
      expect(log.created).toBe(1);
      expect(log.allowed.size).toBe(50);
      expect(await db.notificationEvent.count({ where: { eventType: "TEAM_SPACE_WELCOME" } })).toBe(1);
      // Un membre qui arrive après la création du salon : accès par la file, sans recréer quoi que ce soit.
      expect(await runner.runTeamSpaceAction({ teamId: team.id, communityId: ids.community, intent: "member", discordId: did(everyone[0]) }, new Date(Date.now() + 20_000), api as never)).toEqual({ ok: true, data: {} });
      expect(log.created).toBe(1);
      // Le balayage de reprise (3 créations par passage) ne concerne que les équipes SANS espace : il n'a rien à faire ici.
      const { sweepPendingTeamSpaces } = await import("./discord-team-space-sweep");
      expect((await sweepPendingTeamSpaces(3, process.env)).queued).toBe(0);
      expect(queue.teamSpaceQueueEnabled()).toBe(true);
    }, 120_000);
  });
});

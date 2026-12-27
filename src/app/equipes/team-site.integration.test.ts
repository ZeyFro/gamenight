import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";

/**
 * Page Équipes (site) : mêmes règles que `/equipe` sur Discord, exercées par les VRAIES actions serveur sur un PostgreSQL jetable
 * (`TEST_DATABASE_URL`, jamais Neon ni Production). La session est simulée (`getCurrentUser`), aucun appel Discord n'est émis : les
 * MP d'invitation ne sont que des lignes `NotificationEvent` / `NotificationDelivery`. Ignoré sans `TEST_DATABASE_URL` (à signaler « skipped »).
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const mocks = vi.hoisted(() => ({ user: null as null | { id: string; discordId: string; discordName: string } }));

vi.mock("@/lib/current-user", () => ({ getCurrentUser: async () => mocks.user }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: () => true, RATE_LIMIT_MESSAGE: "limite" }));
// Le bouton de confirmation est client : on garde seulement ce que la page lui demande (message et libellé).
vi.mock("@/components/projets/ConfirmSubmitButton", async () => {
  const { createElement } = await import("react");
  return { ConfirmSubmitButton: ({ message, children }: { message: string; children: string }) => createElement("button", { "data-confirm": message }, children) };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));
vi.mock("@/lib/notification-executor-kick", () => ({ kickNotificationExecutor: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient: Client } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new Client({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[team-site.integration] TEST_DATABASE_URL absente — test ignoré.");

const did = (n: number) => `2100000000000${String(n).padStart(5, "0")}`;

describe.skipIf(!TEST_DATABASE_URL)("page Équipes : règles du site = règles de /equipe (PostgreSQL isolé)", () => {
  let db: PrismaClient;
  let actions: typeof import("./actions");
  let site: typeof import("@/lib/community-team-site");
  let siteRules: typeof import("@/lib/community-team-site-rules");
  let rules: typeof import("@/lib/community-team-command-rules");
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as PrismaClient;
    actions = await import("./actions");
    site = await import("@/lib/community-team-site");
    siteRules = await import("@/lib/community-team-site-rules");
    rules = await import("@/lib/community-team-command-rules");
  });
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => { vi.unstubAllEnvs(); });

  const enableDelivery = () => {
    vi.stubEnv("NOTIFICATION_EXECUTOR_ENABLED", "true");
    vi.stubEnv("DISCORD_BOT_TOKEN", "faux-jeton-de-test");
  };
  const addUser = async (n: number, name: string, communityId: string | null = ids.community) => {
    const user = await db.user.create({ data: { discordId: did(n), discordName: name, ...(communityId ? { activeCommunityId: communityId } : {}) } });
    if (communityId) {
      await db.membership.create({ data: { userId: user.id, communityId, status: "ACTIVE", joinedAt: new Date("2026-01-01T00:00:00Z") } });
    }
    return user;
  };
  const as = (key: string) => { mocks.user = { id: ids[key], discordId: did(Number(ids[`${key}N`])), discordName: key }; };
  const form = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    return data;
  };
  /** Exécute l'action : toute action rend la main par une redirection `?result=<code>` ; on rend le code. */
  async function call(action: (data: FormData) => Promise<void>, fields: Record<string, string>): Promise<string> {
    try {
      await action(form(fields));
    } catch (error) {
      const match = error instanceof Error ? /^REDIRECT:\/equipes(?:\/gestion)?\?result=([^&]+)(?:&until=\d+)?$/.exec(error.message) : null;
      if (!match) throw error;
      return match[1];
    }
    throw new Error("l'action aurait dû rediriger");
  }
  const teamOf = () => db.communityTeam.findFirstOrThrow({ where: { communityId: ids.community }, include: { members: true } });
  const memberIds = async () => (await teamOf()).members.map((member) => member.userId).sort();

  beforeEach(async () => {
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true");
    vi.stubEnv("COMMUNITY_PICKER_ENABLED", "true");
    await db.$executeRawUnsafe(
      `TRUNCATE "CommunityTeamInvitation", "DiscordTeamSpace", "NotificationDelivery", "NotificationEvent", "RateLimitWindow", "TowerChallengeAttempt", "TowerChallengeDefinition", "CommunityTeamMember", "CommunityTeam", "Membership", "User", "Game", "Community" CASCADE`,
    );
    ids.community = (await db.community.create({ data: { slug: "site-equipe", name: "The Tower", status: "ACTIVE", communityTeamsEnabled: true } })).id;
    ids.other = (await db.community.create({ data: { slug: "site-autre", name: "Autre", status: "ACTIVE", communityTeamsEnabled: true } })).id;
    const people: Array<[string, number, string]> = [
      ["creator", 1, "Maxime"], ["bob", 2, "Bob"], ["carl", 3, "Carl"], ["dina", 4, "Dina"], ["eve", 5, "Eve"],
    ];
    for (const [key, n, name] of people) {
      ids[key] = (await addUser(n, name)).id;
      ids[`${key}N`] = String(n);
    }
    // Eve n'est membre que d'un AUTRE serveur.
    await db.membership.deleteMany({ where: { userId: ids.eve } });
    await db.user.update({ where: { id: ids.eve }, data: { activeCommunityId: ids.other } });
    await db.membership.create({ data: { userId: ids.eve, communityId: ids.other, status: "ACTIVE", joinedAt: new Date("2026-01-01T00:00:00Z") } });
    enableDelivery();
  });

  /** Le créateur crée l'équipe, puis invite et fait accepter `keys` par l'action du site (parcours réel). */
  const setupTeam = async (...keys: string[]) => {
    as("creator");
    expect(await call(actions.createCommunityTeamAction, { name: "Apex Squad" })).toBe("created");
    for (const key of keys) {
      as("creator");
      expect(await call(actions.inviteToTeamAction, { inviteeId: ids[key] })).toBe("invite_invited");
      const invitation = await db.communityTeamInvitation.findFirstOrThrow({ where: { inviteeId: ids[key] } });
      as(key);
      expect(await call(actions.answerTeamInvitationAction, { invitationId: invitation.id, decision: "accept" })).toBe("answer_accepted");
    }
  };

  describe("création par le nom seul", () => {
    it("crée l'équipe avec le seul nom : créateur chef, 50 places, sans jeu ; un jeu ou une description forgés sont ignorés", async () => {
      as("creator");
      expect(await call(actions.createCommunityTeamAction, { name: "  Apex   Squad ", gameId: "forge", description: "forgée", maxMembers: "2" })).toBe("created");
      expect(await teamOf()).toMatchObject({ name: "Apex Squad", gameId: null, createdById: ids.creator, captainId: ids.creator, maxMembers: 50 });
      expect(await memberIds()).toEqual([ids.creator]);
    });

    it("refuse un nom trop court, un lien, une mention et un nom absent ; rien n'est créé", async () => {
      as("creator");
      for (const name of ["ab", "discord.gg/abc", "<@123456789012345678>", "x".repeat(40)]) {
        expect(await call(actions.createCommunityTeamAction, { name })).toBe("invalid");
      }
      expect(await call(actions.createCommunityTeamAction, {})).toBe("invalid");
      expect(await db.communityTeam.count()).toBe(0);
    });

    it("refuse un nom déjà pris et une deuxième équipe pour la même personne", async () => {
      await setupTeam();
      as("bob");
      expect(await call(actions.createCommunityTeamAction, { name: "apex squad" })).toBe("duplicate_name");
      as("creator");
      expect(await call(actions.createCommunityTeamAction, { name: "Autre Nom" })).toBe("already_team");
    });
  });

  describe("invitation par n'importe quel membre", () => {
    it("un simple membre invite : invitation en base de SON nom, un seul MP en file ; le rejeu ne double rien", async () => {
      await setupTeam("bob");
      as("bob");
      expect(await call(actions.inviteToTeamAction, { inviteeId: ids.carl })).toBe("invite_invited");
      const invitation = await db.communityTeamInvitation.findFirstOrThrow({ where: { inviteeId: ids.carl } });
      expect(invitation).toMatchObject({ invitedById: ids.bob, status: "PENDING" });
      const before = await db.notificationDelivery.count();
      expect(await call(actions.inviteToTeamAction, { inviteeId: ids.carl })).toBe("invite_already_invited");
      expect(await db.notificationDelivery.count()).toBe(before);
      expect(await db.communityTeamInvitation.count({ where: { inviteeId: ids.carl } })).toBe(1);
    });

    it("refus clairs : sans équipe, soi-même, déjà membre, déjà dans une équipe, membre d'un autre serveur, identifiant inconnu, MP désactivés", async () => {
      as("dina");
      expect(await call(actions.inviteToTeamAction, { inviteeId: ids.carl })).toBe("invite_no_team");
      await setupTeam("bob");
      as("creator");
      expect(await call(actions.inviteToTeamAction, { inviteeId: ids.creator })).toBe("invite_self");
      expect(await call(actions.inviteToTeamAction, { inviteeId: ids.bob })).toBe("invite_already_member");
      expect(await call(actions.inviteToTeamAction, { inviteeId: ids.eve })).toBe("invite_invitee_not_member");
      expect(await call(actions.inviteToTeamAction, { inviteeId: "inconnu" })).toBe("invite_invitee_not_member");
      expect(await call(actions.inviteToTeamAction, { inviteeId: "" })).toBe("invalid");
      vi.stubEnv("NOTIFICATION_EXECUTOR_ENABLED", "false");
      expect(await call(actions.inviteToTeamAction, { inviteeId: ids.dina })).toBe("invite_delivery_off");
      expect(await db.communityTeamInvitation.count({ where: { inviteeId: { in: [ids.dina, ids.eve] } } })).toBe(0);
    });

    it("la liste des personnes invitables exclut l'inviteur, les membres d'équipe et les autres serveurs", async () => {
      await setupTeam("bob");
      const candidates = await site.listTeamInviteCandidates(ids.creator, ids.community);
      expect(candidates.map((candidate) => candidate.id).sort()).toEqual([ids.carl, ids.dina].sort());
    });
  });

  describe("invitations reçues : accepter / refuser", () => {
    it("liste les invitations en attente de la personne, puis « Accepter » l'ajoute à l'équipe", async () => {
      await setupTeam();
      as("creator");
      await call(actions.inviteToTeamAction, { inviteeId: ids.carl });
      const received = await site.listReceivedTeamInvitations(ids.carl, ids.community);
      expect(received).toHaveLength(1);
      expect(received[0]).toMatchObject({ teamName: "Apex Squad", invitedByName: "Maxime" });
      expect(await site.listReceivedTeamInvitations(ids.dina, ids.community)).toEqual([]);
      as("carl");
      expect(await call(actions.answerTeamInvitationAction, { invitationId: received[0].id, decision: "accept" })).toBe("answer_accepted");
      expect(await memberIds()).toEqual([ids.creator, ids.carl].sort());
      expect(await site.listReceivedTeamInvitations(ids.carl, ids.community)).toEqual([]);
      // Double clic : rien de plus.
      expect(await call(actions.answerTeamInvitationAction, { invitationId: received[0].id, decision: "accept" })).toBe("answer_already_member");
    });

    it("« Refuser » n'ajoute personne et on ne peut plus accepter ensuite", async () => {
      await setupTeam();
      as("creator");
      await call(actions.inviteToTeamAction, { inviteeId: ids.dina });
      const invitation = await db.communityTeamInvitation.findFirstOrThrow({ where: { inviteeId: ids.dina } });
      as("dina");
      expect(await call(actions.answerTeamInvitationAction, { invitationId: invitation.id, decision: "decline" })).toBe("answer_declined");
      expect(await memberIds()).toEqual([ids.creator]);
      expect(await call(actions.answerTeamInvitationAction, { invitationId: invitation.id, decision: "accept" })).toBe("answer_already_declined");
      expect(await memberIds()).toEqual([ids.creator]);
    });

    it("une invitation adressée à un autre n'est ni visible ni utilisable ; une expirée est refusée ; décision forgée refusée", async () => {
      await setupTeam();
      as("creator");
      await call(actions.inviteToTeamAction, { inviteeId: ids.carl });
      const invitation = await db.communityTeamInvitation.findFirstOrThrow({ where: { inviteeId: ids.carl } });
      as("dina");
      expect(await call(actions.answerTeamInvitationAction, { invitationId: invitation.id, decision: "accept" })).toBe("answer_not_found");
      expect(await call(actions.answerTeamInvitationAction, { invitationId: invitation.id, decision: "oui" })).toBe("invalid");
      expect(await memberIds()).toEqual([ids.creator]);
      await db.communityTeamInvitation.update({ where: { id: invitation.id }, data: { expiresAt: new Date(Date.now() - 60_000) } });
      expect(await site.listReceivedTeamInvitations(ids.carl, ids.community)).toEqual([]);
      as("carl");
      expect(await call(actions.answerTeamInvitationAction, { invitationId: invitation.id, decision: "accept" })).toBe("answer_expired");
    });
  });

  describe("titres honorifiques", () => {
    it("le créateur donne chef, adjoint, texte libre ; « Membre » efface ; l'affichage suit la fonction partagée", async () => {
      await setupTeam("bob");
      as("creator");
      expect(await call(actions.setTeamMemberTitleAction, { memberId: ids.bob, title: "adjoint" })).toBe("title_set");
      const titleOf = async () => (await db.communityTeamMember.findFirstOrThrow({ where: { userId: ids.bob } })).title;
      expect(await titleOf()).toBe("Adjoint");
      expect(await call(actions.setTeamMemberTitleAction, { memberId: ids.bob, title: "Maître des quêtes" })).toBe("title_set");
      expect(await titleOf()).toBe("Maître des quêtes");
      expect(rules.displayTeamTitle(await titleOf(), false)).toBe("Maître des quêtes");
      expect(await call(actions.setTeamMemberTitleAction, { memberId: ids.bob, title: "membre" })).toBe("title_set");
      expect(await titleOf()).toBeNull();
    });

    it("un titre n'est jamais un droit : un « Chef » ne peut ni donner de titre ni dissoudre", async () => {
      await setupTeam("bob", "carl");
      as("creator");
      await call(actions.setTeamMemberTitleAction, { memberId: ids.bob, title: "Chef" });
      as("bob");
      expect(await call(actions.setTeamMemberTitleAction, { memberId: ids.carl, title: "Adjoint" })).toBe("title_not_creator");
      expect(await call(actions.dissolveCommunityTeamAction, { teamId: (await teamOf()).id, confirm: "DISSOLVE", from: "equipes" })).toBe("dissolve_not_creator");
      expect(await memberIds()).toEqual([ids.creator, ids.bob, ids.carl].sort());
    });

    it("titre refusé à un non-créateur (et à un tiers sans équipe), rien n'est écrit", async () => {
      await setupTeam("bob", "carl");
      as("bob");
      expect(await call(actions.setTeamMemberTitleAction, { memberId: ids.carl, title: "Adjoint" })).toBe("title_not_creator");
      expect(await call(actions.setTeamMemberTitleAction, { memberId: ids.creator, title: "Intrus" })).toBe("title_not_creator");
      as("dina");
      expect(await call(actions.setTeamMemberTitleAction, { memberId: ids.carl, title: "Adjoint" })).toBe("title_no_team");
      expect((await teamOf()).members.every((member) => member.title === null)).toBe(true);
    });

    it("titre invalide (lien, mention, trop long, vide) ou cible hors équipe : refusé", async () => {
      await setupTeam("bob");
      as("creator");
      for (const title of ["https://exemple.com", "<@123456789012345678>", "x".repeat(25), "   "]) {
        expect(await call(actions.setTeamMemberTitleAction, { memberId: ids.bob, title })).toBe("title_invalid");
      }
      expect(await call(actions.setTeamMemberTitleAction, { memberId: ids.dina, title: "Adjoint" })).toBe("title_target_not_member");
      expect(await call(actions.setTeamMemberTitleAction, { memberId: "inconnu", title: "Adjoint" })).toBe("title_target_unknown");
    });
  });

  describe("dissolution réservée au créateur", () => {
    it("un membre ne peut pas dissoudre ; sans confirmation rien ne se passe ; le créateur confirmé dissout et libère tout le monde", async () => {
      await setupTeam("bob");
      const teamId = (await teamOf()).id;
      as("bob");
      expect(await call(actions.dissolveCommunityTeamAction, { teamId, confirm: "DISSOLVE", from: "equipes" })).toBe("dissolve_not_creator");
      as("creator");
      expect(await call(actions.dissolveCommunityTeamAction, { teamId, from: "equipes" })).toBe("invalid");
      expect(await call(actions.dissolveCommunityTeamAction, { teamId, confirm: "oui", from: "equipes" })).toBe("invalid");
      expect(await memberIds()).toEqual([ids.creator, ids.bob].sort());
      expect(await call(actions.dissolveCommunityTeamAction, { teamId, confirm: "DISSOLVE", from: "equipes" })).toBe("dissolve_dissolved");
      expect(await db.communityTeamMember.count({ where: { teamId } })).toBe(0);
    });

    it("le capitaine désigné qui n'est pas le créateur ne peut plus dissoudre (autorité = créateur), y compris depuis la page de gestion", async () => {
      await setupTeam("bob");
      await db.communityTeam.updateMany({ where: { communityId: ids.community }, data: { captainId: ids.bob } });
      const teamId = (await teamOf()).id;
      as("bob");
      expect(await call(actions.dissolveCommunityTeamAction, { teamId, confirm: "DISSOLVE" })).toBe("invalid");
      expect(await db.communityTeamMember.count({ where: { teamId } })).toBe(2);
    });

    it("un défi en cours bloque la dissolution du créateur avec le message partagé", async () => {
      await setupTeam();
      const team = await teamOf();
      const assignedAt = new Date();
      const definition = await db.towerChallengeDefinition.create({ data: { communityId: ids.community, title: "Défi", instructions: "Réaliser le défi.", rewardFloors: 1 } });
      await db.towerChallengeAttempt.create({ data: { communityId: ids.community, userId: ids.creator, teamId: team.id, definitionId: definition.id, requestKey: "k-site",
        title: "Défi", instructions: "Réaliser le défi.", rewardFloors: 1, assignedAt, expiresAt: new Date(assignedAt.getTime() + 48 * 3_600_000), status: "ASSIGNED" } });
      as("creator");
      const result = await call(actions.dissolveCommunityTeamAction, { teamId: team.id, confirm: "DISSOLVE", from: "equipes" });
      expect(result).toBe("active_challenges");
      expect(siteRules.TEAM_SITE_RESULTS[result]).toBe(rules.teamLeaveBlockMessage("active_challenges"));
      expect(await memberIds()).toEqual([ids.creator]);
    });
  });

  describe("départ : message de blocage clair", () => {
    it("un membre quitte librement ; le dernier membre ne quitte pas sans confirmer la dissolution (message de la fonction partagée)", async () => {
      await setupTeam("bob");
      const teamId = (await teamOf()).id;
      as("bob");
      expect(await call(actions.leaveCommunityTeamAction, { teamId })).toBe("left");
      as("creator");
      const blocked = await call(actions.leaveCommunityTeamAction, { teamId });
      expect(["confirm_dissolution", "leader"]).toContain(blocked);
      expect(siteRules.TEAM_SITE_RESULTS[blocked]).toBe(rules.teamLeaveBlockMessage(blocked as "leader", { isCreator: false }));
      expect(await memberIds()).toEqual([ids.creator]);
    });

    it("après un départ : le départ et le refus de rejoindre portent la date de fin du délai de 7 jours", async () => {
      await setupTeam("bob");
      const teamId = (await teamOf()).id;
      as("bob");
      const redirectOf = async (action: (data: FormData) => Promise<void>, fields: Record<string, string>) => {
        try { await action(form(fields)); } catch (error) { return error instanceof Error ? error.message : ""; }
        throw new Error("l'action aurait dû rediriger");
      };
      const before = Date.now();
      const left = await redirectOf(actions.leaveCommunityTeamAction, { teamId });
      expect(left).toMatch(/^REDIRECT:\/equipes\?result=left&until=\d+$/);
      const leftEnd = Number(/until=(\d+)/.exec(left)![1]);
      expect(leftEnd).toBeGreaterThanOrEqual(before + 7 * 24 * 60 * 60 * 1000);
      const refused = await redirectOf(actions.joinCommunityTeamAction, { teamId });
      const end = Number(/^REDIRECT:\/equipes\?result=cooldown&until=(\d+)$/.exec(refused)![1]);
      // Fin du délai = date du départ enregistré + 7 jours, à la milliseconde près de l'écriture en base.
      expect(Math.abs(end - leftEnd)).toBeLessThan(60_000);
      const membership = await db.membership.findUniqueOrThrow({ where: { communityId_userId: { communityId: ids.community, userId: ids.bob } } });
      expect(end).toBe(membership.lastTeamLeftAt!.getTime() + 7 * 24 * 60 * 60 * 1000);
    });

    it("un défi en cours bloque le départ du dernier membre avec le texte exact de /equipe quitter", async () => {
      await setupTeam();
      const team = await teamOf();
      const assignedAt = new Date();
      const definition = await db.towerChallengeDefinition.create({ data: { communityId: ids.community, title: "Défi", instructions: "Réaliser le défi.", rewardFloors: 1 } });
      await db.towerChallengeAttempt.create({ data: { communityId: ids.community, userId: ids.creator, teamId: team.id, definitionId: definition.id, requestKey: "k-site-leave",
        title: "Défi", instructions: "Réaliser le défi.", rewardFloors: 1, assignedAt, expiresAt: new Date(assignedAt.getTime() + 48 * 3_600_000), status: "ASSIGNED" } });
      as("creator");
      const result = await call(actions.leaveCommunityTeamAction, { teamId: team.id, confirm: "dissolution" });
      expect(result).toBe("active_challenges");
      expect(siteRules.TEAM_SITE_RESULTS[result]).toContain("termine-le, ou demande à un arbitre");
      expect(siteRules.TEAM_SITE_RESULTS[result]).toBe(rules.teamLeaveBlockMessage("active_challenges"));
      expect(await memberIds()).toEqual([ids.creator]);
    });
  });

  describe("page Familles (textes et départ)", () => {
    const render = async () => {
      const [{ default: Page }, { renderToStaticMarkup }] = await Promise.all([import("./page"), import("react-dom/server")]);
      return renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));
    };

    it("#1237 : « Quitter la famille » demande confirmation et annonce le délai de 7 jours, pour le responsable comme pour un membre", async () => {
      await setupTeam("bob");
      for (const who of ["creator", "bob"]) {
        as(who);
        const html = await render();
        expect(html).toContain('data-confirm="Quitter la famille ? Tu ne pourras rejoindre ou créer une autre famille que dans 7 jours.">Quitter la famille</button>');
        expect(html).not.toMatch(/type="submit"[^>]*>Quitter la famille</);
      }
    });

    it("#1241 : une seule règle sur les messages, selon que les messages privés partent ou non", async () => {
      await setupTeam("bob");
      as("bob");
      const on = await render();
      expect(on).not.toContain("message Discord n’est envoyé");
      expect(on).toContain("Aucun ping : seules les personnes concernées reçoivent un message privé Discord.");
      expect(on).toContain("La personne reçoit un message privé");
      vi.stubEnv("NOTIFICATION_EXECUTOR_ENABLED", "false");
      const off = await render();
      expect(off).toContain("Aucun ping ni message Discord n’est envoyé.");
      expect(off).not.toContain("La personne reçoit un message privé");
    });
  });

  describe("accès", () => {
    it("sans session : redirection vers l'accueil, rien n'est écrit", async () => {
      mocks.user = null;
      for (const action of [actions.createCommunityTeamAction, actions.inviteToTeamAction, actions.answerTeamInvitationAction, actions.setTeamMemberTitleAction, actions.dissolveCommunityTeamAction]) {
        await expect(action(form({ name: "Apex Squad", inviteeId: ids.bob }))).rejects.toThrow("REDIRECT:/");
      }
      expect(await db.communityTeam.count()).toBe(0);
    });

    it("membre d'un autre serveur : équipes indisponibles ici, aucune invitation ni titre ne passe", async () => {
      await setupTeam("bob");
      as("eve");
      await db.community.update({ where: { id: ids.other }, data: { communityTeamsEnabled: false } });
      expect(await call(actions.inviteToTeamAction, { inviteeId: ids.carl })).toBe("unavailable");
      expect(await call(actions.setTeamMemberTitleAction, { memberId: ids.bob, title: "Adjoint" })).toBe("unavailable");
      expect(await call(actions.dissolveCommunityTeamAction, { teamId: (await teamOf()).id, confirm: "DISSOLVE", from: "equipes" })).toBe("unavailable");
      expect(await memberIds()).toEqual([ids.creator, ids.bob].sort());
    });
  });
});

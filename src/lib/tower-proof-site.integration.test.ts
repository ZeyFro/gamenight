import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const testDatabaseGuard = (value: string) => {
  const database = new URL(value);
  if ((database.protocol === "postgresql:" || database.protocol === "postgres:")
    && database.hostname === "127.0.0.1"
    && /^\/(?:gamenight_[a-zA-Z0-9_]+|tower_test)$/.test(database.pathname)
    && !database.search && !database.hash) return;
  throw new Error("Postgres de test local uniquement : 127.0.0.1, base gamenight_* ou tower_test, sans options d'URL");
};
const blob = vi.hoisted(() => ({
  put: vi.fn(async (pathname: string) => ({ pathname })),
  del: vi.fn(async () => undefined),
}));
vi.mock("@vercel/blob", () => blob);
vi.mock("@/lib/prisma", async () => {
  if (url) testDatabaseGuard(url);
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : {} };
});
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/notification-executor-kick", () => ({ kickNotificationExecutor: vi.fn() }));
if (!url) console.warn("[tower-proof-site] Postgres absent : intégrations ignorées.");

const guildId = "987654321098765471";
const channelId = "123456789012345671";
const communityId = "tps-community";
const otherCommunityId = "tps-community-b";
const author = "tps-author";
const voter = "tps-voter";
const voter2 = "tps-voter2";
const newcomer = "tps-new";
const outsider = "tps-out";
const users = [author, voter, voter2, newcomer, outsider];
const discordIds: Record<string, string> = { [author]: "800000000000000001", [voter]: "800000000000000002", [voter2]: "800000000000000003", [newcomer]: "800000000000000004", [outsider]: "800000000000000005" };
const attemptId = "tps-attempt";
const day = 24 * 60 * 60 * 1000;

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const file = (head: number[], size = 2048, name = "capture.png", type = "image/png") => {
  const bytes = new Uint8Array(size);
  bytes.set(head);
  return new File([bytes], name, { type });
};

describe.skipIf(!url)("défis Tower simples : tirage annoncé, preuve du site, vote partagé (intégration)", () => {
  let db: import("@prisma/client").PrismaClient;
  let api: typeof import("./tower-challenges");
  let images: typeof import("./tower-proof-images");
  let draw: typeof import("./tower-solo-draw");
  let review: typeof import("./tower-proof-review");
  let announce: typeof import("./tower-challenge-announcements");

  async function wipe() {
    for (const id of [communityId, otherCommunityId]) {
      await db.notificationEvent.deleteMany({ where: { communityId: id } });
      await db.towerChallengeAttempt.deleteMany({ where: { communityId: id } });
      await db.towerChallengeDefinition.deleteMany({ where: { communityId: id } });
      await db.towerChallengeProgress.deleteMany({ where: { communityId: id } });
      await db.membership.deleteMany({ where: { communityId: id } });
    }
    await db.userGame.deleteMany({ where: { userId: { in: users } } });
    await db.game.deleteMany({ where: { id: { startsWith: "tps-" } } });
    await db.community.deleteMany({ where: { id: { in: [communityId, otherCommunityId] } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  }

  async function seed() {
    await db.community.create({ data: { id: communityId, slug: communityId, name: communityId, status: "ACTIVE", towerChallengesEnabled: true, discordGuildId: guildId } });
    await db.community.create({ data: { id: otherCommunityId, slug: otherCommunityId, name: otherCommunityId, status: "ACTIVE", towerChallengesEnabled: true, discordGuildId: "987654321098765479" } });
    await db.user.createMany({ data: users.map(id => ({ id, discordId: discordIds[id], discordName: id })) });
    const old = new Date(Date.now() - 30 * day);
    await db.membership.createMany({ data: [author, voter, voter2].map(userId => ({ communityId, userId, status: "ACTIVE" as const, joinedAt: old })) });
    await db.membership.create({ data: { communityId, userId: newcomer, status: "ACTIVE", joinedAt: new Date(Date.now() - day) } });
    await db.membership.create({ data: { communityId: otherCommunityId, userId: outsider, status: "ACTIVE", joinedAt: old } });
    await db.game.create({ data: { id: "tps-game", name: "Jeu de test", source: "MANUAL", addedById: author } });
    await db.userGame.create({ data: { userId: author, gameId: "tps-game", owned: true } });
    await db.towerChallengeDefinition.create({ data: { id: "tps-def", communityId, mode: "SOLO", title: "Défi unique", instructions: "Consigne unique", rewardFloors: 1, gameId: "tps-game", active: true } });
  }

  async function assigned(overrides: Record<string, unknown> = {}) {
    const assignedAt = new Date(Date.now() - 3600_000);
    await db.towerChallengeAttempt.create({ data: {
      id: attemptId, communityId, userId: author, definitionId: "tps-def", requestKey: "tps-request-key-0001", title: "Défi unique", instructions: "Consigne unique",
      rewardFloors: 1, assignedAt, expiresAt: new Date(assignedAt.getTime() + 48 * 3600_000), proofCode: "TWR-ABCDEFGH", ...overrides,
    } });
  }
  const addImage = (userId = author, head = PNG, size = 2048, communityOverride = communityId) =>
    images.addTowerProofImage({ communityId: communityOverride, userId, attemptId, file: file(head, size) });
  const vote = (userId: string, approve: boolean, community = communityId) => api.voteTowerChallenge({ communityId: community, userId, attemptId, approve });
  const resolveDelivery = async (slotSuffix: string, now = new Date()) => {
    const delivery = await db.notificationDelivery.findFirstOrThrow({ where: { targetSlot: { endsWith: slotSuffix }, event: { communityId } }, include: { event: true } });
    return announce.towerChallengeAnnounceResolver.resolve({ delivery, event: delivery.event, now } as never);
  };

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    api = await import("./tower-challenges");
    images = await import("./tower-proof-images");
    draw = await import("./tower-solo-draw");
    review = await import("./tower-proof-review");
    announce = await import("./tower-challenge-announcements");
  });
  afterAll(async () => { if (db) { await wipe(); await db.$disconnect(); } vi.unstubAllEnvs(); });
  beforeEach(async () => {
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
    vi.stubEnv("TOWER_DISCORD_ANNOUNCE_ENABLED", "true");
    vi.stubEnv("TOWER_DISCORD_VOTES_ENABLED", "true");
    vi.stubEnv("NOTIFICATION_EXECUTOR_ENABLED", "true");
    vi.stubEnv("TOWER_DISCORD_GUILD_ID", guildId);
    vi.stubEnv("TOWER_DISCORD_CHANNEL_ID", channelId);
    vi.stubEnv("TOWER_DISCORD_GENERAL_CHANNEL_ID", channelId);
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "false");
    vi.stubEnv("GAME_PLATFORMS_ENABLED", "false");
    vi.stubEnv("SESSION_MEDIA_BLOB_TOKEN", "test-private-token");
    vi.stubEnv("AUTH_SECRET", "tower-proof-test-secret-0123456789");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "gamenight.test");
    blob.put.mockClear();
    blob.del.mockClear();
    await wipe();
    await seed();
  });

  it("tirage : un message dans ⚡・épreuves mentionne le joueur seul, jamais @everyone ni un rôle", async () => {
    const result = await draw.drawSoloTowerChallenge({ communityId, userId: author, requestKey: "tps-draw-key-000001", refuseIfInProgress: true });
    expect(result.status).toBe("CLAIMED");
    const resolution = await resolveDelivery(":draw");
    expect(resolution).toMatchObject({ eligible: true, action: { kind: "send_channel_message_verified", guildId, channelId } });
    if (!resolution.eligible || resolution.action.kind !== "send_channel_message_verified") throw new Error("message attendu");
    const { message } = resolution.action;
    expect(message.content).toContain("<@" + discordIds[author] + "> a tiré le défi :");
    expect(message.content).not.toMatch(/@everyone|@here|<@&/);
    expect(message.allowedMentions).toEqual({ parse: [], users: [discordIds[author]] });
    // Rejeu du même tirage : aucun second message.
    await draw.drawSoloTowerChallenge({ communityId, userId: author, requestKey: "tps-draw-key-000001" });
    expect(await db.notificationEvent.count({ where: { communityId, eventType: "TOWER_CHALLENGE_DRAWN" } })).toBe(1);
  });

  it("tirage : sans salon configuré, aucun message et aucune erreur", async () => {
    vi.stubEnv("TOWER_DISCORD_CHANNEL_ID", "");
    const result = await draw.drawSoloTowerChallenge({ communityId, userId: author, requestKey: "tps-draw-key-000002" });
    expect(result.status).toBe("CLAIMED");
    expect(await db.notificationEvent.count({ where: { communityId, eventType: "TOWER_CHALLENGE_DRAWN" } })).toBe(0);
  });

  it("preuve du site : 3 images, puis message de vote Discord avec les 3 images et fil créé depuis ce message", async () => {
    await assigned();
    for (let i = 0; i < 3; i += 1) expect((await addImage()).status).toBe("ADDED");
    expect(blob.put).toHaveBeenCalledTimes(3);
    expect(blob.put.mock.calls[0][0]).toMatch(new RegExp(`^tower-proofs/${communityId}/${attemptId}/`));
    const sent = await api.submitTowerChallengeProofFromSite({ communityId, userId: author, attemptId, proofText: "Voilà ma preuve", publicationConsent: true });
    expect(sent.status).toBe("SUBMITTED");
    const row = await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id: attemptId } });
    expect(row).toMatchObject({ status: "SUBMITTED", proofChannelId: "0", proofMessageId: "0" });
    expect(row.proofText).toContain("Voilà ma preuve");
    expect(row.proofText).toContain("TWR-ABCDEFGH");

    const proof = await resolveDelivery(":proof");
    if (!proof.eligible || proof.action.kind !== "send_channel_message_verified") throw new Error("message de preuve attendu");
    expect(proof.action.message.content).toContain("Preuve à juger");
    expect(proof.action.message.allowedMentions).toEqual({ parse: [] });
    expect(proof.action.message.components?.[0].components.map(c => "custom_id" in c ? c.custom_id : "")).toEqual([
      `gn:tower:vote:${attemptId}:yes`, `gn:tower:vote:${attemptId}:no`,
    ]);
    const embeds = proof.action.message.embeds ?? [];
    expect(embeds).toHaveLength(3);
    embeds.forEach((embed, index) => {
      expect(embed.image?.url).toMatch(new RegExp(`^https://gamenight\\.test/api/tower/proof-image/${communityId}/${attemptId}/${index}\\?s=[A-Za-z0-9_-]{32}$`));
      expect(embed.url).toBe("https://gamenight.test/tower?onglet=a-valider");
    });

    // Fil : tant que le message n'est pas posté, la dépendance bloque ; une fois posté, le fil se crée depuis lui.
    expect(await resolveDelivery(":proof-thread")).toMatchObject({ eligible: false, reason: "dependency_not_ready" });
    await db.notificationDelivery.updateMany({ where: { targetSlot: { endsWith: ":proof" }, event: { communityId } }, data: { status: "SENT", discordMessageId: "923456789012345671", discordChannelId: channelId } });
    const thread = await resolveDelivery(":proof-thread");
    expect(thread).toMatchObject({ eligible: true, action: { kind: "create_thread", channelId, messageId: "923456789012345671" } });
  });

  it("la 4e image est refusée avant tout envoi Blob", async () => {
    await assigned();
    for (let i = 0; i < 3; i += 1) await addImage();
    blob.put.mockClear();
    expect((await addImage()).status).toBe("FULL");
    expect(blob.put).not.toHaveBeenCalled();
    expect(parseCount(await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id: attemptId } }))).toBe(3);
  });

  it("refuse un fichier qui n'est pas une image (type réel), une vidéo, un fichier vide et un fichier trop lourd", async () => {
    await assigned();
    // Faux « image/png » : le contenu est un exécutable, pas un PNG.
    expect((await images.addTowerProofImage({ communityId, userId: author, attemptId, file: file([0x4d, 0x5a, 0x90, 0x00]) })).status).toBe("NOT_IMAGE");
    expect((await addImage(author, [0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0])).status).toBe("NOT_IMAGE");
    expect((await images.addTowerProofImage({ communityId, userId: author, attemptId, file: new File([], "vide.png", { type: "image/png" }) })).status).toBe("EMPTY");
    expect((await addImage(author, PNG, 3 * 1024 * 1024 + 1)).status).toBe("TOO_BIG");
    expect(blob.put).not.toHaveBeenCalled();
    expect((await addImage(author, PNG, 3 * 1024 * 1024)).status).toBe("ADDED");
  });

  it("l'auteur seul peut ajouter, retirer et envoyer ; un autre joueur et une autre communauté sont refusés", async () => {
    await assigned();
    expect((await addImage(voter)).status).toBe("UNAVAILABLE");
    expect((await addImage(outsider, PNG, 2048, otherCommunityId)).status).toBe("UNAVAILABLE");
    expect(blob.put).not.toHaveBeenCalled();
    expect((await addImage()).status).toBe("ADDED");
    const [stored] = (await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id: attemptId } })).proofImages as { path: string }[];
    expect((await images.removeTowerProofImage({ communityId, userId: voter, attemptId, path: stored.path })).status).toBe("UNAVAILABLE");
    expect(blob.del).not.toHaveBeenCalled();
    expect((await api.submitTowerChallengeProofFromSite({ communityId, userId: voter, attemptId, publicationConsent: false })).status).toBe("UNAVAILABLE");
    expect((await api.submitTowerChallengeProofFromSite({ communityId: otherCommunityId, userId: outsider, attemptId, publicationConsent: false })).status).toBe("UNAVAILABLE");
    expect((await images.removeTowerProofImage({ communityId, userId: author, attemptId, path: stored.path })).status).toBe("REMOVED");
    expect(blob.del).toHaveBeenCalledWith(stored.path, { token: "test-private-token", abortSignal: expect.any(AbortSignal) });
    // Sans image, pas d'envoi.
    expect((await api.submitTowerChallengeProofFromSite({ communityId, userId: author, attemptId, publicationConsent: false })).status).toBe("NO_IMAGE");
  });

  it("une preuve envoyée verrouille les images et ne peut pas être envoyée deux fois", async () => {
    await assigned();
    await addImage();
    expect((await api.submitTowerChallengeProofFromSite({ communityId, userId: author, attemptId, publicationConsent: false })).status).toBe("SUBMITTED");
    expect((await api.submitTowerChallengeProofFromSite({ communityId, userId: author, attemptId, publicationConsent: false })).status).toBe("ALREADY_SUBMITTED");
    expect((await addImage()).status).toBe("CLOSED");
  });

  describe("vote : un seul décompte site + Discord", () => {
    beforeEach(async () => {
      await assigned();
      await addImage();
      await api.submitTowerChallengeProofFromSite({ communityId, userId: author, attemptId, publicationConsent: true });
    });

    it("un vote sur le site puis une tentative depuis Discord : un seul vote compté (votes Discord éteints)", async () => {
      vi.stubEnv("TOWER_DISCORD_VOTES_ENABLED", "false");
      expect((await vote(voter, true)).status).toBe("VOTED"); // site (voteTowerProofAction)
      expect((await vote(voter, false)).status).toBe("ALREADY_VOTED"); // bouton Discord : même fonction
      expect((await vote(voter, true)).status).toBe("VOTED"); // rejeu identique : idempotent
      expect(await db.towerChallengeVote.count({ where: { attemptId } })).toBe(1);
    });

    it("votes Discord allumés : le second geste modifie le vote existant, jamais un second vote", async () => {
      expect((await vote(voter, true)).status).toBe("VOTED");
      expect((await vote(voter, false)).status).toBe("VOTE_CHANGED");
      const rows = await db.towerChallengeVote.findMany({ where: { attemptId } });
      expect(rows).toHaveLength(1);
      expect(rows[0].approve).toBe(false);
    });

    it("la base refuse un second vote du même membre, quelle que soit la voie", async () => {
      await vote(voter, true);
      await expect(db.towerChallengeVote.create({ data: { communityId, attemptId, userId: voter, approve: false, createdAt: new Date() } })).rejects.toThrow();
    });

    it("l'auteur est refusé et un compte de moins de 3 jours aussi", async () => {
      expect((await vote(author, true)).status).toBe("SELF_VOTE");
      expect((await vote(newcomer, true)).status).toBe("VOTER_TOO_RECENT");
      expect(await db.towerChallengeVote.count({ where: { attemptId } })).toBe(0);
    });

    it("l'onglet « À valider » liste la carte, compte l'attente puis la retire une fois voté ; l'auteur n'y voit pas sa preuve", async () => {
      const before = await review.getTowerReviewState({ communityId, userId: voter });
      if (before.status !== "REVIEW") throw new Error("état attendu");
      expect(before.eligibility).toBe("ELIGIBLE");
      expect(before.cards).toHaveLength(1);
      expect(before.cards[0]).toMatchObject({ id: attemptId, imageCount: 1, myVote: null, instructions: "Consigne unique" });
      expect(await review.countTowerVotesWaiting({ communityId, userId: voter })).toBe(1);
      await vote(voter, true);
      expect(await review.countTowerVotesWaiting({ communityId, userId: voter })).toBe(0);
      const after = await review.getTowerReviewState({ communityId, userId: voter });
      if (after.status !== "REVIEW") throw new Error("état attendu");
      expect(after.cards[0].myVote).toBe(true);
      const own = await review.getTowerReviewState({ communityId, userId: author });
      expect(own.status === "REVIEW" && own.cards).toEqual([]);
      const recent = await review.getTowerReviewState({ communityId, userId: newcomer });
      if (recent.status !== "REVIEW") throw new Error("état attendu");
      expect(recent.eligibility).toBe("TOO_RECENT");
      expect(await review.countTowerVotesWaiting({ communityId, userId: newcomer })).toBe(0);
    });

    it("isolation : une autre communauté ne voit, ne compte et ne vote jamais cette preuve", async () => {
      expect((await vote(outsider, true, otherCommunityId)).status).toBe("UNAVAILABLE");
      expect((await vote(outsider, true)).status).not.toBe("VOTED");
      const other = await review.getTowerReviewState({ communityId: otherCommunityId, userId: outsider });
      expect(other.status === "REVIEW" && other.cards).toEqual([]);
      expect(await review.countTowerVotesWaiting({ communityId: otherCommunityId, userId: outsider })).toBe(0);
      expect(await db.towerChallengeVote.count({ where: { attemptId } })).toBe(0);
    });

    it("le résultat (validé) s'affiche côté Discord, avec les images, et côté site dans les résultats récents", async () => {
      await db.towerChallengeAttempt.update({ where: { id: attemptId }, data: { status: "APPROVED", rewardedAt: new Date() } });
      const sentDelivery = await db.notificationDelivery.findFirstOrThrow({ where: { targetSlot: { endsWith: ":proof" }, event: { communityId } }, include: { event: true } });
      const resolution = await announce.towerChallengeAnnounceResolver.resolve({
        delivery: { ...sentDelivery, operation: "EDIT", targetMessage: { discordChannelId: channelId, discordMessageId: "923456789012345671", discordThreadId: null } },
        event: { ...sentDelivery.event, eventType: announce.TOWER_PROOF_VOTE_UPDATED }, now: new Date(),
      } as never);
      if (!resolution.eligible || resolution.action.kind !== "edit_channel_message") throw new Error("édition attendue " + JSON.stringify(resolution));
      expect(resolution.action.message.content).toContain("Preuve validée");
      expect(resolution.action.message.components).toEqual([]);
      expect(resolution.action.message.embeds).toHaveLength(1);
      const result = await review.getTowerReviewState({ communityId, userId: voter });
      expect(result.status === "REVIEW" && result.results).toMatchObject([{ id: attemptId, outcome: "APPROVED" }]);
    });
  });

  it("supprime les images 7 jours après la fin du défi, jamais pendant un vote ni avant l'échéance", async () => {
    const { prisma } = await import("@/lib/prisma");
    const dbx = prisma as unknown as import("@prisma/client").PrismaClient;
    const retention = await import("./retention");
    await dbx.towerChallengeAttempt.deleteMany({ where: { communityId } });
    const image = (id: string) => [{ path: "tower-proofs/" + communityId + "/" + id + "/f", mime: "image/png", size: 10 }];
    const base = (id: string, over: Record<string, unknown>) => {
      const assignedAt = new Date(Date.now() - 20 * day);
      return { id, communityId, userId: author, definitionId: "tps-def", requestKey: "tps-ret-" + id + "-0000000", title: "Défi", instructions: "x", rewardFloors: 1,
        assignedAt, expiresAt: new Date(assignedAt.getTime() + 48 * 3600_000), proofImages: image(id), ...over };
    };
    const proof = { submittedAt: new Date(Date.now() - 19 * day), proofText: "t", proofChannelId: "0", proofMessageId: "0" };
    await dbx.towerChallengeAttempt.create({ data: base("ret-old", { ...proof, status: "APPROVED", rewardedAt: new Date(Date.now() - 10 * day) }) });
    await dbx.towerChallengeAttempt.create({ data: base("ret-recent", { ...proof, status: "APPROVED", rewardedAt: new Date(Date.now() - 2 * day) }) });
    await dbx.towerChallengeAttempt.create({ data: base("ret-voting", { ...proof, status: "SUBMITTED" }) });
    await dbx.towerChallengeAttempt.create({ data: base("ret-expired", { status: "ASSIGNED" }) });
    const dry = await retention.purgeTowerProofImagesBatch({ dryRun: true, now: new Date() });
    expect(dry.attemptsAffected).toBe(2);
    expect(blob.del).not.toHaveBeenCalled();
    const done = await retention.purgeTowerProofImagesBatch({ dryRun: false, now: new Date() });
    expect(done).toMatchObject({ attemptsAffected: 2, imagesDeleted: 2 });
    expect(blob.del.mock.calls.map(call => (call as unknown as string[])[0]).sort()).toEqual([
      "tower-proofs/" + communityId + "/ret-expired/f", "tower-proofs/" + communityId + "/ret-old/f",
    ]);
    const left = await dbx.towerChallengeAttempt.findMany({ where: { communityId, proofImages: { not: [] } }, select: { id: true } });
    expect(left.map(row => row.id).sort()).toEqual(["ret-recent", "ret-voting"]);
  });
});

function parseCount(row: { proofImages: unknown }) { return Array.isArray(row.proofImages) ? row.proofImages.length : 0; }

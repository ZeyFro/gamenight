import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { friendPairKey } from "@/lib/friends-rules";
import { TRADE_DAILY_CAP, tradeWindowStart } from "@/lib/tcg/duplicate-rules";
import { TRADE_OFFER_DAYS, TRADE_PENDING_MAX } from "@/lib/tcg/trade-rules";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn(async () => undefined) }));
if (!TEST_DATABASE_URL) console.warn("[tcg-trades] Postgres local absent : intégrations SKIPPÉES.");

type Rarity = "COMMON" | "RARE" | "EPIC" | "MYTHIC";

describe.skipIf(!TEST_DATABASE_URL)("offres d'échange (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let svc: typeof import("./trade-service");
  let dup: typeof import("./duplicate-service");
  let serial = 0;
  let communityId: string;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    svc = await import("./trade-service");
    dup = await import("./duplicate-service");
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "Card", "Membership", "Community", "User", "RateLimitWindow" CASCADE');
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "false");
    for (const name of ["TCG_ENABLED", "TCG_USAGES_ENABLED", "POTES_FRIENDS_ENABLED", "CARD_TRADES_ENABLED"]) vi.stubEnv(name, "true");
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
  }, 30_000);
  afterEach(() => vi.unstubAllEnvs());

  const makeUser = async (cId = communityId) => {
    const user = await db.user.create({ data: { discordId: `trade-${++serial}`, discordName: `Joueur ${serial}` } });
    await db.membership.create({ data: { communityId: cId, userId: user.id, status: "ACTIVE" } });
    return { userId: user.id, communityId: cId };
  };
  type Member = Awaited<ReturnType<typeof makeUser>>;
  const makeCard = (rarity: Rarity = "RARE", extra: { active?: boolean; metadata?: object } = {}) =>
    db.card.create({ data: { code: `trade-${++serial}`, name: `Nom secret ${serial}`, rarity, setCode: "zz", metadata: { game: "Jeu ZZ" }, ...extra } });
  const give = (to: Member, cardId: string, quantity = 2) => db.cardInventory.create({ data: { ...to, cardId, quantity } });
  const qty = async (of: Member, cardId: string) => (await db.cardInventory.findUnique({ where: { communityId_userId_cardId: { ...of, cardId } } }))?.quantity ?? 0;
  const befriend = (a: Member, b: Member) =>
    db.friendship.create({ data: { requesterId: a.userId, addresseeId: b.userId, pairKey: friendPairKey(a.userId, b.userId), status: "ACCEPTED" } });
  const setup = async (rarity: Rarity = "RARE") => {
    const [a, b] = [await makeUser(), await makeUser()];
    await befriend(a, b);
    const [ca, cb] = [await makeCard(rarity), await makeCard(rarity)];
    await give(a, ca.id);
    await give(b, cb.id);
    const propose = (over: Partial<import("./trade-service").TradeProposal> = {}, now?: Date) => svc.proposeTrade(a, { friendId: b.userId, gameKey: "zz", rarity, offeredCardId: ca.id, ...over }, now);
    const offer = async (over = {}) => {
      const result = await propose(over);
      if (!result.ok) throw new Error(result.error);
      return result.tradeId;
    };
    return { a, b, ca, cb, propose, offer };
  };
  const statusOf = async (id: string) => (await db.cardTrade.findUniqueOrThrow({ where: { id } })).status;

  it("aucune carte tirable : l'écran le sait, pour ne pas inviter à ouvrir un booster", async () => {
    const a = await makeUser();
    expect((await svc.readTrades(a)).cardsAvailable).toBe(false);
    await makeCard("RARE", { active: false });
    expect((await svc.readTrades(a)).cardsAvailable).toBe(false);
    await makeCard();
    expect((await svc.readTrades(a)).cardsAvailable).toBe(true);
  });

  it("proposer, voir, accepter : l'initiateur ne voit jamais la carte demandée avant l'échange, le destinataire voit laquelle il donne", async () => {
    const { a, b, ca, cb, offer } = await setup();
    const id = await offer();
    const mine = await svc.readTrades(a);
    expect(mine.sent[0]).toMatchObject({ id, give: { card: { cardId: ca.id } }, receive: { card: null, rarity: "RARE", game: "Jeu ZZ" } });
    for (const secret of [cb.id, cb.code, cb.name]) expect(JSON.stringify(mine)).not.toContain(secret);
    const theirs = await svc.readTrades(b);
    expect(theirs.received[0]).toMatchObject({ id, give: { card: { cardId: cb.id } }, receive: { card: null } });
    for (const secret of [ca.id, ca.code, ca.name]) expect(JSON.stringify(theirs)).not.toContain(secret);

    expect(await svc.acceptTrade(b, id)).toMatchObject({ ok: true, card: { cardId: ca.id } });
    expect([await qty(a, ca.id), await qty(a, cb.id), await qty(b, cb.id), await qty(b, ca.id)]).toEqual([1, 1, 1, 1]);
    const after = await svc.readTrades(a);
    expect(after).toMatchObject({ sent: [], leftToday: TRADE_DAILY_CAP - 1, history: [{ id, status: "ACCEPTED", receive: { card: { cardId: cb.id } } }] });
  });

  it("ça colle : l'ami est signalé, avec un nombre par jeu et rareté, sans identifiant de carte", async () => {
    const { a, b, ca, cb } = await setup();
    const { friends } = await svc.readTrades(a);
    expect(friends).toEqual([expect.objectContaining({ userId: b.userId, rarities: ["RARE"], wantedCardIds: [ca.id], wishes: [{ gameKey: "zz", game: "Jeu ZZ", rarity: "RARE", count: 1 }] })]);
    expect(JSON.stringify(friends)).not.toContain(cb.id);
  });

  it("accepté deux fois en même temps : un seul échange", async () => {
    const { a, b, ca, cb, offer } = await setup();
    const id = await offer();
    const results = await Promise.all([1, 2, 3].map(() => svc.acceptTrade(b, id)));
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect([await qty(a, ca.id), await qty(a, cb.id), await qty(b, cb.id), await qty(b, ca.id)]).toEqual([1, 1, 1, 1]);
    expect((await db.rateLimitWindow.findFirstOrThrow({ where: { key: `tcg-trade:${a.userId}` } })).count).toBe(1);
  });

  it("proposé deux fois en même temps, au même ami ou à deux amis : le doublon unique n'est promis qu'une fois", async () => {
    const { a, b, ca, propose } = await setup();
    expect((await Promise.all([propose(), propose()])).filter((result) => result.ok)).toHaveLength(1);
    await db.cardTrade.deleteMany();
    const c = await makeUser();
    await befriend(a, c);
    await give(c, (await makeCard()).id);
    expect((await Promise.all([propose(), propose({ friendId: c.userId })])).filter((result) => result.ok)).toHaveLength(1);
    expect(await db.cardTrade.count()).toBe(1);
    expect(await qty(a, ca.id)).toBe(2);
    expect(b.userId).not.toBe(c.userId);
  });

  it("carte engagée : ni recyclée, ni consommée en boost, puis libre après annulation ; l'avatar garde son exemplaire après l'échange", async () => {
    const { a, b, ca, offer } = await setup();
    const boost = await import("./xp-boost-service");
    const reads = await import("./screen-reads");
    await (await import("./profile-service")).setAvatarCard(a.userId, communityId, ca.id);
    const id = await offer();
    expect(await dup.recycleDuplicates(a.userId, communityId, ca.id)).toMatchObject({ ok: false, error: expect.stringContaining("offre d'échange") });
    expect(await boost.consumeCardForXpBoost(a.userId, communityId, ca.id)).toMatchObject({ ok: false, error: expect.stringContaining("offre d'échange") });
    expect(await reads.readWorkshop(a)).toMatchObject({ recyclable: [] });
    expect((await reads.readXpBoostScreen(a)).usable).toEqual([]);
    expect((await svc.readTrades(a)).duplicates).toEqual([]);

    expect(await svc.closeTrade(a, id)).toEqual({ ok: true, status: "CANCELLED" });
    expect((await reads.readWorkshop(a)).recyclable).toHaveLength(1);
    expect(await svc.acceptTrade(b, await offer())).toMatchObject({ ok: true });
    expect((await reads.readProfileCards(a, a.userId))?.avatar?.cardId).toBe(ca.id);
    expect(await dup.recycleDuplicates(a.userId, communityId, ca.id)).toMatchObject({ ok: false, error: expect.stringContaining("dernier exemplaire") });
  });

  it("recycler et proposer le même doublon en même temps : un seul des deux", async () => {
    const { a, ca, propose } = await setup();
    const results = await Promise.all([propose(), dup.recycleDuplicates(a.userId, communityId, ca.id)]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
  });

  it("le doublon demandé a disparu, ou est promis ailleurs par l'ami : refus, l'offre reste et rien ne bouge", async () => {
    const { a, b, ca, cb, offer } = await setup();
    const id = await offer();
    const c = await makeUser();
    await befriend(b, c);
    await give(c, (await makeCard()).id);
    expect(await svc.proposeTrade(b, { friendId: c.userId, gameKey: "zz", rarity: "RARE", offeredCardId: cb.id })).toMatchObject({ ok: true });
    expect(await svc.acceptTrade(b, id)).toMatchObject({ ok: false, error: expect.stringContaining("doublon libre") });
    expect(await statusOf(id)).toBe("PENDING");
    expect([await qty(a, ca.id), await qty(b, cb.id)]).toEqual([2, 2]);
    expect(await db.rateLimitWindow.count({ where: { key: { startsWith: "tcg-trade:" } } })).toBe(0);
  });

  it("retirer l'ami annule les offres dans les deux sens ; redevenus amis, l'ancienne offre reste morte", async () => {
    const { a, b, cb, offer } = await setup();
    await db.cardInventory.updateMany({ data: { quantity: 3 } });
    const { removeFriend } = await import("@/lib/friends");
    const sent = await offer();
    const back = await svc.proposeTrade(b, { friendId: a.userId, gameKey: "zz", rarity: "RARE", offeredCardId: cb.id });
    if (!back.ok) throw new Error(back.error);
    expect(await removeFriend(b.userId, a.userId)).toBe(true);
    expect([await statusOf(sent), await statusOf(back.tradeId)]).toEqual(["CANCELLED", "CANCELLED"]);
    await befriend(a, b);
    expect(await svc.acceptTrade(b, sent)).toMatchObject({ ok: false });
  });

  it("amitié disparue sans passer par le site : revérifiée à l'acceptation", async () => {
    const { b, offer } = await setup();
    const id = await offer();
    await db.friendship.deleteMany();
    expect(await svc.acceptTrade(b, id)).toMatchObject({ ok: false, error: expect.stringContaining("amis") });
  });

  it("éteint et table absente (migration pas encore passée) : retirer un ami marche ; rallumé, redevenus amis, l'offre d'avant est annulée à l'acceptation", async () => {
    const { a, b, ca, cb, offer } = await setup();
    const friends = await import("@/lib/friends");
    const id = await offer();
    vi.stubEnv("CARD_TRADES_ENABLED", "");
    await db.$executeRawUnsafe('ALTER TABLE "CardTrade" RENAME TO "CardTrade_absente"');
    try {
      expect(await friends.removeFriend(a.userId, b.userId)).toBe(true);
    } finally {
      await db.$executeRawUnsafe('ALTER TABLE "CardTrade_absente" RENAME TO "CardTrade"');
    }
    await db.friendship.create({ data: { requesterId: a.userId, addresseeId: b.userId, pairKey: friendPairKey(a.userId, b.userId), status: "PENDING" } });
    const [request] = await db.friendship.findMany();
    expect(await friends.respondFriendRequest(b.userId, request.id, true)).toBe("accepted");
    vi.stubEnv("CARD_TRADES_ENABLED", "true");
    expect(await svc.acceptTrade(b, id)).toEqual({ ok: false, error: "Cette offre n'est plus disponible." });
    expect(await statusOf(id)).toBe("CANCELLED");
    expect([await qty(a, ca.id), await qty(b, cb.id)]).toEqual([2, 2]);
    expect(await svc.acceptTrade(b, await offer())).toMatchObject({ ok: true });
  });

  it("profil masqué : absent de l'écran, ni proposition ni acceptation, refus identique à l'absence d'amitié ; soi-même masqué, on sait pourquoi", async () => {
    vi.stubEnv("PROFILE_VISIBILITY_ENABLED", "true");
    const { a, b, cb, propose, offer } = await setup();
    const generic = { ok: false, error: "Cet échange n'est pas possible avec ce joueur. Les échanges se font entre amis seulement." };
    const back = () => svc.proposeTrade(b, { friendId: a.userId, gameKey: "zz", rarity: "RARE", offeredCardId: cb.id });
    const id = await offer();
    await db.userProfileVisibility.create({ data: { userId: a.userId, visibility: "HIDDEN" } });
    expect(await svc.readTrades(b)).toMatchObject({ friends: [], received: [] });
    expect(await back()).toEqual(generic);
    expect(await svc.acceptTrade(b, id)).toEqual(generic);
    expect((await svc.readTrades(a)).sent).toHaveLength(1);
    await svc.closeTrade(a, id);
    expect(await propose()).toEqual({ ok: false, error: expect.stringContaining("Ton profil est masqué") });
    await db.userProfileVisibility.deleteMany();
    expect(await propose()).toMatchObject({ ok: true });
  });

  it("carte retirée du catalogue après l'offre : l'acceptation est refusée, rien ne bouge", async () => {
    for (const side of ["ca", "cb"] as const) {
      const { a, b, offer, ...cards } = await setup();
      const id = await offer();
      await db.card.update({ where: { id: cards[side].id }, data: { active: false } });
      expect(await svc.acceptTrade(b, id)).toEqual({ ok: false, error: "Une des cartes n'est plus au catalogue." });
      expect([await qty(a, cards.ca.id), await qty(b, cards.cb.id), await statusOf(id)]).toEqual([2, 2, "PENDING"]);
    }
  });

  it("créneaux du jour pris dans l'ordre des identifiants : deux échanges croisés dans deux serveurs ne s'attendent jamais l'un l'autre", async () => {
    const { a, b, ca, cb } = await setup();
    const [low, high] = a.userId < b.userId ? [a, b] : [b, a];
    const sent = await svc.proposeTrade(high, { friendId: low.userId, gameKey: "zz", rarity: "RARE", offeredCardId: high === a ? ca.id : cb.id });
    if (!sent.ok) throw new Error(sent.error);
    const slot = (member: Member) => `tcg-trade:${member.userId}`;
    for (const member of [low, high]) await db.rateLimitWindow.create({ data: { key: slot(member), windowStart: tradeWindowStart(Date.now()), count: 0 } });
    let accepted: ReturnType<typeof svc.acceptTrade> | undefined;
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "RateLimitWindow" WHERE "key" = ${slot(low)} FOR UPDATE`;
      accepted = svc.acceptTrade(low, sent.tradeId);
      await new Promise((resolve) => setTimeout(resolve, 800));
      await tx.$queryRaw`SELECT 1 FROM "RateLimitWindow" WHERE "key" = ${slot(high)} FOR UPDATE NOWAIT`;
    }, { timeout: 10_000 });
    expect(await accepted).toMatchObject({ ok: true });
  });

  it("rupture ou blocage pendant une proposition ou une acceptation : jamais d'offre vivante après coup", async () => {
    const { removeFriend } = await import("@/lib/friends");
    for (let round = 0; round < 4; round += 1) {
      const { a, b, propose } = await setup();
      await Promise.all([propose(), round % 2 ? removeFriend(b.userId, a.userId) : svc.blockPlayer(b, a.userId)]);
      expect(await db.cardTrade.count({ where: { initiatorId: a.userId, status: "PENDING" } })).toBe(0);
    }
  });

  it.each(["l'initiateur", "le destinataire"])("bloqué par %s : offre annulée, plus rien dans aucun sens, rien n'est révélé ; débloqué, ça repart", async (who) => {
    const { a, b, cb, propose, offer } = await setup();
    const id = await offer();
    const [blocker, blocked] = who === "l'initiateur" ? [a, b] : [b, a];
    expect(await svc.blockPlayer(blocker, blocked.userId)).toEqual({ ok: true });
    expect(await svc.blockPlayer(blocker, blocked.userId)).toEqual({ ok: true });
    expect(await statusOf(id)).toBe("CANCELLED");
    const back = () => svc.proposeTrade(b, { friendId: a.userId, gameKey: "zz", rarity: "RARE", offeredCardId: cb.id });
    for (const result of [await propose(), await back()]) expect(result).toEqual({ ok: false, error: "Cet échange n'est pas possible avec ce joueur. Les échanges se font entre amis seulement." });
    expect(await svc.readTrades(blocked)).toMatchObject({ friends: [], blocked: [] });
    expect(await svc.readTrades(blocker)).toMatchObject({ friends: [], blocked: [{ userId: blocked.userId }] });
    await svc.unblockPlayer(blocked, blocker.userId);
    expect((await propose()).ok).toBe(false);
    await svc.unblockPlayer(blocker, blocked.userId);
    expect((await propose()).ok).toBe(true);
  });

  it("propositions falsifiées : refusées sans rien écrire", async () => {
    const { a, b, cb, propose } = await setup();
    const [last, epic, exclusive, retired, unknown] = [await makeCard(), await makeCard("EPIC"), await makeCard("RARE", { metadata: { exclusive: true } }), await makeCard("RARE", { active: false }), await makeCard()];
    await give(a, last.id, 1);
    for (const card of [epic, exclusive, retired]) await give(a, card.id);
    const stranger = await makeUser();
    await give(stranger, cb.id);
    for (const over of [
      { friendId: a.userId }, { friendId: stranger.userId }, { friendId: "inconnu" }, { offeredCardId: last.id }, { offeredCardId: epic.id }, { offeredCardId: exclusive.id },
      { offeredCardId: retired.id }, { gameKey: "autre-jeu" }, { offeredCardId: epic.id, rarity: "EPIC" as const },
    ]) expect(await propose(over), JSON.stringify(over)).toMatchObject({ ok: false });
    // Carte inconnue et carte non possédée : même phrase.
    const refusals = await Promise.all([propose({ offeredCardId: "nexiste-pas" }), propose({ offeredCardId: unknown.id }), propose({ offeredCardId: cb.id })]);
    expect(new Set(refusals.map((result) => (result.ok ? "ok" : result.error)))).toEqual(new Set(["Tu ne possèdes pas cette carte."]));
    expect(await db.cardTrade.count()).toBe(0);
    expect(await db.rateLimitWindow.count()).toBe(0);
    expect((await svc.readTrades(b)).received).toEqual([]);
  });

  it("jamais une carte exclusive ni retirée du catalogue ne m'est promise", async () => {
    const { a, b, cb } = await setup();
    await give(b, (await makeCard("RARE", { metadata: { exclusive: true } })).id);
    await give(b, (await makeCard("RARE", { active: false })).id);
    expect((await svc.readTrades(a)).friends[0].wishes).toEqual([expect.objectContaining({ count: 1 })]);
    expect(cb.active).toBe(true);
  });

  it("autre serveur, autre joueur ou mauvais côté : offre introuvable", async () => {
    const { a, b, offer } = await setup();
    const id = await offer();
    const other = (await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } })).id;
    await db.membership.create({ data: { communityId: other, userId: b.userId, status: "ACTIVE" } });
    const elsewhere = { ...b, communityId: other };
    const third = await makeUser();
    expect(await svc.acceptTrade(a, id)).toMatchObject({ ok: false });
    for (const member of [elsewhere, third]) {
      expect(await svc.acceptTrade(member, id)).toMatchObject({ ok: false });
      expect(await svc.closeTrade(member, id)).toMatchObject({ ok: false });
      expect(await svc.reportTrade(member, { tradeId: id, reason: "OTHER", note: "" })).toMatchObject({ ok: false });
      expect((await svc.readTrades(member)).received).toEqual([]);
    }
    expect(await svc.blockPlayer(elsewhere, third.userId)).toMatchObject({ ok: false });
    expect(await statusOf(id)).toBe("PENDING");
  });

  it("une offre expirée ne s'accepte plus et libère le doublon", async () => {
    const { a, b, ca, propose } = await setup();
    const sent = await propose({}, new Date(Date.now() - (TRADE_OFFER_DAYS * 24 + 1) * 3600_000));
    if (!sent.ok) throw new Error(sent.error);
    expect(await svc.acceptTrade(b, sent.tradeId)).toMatchObject({ ok: false, error: "Cette offre n'est plus disponible." });
    expect(await svc.readTrades(a)).toMatchObject({ sent: [], history: [{ status: "EXPIRED" }] });
    expect(await dup.recycleDuplicates(a.userId, communityId, ca.id)).toMatchObject({ ok: true });
  });

  it("plafond du jour atteint par l'un ou l'autre : refus, l'offre reste en attente", async () => {
    const { a, b, offer } = await setup();
    const id = await offer();
    for (const [member, text] of [[a, "Ton ami a atteint"], [b, "Limite atteinte"]] as const) {
      await db.rateLimitWindow.create({ data: { key: `tcg-trade:${member.userId}`, windowStart: tradeWindowStart(Date.now()), count: TRADE_DAILY_CAP } });
      expect(await svc.acceptTrade(b, id)).toMatchObject({ ok: false, error: expect.stringContaining(text) });
      await db.rateLimitWindow.deleteMany({ where: { key: { startsWith: "tcg-trade:" } } });
    }
    expect(await statusOf(id)).toBe("PENDING");
  });

  it(`au plus ${TRADE_PENDING_MAX} offres en attente`, async () => {
    const { a, ca } = await setup();
    await db.cardInventory.updateMany({ where: { userId: a.userId }, data: { quantity: 20 } });
    const results = [];
    for (let i = 0; i <= TRADE_PENDING_MAX; i += 1) {
      const friend = await makeUser();
      await befriend(a, friend);
      await give(friend, (await makeCard()).id);
      results.push(await svc.proposeTrade(a, { friendId: friend.userId, gameKey: "zz", rarity: "RARE", offeredCardId: ca.id }));
    }
    expect(results.map((result) => result.ok)).toEqual([...Array(TRADE_PENDING_MAX).fill(true), false]);
  });

  it("Mythique contre Mythique : permis (aucun barème de fragments, mais échangeable)", async () => {
    const { b, offer } = await setup("MYTHIC");
    expect(await svc.acceptTrade(b, await offer())).toMatchObject({ ok: true });
  });

  it("signalement : une fois par personne, visible des admins, invisible pour l'autre joueur, puis classé une seule fois", async () => {
    const { a, b, offer } = await setup();
    const tradeId = await offer();
    const results = await Promise.all([1, 2].map(() => svc.reportTrade(b, { tradeId, reason: "PRESSURE", note: "Il insiste" })));
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    const admin = await makeUser();
    const [report, ...rest] = await svc.listOpenTradeReports(admin.userId);
    expect(rest).toEqual([]);
    expect(report).toMatchObject({ reason: "PRESSURE", note: "Il insiste", reporterId: b.userId });
    expect((await svc.readTrades(b)).received[0].reported).toBe(true);
    const other = await svc.readTrades(a);
    expect(other.sent[0].reported).toBe(false);
    expect(JSON.stringify(other)).not.toContain("Il insiste");
    expect((await Promise.all([1, 2].map(() => svc.closeTradeReport(report.id, admin.userId)))).sort()).toEqual([false, true]);
    expect(await svc.listOpenTradeReports(admin.userId)).toEqual([]);
  });

  it("un admin visé ne voit ni ne classe le signalement ; seul admin, la personne qui signale le sait", async () => {
    vi.stubEnv("ADMIN_DISCORD_IDS", "");
    const { a, b, offer } = await setup();
    const tradeId = await offer();
    await db.user.update({ where: { id: a.userId }, data: { role: "ADMIN" } });
    expect((await svc.readTrades(b)).received[0].soleAdmin).toBe(true);
    expect((await svc.readTrades(a)).sent[0].soleAdmin).toBe(false);
    await svc.reportTrade(b, { tradeId, reason: "PRESSURE", note: "" });
    const { id } = await db.cardTradeReport.findFirstOrThrow();
    expect(await svc.listOpenTradeReports(a.userId)).toEqual([]);
    expect(await svc.closeTradeReport(id, a.userId)).toBe(false);
    const other = await makeUser();
    await db.user.update({ where: { id: other.userId }, data: { role: "ADMIN" } });
    expect((await svc.readTrades(b)).received[0].soleAdmin).toBe(false);
    expect(await svc.listOpenTradeReports(other.userId)).toHaveLength(1);
    // Son propre signalement, lui, reste lisible.
    await svc.reportTrade(a, { tradeId, reason: "OTHER", note: "" });
    expect(await svc.listOpenTradeReports(a.userId)).toMatchObject([{ reporterId: a.userId }]);
    expect(await svc.closeTradeReport(id, other.userId)).toBe(true);
  });

  it("suppression de compte : le pseudo cité dans la note du signalement d'un autre devient « Ancien membre », même dans une note pleine", async () => {
    const { b, offer } = await setup(); // ni l'offre ni le signalement ne sont ceux d'Alice : ils lui survivent.
    const alice = await db.user.create({ data: { discordId: "trade-alice", discordName: "Alix" } });
    const tradeId = await offer();
    expect(await svc.reportTrade(b, { tradeId, reason: "PRESSURE", note: "Alix insiste ".padEnd(300, "!") })).toMatchObject({ ok: true });
    const { deleteAccount } = await import("@/lib/account-deletion");
    expect(await deleteAccount(alice.id)).toMatchObject({ status: "deleted" });
    const { note } = await db.cardTradeReport.findFirstOrThrow({ where: { tradeId } });
    expect(note).toMatch(/^Ancien membre insiste /);
    expect(note).toHaveLength(300);
  });

  it("éteint : rien n'est écrit, et un doublon promis redevient utilisable", async () => {
    const { a, b, ca, offer } = await setup();
    const id = await offer();
    for (const name of ["CARD_TRADES_ENABLED", "POTES_FRIENDS_ENABLED", "TCG_ENABLED"]) {
      vi.stubEnv(name, "");
      for (const result of [
        await svc.acceptTrade(b, id), await svc.closeTrade(a, id), await svc.blockPlayer(a, b.userId), await svc.unblockPlayer(a, b.userId),
        await svc.reportTrade(a, { tradeId: id, reason: "OTHER", note: "" }), await svc.proposeTrade(b, { friendId: a.userId, gameKey: "zz", rarity: "RARE", offeredCardId: ca.id }),
      ]) expect(result).toEqual({ ok: false, error: "Les échanges ne sont pas encore ouverts." });
      vi.stubEnv(name, "true");
    }
    expect(await statusOf(id)).toBe("PENDING");
    expect(await db.userBlock.count() + await db.cardTradeReport.count()).toBe(0);
    vi.stubEnv("CARD_TRADES_ENABLED", "");
    const tooMany = await dup.recycleDuplicates(a.userId, communityId, ca.id, 2);
    expect(tooMany).toMatchObject({ ok: false, error: expect.stringContaining("1 doublon") });
    expect(JSON.stringify(tooMany)).not.toContain("échange");
    expect(await dup.recycleDuplicates(a.userId, communityId, ca.id)).toMatchObject({ ok: true });
  });

  it.each(["a", "b"] as const)("acceptation pendant la suppression du compte (%s) : la suppression aboutit, sans interblocage", async (who) => {
    const { deleteAccount } = await import("@/lib/account-deletion");
    const world = await setup();
    const id = await world.offer();
    const pause = () => new Promise((done) => setTimeout(done, 500));
    let release!: () => void, held!: () => void;
    const gate = new Promise<void>((done) => { release = done; });
    const ready = new Promise<void>((done) => { held = done; });
    // La ligne de l'offre retenue arrête la suppression APRÈS l'amitié et AVANT les appartenances : c'est là que l'acceptation arrivait.
    const holder = db.$transaction(async (tx) => { await tx.$queryRaw`SELECT id FROM "CardTrade" WHERE id = ${id} FOR UPDATE`; held(); await gate; }, { timeout: 15_000 });
    await ready;
    const erased = deleteAccount(world[who].userId, { blobOps: { listPublicUrls: async () => [], deletePublic: async () => {}, deletePrivate: async () => {} } });
    await pause();
    const accepted = svc.acceptTrade(world.b, id);
    await pause();
    release();
    await holder;
    const [erasure, acceptance] = await Promise.all([erased, accepted]);
    expect(erasure).toMatchObject({ status: "deleted" });
    expect(acceptance.ok).toBe(false);
    expect(await db.cardTrade.count()).toBe(0);
    expect(await db.cardInventory.count({ where: { userId: world[who].userId } })).toBe(0);
  }, 30_000);
});

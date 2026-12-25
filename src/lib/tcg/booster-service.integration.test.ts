import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CREATE_SESSION_XP_WINDOW_MS, SESSION_VALIDATED_BONUS_DAILY_CAP, SESSION_VALIDATED_BONUS_MIN_PARTICIPANTS } from "@/lib/xp";
import { BOOSTER_DAILY_PURCHASE_CAP, BOOSTER_RARITY_WEIGHTS, BOOSTER_SIZE, BOOSTER_WEIGHT_TOTAL, BOOSTER_XP_PRICE, DAILY_PLAY_MAX_LATE_DAYS, RARITIES, boosterDayKey, drawBooster, sessionPlayedInstant, type Rng } from "@/lib/tcg/booster-rules";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
// Jamais de vraie annonce Discord depuis un test.
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn(async () => undefined) }));

if (!TEST_DATABASE_URL) console.warn("[tcg-booster] Postgres local absent : intégrations SKIPPÉES.");

const DAY_MS = 24 * 3600 * 1000;

describe.skipIf(!TEST_DATABASE_URL)("TCG : boosters (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let svc: typeof import("./booster-service");
  let bonusLib: typeof import("@/lib/session-validated-bonus");
  let serial = 0;
  let communityId: string;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    svc = await import("./booster-service");
    bonusLib = await import("@/lib/session-validated-bonus");
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "Card", "Membership", "Community", "User" CASCADE');
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "false");
    vi.stubEnv("TCG_ENABLED", "true");
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
  }, 30_000);
  afterEach(() => vi.unstubAllEnvs());

  const makeUser = async (cId: string | null = communityId, extra: { steamPlayXpEnabled?: boolean } = {}) => {
    const u = await db.user.create({ data: { discordId: `tcg-${++serial}`, discordName: `Joueur ${serial}`, ...extra } });
    if (cId) await db.membership.create({ data: { communityId: cId, userId: u.id, status: "ACTIVE" } });
    return u;
  };
  const makeCard = (rarity: "COMMON" | "RARE" | "EPIC" | "LEGENDARY" | "MYTHIC" | "SUMMIT", active = true, metadata: object = {}) =>
    db.card.create({ data: { code: `card-${++serial}`, name: `Carte ${serial}`, rarity, active, metadata } });
  const giveXp = (userId: string, balance: number, cId = communityId) =>
    db.communityMemberStats.upsert({
      where: { communityId_userId: { communityId: cId, userId } },
      create: { communityId: cId, userId, xpTotal: balance, xpBalance: balance, xpLifetime: balance },
      update: { xpTotal: balance, xpBalance: balance, xpLifetime: balance },
    });
  const boosters = async (userId: string, cId = communityId) =>
    (await db.boosterBalance.findUnique({ where: { communityId_userId: { communityId: cId, userId } } }))?.count ?? 0;
  const ledger = (userId: string, source: "DAILY_PLAY" | "SESSION_VALIDATED" | "XP_PURCHASE") => db.boosterLedger.count({ where: { userId, source } });
  const lowRng: Rng = () => 0; // toujours la 1re rareté (COMMUNE) et la 1re carte

  describe("interrupteur éteint", () => {
    it("rien n'est octroyé, acheté ni ouvert, et rien n'est écrit", async () => {
      vi.stubEnv("TCG_ENABLED", "");
      const u = await makeUser();
      await giveXp(u.id, 1000);
      await makeCard("COMMON");
      expect(await svc.grantDailyPlayBooster(u.id, communityId, "SESSION_PLAYED")).toBe(false);
      expect(await svc.grantSessionValidatedBoosters({ id: "s", communityId }, [u.id, (await makeUser()).id], 2)).toBe(0);
      expect(await svc.purchaseBooster(u.id, communityId)).toMatchObject({ ok: false });
      expect(await svc.openBooster(u.id, communityId, lowRng)).toMatchObject({ ok: false });
      expect((await svc.getBoosterState(u.id, communityId)).enabled).toBe(false);
      expect(await db.boosterLedger.count()).toBe(0);
      expect(await db.boosterBalance.count()).toBe(0);
      expect((await db.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId: u.id } } })).xpBalance).toBe(1000);
    });
  });

  describe("booster gratuit par jour joué", () => {
    it("une présence confirmée donne 1 booster ; le même jour, rien de plus", async () => {
      const u = await makeUser();
      const now = new Date();
      expect(await svc.grantDailyPlayBooster(u.id, communityId, "SESSION_PLAYED", now)).toBe(true);
      expect(await svc.grantDailyPlayBooster(u.id, communityId, "SESSION_PLAYED", now)).toBe(false);
      expect(await boosters(u.id)).toBe(1);
      expect(await ledger(u.id, "DAILY_PLAY")).toBe(1);
    });

    it("un autre jour civil donne un autre booster, un double déclenchement simultané un seul", async () => {
      const u = await makeUser();
      const now = new Date();
      await svc.grantDailyPlayBooster(u.id, communityId, "SESSION_PLAYED", now);
      expect(await svc.grantDailyPlayBooster(u.id, communityId, "SESSION_PLAYED", new Date(now.getTime() + 2 * DAY_MS))).toBe(true);
      const later = new Date(now.getTime() + 5 * DAY_MS);
      const results = await Promise.all([1, 2, 3, 4].map(() => svc.grantDailyPlayBooster(u.id, communityId, "SESSION_PLAYED", later)));
      expect(results.filter(Boolean)).toHaveLength(1);
      expect(await boosters(u.id)).toBe(3);
    });

    it("saisie tardive : le jour compté est celui de la soirée, et un seul booster par jour joué", async () => {
      const u = await makeUser(communityId, { steamPlayXpEnabled: true });
      const now = new Date();
      const heldAt = new Date(now.getTime() - 3 * DAY_MS);
      const played = sessionPlayedInstant(heldAt, now)!;
      expect(await svc.grantSessionPlayedBooster(u.id, communityId, heldAt, now)).toBe(true);
      const row = await db.boosterLedger.findFirstOrThrow({ where: { userId: u.id, source: "DAILY_PLAY" } });
      expect(row.sourceId).toBe(boosterDayKey(heldAt));
      expect(row.sourceId).not.toBe(boosterDayKey(now));
      // Une autre soirée du même jour, ou le signal Steam de ce jour : aucun second booster.
      expect(await svc.grantSessionPlayedBooster(u.id, communityId, played, now)).toBe(false);
      await db.steamPlayDay.create({ data: { communityId, userId: u.id, dayKey: boosterDayKey(heldAt), minutes: 30 } });
      expect(await svc.grantDailyPlayBooster(u.id, communityId, "STEAM", heldAt)).toBe(false);
      expect(await boosters(u.id)).toBe(1);
      // Le jour de la saisie reste libre : rien n'a été consommé pour aujourd'hui.
      expect(await svc.grantSessionPlayedBooster(u.id, communityId, now, now)).toBe(true);
      expect(await boosters(u.id)).toBe(2);
    });

    it("soirée dans le futur : on ne dépasse pas aujourd'hui ; soirée trop ancienne : aucun booster", async () => {
      const u = await makeUser();
      const now = new Date();
      expect(await svc.grantSessionPlayedBooster(u.id, communityId, new Date(now.getTime() + 4 * DAY_MS), now)).toBe(true);
      expect((await db.boosterLedger.findFirstOrThrow({ where: { userId: u.id, source: "DAILY_PLAY" } })).sourceId).toBe(boosterDayKey(now));
      const v = await makeUser();
      expect(await svc.grantSessionPlayedBooster(v.id, communityId, new Date(now.getTime() - (DAILY_PLAY_MAX_LATE_DAYS + 1) * DAY_MS), now)).toBe(false);
      expect(await db.boosterLedger.count({ where: { userId: v.id } })).toBe(0);
    });

    it("un non-membre ne reçoit rien", async () => {
      const outsider = await makeUser(null);
      expect(await svc.grantDailyPlayBooster(outsider.id, communityId, "SESSION_PLAYED")).toBe(false);
      expect(await db.boosterLedger.count()).toBe(0);
    });

    it("signal Steam : exige du temps compté ce jour ET le réglage Steam allumé", async () => {
      const now = new Date();
      const dayKey = boosterDayKey(now);
      const noTime = await makeUser(communityId, { steamPlayXpEnabled: true });
      expect(await svc.grantDailyPlayBooster(noTime.id, communityId, "STEAM", now)).toBe(false);

      const played = await makeUser(communityId, { steamPlayXpEnabled: true });
      await db.steamPlayDay.create({ data: { communityId, userId: played.id, dayKey, minutes: 25 } });
      expect(await svc.grantDailyPlayBooster(played.id, communityId, "STEAM", now)).toBe(true);
      expect(await svc.grantDailyPlayBooster(played.id, communityId, "STEAM", now)).toBe(false);

      const optedOut = await makeUser(communityId, { steamPlayXpEnabled: false });
      await db.steamPlayDay.create({ data: { communityId, userId: optedOut.id, dayKey, minutes: 90 } });
      expect(await svc.grantDailyPlayBooster(optedOut.id, communityId, "STEAM", now)).toBe(false);

      const zero = await makeUser(communityId, { steamPlayXpEnabled: true });
      await db.steamPlayDay.create({ data: { communityId, userId: zero.id, dayKey, minutes: 0 } });
      expect(await svc.grantDailyPlayBooster(zero.id, communityId, "STEAM", now)).toBe(false);
    });

    it("Steam et soirée le même jour ne donnent qu'un booster", async () => {
      const u = await makeUser(communityId, { steamPlayXpEnabled: true });
      const now = new Date();
      await db.steamPlayDay.create({ data: { communityId, userId: u.id, dayKey: boosterDayKey(now), minutes: 40 } });
      expect(await svc.grantDailyPlayBooster(u.id, communityId, "STEAM", now)).toBe(true);
      expect(await svc.grantDailyPlayBooster(u.id, communityId, "SESSION_PLAYED", now)).toBe(false);
      expect(await boosters(u.id)).toBe(1);
    });
  });

  describe("+1 booster par soirée validée", () => {
    const sessionOf = async (createdById: string) => {
      const s = await db.session.create({ data: { date: new Date(Date.now() + 3 * DAY_MS), createdById, communityId, visibility: "PRIVATE", status: "SCHEDULED", announceViaBot: false } });
      return { id: s.id, communityId, createdById };
    };

    it("branchée au bonus d'XP : chaque joueur confirmé reçoit 1 booster, une seule fois par soirée", async () => {
      const [a, b, c] = [await makeUser(), await makeUser(), await makeUser()];
      const session = await sessionOf(a.id);
      await bonusLib.awardSessionValidatedBonus(session, [a.id, b.id, c.id]);
      await bonusLib.awardSessionValidatedBonus(session, [a.id, b.id, c.id]);
      for (const u of [a, b, c]) {
        expect(await boosters(u.id)).toBe(1);
        expect(await ledger(u.id, "SESSION_VALIDATED")).toBe(1);
      }
      const second = await sessionOf(a.id);
      await bonusLib.awardSessionValidatedBonus(second, [a.id, b.id]);
      expect(await boosters(a.id)).toBe(2);
      expect(await boosters(c.id)).toBe(1);
    });

    it(`plafond : au plus ${SESSION_VALIDATED_BONUS_DAILY_CAP} boosters « soirée validée » par joueur et par 24 h, sans erreur au-delà`, async () => {
      const [a, b] = [await makeUser(), await makeUser()];
      const sessions = [];
      for (let i = 0; i < SESSION_VALIDATED_BONUS_DAILY_CAP + 2; i += 1) sessions.push(await sessionOf(a.id));
      for (const session of sessions) {
        const granted = await svc.grantSessionValidatedBoosters(session, [a.id, b.id], SESSION_VALIDATED_BONUS_MIN_PARTICIPANTS);
        expect(granted).toBe(sessions.indexOf(session) < SESSION_VALIDATED_BONUS_DAILY_CAP ? 2 : 0);
      }
      expect(await boosters(a.id)).toBe(SESSION_VALIDATED_BONUS_DAILY_CAP);
      expect(await ledger(b.id, "SESSION_VALIDATED")).toBe(SESSION_VALIDATED_BONUS_DAILY_CAP);
      // Rejeu d'une soirée déjà payée : idempotent, rien de plus.
      expect(await svc.grantSessionValidatedBoosters(sessions[0], [a.id, b.id], SESSION_VALIDATED_BONUS_MIN_PARTICIPANTS)).toBe(0);
      expect(await boosters(a.id)).toBe(SESSION_VALIDATED_BONUS_DAILY_CAP);
      // Les gains de plus de 24 h ne comptent plus : la fenêtre glisse comme celle de l'XP.
      const old = new Date(Date.now() - CREATE_SESSION_XP_WINDOW_MS - 60_000);
      await db.boosterLedger.updateMany({ where: { source: "SESSION_VALIDATED" }, data: { createdAt: old } });
      expect(await svc.grantSessionValidatedBoosters(sessions[SESSION_VALIDATED_BONUS_DAILY_CAP], [a.id, b.id], SESSION_VALIDATED_BONUS_MIN_PARTICIPANTS)).toBe(2);
    });

    it("plafond branché au bonus d'XP : la 4e soirée validée valide quand même, sans booster ni erreur", async () => {
      const [a, b] = [await makeUser(), await makeUser()];
      for (let i = 0; i < SESSION_VALIDATED_BONUS_DAILY_CAP + 1; i += 1) {
        await expect(bonusLib.awardSessionValidatedBonus(await sessionOf(a.id), [a.id, b.id])).resolves.toBeGreaterThanOrEqual(0);
      }
      expect(await boosters(a.id)).toBe(SESSION_VALIDATED_BONUS_DAILY_CAP);
    });

    it(`moins de ${SESSION_VALIDATED_BONUS_MIN_PARTICIPANTS} joueurs confirmés : rien`, async () => {
      const a = await makeUser();
      await bonusLib.awardSessionValidatedBonus(await sessionOf(a.id), [a.id]);
      expect(await boosters(a.id)).toBe(0);
    });

    it("pas de rattrapage : un membre qui n'était pas dans la liste ne reçoit rien si on rejoue sans lui", async () => {
      const [a, b] = [await makeUser(), await makeUser()];
      const late = await makeUser();
      const session = await sessionOf(a.id);
      await bonusLib.awardSessionValidatedBonus(session, [a.id, b.id]);
      expect(await boosters(late.id)).toBe(0);
    });

    it("une panne du TCG ne fait pas échouer le bonus d'XP", async () => {
      const [a, b] = [await makeUser(), await makeUser()];
      const session = await sessionOf(a.id);
      // Panne réelle côté base : toute écriture dans BoosterBalance échoue le temps du test.
      await db.$executeRawUnsafe('ALTER TABLE "BoosterBalance" ADD CONSTRAINT tcg_test_panne CHECK ("count" < 0) NOT VALID');
      let awarded: number;
      try {
        awarded = await bonusLib.awardSessionValidatedBonus(session, [a.id, b.id]);
      } finally {
        await db.$executeRawUnsafe('ALTER TABLE "BoosterBalance" DROP CONSTRAINT tcg_test_panne');
      }
      expect(await db.boosterLedger.count()).toBe(0); // la transaction du TCG est annulée en entier
      expect(awarded).toBe(2);
      expect(await boosters(a.id)).toBe(0);
    });
  });

  describe("achat avec le solde d'XP", () => {
    beforeEach(async () => { await makeCard("COMMON"); }); // sans carte tirable, aucun achat (no-cards.integration.test.ts)

    it("débite le solde (jamais xpLifetime), journalise et crédite un booster", async () => {
      const u = await makeUser();
      await giveXp(u.id, BOOSTER_XP_PRICE + 40);
      const result = await svc.purchaseBooster(u.id, communityId);
      expect(result).toEqual({ ok: true, boosters: 1, xpBalance: 40 });
      const stats = await db.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId: u.id } } });
      expect(stats).toMatchObject({ xpBalance: 40, xpLifetime: BOOSTER_XP_PRICE + 40, xpTotal: BOOSTER_XP_PRICE + 40 });
      expect(await ledger(u.id, "XP_PURCHASE")).toBe(1);
      const event = await db.xpEvent.findFirstOrThrow({ where: { userId: u.id, reason: "SHOP_BALANCE_PURCHASE" } });
      expect(event.amount).toBe(-BOOSTER_XP_PRICE);
    });

    it("solde insuffisant : refus en français, rien n'est écrit", async () => {
      const u = await makeUser();
      await giveXp(u.id, BOOSTER_XP_PRICE - 1);
      const result = await svc.purchaseBooster(u.id, communityId);
      expect(result).toMatchObject({ ok: false });
      expect((result as { error: string }).error).toMatch(/insuffisant/);
      expect(await db.boosterLedger.count()).toBe(0);
      expect(await db.xpEvent.count({ where: { reason: "SHOP_BALANCE_PURCHASE" } })).toBe(0);
      expect((await db.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId: u.id } } })).xpBalance).toBe(BOOSTER_XP_PRICE - 1);
      expect(await boosters(u.id)).toBe(0);
    });

    it("membre sans aucune ligne de stats : solde 0, refus propre", async () => {
      const u = await makeUser();
      expect(await svc.purchaseBooster(u.id, communityId)).toMatchObject({ ok: false });
    });

    it("plafond par jour : le (n+1)e achat est refusé même avec assez d'XP, et le lendemain repart", async () => {
      const u = await makeUser();
      await giveXp(u.id, BOOSTER_XP_PRICE * (BOOSTER_DAILY_PURCHASE_CAP + 3));
      const now = new Date();
      for (let i = 0; i < BOOSTER_DAILY_PURCHASE_CAP; i += 1) expect(await svc.purchaseBooster(u.id, communityId, now)).toMatchObject({ ok: true });
      const refused = await svc.purchaseBooster(u.id, communityId, now);
      expect(refused).toMatchObject({ ok: false });
      expect((refused as { error: string }).error).toMatch(/Limite/);
      expect(await boosters(u.id)).toBe(BOOSTER_DAILY_PURCHASE_CAP);
      expect(await svc.purchaseBooster(u.id, communityId, new Date(now.getTime() + 2 * DAY_MS))).toMatchObject({ ok: true });
    });

    it("achats simultanés : jamais plus que le solde ne le permet, aucun solde négatif", async () => {
      const u = await makeUser();
      await giveXp(u.id, BOOSTER_XP_PRICE * 2 + 10);
      const results = await Promise.all([1, 2, 3, 4, 5].map(() => svc.purchaseBooster(u.id, communityId)));
      expect(results.filter((r) => r.ok)).toHaveLength(2);
      expect(await boosters(u.id)).toBe(2);
      expect((await db.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId: u.id } } })).xpBalance).toBe(10);
      expect(await db.xpEvent.count({ where: { userId: u.id, reason: "SHOP_BALANCE_PURCHASE" } })).toBe(2);
    });

    it("un non-membre ne peut pas acheter", async () => {
      const outsider = await makeUser(null);
      await giveXp(outsider.id, 1000);
      expect(await svc.purchaseBooster(outsider.id, communityId)).toMatchObject({ ok: false });
      expect(await db.boosterLedger.count()).toBe(0);
    });
  });

  describe("ouverture", () => {
    it("tire BOOSTER_SIZE cartes actives, débite 1 booster, crédite l'inventaire et écrit le journal", async () => {
      const u = await makeUser();
      const common = await makeCard("COMMON");
      await makeCard("RARE", false); // inactive : jamais tirée
      await db.boosterBalance.create({ data: { communityId, userId: u.id, count: 2 } });
      const result = await svc.openBooster(u.id, communityId, lowRng);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.cards).toHaveLength(BOOSTER_SIZE);
      expect(result.cards.every((c) => c.cardId === common.id)).toBe(true);
      expect(result.cards.filter((c) => c.isNew)).toHaveLength(1);
      expect(result.boostersLeft).toBe(1);
      expect(await boosters(u.id)).toBe(1);
      expect((await db.cardInventory.findUniqueOrThrow({ where: { communityId_userId_cardId: { communityId, userId: u.id, cardId: common.id } } })).quantity).toBe(BOOSTER_SIZE);
      const opening = await db.boosterOpening.findFirstOrThrow({ where: { userId: u.id } });
      expect(opening.cards).toHaveLength(BOOSTER_SIZE);
      const second = await svc.openBooster(u.id, communityId, lowRng);
      expect(second.ok && second.cards.every((c) => !c.isNew)).toBe(true);
      expect((await db.cardInventory.findUniqueOrThrow({ where: { communityId_userId_cardId: { communityId, userId: u.id, cardId: common.id } } })).quantity).toBe(BOOSTER_SIZE * 2);
    });

    it("aucune carte active : refus propre, le booster est conservé", async () => {
      const u = await makeUser();
      await makeCard("COMMON", false);
      await db.boosterBalance.create({ data: { communityId, userId: u.id, count: 1 } });
      const result = await svc.openBooster(u.id, communityId, lowRng);
      expect(result).toMatchObject({ ok: false });
      expect(await boosters(u.id)).toBe(1);
      expect(await db.boosterOpening.count()).toBe(0);
      expect(await db.cardInventory.count()).toBe(0);
    });

    it("catalogue partiel : un tirage Mythique ou Sommet sans carte replie sur la rareté du dessous", async () => {
      const u = await makeUser();
      const rare = await makeCard("RARE");
      await db.boosterBalance.create({ data: { communityId, userId: u.id, count: 1 } });
      // 0,9995 -> Sommet (vide) -> Mythique (vide) -> Légendaire (vide) -> Épique (vide) -> Rare.
      const result = await svc.openBooster(u.id, communityId, () => 0.9995);
      expect(result.ok && result.cards.every((c) => c.cardId === rare.id && c.rarity === "RARE")).toBe(true);
      expect(await boosters(u.id)).toBe(0);
    });

    it("catalogue sans Commune : le tirage Commune remonte à la plus proche rareté disponible", async () => {
      const u = await makeUser();
      const epic = await makeCard("EPIC");
      await db.boosterBalance.create({ data: { communityId, userId: u.id, count: 1 } });
      const result = await svc.openBooster(u.id, communityId, lowRng);
      expect(result.ok && result.cards.every((c) => c.cardId === epic.id)).toBe(true);
    });

    it("une carte Mythique ou Sommet sort quand son tirage tombe, est possédée et nouvelle ; une exclusive de ces raretés jamais", async () => {
      const u = await makeUser();
      const mythic = await makeCard("MYTHIC");
      const summit = await makeCard("SUMMIT");
      await makeCard("SUMMIT", true, { exclusive: true });
      await makeCard("COMMON");
      await db.boosterBalance.create({ data: { communityId, userId: u.id, count: 2 } });
      const a = await svc.openBooster(u.id, communityId, () => 0.9985); // 998,5 pour mille : Mythique
      const b = await svc.openBooster(u.id, communityId, () => 0.9995); // 999,5 pour mille : Sommet
      expect(a.ok && a.cards.every((c) => c.cardId === mythic.id && c.isNew === (c === a.cards[0]))).toBe(true);
      expect(b.ok && b.cards.every((c) => c.cardId === summit.id)).toBe(true);
      expect((await db.cardInventory.findFirstOrThrow({ where: { userId: u.id, cardId: mythic.id } })).quantity).toBe(BOOSTER_SIZE);
      expect((await db.cardInventory.findFirstOrThrow({ where: { userId: u.id, cardId: summit.id } })).quantity).toBe(BOOSTER_SIZE);
    });

    it("simulation sur 100 000 cartes avec le générateur sécurisé : 69,7 / 22 / 6 / 2 / 0,2 / 0,1 %, équiprobables au sein d'une rareté", async () => {
      // Catalogue complet lu en base (2 cartes par rareté), pool exactement tel que l'ouverture le construit.
      for (const rarity of RARITIES) { await makeCard(rarity); await makeCard(rarity); }
      const pool = (await db.card.findMany({ where: { active: true }, select: { id: true, code: true, name: true, rarity: true } }));
      expect(pool).toHaveLength(RARITIES.length * 2);
      const total = 100_000;
      const byRarity: Record<string, number> = Object.fromEntries(RARITIES.map((r) => [r, 0]));
      const byCard = new Map<string, number>();
      for (let opened = 0; opened < total / BOOSTER_SIZE; opened += 1) {
        for (const drawn of drawBooster(pool, svc.secureRng)) {
          byRarity[drawn.rarity] += 1;
          byCard.set(drawn.id, (byCard.get(drawn.id) ?? 0) + 1);
        }
      }
      for (const rarity of RARITIES) {
        const p = BOOSTER_RARITY_WEIGHTS[rarity] / BOOSTER_WEIGHT_TOTAL;
        // Tolérance = 5 écarts-types binomiaux (faux positif < 1e-6 par rareté ; ±50 cartes sur 100 pour Sommet) : un poids faux d'un cran ne passe pas.
        expect(Math.abs(byRarity[rarity] / total - p), rarity).toBeLessThan(5 * Math.sqrt((p * (1 - p)) / total));
      }
      // Deux cartes par rareté : chacune reçoit la moitié des tirages de sa rareté (5 écarts-types, p = 1/2).
      for (const card of pool) {
        const share = (byCard.get(card.id) ?? 0) / byRarity[card.rarity];
        expect(Math.abs(share - 0.5), card.rarity).toBeLessThan(5 * Math.sqrt(0.25 / Math.max(1, byRarity[card.rarity])));
      }
    }, 60_000);

    it("une carte exclusive n'est jamais tirée dans un booster", async () => {
      const u = await makeUser();
      const exclusive = await makeCard("COMMON", true, { exclusive: true });
      const normal = await makeCard("COMMON");
      await db.boosterBalance.create({ data: { communityId, userId: u.id, count: 6 } });
      for (const rng of [lowRng, () => 0.999999, () => 0.5]) {
        await svc.openBooster(u.id, communityId, rng);
        await svc.openBooster(u.id, communityId, rng);
      }
      expect(await db.cardInventory.count({ where: { userId: u.id, cardId: exclusive.id } })).toBe(0);
      expect((await db.cardInventory.findFirstOrThrow({ where: { userId: u.id, cardId: normal.id } })).quantity).toBe(6 * BOOSTER_SIZE);
    });

    it("catalogue uniquement exclusif : refus sans débit", async () => {
      const u = await makeUser();
      await makeCard("EPIC", true, { exclusive: true });
      await db.boosterBalance.create({ data: { communityId, userId: u.id, count: 1 } });
      expect(await svc.openBooster(u.id, communityId, lowRng)).toMatchObject({ ok: false });
      expect(await boosters(u.id)).toBe(1);
      expect(await db.boosterOpening.count()).toBe(0);
      expect(await db.cardInventory.count()).toBe(0);
    });

    it("sans booster : refus, aucune carte créditée", async () => {
      const u = await makeUser();
      await makeCard("COMMON");
      expect(await svc.openBooster(u.id, communityId, lowRng)).toMatchObject({ ok: false, error: "Tu n'as aucun booster à ouvrir." });
      expect(await db.cardInventory.count()).toBe(0);
    });

    it("double clic : un seul booster en stock ne s'ouvre qu'une fois", async () => {
      const u = await makeUser();
      await makeCard("COMMON");
      await db.boosterBalance.create({ data: { communityId, userId: u.id, count: 1 } });
      const results = await Promise.all([1, 2, 3].map(() => svc.openBooster(u.id, communityId, lowRng)));
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(await boosters(u.id)).toBe(0);
      expect(await db.boosterOpening.count()).toBe(1);
      expect((await db.cardInventory.aggregate({ _sum: { quantity: true } }))._sum.quantity).toBe(BOOSTER_SIZE);
    });

    it("échec en cours d'ouverture : tout est annulé (booster rendu, aucune carte)", async () => {
      const u = await makeUser();
      await makeCard("COMMON");
      await db.boosterBalance.create({ data: { communityId, userId: u.id, count: 1 } });
      const failing: Rng = () => { throw new Error("panne simulée"); }; // levée après le débit du booster, dans la transaction
      await expect(svc.openBooster(u.id, communityId, failing)).rejects.toThrow("panne simulée");
      expect(await boosters(u.id)).toBe(1);
      expect(await db.cardInventory.count()).toBe(0);
    });
  });

  describe("isolation par communauté", () => {
    it("stock, inventaire, registre et plafond d'achat sont propres à chaque communauté", async () => {
      const other = await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } });
      const u = await makeUser();
      await db.membership.create({ data: { communityId: other.id, userId: u.id, status: "ACTIVE" } });
      await makeCard("COMMON");
      await giveXp(u.id, BOOSTER_XP_PRICE * 2, communityId);
      await giveXp(u.id, BOOSTER_XP_PRICE * 2, other.id);

      expect(await svc.purchaseBooster(u.id, communityId)).toMatchObject({ ok: true, xpBalance: BOOSTER_XP_PRICE });
      expect(await boosters(u.id, communityId)).toBe(1);
      expect(await boosters(u.id, other.id)).toBe(0);
      expect(await svc.openBooster(u.id, other.id, lowRng)).toMatchObject({ ok: false }); // pas de stock dans l'autre communauté

      expect(await svc.openBooster(u.id, communityId, lowRng)).toMatchObject({ ok: true });
      expect(await db.cardInventory.count({ where: { communityId: other.id } })).toBe(0);
      expect(await db.cardInventory.count({ where: { communityId } })).toBe(1);

      // Le plafond d'achat du jour ne se partage pas : 3 achats dans l'autre communauté restent possibles jusqu'à épuisement du solde.
      expect(await svc.purchaseBooster(u.id, other.id)).toMatchObject({ ok: true });
      expect((await svc.getBoosterState(u.id, other.id)).purchasedToday).toBe(1);
      expect((await svc.getBoosterState(u.id, communityId)).purchasedToday).toBe(1);
    });

    it("un membre d'une seule communauté ne peut ni acheter ni recevoir dans l'autre", async () => {
      const other = await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } });
      const u = await makeUser();
      await giveXp(u.id, 1000, other.id);
      expect(await svc.purchaseBooster(u.id, other.id)).toMatchObject({ ok: false });
      expect(await svc.grantDailyPlayBooster(u.id, other.id, "SESSION_PLAYED")).toBe(false);
      expect(await db.boosterLedger.count()).toBe(0);
    });
  });
});

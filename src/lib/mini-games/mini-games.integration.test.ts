import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[mini-jeux] Postgres local absent : intégrations SKIPPÉES.");

type Member = import("@/lib/session-member").SessionMember;

describe.skipIf(!TEST_DATABASE_URL)("mini-jeux (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let quiz: typeof import("./quiz-service");
  let duel: typeof import("./duel-service");
  let communityId: string;
  let otherId: string;
  let alice: Member;
  let bob: Member;
  let eve: Member;
  const now = new Date("2030-03-10T12:00:00Z");

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    quiz = await import("./quiz-service");
    duel = await import("./duel-service");
  });
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(async () => {
    vi.stubEnv("MINI_GAMES_ENABLED", "true");
    vi.stubEnv("TCG_ENABLED", "true");
    vi.stubEnv("PROFILE_VISIBILITY_ENABLED", "true");
    vi.stubEnv("POTES_FRIENDS_ENABLED", "");
    await db.$executeRawUnsafe('TRUNCATE "Community", "User", "Card", "RateLimitWindow" CASCADE');
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    otherId = (await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } })).id;
    alice = await member("alice");
    bob = await member("bob");
    eve = await member("eve", otherId);
  }, 30_000);

  async function member(name: string, cid = communityId): Promise<Member> {
    const { id: userId } = await db.user.create({ data: { discordId: "jeu-" + name, discordName: name } });
    await db.membership.create({ data: { communityId: cid, userId, status: "ACTIVE" } });
    return { userId, communityId: cid };
  }
  async function give(who: Member, codes: string[], rarity: "COMMON" | "LEGENDARY" = "COMMON") {
    for (const code of codes) {
      const card = await db.card.upsert({ where: { code }, update: {}, create: { code, name: `Carte ${code}`, rarity } });
      await db.cardInventory.create({ data: { communityId: who.communityId, userId: who.userId, cardId: card.id, quantity: 1 } });
    }
  }
  const inventory = () => db.cardInventory.findMany({ orderBy: [{ userId: "asc" }, { cardId: "asc" }], select: { userId: true, cardId: true, quantity: true } });

  describe("quiz", () => {
    const day = "2030-03-10";

    it("ne donne jamais la bonne réponse avant d'avoir répondu, ni les questions suivantes", async () => {
      const screen = await quiz.readQuiz(alice, now);
      expect(screen.answered).toEqual([]);
      expect(screen.current).toEqual({ position: 0, text: expect.any(String), options: expect.any(Array) });
      expect(JSON.stringify(screen)).not.toMatch(/correct/i);
    });

    it("un double envoi ne compte qu'une fois, et la première réponse reste", async () => {
      await Promise.all([quiz.answerQuiz(alice, { day, position: 0, choice: 1 }, now), quiz.answerQuiz(alice, { day, position: 0, choice: 1 }, now)]);
      await quiz.answerQuiz(alice, { day, position: 0, choice: 2 }, now);
      expect(await db.gameQuizAnswer.findMany({ select: { choice: true } })).toEqual([{ choice: 1 }]);
      expect((await quiz.readQuiz(alice, now)).current?.position).toBe(1);
    });

    it("finir le quiz valide la mission du jour, une seule fois, même tirée à la dernière réponse", async () => {
      vi.stubEnv("MISSIONS_ENABLED", "true");
      vi.stubEnv("TCG_ENABLED", "");
      for (let position = 0; position < 4; position++) await quiz.answerQuiz(alice, { day, position, choice: 0 }, now);
      expect(await db.missionAssignment.count()).toBe(0);
      await Promise.all([quiz.answerQuiz(alice, { day, position: 4, choice: 0 }, now), quiz.answerQuiz(alice, { day, position: 4, choice: 0 }, now)]);
      expect(await db.missionAssignment.findMany({ where: { missionType: "QUIZ_FINISHED" }, select: { userId: true, scope: true, progress: true, status: true } }))
        .toEqual([{ userId: alice.userId, scope: "DAILY", progress: 1, status: "COMPLETED" }]);
    });

    it("refuse de sauter une question, un autre jour et l'interrupteur éteint", async () => {
      expect((await quiz.answerQuiz(alice, { day, position: 2, choice: 0 }, now)).ok).toBe(false);
      expect((await quiz.answerQuiz(alice, { day: "2030-03-09", position: 0, choice: 0 }, now)).ok).toBe(false);
      // 23:30 UTC le 10 mars = 11 mars à Paris : la réponse de la veille n'est plus acceptée.
      expect((await quiz.answerQuiz(alice, { day, position: 0, choice: 0 }, new Date("2030-03-10T23:30:00Z"))).ok).toBe(false);
      vi.stubEnv("MINI_GAMES_ENABLED", "");
      expect((await quiz.answerQuiz(alice, { day, position: 0, choice: 0 }, now)).ok).toBe(false);
      expect(await db.gameQuizAnswer.count()).toBe(0);
    });

    it("classe les joueurs du même serveur qui ont fini, sans les profils masqués, et ne verse rien", async () => {
      const carl = await member("carl");
      for (const who of [alice, bob, carl, eve]) {
        for (let position = 0; position < 5; position++) {
          expect((await quiz.answerQuiz(who, { day, position, choice: 0 }, now)).ok).toBe(true);
        }
      }
      await db.userProfileVisibility.create({ data: { userId: carl.userId, visibility: "HIDDEN" } });
      const screen = await quiz.readQuiz(alice, now);
      expect(screen.current).toBeNull();
      expect(screen.answered).toHaveLength(5);
      expect(screen.ranking.map((p) => p.id).sort()).toEqual([alice.userId, bob.userId].sort());
      const good = screen.answered.filter((a) => a.choice === a.correctChoice).length;
      expect(screen.ranking.find((p) => p.me)?.score).toBe(good);
      expect(await db.xpEvent.count()).toBe(0);
    }, 20_000);
  });

  describe("duel", () => {
    beforeEach(async () => {
      await give(alice, ["a1", "a2", "a3"], "LEGENDARY");
      await give(bob, ["b1", "b2", "b3"]);
    });
    const only = async () => (await db.gameDuel.findMany())[0];

    it("deux lancements simultanés (dans les deux sens) n'ouvrent qu'un duel", async () => {
      const results = await Promise.all([duel.createDuel(alice, bob.userId), duel.createDuel(alice, bob.userId), duel.createDuel(bob, alice.userId)]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(await db.gameDuel.count()).toBe(1);
    });

    it("la main adverse ne sort pas avant la fin ; ensuite seule la rareté d'une carte qu'on n'a pas sort", async () => {
      expect((await duel.createDuel(alice, bob.userId)).ok).toBe(true);
      const { id } = await only();
      expect((await duel.playDuel(alice, id, [0, 1, 2], now)).ok).toBe(true);
      const before = await duel.readDuels(bob);
      expect(before.pending[0]).toMatchObject({ played: false, otherPlayed: true });
      expect(JSON.stringify(before)).not.toMatch(/Carte a|"a[123]"/);

      expect((await duel.playDuel(bob, id, [2, 1, 0], now)).ok).toBe(true);
      const after = await duel.readDuels(bob);
      expect(after.pending).toEqual([]);
      expect(after.finished[0].result).toBe("lost");
      expect(after.finished[0].rounds.map((r) => r.theirs)).toEqual([{ rarity: "LEGENDARY" }, { rarity: "LEGENDARY" }, { rarity: "LEGENDARY" }]);
      expect((await duel.readDuels(alice)).finished[0].result).toBe("won");
    });

    it("rien n'est mis en jeu : inventaires et XP intacts", async () => {
      const before = await inventory();
      await duel.createDuel(alice, bob.userId);
      const { id } = await only();
      await Promise.all([duel.playDuel(alice, id, [0, 1, 2], now), duel.playDuel(bob, id, [0, 1, 2], now)]);
      expect((await only()).status).toBe("DONE");
      expect((await only()).openKey).toBeNull();
      expect(await inventory()).toEqual(before);
      expect(await db.xpEvent.count()).toBe(0);
      // Le duel fini, un nouveau est possible.
      expect((await duel.createDuel(bob, alice.userId)).ok).toBe(true);
    });

    it("l'ordre choisi ne change plus, et deux envois simultanés n'en gardent qu'un", async () => {
      await duel.createDuel(alice, bob.userId);
      const { id } = await only();
      const results = await Promise.all([duel.playDuel(alice, id, [0, 1, 2], now), duel.playDuel(alice, id, [2, 1, 0], now)]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect((await duel.playDuel(alice, id, [1, 0, 2], now)).ok).toBe(false);
      expect((await only()).status).toBe("PENDING");
    });

    it("un autre serveur, soi-même, un profil masqué et un non-participant sont refusés", async () => {
      await give(eve, ["e1", "e2", "e3"]);
      expect((await duel.createDuel(alice, eve.userId)).ok).toBe(false);
      expect((await duel.createDuel(alice, alice.userId)).ok).toBe(false);
      await duel.createDuel(alice, bob.userId);
      const { id } = await only();
      const carl = await member("carl");
      expect((await duel.playDuel(carl, id, [0, 1, 2], now)).ok).toBe(false);
      expect((await duel.cancelDuel(carl, id, now)).ok).toBe(false);
      expect((await duel.playDuel(eve, id, [0, 1, 2], now)).ok).toBe(false);
      expect((await duel.readDuels(carl)).pending).toEqual([]);
      await db.userProfileVisibility.create({ data: { userId: bob.userId, visibility: "HIDDEN" } });
      expect((await duel.readDuels(alice)).pending).toEqual([]);
      expect((await duel.readDuels(alice)).opponents.map((p) => p.id)).toEqual([carl.userId]);
      expect((await duel.playDuel(alice, id, [0, 1, 2], now)).ok).toBe(false);
    });

    it("profil masqué : on ne lance pas un duel que l'autre ne verrait jamais, et rien n'est compté", async () => {
      await db.userProfileVisibility.create({ data: { userId: alice.userId, visibility: "HIDDEN" } });
      expect(await duel.createDuel(alice, bob.userId)).toEqual({ ok: false, error: "Ton profil est masqué : rends-le visible pour défier un pote." });
      expect(await db.gameDuel.count()).toBe(0);
      expect(await db.rateLimitWindow.count({ where: { key: { startsWith: "dailyGameDuel:" } } })).toBe(0);
    });

    it("avec les amitiés ouvertes, seuls les amis se défient", async () => {
      vi.stubEnv("POTES_FRIENDS_ENABLED", "true");
      expect((await duel.createDuel(alice, bob.userId)).ok).toBe(false);
      await db.friendship.create({ data: { requesterId: bob.userId, addresseeId: alice.userId, pairKey: [alice.userId, bob.userId].sort().join(":"), status: "ACCEPTED" } });
      expect((await duel.createDuel(alice, bob.userId)).ok).toBe(true);
    });

    it("refus possible par l'adversaire, une seule fois", async () => {
      await duel.createDuel(alice, bob.userId);
      const { id } = await only();
      const results = await Promise.all([duel.cancelDuel(bob, id, now), duel.cancelDuel(alice, id, now)]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect((await only()).status).toBe("CANCELLED");
    });

    it("sans carte active : « Les cartes arrivent bientôt » ; moins de 3 cartes : refus ; éteint : rien", async () => {
      const carl = await member("carl");
      await give(carl, ["c1", "c2"]);
      expect(await duel.createDuel(carl, alice.userId)).toEqual({ ok: false, error: "Il te faut 3 cartes différentes pour jouer un duel." });
      expect((await duel.createDuel(alice, carl.userId)).ok).toBe(false);
      vi.stubEnv("MINI_GAMES_ENABLED", "");
      expect((await duel.createDuel(alice, bob.userId)).ok).toBe(false);
      vi.stubEnv("MINI_GAMES_ENABLED", "true");
      await db.card.updateMany({ data: { active: false } });
      expect(await duel.createDuel(alice, bob.userId)).toEqual({ ok: false, error: "Les cartes arrivent bientôt" });
      expect((await duel.readDuels(alice)).available).toBe(false);
      expect(await db.gameDuel.count()).toBe(0);
    });

    describe("les mains ne se retirent pas", () => {
      const morning = new Date("2030-03-10T08:00:00Z");
      const later = (minutes: number) => new Date(morning.getTime() + minutes * 60_000);
      // 12 cartes chacun : 220 mains possibles, un nouveau tirage identique par hasard est très improbable sur plusieurs essais.
      beforeEach(async () => {
        const codes = (p: string) => Array.from({ length: 9 }, (_, i) => `${p}x${i}`);
        await give(alice, codes("a"));
        await give(bob, codes("b"));
      });
      const handsOf = async () => {
        const rows = await db.gameDuel.findMany({ orderBy: { createdAt: "asc" } });
        return rows.map((d) => ({ [d.challengerId]: d.challengerHand, [d.opponentId]: d.opponentHand }));
      };
      const openId = async () => (await db.gameDuel.findFirstOrThrow({ where: { status: "PENDING" } })).id;

      it("annuler ou refuser puis relancer, dans les deux sens, rend la même main le même jour", async () => {
        for (let i = 0; i < 4; i++) {
          const [from, to] = i % 2 ? [bob, alice] : [alice, bob];
          expect((await duel.createDuel(from, to.userId, later(i))).ok).toBe(true);
          await duel.cancelDuel(i < 2 ? from : to, await openId(), later(i));
        }
        const hands = await handsOf();
        expect(hands).toHaveLength(4);
        for (const hand of hands) expect(hand).toEqual(hands[0]);
      });

      it("même en concurrence (annulation et relances simultanées)", async () => {
        await duel.createDuel(alice, bob.userId, morning);
        for (let i = 1; i <= 3; i++) {
          const id = await openId().catch(() => null);
          await Promise.all([
            ...(id ? [duel.cancelDuel(bob, id, later(i))] : []),
            duel.createDuel(alice, bob.userId, later(i)),
            duel.createDuel(bob, alice.userId, later(i)),
          ]);
        }
        const hands = await handsOf();
        for (const hand of hands) expect(hand).toEqual(hands[0]);
      });

      it("un duel fini, ou le lendemain à Paris, redonne un tirage", async () => {
        const hands: string[] = [];
        const draw = async (at: Date) => {
          expect((await duel.createDuel(alice, bob.userId, at)).ok).toBe(true);
          const d = await db.gameDuel.findUniqueOrThrow({ where: { id: await openId() } });
          hands.push([...d.challengerHand, ...d.opponentHand].join());
          return d.id;
        };
        for (let i = 0; i < 3; i++) {
          const id = await draw(later(i * 10));
          await duel.playDuel(alice, id, [0, 1, 2], later(i * 10 + 1));
          await duel.playDuel(bob, id, [0, 1, 2], later(i * 10 + 2));
        }
        expect(new Set(hands).size).toBeGreaterThan(1);
        hands.length = 0;
        // 23:30 UTC = 00:30 à Paris le lendemain.
        for (const at of [later(60), new Date("2030-03-10T23:30:00Z"), new Date("2030-03-11T23:30:00Z"), new Date("2030-03-12T23:30:00Z")]) {
          await duel.cancelDuel(alice, await draw(at), at);
        }
        expect(new Set(hands).size).toBeGreaterThan(1);
      });
    });

    it("TCG éteint : on ne joue plus un duel ouvert", async () => {
      await duel.createDuel(alice, bob.userId);
      const { id } = await only();
      vi.stubEnv("TCG_ENABLED", "");
      expect(await duel.playDuel(alice, id, [0, 1, 2], now)).toEqual({ ok: false, error: "Les cartes arrivent bientôt" });
      expect((await only()).challengerOrder).toEqual([]);
    });

    it("compte de l'adversaire supprimé pendant le lancement : aucun duel ne reste à son nom", async () => {
      const { deleteAccount } = await import("@/lib/account-deletion");
      const { rateLimitWindowStart } = await import("@/lib/shared-rate-limit");
      const pause = () => new Promise((done) => setTimeout(done, 500));
      let release!: () => void, held!: () => void;
      const gate = new Promise<void>((done) => { release = done; });
      const ready = new Promise<void>((done) => { held = done; });
      // Le lancement s'arrête sur son quota du jour, juste avant d'écrire le duel.
      const holder = db.$transaction(async (tx) => {
        await tx.rateLimitWindow.create({ data: { key: `dailyGameDuel:${alice.userId}`, windowStart: rateLimitWindowStart(Date.now(), 86_400_000), count: 1 } });
        held();
        await gate;
      }, { timeout: 15_000 });
      await ready;
      const created = duel.createDuel(alice, bob.userId);
      await pause();
      const erased = deleteAccount(bob.userId, { blobOps: { listPublicUrls: async () => [], deletePublic: async () => {}, deletePrivate: async () => {} } });
      await pause();
      release();
      await holder;
      await created;
      expect(await erased).toMatchObject({ status: "deleted" });
      expect(await db.gameDuel.count({ where: { opponentId: bob.userId } })).toBe(0);
    }, 30_000);

    it("plafonne à 10 duels lancés par jour", async () => {
      for (let i = 0; i < 10; i++) {
        expect((await duel.createDuel(alice, bob.userId)).ok).toBe(true);
        await duel.cancelDuel(alice, (await db.gameDuel.findFirstOrThrow({ where: { status: "PENDING" } })).id, now);
      }
      expect((await duel.createDuel(alice, bob.userId)).ok).toBe(false);
    }, 20_000);
  });
});

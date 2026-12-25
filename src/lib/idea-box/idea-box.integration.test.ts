import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[boite-idees] Postgres local absent : intégrations SKIPPÉES.");

describe.skipIf(!TEST_DATABASE_URL)("boîte à idées (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let svc: typeof import("./service");
  let communityId: string;
  let otherId: string;
  let author: import("./service").IdeaMember;
  let fan: import("./service").IdeaMember;
  let admin: import("./service").IdeaMember;
  let sequence = 0;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    svc = await import("./service");
  });
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(async () => {
    vi.stubEnv("IDEA_BOX_ENABLED", "true");
    vi.stubEnv("ADMIN_DISCORD_IDS", "");
    await db.$executeRawUnsafe('TRUNCATE "Community", "User", "RateLimitWindow", "SensitiveOperationLog" CASCADE');
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    otherId = (await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } })).id;
    author = await member("auteur");
    fan = await member("fan");
    admin = await member("admin", "ADMIN");
  }, 30_000);

  async function member(name: string, role: "MEMBER" | "ADMIN" | "OWNER" = "MEMBER", cid = communityId) {
    const { id: userId } = await db.user.create({ data: { discordId: "idee-" + name, discordName: name } });
    await db.membership.create({ data: { communityId: cid, userId, status: "ACTIVE", role } });
    return { userId, communityId: cid };
  }
  /** Écrit directement, sans consommer le quota du jour. */
  const idea = async (title = "Idée", data: Partial<import("@prisma/client").Prisma.IdeaUncheckedCreateInput> = {}) =>
    (await db.idea.create({ data: { communityId, authorId: author.userId, title, body: "Texte", createdAt: new Date(Date.UTC(2026, 11, 1, 0, sequence++)), ...data } })).id;
  async function list(who = fan, sort?: "top" | "recent", page?: number) {
    const result = await svc.listIdeas(who, sort, page);
    if (typeof result === "string") throw new Error(result);
    return result;
  }
  const titles = async (who = fan, sort?: "top" | "recent", page?: number) => (await list(who, sort, page)).ideas.map(({ title }) => title);
  const notifications = () => db.notification.findMany({ where: { type: "IDEA_STATUS" }, orderBy: { createdAt: "asc" } });

  it("éteinte : aucune lecture ni écriture", async () => {
    const id = await idea();
    vi.stubEnv("IDEA_BOX_ENABLED", "");
    const results = await Promise.all([
      svc.listIdeas(fan), svc.createIdea(fan, "T", "B"), svc.updateIdea(author, id, "T", "B"), svc.deleteIdea(author, id),
      svc.setIdeaSupport(fan, id, true), svc.setIdeaStatus(admin, id, "DONE"), svc.setIdeaHidden(admin, id, true),
    ]);
    expect(new Set(results)).toEqual(new Set(["disabled"]));
    expect(await db.idea.findMany({ select: { title: true, status: true, hiddenAt: true } })).toEqual([{ title: "Idée", status: "NEW", hiddenAt: null }]);
  });

  it("3 idées par jour, même en les supprimant, en changeant de serveur ou en envoyant tout à la fois ; une saisie invalide ne compte pas", async () => {
    expect(await svc.createIdea(author, "", "B")).toBe("invalid");
    await db.membership.create({ data: { communityId: otherId, userId: author.userId, status: "ACTIVE" } });
    const first = await svc.createIdea(author, " Un  tournoi ", "Le samedi");
    if (typeof first === "string") throw new Error(first);
    expect((await list()).ideas).toMatchObject([{ id: first.id, title: "Un tournoi", body: "Le samedi", status: "NEW", supports: 0, author: { name: "auteur" }, isMine: false }]);
    expect(await svc.deleteIdea(author, first.id)).toBe("deleted");
    const results = await Promise.all(Array.from({ length: 5 }, (_, index) => svc.createIdea({ ...author, communityId: index % 2 ? otherId : communityId }, "T" + index, "B")));
    expect(results.filter((result) => typeof result !== "string")).toHaveLength(2);
    expect(results.filter((result) => result === "daily_limit")).toHaveLength(3);
    expect(typeof await svc.createIdea(fan, "T", "B")).toBe("object");
  });

  it("un soutien par personne, retirable, jamais sur sa propre idée", async () => {
    const id = await idea();
    expect(await Promise.all(Array.from({ length: 4 }, () => svc.setIdeaSupport(fan, id, true)))).toEqual(Array(4).fill("supported"));
    expect((await list()).ideas[0]).toMatchObject({ supports: 1, supportedByMe: true });
    expect((await list(author)).ideas[0]).toMatchObject({ supports: 1, supportedByMe: false, isMine: true });
    expect(await svc.setIdeaSupport(author, id, true)).toBe("own_idea");
    expect(await svc.setIdeaSupport(fan, id, false)).toBe("removed");
    expect(await svc.setIdeaSupport(fan, id, false)).toBe("removed");
    expect(await db.ideaSupport.count()).toBe(0);
    expect(await svc.setIdeaSupport(fan, "inconnue", true)).toBe("not_found");
  });

  it("tri : les plus soutenues ou les plus récentes, par pages de 20", async () => {
    const old = await idea("ancienne");
    await idea("milieu");
    await idea("récente");
    await svc.setIdeaSupport(fan, old, true);
    expect(await titles(fan, "top")).toEqual(["ancienne", "récente", "milieu"]);
    expect(await titles(fan, "recent")).toEqual(["récente", "milieu", "ancienne"]);
    for (let index = 0; index < 18; index += 1) await idea("n" + index);
    expect(await list(fan, "recent")).toMatchObject({ hasMore: true });
    expect((await titles(fan, "recent", 1))).toHaveLength(20);
    expect(await titles(fan, "recent", 2)).toEqual(["ancienne"]);
    expect(await titles(fan, "recent", Number.NaN)).toHaveLength(20);
  });

  it("les plus soutenues : les idées faites et refusées passent après toutes les autres, y compris d'une page à l'autre", async () => {
    const done = await idea("faite", { status: "DONE" });
    const refused = await idea("refusée", { status: "REFUSED", refusalReason: "Non" });
    for (const who of [fan, admin]) await svc.setIdeaSupport(who, refused, true);
    await svc.setIdeaSupport(fan, done, true);
    const accepted = await idea("acceptée", { status: "ACCEPTED" });
    await idea("à l'étude", { status: "REVIEWING" });
    await idea("nouvelle");
    await svc.setIdeaSupport(fan, accepted, true);
    expect(await titles(fan, "top")).toEqual(["acceptée", "nouvelle", "à l'étude", "refusée", "faite"]);
    expect(await titles(fan, "recent")).toEqual(["nouvelle", "à l'étude", "acceptée", "refusée", "faite"]);
    for (let index = 0; index < 17; index += 1) await idea("n" + index);
    expect(await titles(fan, "top", 1)).not.toContain("refusée");
    expect(await titles(fan, "top", 2)).toEqual(["refusée", "faite"]);
  });

  it("l'idée d'une notification est rendue quelle que soit sa page, jamais masquée ni d'un autre serveur", async () => {
    const id = await idea("cible", { status: "DONE" });
    for (let index = 0; index < 20; index += 1) await idea("n" + index);
    const focus = async (who: typeof fan, ideaId: string) => {
      const result = await svc.listIdeas(who, "top", 1, ideaId);
      if (typeof result === "string") throw new Error(result);
      expect(result.ideas).toHaveLength(20);
      return result.focus;
    };
    expect(await focus(author, id)).toMatchObject({ id, title: "cible", isMine: true });
    expect(await focus(author, "inconnue")).toBeNull();
    const elsewhere = await idea("ailleurs", { communityId: otherId });
    expect(await focus(author, elsewhere)).toBeNull();
    await svc.setIdeaHidden(admin, id, true);
    expect(await focus(author, id)).toBeNull();
    expect("focus" in (await list())).toBe(false);
  });

  it("l'auteur seul modifie ou supprime, et seulement une idée « nouvelle »", async () => {
    const id = await idea();
    for (const who of [fan, admin]) {
      expect(await svc.updateIdea(who, id, "volée", "B")).toBe("not_editable");
      expect(await svc.deleteIdea(who, id)).toBe("not_editable");
    }
    expect((await list(author)).ideas[0].canEdit).toBe(true);
    expect(await svc.updateIdea(author, id, "x".repeat(81), "B")).toBe("invalid");
    expect(await svc.updateIdea(author, id, "Mieux", "Nouveau texte")).toBe("updated");
    expect((await list()).ideas[0]).toMatchObject({ title: "Mieux", body: "Nouveau texte", canEdit: false });
    await svc.setIdeaStatus(admin, id, "REVIEWING");
    expect((await list(author)).ideas[0].canEdit).toBe(false);
    expect(await svc.updateIdea(author, id, "Trop tard", "B")).toBe("not_editable");
    expect(await svc.deleteIdea(author, id)).toBe("not_editable");
  });

  it("états : admins seulement, une notification par changement à l'auteur, rien sur Discord", async () => {
    const id = await idea("Tournoi");
    for (const who of [author, fan]) expect(await svc.setIdeaStatus(who, id, "DONE")).toBe("forbidden");
    expect(await svc.setIdeaStatus(admin, id, "REFUSED")).toBe("invalid");
    expect(await svc.setIdeaStatus(admin, id, "NEW")).toBe("unchanged");
    expect(await notifications()).toEqual([]);

    // Deux admins au même moment : un seul changement, une seule notification.
    const boss = await member("patron", "OWNER");
    const results = await Promise.all([admin, boss, admin, boss].map((who) => svc.setIdeaStatus(who, id, "REVIEWING")));
    expect(results.sort()).toEqual(["changed", "unchanged", "unchanged", "unchanged"]);
    expect(await notifications()).toMatchObject([{ userId: author.userId, communityId, message: "« Tournoi » est maintenant : à l'étude.", relatedSessionId: id }]);

    expect(await svc.setIdeaStatus(admin, id, "REFUSED", "Trop cher")).toBe("changed");
    expect(await svc.setIdeaStatus(admin, id, "REFUSED", "Trop cher pour nous")).toBe("changed");
    expect((await list()).ideas[0]).toMatchObject({ status: "REFUSED", refusalReason: "Trop cher pour nous" });
    expect(await notifications()).toHaveLength(2);
    await svc.setIdeaStatus(admin, id, "ACCEPTED");
    expect((await list()).ideas[0]).toMatchObject({ status: "ACCEPTED", refusalReason: null });
    expect(await db.notificationEvent.count({ where: { communityId } })).toBe(0);
    expect(await db.sensitiveOperationLog.findMany({ orderBy: { createdAt: "asc" }, select: { action: true, outcome: true, target: true } }))
      .toEqual(["reviewing", "refused", "refused", "accepted"].map((outcome) => ({ action: "idea.status", outcome, target: id })));
  });

  it("un admin de l'application, simple membre du serveur, est admin de la boîte", async () => {
    const id = await idea();
    vi.stubEnv("ADMIN_DISCORD_IDS", "idee-fan");
    expect(await svc.setIdeaStatus(fan, id, "ACCEPTED")).toBe("changed");
  });

  it("masquée : disparaît pour tous sauf les admins, plus rien n'est possible, puis redevient visible", async () => {
    const id = await idea();
    await svc.setIdeaSupport(fan, id, true);
    expect(await svc.setIdeaHidden(author, id, true)).toBe("forbidden");
    expect(await svc.setIdeaHidden(admin, id, true)).toBe("changed");
    expect(await svc.setIdeaHidden(admin, id, true)).toBe("unchanged");
    expect([await titles(fan), await titles(author)]).toEqual([[], []]);
    expect((await list(admin)).ideas).toMatchObject([{ id, hidden: true }]);
    expect(await svc.setIdeaSupport(fan, id, false)).toBe("not_found");
    expect(await svc.updateIdea(author, id, "T", "B")).toBe("not_editable");
    expect(await svc.deleteIdea(author, id)).toBe("not_editable");
    expect(await svc.setIdeaStatus(admin, id, "DONE")).toBe("not_found");
    expect(await svc.setIdeaHidden(admin, id, false)).toBe("changed");
    expect((await list()).ideas).toMatchObject([{ id, hidden: false, supports: 1 }]);
    expect(await notifications()).toEqual([]);
  });

  it("chaque serveur ne voit et ne touche que ses propres idées", async () => {
    const id = await idea();
    const stranger = await member("ailleurs", "OWNER", otherId);
    expect(await list(stranger)).toEqual({ ideas: [], hasMore: false, isAdmin: true });
    expect(await svc.setIdeaSupport(stranger, id, true)).toBe("not_found");
    expect(await svc.setIdeaStatus(stranger, id, "DONE")).toBe("not_found");
    expect(await svc.setIdeaHidden(stranger, id, true)).toBe("not_found");
    // Le même auteur, depuis un autre serveur.
    await db.membership.create({ data: { communityId: otherId, userId: author.userId, status: "ACTIVE" } });
    expect(await svc.deleteIdea({ ...author, communityId: otherId }, id)).toBe("not_editable");
    // Un étranger qui donne l'identifiant du serveur.
    expect(await svc.listIdeas({ ...stranger, communityId })).toBe("not_member");
    expect(await db.idea.count({ where: { id, status: "NEW", hiddenAt: null } })).toBe(1);
  });

  it("membre parti ou serveur suspendu : refusé", async () => {
    const id = await idea();
    await db.membership.updateMany({ where: { userId: fan.userId }, data: { status: "REMOVED" } });
    expect(await svc.setIdeaSupport(fan, id, true)).toBe("not_member");
    await db.community.update({ where: { id: communityId }, data: { status: "SUSPENDED" } });
    expect(await svc.createIdea(author, "T", "B")).toBe("not_member");
    expect(await svc.setIdeaStatus(admin, id, "DONE")).toBe("not_member");
  });
});

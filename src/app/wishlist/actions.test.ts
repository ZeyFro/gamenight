import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  user: vi.fn(),
  rate: vi.fn(),
  community: vi.fn(),
  memberWhere: vi.fn(),
  upsertGame: vi.fn(),
  findOwner: vi.fn(),
  voteCreate: vi.fn(),
  voteUpdate: vi.fn(),
  draw: vi.fn(),
  track: vi.fn(),
  wlCreate: vi.fn(),
  wlFind: vi.fn(),
  wlUpdateMany: vi.fn(),
  revalidate: vi.fn(),
}));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: m.user }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: m.rate, RATE_LIMIT_ERROR_KEY: "rate_limited" }));
vi.mock("@/lib/community-stats", () => ({ writeCommunityIdForUser: m.community }));
vi.mock("@/lib/community-isolation", () => ({ communityMemberUserWhere: m.memberWhere }));
vi.mock("@/lib/wallclock", () => ({ wallClockNow: () => new Date("2026-01-01T00:00:00Z") }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    game: { upsert: m.upsertGame },
    userGame: { findFirst: m.findOwner },
    gameWishlistVote: { createMany: m.voteCreate, update: m.voteUpdate },
  },
}));
vi.mock("@/lib/community-scoped-client", () => ({
  getActiveScopedPrisma: async () => ({
    gameWishlist: { create: m.wlCreate, findUnique: m.wlFind, updateMany: m.wlUpdateMany },
  }),
}));
vi.mock("@/lib/missions/hooks", () => ({ ensureMissionsDrawn: m.draw, trackMissionProgress: m.track }));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidate }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Error(`REDIRECT:${url}`);
  },
}));

import { proposeWishlistGameAction, saveWishlistPurchasePlanAction, voteWishlistAction } from "./actions";

function fd(entries: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
}
const propose = (over: Record<string, string> = {}) =>
  fd({ igdbId: "42", name: " Hades ", coverUrl: "", reason: "", ...over });
const plan = (over: Record<string, string> = {}) =>
  fd({ wishlistId: "w1", targetDate: "2999-01-01", note: " ensemble ", ...over });

beforeEach(() => {
  vi.resetAllMocks();
  m.user.mockResolvedValue({ id: "me" });
  m.rate.mockReturnValue(true);
  m.community.mockResolvedValue("c1");
  m.memberWhere.mockResolvedValue({ memberships: "scope" });
  m.upsertGame.mockResolvedValue({ id: "g1" });
  m.findOwner.mockResolvedValue(null);
  m.wlCreate.mockResolvedValue({});
  m.wlFind.mockResolvedValue({
    id: "w1",
    communityId: "c1",
    proposedById: "me",
    purchasedById: null,
    community: { groupPurchasePlansEnabled: true },
  });
  m.wlUpdateMany.mockResolvedValue({ count: 1 });
  m.voteCreate.mockResolvedValue({ count: 1 });
  m.voteUpdate.mockResolvedValue({});
});

describe("proposeWishlistGameAction", () => {
  it("redirige sans connexion, au rate limit et sur entrée invalide, sans écriture", async () => {
    m.user.mockResolvedValue(null);
    await expect(proposeWishlistGameAction(propose())).rejects.toThrow("REDIRECT:/");
    m.user.mockResolvedValue({ id: "me" });
    m.rate.mockReturnValue(false);
    await expect(proposeWishlistGameAction(propose())).rejects.toThrow("REDIRECT:/wishlist?error=");
    m.rate.mockReturnValue(true);
    const invalidInputs: Record<string, string>[] = [{ igdbId: "abc" }, { name: "  " }, { coverUrl: "javascript:x" }, { reason: "x".repeat(201) }];
    for (const bad of invalidInputs) {
      await expect(proposeWishlistGameAction(propose(bad))).rejects.toThrow("REDIRECT:/wishlist?error=");
    }
    expect(m.upsertGame).not.toHaveBeenCalled();
    expect(m.wlCreate).not.toHaveBeenCalled();
  });

  it("refuse sans communauté active", async () => {
    m.community.mockResolvedValue(null);
    await expect(proposeWishlistGameAction(propose())).rejects.toThrow("REDIRECT:/wishlist?error=");
    expect(m.upsertGame).not.toHaveBeenCalled();
    expect(m.wlCreate).not.toHaveBeenCalled();
  });

  it("crée l'entrée non achetée dans la communauté active", async () => {
    await expect(proposeWishlistGameAction(propose({ reason: "à tester" }))).rejects.toThrow("REDIRECT:/wishlist");
    expect(m.upsertGame).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { igdbId: 42 },
        update: {},
        create: expect.objectContaining({ name: "Hades", coverUrl: null, igdbId: 42, addedById: "me" }),
      }),
    );
    expect(m.wlCreate).toHaveBeenCalledWith({
      data: { communityId: "c1", gameId: "g1", proposedById: "me", reason: "à tester", purchasedById: null, purchasedAt: null },
    });
    expect(m.revalidate).toHaveBeenCalledWith("/wishlist");
    expect(m.track).toHaveBeenCalledExactlyOnceWith("wishlist-proposed", "me", "c1", "WISHLIST_PROPOSED", 1);
  });

  it("marque d'emblée acheté si un membre de la communauté possède déjà le jeu", async () => {
    m.findOwner.mockResolvedValue({ userId: "owner" });
    await expect(proposeWishlistGameAction(propose())).rejects.toThrow("REDIRECT:/wishlist");
    expect(m.findOwner).toHaveBeenCalledWith(
      expect.objectContaining({ where: { gameId: "g1", owned: true, user: { memberships: "scope" } } }),
    );
    expect(m.wlCreate.mock.calls[0][0].data).toMatchObject({
      purchasedById: "owner",
      purchasedAt: new Date("2026-01-01T00:00:00Z"),
    });
  });

  it("ignore un doublon (contrainte unique) et redirige vers la liste", async () => {
    m.wlCreate.mockRejectedValue(new Prisma.PrismaClientKnownRequestError("doublon", { code: "P2002", clientVersion: "test" }));
    await expect(proposeWishlistGameAction(propose())).rejects.toThrow("REDIRECT:/wishlist");
    expect(m.revalidate).toHaveBeenCalledWith("/wishlist");
    expect(m.track).not.toHaveBeenCalled(); // jeu déjà présent : ne compte pas
  });

  it("ne masque plus les autres erreurs : elles remontent et rien n'est compté", async () => {
    for (const error of [new Error("base indisponible"), new Prisma.PrismaClientKnownRequestError("clé étrangère", { code: "P2003", clientVersion: "test" })]) {
      m.wlCreate.mockRejectedValue(error);
      await expect(proposeWishlistGameAction(propose())).rejects.toBe(error);
    }
    expect(m.track).not.toHaveBeenCalled();
  });
});

describe("voteWishlistAction", () => {
  const vote = (over: Record<string, string> = {}) => fd({ wishlistId: "w1", interested: "true", ...over });

  it("redirige sans connexion et refuse au rate limit sans écrire", async () => {
    m.user.mockResolvedValue(null);
    await expect(voteWishlistAction(vote())).rejects.toThrow("REDIRECT:/");
    m.user.mockResolvedValue({ id: "me" });
    m.rate.mockReturnValue(false);
    expect(await voteWishlistAction(vote())).toEqual({ ok: false, error: "rate_limited" });
    expect(m.voteCreate).not.toHaveBeenCalled();
    expect(m.voteUpdate).not.toHaveBeenCalled();
    expect(m.draw).not.toHaveBeenCalled();
    expect(m.track).not.toHaveBeenCalled();
  });

  it("n'écrit rien pour une entrée invalide ou hors communauté (find scopé vide)", async () => {
    expect(await voteWishlistAction(vote({ interested: "maybe" }))).toEqual({ ok: true });
    expect(await voteWishlistAction(vote({ wishlistId: "" }))).toEqual({ ok: true });
    m.wlFind.mockResolvedValue(null);
    expect(await voteWishlistAction(vote())).toEqual({ ok: true });
    expect(m.voteCreate).not.toHaveBeenCalled();
    expect(m.voteUpdate).not.toHaveBeenCalled();
    expect(m.draw).not.toHaveBeenCalled();
    expect(m.track).not.toHaveBeenCalled();
    expect(m.revalidate).not.toHaveBeenCalled();
  });

  it("premier vote, 👍 ou 👎 : créé, compté une fois, missions tirées AVANT l'écriture au même instant", async () => {
    for (const interested of [true, false]) {
      vi.clearAllMocks();
      expect(await voteWishlistAction(vote({ interested: String(interested) }))).toEqual({ ok: true });
      expect(m.voteCreate).toHaveBeenCalledWith({ data: [{ wishlistId: "w1", userId: "me", interested }], skipDuplicates: true });
      expect(m.voteUpdate).not.toHaveBeenCalled();
      expect(m.draw).toHaveBeenCalledExactlyOnceWith("wishlist-vote-draw", "me", "c1", expect.any(Date));
      expect(m.track).toHaveBeenCalledExactlyOnceWith("wishlist-voted", "me", "c1", "WISHLIST_VOTED", 1, m.draw.mock.calls[0][3]);
      const [draw, create, track] = [m.draw, m.voteCreate, m.track].map((f) => f.mock.invocationCallOrder[0]);
      expect(draw).toBeLessThan(create);
      expect(create).toBeLessThan(track);
      expect(m.revalidate).toHaveBeenCalledWith("/wishlist");
    }
  });

  it("vote changé : mis à jour, jamais compté", async () => {
    m.voteCreate.mockResolvedValue({ count: 0 });
    expect(await voteWishlistAction(vote({ interested: "false" }))).toEqual({ ok: true });
    expect(m.voteUpdate).toHaveBeenCalledExactlyOnceWith({
      where: { wishlistId_userId: { wishlistId: "w1", userId: "me" } },
      data: { interested: false },
    });
    expect(m.track).not.toHaveBeenCalled();
    expect(m.revalidate).toHaveBeenCalledWith("/wishlist");
  });
});

describe("saveWishlistPurchasePlanAction", () => {
  const run = (f = plan()) => saveWishlistPurchasePlanAction(f);
  const row = (over: object = {}) => ({
    id: "w1",
    proposedById: "me",
    purchasedById: null,
    community: { groupPurchasePlansEnabled: true },
    ...over,
  });

  it("redirige selon connexion, rate limit et saisie invalide, sans écriture", async () => {
    m.user.mockResolvedValue(null);
    await expect(run()).rejects.toThrow("REDIRECT:/");
    m.user.mockResolvedValue({ id: "me" });
    m.rate.mockReturnValue(false);
    await expect(run()).rejects.toThrow("REDIRECT:/wishlist?plan=rate_limited");
    m.rate.mockReturnValue(true);
    const invalidInputs: Record<string, string>[] = [{ wishlistId: "" }, { targetDate: "2000-01-01" }, { targetDate: "2999-02-30" }, { note: "x".repeat(301) }];
    for (const bad of invalidInputs) {
      await expect(run(plan(bad))).rejects.toThrow("REDIRECT:/wishlist?plan=invalid");
    }
    expect(m.wlUpdateMany).not.toHaveBeenCalled();
  });

  it("refuse si l'entrée est introuvable, achetée ou si le réglage est OFF", async () => {
    m.wlFind.mockResolvedValue(null);
    await expect(run()).rejects.toThrow("REDIRECT:/wishlist?plan=unavailable");
    m.wlFind.mockResolvedValue(row({ purchasedById: "x" }));
    await expect(run()).rejects.toThrow("REDIRECT:/wishlist?plan=unavailable");
    m.wlFind.mockResolvedValue(row({ community: { groupPurchasePlansEnabled: false } }));
    await expect(run()).rejects.toThrow("REDIRECT:/wishlist?plan=unavailable");
    expect(m.wlUpdateMany).not.toHaveBeenCalled();
  });

  it("refuse à quelqu'un d'autre que le proposeur", async () => {
    m.wlFind.mockResolvedValue(row({ proposedById: "other" }));
    await expect(run()).rejects.toThrow("REDIRECT:/wishlist?plan=forbidden");
    expect(m.wlUpdateMany).not.toHaveBeenCalled();
  });

  it("enregistre date et note avec garde atomique, puis redirige saved", async () => {
    await expect(run()).rejects.toThrow("REDIRECT:/wishlist?plan=saved");
    expect(m.wlUpdateMany).toHaveBeenCalledWith({
      where: { id: "w1", proposedById: "me", purchasedById: null, community: { is: { groupPurchasePlansEnabled: true } } },
      data: { groupPurchaseTargetDate: new Date(Date.UTC(2999, 0, 1, 12)), groupPurchaseNote: "ensemble" },
    });
    expect(m.revalidate).toHaveBeenCalledWith("/wishlist");
  });

  it("ne prétend pas avoir enregistré si la mise à jour atomique ne touche rien (course)", async () => {
    m.wlUpdateMany.mockResolvedValue({ count: 0 });
    await expect(run()).rejects.toThrow("REDIRECT:/wishlist?plan=unavailable");
    expect(m.revalidate).not.toHaveBeenCalled();
  });
});

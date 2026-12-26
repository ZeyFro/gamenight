import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  getCurrentUser,
  checkRateLimit,
  sessionFindUnique,
  proposalFindUnique,
  proposalCreate,
  proposalCount,
  queryRaw,
  voteFindUnique,
  voteCreate,
  isVotingOpen,
  canAccessSession,
  redirect,
  revalidatePath,
  awardXp,
  checkVotesCastBadges,
  enqueueSessionGamePing,
} = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  checkRateLimit: vi.fn(),
  sessionFindUnique: vi.fn(),
  proposalFindUnique: vi.fn(),
  proposalCreate: vi.fn(),
  proposalCount: vi.fn(),
  queryRaw: vi.fn(),
  voteFindUnique: vi.fn(),
  voteCreate: vi.fn(),
  isVotingOpen: vi.fn(),
  canAccessSession: vi.fn(),
  redirect: vi.fn((location: string) => {
    throw new Error(`REDIRECT:${location}`);
  }),
  revalidatePath: vi.fn(),
  awardXp: vi.fn(),
  checkVotesCastBadges: vi.fn(),
  enqueueSessionGamePing: vi.fn(),
}));

vi.mock("@/lib/current-user", () => ({ getCurrentUser }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit, RATE_LIMIT_ERROR_KEY: "rate_limited" }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/lib/sessions", () => ({ isVotingOpen }));
vi.mock("@/lib/session-access", () => ({ canAccessSession }));
vi.mock("@/lib/session-announce", () => ({ enqueueSessionGamePing }));
vi.mock("@/lib/xp-actions", () => ({ awardXp }));
vi.mock("@/lib/xp", () => ({ XP_AMOUNTS: { VOTE: 1 } }));
vi.mock("@/lib/badges", () => ({ checkVotesCastBadges }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    session: { findUnique: sessionFindUnique },
    proposal: { findUnique: proposalFindUnique, create: proposalCreate },
    vote: { findUnique: voteFindUnique, createMany: voteCreate, deleteMany: vi.fn() },
    // `proposeGame` verrouille la soirée, compte ses propositions puis insère, dans une transaction.
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ $queryRaw: queryRaw, proposal: { count: proposalCount, create: proposalCreate } }),
  },
}));

import { MAX_PROPOSALS_PER_SESSION, PROPOSAL_LIMIT_MESSAGE } from "@/lib/session-proposal-limit";
import { proposeGame, toggleVote } from "./proposals-votes";

/**
 * Chantier confidentialité des soirées — proposer un jeu ou voter est
 * réservé au créateur et aux invités actifs d'une soirée. Ces tests
 * prouvent qu'un `sessionId`/`proposalId` RÉEL et VALIDE (jamais forgé)
 * ne suffit PAS à agir si l'appelant n'a pas d'accès — la vérification se
 * fait via `canAccessSession`, jamais déduite indirectement d'autre chose.
 */
describe("proposeGame / toggleVote — réservés au créateur et aux invités actifs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    checkRateLimit.mockReturnValue(true);
    isVotingOpen.mockReturnValue(true);
  });

  it("proposeGame : un utilisateur non invité (session réelle et ouverte au vote) ne peut rien proposer", async () => {
    getCurrentUser.mockResolvedValue({ id: "non-invite" });
    sessionFindUnique.mockResolvedValue({ status: "VOTING", date: new Date(), votingDeadline: null });
    canAccessSession.mockResolvedValue(false);

    const fd = new FormData();
    fd.set("sessionId", "session-reelle");
    fd.set("gameId", "game-1");
    await proposeGame(fd);

    expect(canAccessSession).toHaveBeenCalledWith("non-invite", "session-reelle");
    expect(proposalCreate).not.toHaveBeenCalled();
  });

  it("proposeGame : un invité actif peut proposer", async () => {
    getCurrentUser.mockResolvedValue({ id: "invite-actif" });
    sessionFindUnique.mockResolvedValue({ status: "VOTING", date: new Date(), votingDeadline: null });
    canAccessSession.mockResolvedValue(true);
    proposalCreate.mockResolvedValue({});
    proposalCount.mockResolvedValue(0);

    const fd = new FormData();
    fd.set("sessionId", "session-reelle");
    fd.set("gameId", "game-1");
    const result = await proposeGame(fd);

    expect(proposalCreate).toHaveBeenCalledWith({
      data: { sessionId: "session-reelle", gameId: "game-1", proposedById: "invite-actif" },
    });
    expect(result).toEqual({ ok: true });
  });

  it("proposeGame : sur une soirée annoncée par le bot, le ping du rôle de jeu est enfilé DANS la transaction (B01) ; jamais sur le chemin webhook", async () => {
    getCurrentUser.mockResolvedValue({ id: "invite-actif" });
    canAccessSession.mockResolvedValue(true);
    proposalCreate.mockResolvedValue({});
    proposalCount.mockResolvedValue(0);
    const fd = new FormData();
    fd.set("sessionId", "session-reelle");
    fd.set("gameId", "game-1");

    sessionFindUnique.mockResolvedValue({ status: "VOTING", date: new Date(), votingDeadline: null, announceViaBot: true, communityId: "c1" });
    await proposeGame(fd);
    expect(enqueueSessionGamePing).toHaveBeenCalledWith("session-reelle", expect.objectContaining({ proposal: expect.anything() }), "c1");

    enqueueSessionGamePing.mockClear();
    sessionFindUnique.mockResolvedValue({ status: "VOTING", date: new Date(), votingDeadline: null, announceViaBot: false, communityId: null });
    await proposeGame(fd);
    expect(enqueueSessionGamePing).not.toHaveBeenCalled();
  });

  it("proposeGame : la 10ᵉ proposition passe (9 existantes), la 11ᵉ (10 existantes) est refusée avec un message français", async () => {
    getCurrentUser.mockResolvedValue({ id: "invite-actif" });
    sessionFindUnique.mockResolvedValue({ status: "VOTING", date: new Date(), votingDeadline: null });
    canAccessSession.mockResolvedValue(true);
    proposalCreate.mockResolvedValue({});
    const fd = new FormData();
    fd.set("sessionId", "session-reelle");
    fd.set("gameId", "game-1");

    proposalCount.mockResolvedValue(MAX_PROPOSALS_PER_SESSION - 1);
    expect(await proposeGame(fd)).toEqual({ ok: true });
    expect(proposalCreate).toHaveBeenCalledTimes(1);

    proposalCreate.mockClear();
    proposalCount.mockResolvedValue(MAX_PROPOSALS_PER_SESSION);
    const refused = await proposeGame(fd);
    expect(refused).toEqual({ ok: false, error: PROPOSAL_LIMIT_MESSAGE });
    expect(refused.error).toMatch(/jeux proposés/);
    expect(proposalCreate).not.toHaveBeenCalled();
    // La ligne de la soirée est verrouillée avant le décompte (pas de 11ᵉ par deux ajouts simultanés).
    expect(queryRaw).toHaveBeenCalled();
  });

  it("toggleVote : un utilisateur non invité ne peut voter sur une proposition d'une soirée à laquelle il n'a pas accès", async () => {
    getCurrentUser.mockResolvedValue({ id: "non-invite" });
    proposalFindUnique.mockResolvedValue({
      sessionId: "session-reelle",
      session: { status: "VOTING", date: new Date(), votingDeadline: null },
    });
    canAccessSession.mockResolvedValue(false);

    const fd = new FormData();
    fd.set("proposalId", "proposal-1");
    const result = await toggleVote(fd);

    expect(canAccessSession).toHaveBeenCalledWith("non-invite", "session-reelle");
    expect(voteCreate).not.toHaveBeenCalled();
    // Réponse neutre (`ok: true`) même en cas de refus — jamais une fuite
    // d'information distinguant "refusé" de "rien à faire" pour le client
    // (même contrat que les autres branches no-op de cette action).
    expect(result).toEqual({ ok: true });
  });

  it("toggleVote : un invité actif peut voter", async () => {
    getCurrentUser.mockResolvedValue({ id: "invite-actif" });
    proposalFindUnique.mockResolvedValue({
      sessionId: "session-reelle",
      session: { status: "VOTING", date: new Date(), votingDeadline: null },
    });
    canAccessSession.mockResolvedValue(true);
    voteFindUnique.mockResolvedValue(null);
    voteCreate.mockResolvedValue({ count: 1 });

    const fd = new FormData();
    fd.set("proposalId", "proposal-1");
    await toggleVote(fd);

    expect(voteCreate).toHaveBeenCalledWith({ data: [{ proposalId: "proposal-1", userId: "invite-actif" }], skipDuplicates: true });
  });

  it("toggleVote : transmet la soirée à awardXp pour le plafond de gains VOTE par soirée", async () => {
    const createdAt = new Date("2026-11-01T10:00:00Z");
    getCurrentUser.mockResolvedValue({ id: "invite-actif" });
    proposalFindUnique.mockResolvedValue({
      sessionId: "session-reelle",
      session: { communityId: "c1", createdAt, status: "VOTING", date: new Date(), votingDeadline: null },
    });
    canAccessSession.mockResolvedValue(true);
    voteFindUnique.mockResolvedValue(null);
    voteCreate.mockResolvedValue({ count: 1 });

    const fd = new FormData();
    fd.set("proposalId", "proposal-1");
    await toggleVote(fd);

    expect(awardXp).toHaveBeenCalledWith("invite-actif", "c1", "VOTE", "proposal-1", 1, {
      voteSession: { id: "session-reelle", createdAt },
    });
  });
});

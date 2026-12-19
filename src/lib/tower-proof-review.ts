import { scopedPrisma } from "@/lib/community-scoped-client";
import { prisma } from "@/lib/prisma";
import { challengeVoteDeadline } from "@/lib/tower-challenge-voting";
import { TOWER_VOTER_MIN_TENURE_MS, towerVoterEligibility, type TowerVoterEligibility } from "@/lib/tower-vote-eligibility";
import { isTowerSiteProof, parseTowerProofImages } from "@/lib/tower-proof-images-shared";
import { publicPlayerName } from "@/lib/public-name";
import { HISTORY_VISIBILITY_WINDOW_DAYS } from "@/lib/history-visibility";

/**
 * Onglet « À valider » de la page Tower et bloc « N défis attendent ton vote » de l'accueil : les preuves ouvertes au vote dans la
 * communauté du lecteur, hors les siennes. Lecture seule ; le vote lui-même passe par `voteTowerChallenge`, UNIQUE chemin du site
 * ET de Discord (une clé d'unicité défi + votant en base : un vote sur le site et un vote sur Discord ne comptent qu'une fois).
 */
export type TowerReviewCard = {
  id: string;
  title: string;
  instructions: string;
  playerName: string;
  /** Texte court facultatif de l'auteur (code de preuve compris). */
  proofText: string | null;
  imageCount: number;
  /** Lien du message de preuve Discord quand la preuve n'a pas été déposée depuis le site. */
  discordProofHref: string | null;
  endsAt: string;
  myVote: boolean | null;
};

export type TowerReviewResult = { id: string; title: string; playerName: string; outcome: "APPROVED" | "REJECTED"; decidedAt: string };

export type TowerReviewState =
  | { status: "UNAVAILABLE" }
  | { status: "REVIEW"; eligibility: TowerVoterEligibility; eligibleFrom: string | null; cards: TowerReviewCard[]; results: TowerReviewResult[] };

const MAX_CARDS = 30;

export async function getTowerReviewState(input: { communityId: string; userId: string; now?: Date }): Promise<TowerReviewState> {
  const { communityId, userId } = input;
  const now = input.now ?? new Date();
  if (process.env.TOWER_CHALLENGES_ENABLED !== "true") return { status: "UNAVAILABLE" };
  const [community, membership] = await Promise.all([
    prisma.community.findUnique({ where: { id: communityId }, select: { status: true, towerChallengesEnabled: true, discordGuildId: true } }),
    prisma.membership.findUnique({ where: { communityId_userId: { communityId, userId } }, select: { status: true, joinedAt: true } }),
  ]);
  if (community?.status !== "ACTIVE" || !community.towerChallengesEnabled || membership?.status !== "ACTIVE") return { status: "UNAVAILABLE" };
  const scopedDb = scopedPrisma({ communityIds: [communityId], includesDefault: false });
  const eligibility = towerVoterEligibility({ status: membership.status, joinedAt: membership.joinedAt, now });
  const open = await scopedDb.towerChallengeAttempt.findMany({
    where: { communityId, status: "SUBMITTED", submittedAt: { not: null }, userId: { not: userId }, archivedAt: null, participants: { none: { userId } } },
    orderBy: [{ submittedAt: "asc" }, { id: "asc" }], take: MAX_CARDS,
    select: { id: true, title: true, instructions: true, proofText: true, proofChannelId: true, proofMessageId: true, proofImages: true,
      submittedAt: true, voteExtendedAt: true, user: { select: { discordName: true } }, votes: { where: { userId }, select: { approve: true } } },
  });
  const cards: TowerReviewCard[] = [];
  for (const attempt of open) {
    if (!attempt.submittedAt) continue;
    const endsAt = challengeVoteDeadline(attempt.submittedAt, attempt.voteExtendedAt !== null);
    // Dernière chance : sans prolongation, le vote reste ouvert jusqu'à 48 h (la prolongation se pose au premier vote sans quorum).
    if (now.getTime() >= challengeVoteDeadline(attempt.submittedAt, true).getTime()) continue;
    const imageCount = isTowerSiteProof(attempt.proofMessageId) ? parseTowerProofImages(attempt.proofImages).length : 0;
    cards.push({
      id: attempt.id, title: attempt.title, instructions: attempt.instructions,
      playerName: publicPlayerName(attempt.user.discordName), proofText: attempt.proofText, imageCount,
      discordProofHref: community.discordGuildId && attempt.proofChannelId && attempt.proofMessageId && !isTowerSiteProof(attempt.proofMessageId)
        ? `https://discord.com/channels/${community.discordGuildId}/${attempt.proofChannelId}/${attempt.proofMessageId}` : null,
      endsAt: endsAt.toISOString(), myVote: attempt.votes[0]?.approve ?? null,
    });
  }
  const since = new Date(now.getTime() - HISTORY_VISIBILITY_WINDOW_DAYS * 86_400_000);
  const closed = await scopedDb.towerChallengeAttempt.findMany({
    where: { communityId, teamId: null, archivedAt: null, OR: [{ status: "APPROVED", rewardedAt: { gte: since } }, { status: "REJECTED", rejectedAt: { gte: since } }] },
    orderBy: { id: "desc" }, take: 40,
    select: { id: true, title: true, status: true, rewardedAt: true, rejectedAt: true, submittedAt: true, user: { select: { discordName: true } } },
  });
  const results = closed.flatMap(attempt => {
    const decidedAt = attempt.status === "APPROVED" ? attempt.rewardedAt : attempt.rejectedAt;
    // Seuls les défis passés par un vote (une preuve déposée) ; les défis validés automatiquement par Steam n'ont pas de vote.
    if (!decidedAt || !attempt.submittedAt) return [];
    return [{ id: attempt.id, title: attempt.title, playerName: publicPlayerName(attempt.user.discordName),
      outcome: attempt.status as "APPROVED" | "REJECTED", decidedAt: decidedAt.toISOString() }];
  }).sort((a, b) => b.decidedAt.localeCompare(a.decidedAt)).slice(0, 5);
  const eligibleFrom = eligibility === "TOO_RECENT" && membership.joinedAt
    ? new Date(membership.joinedAt.getTime() + TOWER_VOTER_MIN_TENURE_MS).toISOString() : null;
  return { status: "REVIEW", eligibility, eligibleFrom, cards, results };
}

/** Nombre de preuves que le lecteur peut encore juger (éligible et pas encore voté), 0 sinon. */
export async function countTowerVotesWaiting(input: { communityId: string; userId: string; now?: Date }): Promise<number> {
  const state = await getTowerReviewState(input);
  if (state.status !== "REVIEW" || state.eligibility !== "ELIGIBLE") return 0;
  return state.cards.filter(card => card.myVote === null).length;
}

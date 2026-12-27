"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/current-user";
import { isVotingOpen } from "@/lib/sessions";
import { canAccessSession } from "@/lib/session-access";
import { enqueueSessionGamePing } from "@/lib/session-announce";
import { awardXp } from "@/lib/xp-actions";
import { XP_AMOUNTS } from "@/lib/xp";
import { checkVotesCastBadges } from "@/lib/badges";
import { isProposalLimitReached, PROPOSAL_LIMIT_MESSAGE } from "@/lib/session-proposal-limit";
import { checkRateLimit, RATE_LIMIT_ERROR_KEY } from "@/lib/rate-limit";
import {
  sessionGameRefSchema,
  sessionProposalRefSchema,
  toggleVoteSchema,
} from "@/lib/validations";

export interface ProposeGameResult {
  ok: boolean;
  error?: string;
}

/**
 * Renvoie `{ ok: true }` pour tous les cas historiques (y compris les refus silencieux : limite de débit, accès refusé, jeu déjà
 * proposé), pour que `ProposeGameForm` affiche le même message qu'avant. Seul le plafond de propositions par soirée
 * (`MAX_PROPOSALS_PER_SESSION`, audit 1.10) renvoie `{ ok: false, error }` avec un message français.
 */
export async function proposeGame(formData: FormData): Promise<ProposeGameResult> {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (!checkRateLimit(user.id, "proposeGame")) return { ok: true };

  const input = sessionGameRefSchema.safeParse({
    sessionId: String(formData.get("sessionId") ?? ""),
    gameId: String(formData.get("gameId") ?? ""),
  });
  if (!input.success) return { ok: true };
  const { sessionId, gameId } = input.data;

  const session = await prisma.session.findUnique({
    where: { id: sessionId },
    select: { status: true, date: true, votingDeadline: true, announceViaBot: true, communityId: true },
  });
  if (!session || !isVotingOpen(session)) return { ok: true };
  // Confidentialité des soirées — proposer un jeu est réservé au créateur
  // et aux invités actifs, jamais à un pote non invité (id de session
  // valide mais forgé). Vérifié APRÈS le chargement ci-dessus (même
  // `sessionId` déjà validé), jamais avant une lecture qui exposerait la
  // moindre donnée à un non-autorisé.
  if (!(await canAccessSession(user.id, sessionId))) return { ok: true };

  try {
    // Plafond de propositions (audit 1.10) : la ligne de la soirée est verrouillée le temps du décompte et de l'insertion,
    // sinon deux ajouts simultanés liraient « 9 » et en inscriraient chacun un (11 propositions).
    const limitReached = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Session" WHERE id = ${sessionId} FOR UPDATE`;
      if (isProposalLimitReached(await tx.proposal.count({ where: { sessionId } }))) return true;
      await tx.proposal.create({
        data: { sessionId, gameId, proposedById: user.id },
      });
      // B01 : une soirée ouverte sans jeu ne pouvait pas être pingée ; ce jeu unique rend le ping du rôle possible
      // (sans effet s'il y a plusieurs jeux, une soirée privée ou aucun abonné ; idempotent).
      if (session.announceViaBot) await enqueueSessionGamePing(sessionId, tx, session.communityId);
      return false;
    });
    if (limitReached) return { ok: false, error: PROPOSAL_LIMIT_MESSAGE };
  } catch {
    // Contrainte unique (sessionId, gameId) : déjà proposé, on ignore.
  }

  revalidatePath(`/sessions/${sessionId}`);
  return { ok: true };
}

export interface ToggleVoteResult {
  ok: boolean;
  error?: string;
}

/**
 * Renvoie un résultat (au lieu d'un simple `void`) depuis PR "Rate
 * limiting" : `VoteButton.tsx` fait une mise à jour optimiste avant
 * d'appeler cette action, elle doit pouvoir la défaire si la requête est
 * refusée (rate limit) plutôt que de laisser le bouton mentir sur l'état
 * réel du vote.
 */
export async function toggleVote(formData: FormData): Promise<ToggleVoteResult> {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (!checkRateLimit(user.id, "toggleVote")) {
    return { ok: false, error: RATE_LIMIT_ERROR_KEY };
  }

  const input = toggleVoteSchema.safeParse({
    proposalId: String(formData.get("proposalId") ?? ""),
  });
  if (!input.success) return { ok: true };
  const { proposalId } = input.data;

  // Fix bug remonté (vote inter-session) — la session vient UNIQUEMENT de
  // `Proposal.sessionId`, jamais d'un champ transmis par le client (qui
  // n'existe plus, cf. `toggleVoteSchema`) : voter avec un `proposalId`
  // valide vote toujours sur SA propre session, impossible d'associer une
  // proposition d'une autre session (potentiellement fermée) en la
  // faisant passer pour ouverte.
  const proposal = await prisma.proposal.findUnique({
    where: { id: proposalId },
    select: {
      sessionId: true,
      session: { select: { communityId: true, createdAt: true, status: true, date: true, votingDeadline: true } },
    },
  });
  if (!proposal || !isVotingOpen(proposal.session)) return { ok: true };
  const sessionId = proposal.sessionId;
  // Confidentialité des soirées — voter est réservé au créateur et aux
  // invités actifs de la session propriétaire de cette proposition.
  if (!(await canAccessSession(user.id, sessionId))) return { ok: true };

  const existing = await prisma.vote.findUnique({
    where: { proposalId_userId: { proposalId, userId: user.id } },
  });

  // Double envoi ou deux onglets (#1169) : l'écran dit l'état voulu (`voted`), répéter la même demande ne défait donc rien ; sans ce champ,
  // on bascule. `deleteMany` et `skipDuplicates` : des requêtes simultanées qui lisent le même état ne donnent plus d'erreur 500.
  const wanted = formData.get("voted");
  if (wanted === "false" || (wanted !== "true" && existing)) {
    await prisma.vote.deleteMany({ where: { proposalId, userId: user.id } });
  } else if (!existing && (await prisma.vote.createMany({ data: [{ proposalId, userId: user.id }], skipDuplicates: true })).count) {
    // sourceId = proposalId (pas l'id du Vote) : un aller-retour
    // vote/dévote/revote sur la MÊME proposition ne doit pas re-créditer
    // l'XP à chaque fois (la contrainte unique sur XpEvent l'empêche déjà
    // via awardXp) ; voter sur une AUTRE proposition, en revanche, reste
    // une nouvelle action légitime.
    // `voteSession` : plafond de gains VOTE par membre et par soirée (audit 1.10, `VOTE_XP_CAP_PER_SESSION`) ; le vote reste
    // enregistré même quand le plafond est atteint, seule l'XP n'est plus versée.
    await awardXp(user.id, proposal.session.communityId, "VOTE", proposalId, XP_AMOUNTS.VOTE, {
      voteSession: { id: sessionId, createdAt: proposal.session.createdAt },
    });
    await checkVotesCastBadges(user.id, proposal.session.communityId);
  }

  revalidatePath(`/sessions/${sessionId}`);
  return { ok: true };
}

/**
 * Retrait d'une proposition par son propre auteur — réservé à
 * `proposedById`, PAS au créateur de la session (qui gère la session dans
 * son ensemble via la suppression, mais n'a pas à retirer les propositions
 * des autres). Cascade automatique sur les votes via le schéma
 * (`onDelete: Cascade` sur `Vote.proposal`). Restreint au vote encore
 * ouvert, comme `proposeGame`/`toggleVote` : retirer une proposition après
 * clôture n'a pas d'effet utile (le gagnant est déjà figé dans
 * `Session.decidedGameId`, indépendant de la ligne `Proposal`).
 */
export async function withdrawProposalAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (!checkRateLimit(user.id, "withdrawProposal")) return;

  const input = sessionProposalRefSchema.safeParse({
    proposalId: String(formData.get("proposalId") ?? ""),
    sessionId: String(formData.get("sessionId") ?? ""),
  });
  if (!input.success) return;
  const { proposalId, sessionId } = input.data;

  const session = await prisma.session.findUnique({
    where: { id: sessionId },
    select: { status: true, date: true, votingDeadline: true },
  });
  if (!session || !isVotingOpen(session)) return;
  if (!(await canAccessSession(user.id, sessionId))) return;

  const proposal = await prisma.proposal.findUnique({
    where: { id: proposalId },
    select: { sessionId: true, proposedById: true },
  });
  if (
    !proposal ||
    proposal.sessionId !== sessionId ||
    proposal.proposedById !== user.id
  )
    return;

  await prisma.proposal.delete({ where: { id: proposalId } });
  revalidatePath(`/sessions/${sessionId}`);
}

import Link from "next/link";
import Image from "next/image";
import { canManageSession, canViewSessionPreview } from "@/lib/session-visibility";
import { notFound, redirect } from "next/navigation";
import { SessionChronicle } from "@/components/SessionChronicle";
import { isSessionChroniclesEnabled } from "@/lib/session-chronicle-input";
import type { Prisma } from "@prisma/client";
import { getCurrentUser } from "@/lib/current-user";
import { requireCommunityChosen } from "@/lib/community-picker";
import { prisma } from "@/lib/prisma";
import { uniqueGameOptions } from "@/lib/game-search";
import {
  closeSessionIfDue,
  getProposalAvailability,
  isVotingOpen,
  votingClosesAt,
} from "@/lib/sessions";
import { describeMissingPlayers } from "@/lib/proposal-availability";
import {
  finalizeSuperlativeVotingIfDue,
  getWinningProposalParticipants,
} from "@/lib/superlative-voting";
import { getPronosticEligibleUsers } from "@/lib/pronostics";
import { getChatMessages } from "@/lib/chat";
import { getSessionAccessRole, listActiveInvites } from "@/lib/session-access";
import { getDiscoverableSessionPreview } from "@/lib/session-applications";
import { getSessionCancelReason } from "@/lib/session-announce";
import { DiscoverableSessionCard } from "@/components/sessions/DiscoverableSessions";
import { SESSION_STATUS_LABELS } from "@/lib/session-status";
import { formatDateTimeFr, toDateInputValue, toTimeInputValue } from "@/lib/wallclock";
import { SESSION_SCHEDULE_ERROR_MESSAGES } from "@/lib/session-schedule";
import { isSessionTooEarly, SESSION_TOO_EARLY_MESSAGE } from "@/lib/session-finish";
import { statsCommunityIdForSession } from "@/lib/community-stats";
import { getMemberStats } from "@/lib/member-stats";
import { VotingCountdown } from "@/components/VotingCountdown";
import { getVotingState, votingBadgeLabel } from "@/lib/voting-state";
import { VoteButton } from "@/components/VoteButton";
import { VoterAvatars } from "@/components/VoterAvatars";
import { VetoButton } from "@/components/VetoButton";
import { isVoteVetoEnabled } from "@/lib/session-veto";
import { loadSessionVetoes } from "@/lib/session-veto-db";
import { Avatar } from "@/components/ui/Avatar";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Stagger, StaggerItem } from "@/components/motion";
import { DeleteSessionDialog } from "@/components/DeleteSessionDialog";
import { CancelRecurringSessionsDialog } from "@/components/sessions/CancelRecurringSessionsDialog";
import { isRecurringSeriesCancellationEnabled } from "@/lib/session-recurrence";
import { EditSessionDialog } from "@/components/EditSessionDialog";
import { DrawSessionGameDialog } from "@/components/sessions/DrawSessionGameDialog";
import { ConfirmSubmitButton } from "@/components/sessions/ConfirmSubmitButton";
import { WithdrawProposalDialog } from "@/components/WithdrawProposalDialog";
import { ProposeGameForm } from "@/components/ProposeGameForm";
import { PronosticForm } from "@/components/PronosticForm";
import { XpBetForm } from "@/components/XpBetForm";
import { ChatMessages } from "@/components/chat/ChatMessages";
import {
  cancelSessionAction,
  chooseSessionGameAction,
  closeSessionAction,
  markSessionDoneAction,
  resendDiscordAction,
} from "../actions/session-lifecycle";
import { pageMetadata } from "@/lib/page-title";
import { readSessionSeats } from "@/lib/session-seats";
import { wallClockNow } from "@/lib/wallclock";
import { SessionSeatsPanel } from "@/components/sessions/SessionSeatsPanel";
import { resolveVoiceChannelUrl } from "@/lib/community-channels";
import { SessionRatingForm } from "@/components/sessions/SessionRatingForm";
import { getScopedPrisma } from "@/lib/community-scoped-client";
import { GameWarnings } from "@/components/GameWarnings";

import { readSessionPreparation } from "@/lib/session-preparation";
import { SessionPreparationPanel } from "@/components/sessions/SessionPreparationPanel";
import { SessionGallery } from "@/components/sessions/SessionGallery";
import { SessionPhotosLink } from "@/components/sessions/SessionPhotosLink";
import { discordPhotosChannelUrl } from "@/lib/discord-photos-channel";
import { isSessionVideoEnabled } from "@/lib/session-gallery";
import { canManageSessionContent } from "@/lib/session-content-access";
import { readSessionVoicePresence } from "@/lib/session-voice-presence";
import { isLaunchTextsEnabled, shouldShowSessionGallery, shouldShowVoicePresence } from "@/lib/launch-texts";
import { SessionVoicePresencePanel } from "@/components/sessions/SessionVoicePresencePanel";
import { plural } from "@/lib/plural";
import { privateMediaToken } from "@/lib/media-store";

export const metadata = pageMetadata("Soirée");

const DISCORD_MESSAGES: Record<string, { text: string; tone: "warning" | "accent" }> = {
  // Texte volontairement générique ("l'action") : ce même statut couvre la
  // création, la clôture, la modification et le renvoi manuel de session —
  // plusieurs contextes différents qui redirigent tous ici avec
  // `?discord=echec|envoye`.
  echec: {
    text: "L'action a bien été enregistrée, mais l'envoi Discord a échoué.",
    tone: "warning",
  },
  envoye: { text: "Message envoyé dans Discord.", tone: "accent" },
  // Chantier confidentialité des soirées — renvoi manuel refusé
  // explicitement : ce salon Discord est public, aucun mécanisme privé
  // n'existe pour ce chemin (voir WEBHOOK_ANNOUNCE_DISABLED_FOR_PRIVACY,
  // src/lib/discord.ts).
  desactive: {
    text: "Renvoi désactivé — ce salon Discord est public, la confidentialité des soirées empêche d'y republier quoi que ce soit.",
    tone: "warning",
  },
};

export default async function SessionDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ discord?: string; deadline?: string; error?: string; chronicle?: string; gallery?: string; voice?: string; cloture?: string }>;
}) {
  const { id } = await params;
  const returnTo = `/sessions/${encodeURIComponent(id)}`;
  const user = await getCurrentUser({ allowCommunitySelection: true });
  if (!user) redirect(`/?redirect=${encodeURIComponent(returnTo)}`);
  await requireCommunityChosen(user.id, returnTo);

  const { discord, deadline, error, chronicle, gallery, voice, cloture } = await searchParams;
  const discordMessage = discord ? DISCORD_MESSAGES[discord] : null;
  const deadlineAdjusted = deadline === "ajustee";
  const errorMessage = error === "soiree_a_venir"
    ? SESSION_TOO_EARLY_MESSAGE
    : error ? SESSION_SCHEDULE_ERROR_MESSAGES[error] : null;

  await closeSessionIfDue(id);
  await finalizeSuperlativeVotingIfDue(id);

  const session = await prisma.session.findUnique({
    where: { id },
    include: {
      decidedGame: true,
      proposals: {
        include: { game: true, votes: { include: { user: true } }, proposedBy: true },
        orderBy: { createdAt: "asc" },
      },
      results: { select: { id: true }, take: 1 },
    },
  });
  if (!session) notFound();

  // Confidentialité des soirées — indiscernable d'une soirée inexistante
  // pour un utilisateur non autorisé (même `notFound()`, jamais un message
  // "tu n'es pas invité" qui confirmerait son existence). Voir
  // src/lib/session-access.ts, source de vérité unique.
  const accessRole = await getSessionAccessRole(user.id, session.id);
  if (!accessRole) {
    // Lien direct d'une soirée PUBLIQUE ou SUR CANDIDATURE : consultable par tout
    // membre de la communauté, avec les seules informations déjà exposées dans
    // « Soirées ouvertes » et les commandes pour rejoindre/candidater. Une PRIVÉE
    // (ou le flag éteint) reste indiscernable d'une soirée inexistante.
    if (!canViewSessionPreview(session.visibility)) notFound();
    const preview = await getDiscoverableSessionPreview(user.id, session.id);
    if (!preview) notFound();
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
        <div>
          <Link href="/sessions" className="text-sm text-muted hover:text-foreground hover:underline">
            ← Soirées
          </Link>
          <h1 className={`mt-2 text-xl font-semibold text-foreground sm:text-2xl ${session.name ? "" : "first-letter:uppercase"}`}>
            {session.name ?? formatDateTimeFr(session.date)}
          </h1>
          {session.name && <p className="mt-1 text-sm first-letter:uppercase text-muted">{formatDateTimeFr(session.date)}</p>}
          <p className="mt-3 text-sm text-muted">
            {preview.visibility === "PUBLIC"
              ? "Soirée publique — rejoins-la pour accéder à son contenu."
              : "Soirée sur candidature — candidate pour y accéder une fois accepté·e."}
          </p>
        </div>
        <DiscoverableSessionCard session={preview} />
      </div>
    );
  }
  const cancellationReason = session.status === "CANCELLED" ? await getSessionCancelReason(session) : null;
  const voicePresence = await readSessionVoicePresence(session.id, user.id);
  const galleryCommunityId = await statsCommunityIdForSession(session.communityId);
  const galleryCommunity = await prisma.community.findUnique({ where: { id: galleryCommunityId }, select: { sessionGalleryEnabled: true } });
  const galleryEnabled = galleryCommunity?.sessionGalleryEnabled ?? false;
  const galleryStorageReady = !!privateMediaToken();
  const launchTexts = isLaunchTextsEnabled();
  const galleryVideosEnabled = isSessionVideoEnabled();
  const canManageContent = await canManageSessionContent(user.id, session.id);
  const galleryImages = galleryEnabled && galleryStorageReady
    ? await prisma.sessionGalleryMedia.findMany({
        where: { sessionId: session.id, ...(galleryVideosEnabled ? {} : { mimeType: { not: "video/mp4" } }) },
        orderBy: { createdAt: "asc" },
        select: { id: true, uploadedById: true, mimeType: true, createdAt: true },
      })
    : [];
  let ratingSummary: { average: number | null; count: number; own: number | null } | null = null;
  if (session.status === "DONE") {
    const scopedDb = await getScopedPrisma(user.id);
    const where = { sessionId: session.id, communityId: session.communityId };
    const [aggregate, ownRating] = await Promise.all([
      scopedDb.sessionRating.aggregate({ where, _avg: { rating: true }, _count: { _all: true } }),
      scopedDb.sessionRating.findFirst({ where: { ...where, userId: user.id }, select: { rating: true } }),
    ]);
    ratingSummary = { average: aggregate._avg.rating, count: aggregate._count._all, own: ownRating?.rating ?? null };
  }
  const voiceChannelUrl = ["VOTING", "SCHEDULED"].includes(session.status)
    ? await resolveVoiceChannelUrl(session.communityId)
    : null;
  const seatState = session.status === "SCHEDULED" ? await readSessionSeats(user.id, session.id) : null;
  const sessionProgress = await getMemberStats(user.id, await statsCommunityIdForSession(session.communityId));

  // Badge "🏆 Vote les superlatifs !" — même définition de participant que
  // partout ailleurs dans le chantier (users ayant voté pour la
  // proposition gagnante).
  let needsSuperlativeVote = false;
  if (
    session.status === "DONE" &&
    session.decidedGameId &&
    !session.superlativeVotingClosed
  ) {
    const superlativeParticipants = await getWinningProposalParticipants(
      session.id,
      session.decidedGameId
    );
    if (superlativeParticipants.some((p) => p.id === user.id)) {
      const alreadyVoted = await prisma.superlativeVote.count({
        where: { sessionId: session.id, voterUserId: user.id },
      });
      needsSuperlativeVote = alreadyVoted === 0;
    }
  }

  const preparation = await readSessionPreparation(user.id, session.id);

  // Sprint 4 — Pronostics + Paris d'XP, ouverts pendant que la soirée est
  // `SCHEDULED` (mêmes participants éligibles que le futur vote de
  // superlatifs) ; révélés une fois `DONE` ET les superlatifs clôturés
  // (`superlativeVotingClosed`), pour ne jamais montrer un résultat avant
  // que le "carry" de la soirée soit connu.
  let pronosticData: {
    participants: { id: string; discordName: string; discordAvatar: string | null }[];
    isParticipant: boolean;
    alreadySubmitted: boolean;
    submittedCount: number;
    placedBet: { amount: number; targetName: string } | null;
  } | null = null;
  let revealData: {
    pronostics: { voterName: string; predictedName: string; correct: boolean | null }[];
    bets: { voterName: string; targetName: string; amount: number; won: boolean | null }[];
  } | null = null;

  if (session.status === "SCHEDULED" && session.decidedGameId) {
    const participants = await getPronosticEligibleUsers(session.id, session.decidedGameId);
    const isParticipant = participants.some((p) => p.id === user.id);
    if (isParticipant) {
      const scopedDb = await getScopedPrisma(user.id);
      const [ownPronostic, submittedCount, ownBet] = await Promise.all([
        prisma.pronostic.findUnique({
          where: { sessionId_voterId: { sessionId: session.id, voterId: user.id } },
        }),
        prisma.pronostic.count({ where: { sessionId: session.id } }),
        scopedDb.xpBet.findFirst({
          where: { sessionId: session.id, voterId: user.id },
          select: { amount: true, target: { select: { discordName: true } } },
        }),
      ]);
      pronosticData = {
        participants: participants.map((p) => ({
          id: p.id,
          discordName: p.discordName,
          discordAvatar: p.discordAvatar,
        })),
        isParticipant,
        alreadySubmitted: ownPronostic !== null,
        submittedCount,
        placedBet: ownBet && { amount: ownBet.amount, targetName: ownBet.target.discordName },
      };
    }
  }

  if (session.status === "DONE" && session.superlativeVotingClosed) {
    const [pronostics, bets] = await Promise.all([
      prisma.pronostic.findMany({
        where: { sessionId: session.id },
        include: { voter: true, predictedUser: true },
      }),
      prisma.xpBet.findMany({
        where: { sessionId: session.id },
        include: { voter: true, target: true },
      }),
    ]);
    if (pronostics.length > 0 || bets.length > 0) {
      revealData = {
        pronostics: pronostics.map((p) => ({
          voterName: p.voter.discordName,
          predictedName: p.predictedUser.discordName,
          correct: p.correct,
        })),
        bets: bets.map((b) => ({
          voterName: b.voter.discordName,
          targetName: b.target.discordName,
          amount: b.amount,
          won: b.won,
        })),
      };
    }
  }

  // Amélioration des features existantes, PR-B (récap visuel) — participants
  // de la soirée (via `SessionResult`, seule source qui liste qui a
  // effectivement joué, indépendamment des votes/propositions) et
  // récompenses de superlatifs propres à CETTE soirée (par opposition à
  // `SuperlativesWonGrid` sur /profil qui agrège tout l'historique d'un
  // seul user). Les récompenses attendent `superlativeVotingClosed` comme
  // `revealData` ci-dessus, pour ne jamais montrer un gagnant avant que le
  // vote de superlatifs soit clos.
  let sessionParticipants: Prisma.SessionResultGetPayload<{ include: { user: true } }>[] = [];
  let sessionAwards: Prisma.SuperlativeAwardGetPayload<{
    include: { category: true; winner: true };
  }>[] = [];
  if (session.status === "DONE") {
    [sessionParticipants, sessionAwards] = await Promise.all([
      prisma.sessionResult.findMany({
        where: { sessionId: session.id },
        include: { user: true },
        orderBy: { placement: "asc" },
      }),
      session.superlativeVotingClosed
        ? prisma.superlativeAward.findMany({
            where: { sessionId: session.id },
            include: { category: true, winner: true },
          })
        : Promise.resolve([]),
    ]);
  }
  const hasRecap =
    session.status === "DONE" &&
    (sessionParticipants.length > 0 ||
      sessionAwards.length > 0 ||
      (revealData !== null && (revealData.pronostics.length > 0 || revealData.bets.length > 0)));

  const availability = await getProposalAvailability(
    session.date,
    session.proposals.map((p) => p.game),
    session.communityId,
    session.id
  );

  const votingOpen = isVotingOpen(session);
  const vetoes = await loadSessionVetoes(session.id, session.communityId);

  const proposedGameIds = session.proposals.map((p) => p.gameId);
  // Même dédoublonnage que la bibliothèque (`uniqueGameOptions`) : un jeu présent en fiche Steam et en
  // fiche IGDB n'est suggéré qu'une fois. Ordre stable (nom puis id).
  const availableGames = votingOpen
    ? uniqueGameOptions(
        await prisma.game.findMany({
          where: {
            userGames: { some: { owned: true } },
            id: { notIn: proposedGameIds },
          },
          orderBy: [{ name: "asc" }, { id: "asc" }],
        })
      )
    : [];

  const status = SESSION_STATUS_LABELS[session.status];
  // Modifier/supprimer/clôturer manuellement/annuler sont réservés au
  // créateur — les autres membres du groupe proposent, votent, et
  // consultent la session normalement. La clôture automatique
  // (`closeSessionIfDue`, appelée juste au-dessus) reste ouverte à tous :
  // elle se déclenche à la lecture, sans bouton, donc sans notion de "qui
  // clique".
  const isCreator = accessRole === "creator";
  // Modifier n'a de sens que pour une soirée pas encore figée — pas pour
  // une session DONE (déjà jouée) ou CANCELLED (rien à reprogrammer).
  const canEdit = session.status === "VOTING" || session.status === "SCHEDULED";
  const tooEarlyToFinish = isSessionTooEarly(session.date);

  // V2 — remplace le lien "🎰 Roulette" cassé (renvoyait vers le
  // formulaire générique de création d'une roulette, obligeant à
  // ressaisir la date et resélectionner les invités). Aperçu des jeux
  // ÉLIGIBLES pour `DrawSessionGameDialog` — RÉUTILISE `availability`
  // déjà calculée ci-dessus (même source que le badge "JOUABLE" affiché
  // sur chaque proposition plus bas), purement informatif côté client :
  // le serveur relit/recalcule tout au moment de la confirmation
  // (`drawSessionGame`, sessions.ts), jamais ce qui décide le résultat.
  const drawCandidates =
    session.status === "VOTING" && isCreator
      ? session.proposals
          .filter((p) => availability.get(p.gameId)?.jouable)
          .map((p) => ({ id: p.gameId, name: p.game.name, coverUrl: p.game.coverUrl }))
      : [];
  let drawGroupLabel = "";
  if (session.status === "VOTING" && isCreator) {
    const activeInvites = await listActiveInvites(session.id);
    drawGroupLabel =
      activeInvites.length === 0
        ? "Toi seul(e) pour l'instant"
        : `Toi + ${activeInvites.map((i) => i.user.discordName).join(", ")}`;
  }

  // Même règle que la clôture : des jeux proposés mais aucun jouable (ni vétoé) = soirée annulée, sans retour.
  const candidates = session.proposals.filter(
    (p) => availability.get(p.gameId)?.jouable && !vetoes.some((v) => v.proposalId === p.id)
  );
  const closingCancels = session.proposals.length > 0 && candidates.length === 0;
  // B03 / #1235 : l'organisateur choisit après la fin du vote, ou dès qu'il a demandé la clôture.
  const votingOver = session.status === "VOTING" && votingClosesAt(session) <= wallClockNow();
  const mustChoose =
    session.status === "VOTING" &&
    isCreator &&
    candidates.every((p) => p.votes.length === 0) &&
    (votingOver || (cloture === "choose_game" && candidates.length > 1) || (cloture === "confirm_cancel" && session.proposals.length === 0));

  // Sprint 5 (Chat in-app) — canal dédié à cette soirée.
  const chatMessages = await getChatMessages(session.id, user.id);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <div>
        <Link href="/sessions" className="text-sm text-muted hover:text-foreground hover:underline">
          ← Soirées
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className={`text-xl font-semibold text-foreground sm:text-2xl ${session.name ? "" : "first-letter:uppercase"}`}>
            {session.name ?? formatDateTimeFr(session.date)}
          </h1>
          <span
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${status.className}`}
          >
            {session.status === "VOTING"
              ? votingBadgeLabel(
                  getVotingState({
                    closesAtMs: votingClosesAt(session).getTime(),
                    nowMs: wallClockNow().getTime(),
                    proposalCount: session.proposals.length,
                  })
                )
              : status.label}
          </span>
        </div>
        {session.name && <p className="mt-1 text-sm first-letter:uppercase text-muted">{formatDateTimeFr(session.date)}</p>}
        {voiceChannelUrl && (
          <a className="mt-3 inline-flex min-h-11 items-center rounded-lg bg-accent px-4 py-2 font-medium text-background hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" href={voiceChannelUrl} target="_blank" rel="noopener noreferrer">
            Rejoindre le vocal (ouvre Discord)
          </a>
        )}
        {session.status === "VOTING" && (
          <VotingCountdown
            deadline={votingClosesAt(session).toISOString()}
            proposalCount={session.proposals.length}
          />
        )}
      </div>

      {errorMessage && (
        <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          {errorMessage}
        </p>
      )}

      {session.decidedGame && <GameWarnings game={session.decidedGame} />}
      {session.status === "DONE" && isSessionChroniclesEnabled() && <SessionChronicle sessionId={session.id} text={session.chronicle} canEdit={canManageContent} result={chronicle} />}
      {ratingSummary && (
        <section aria-label="Note de la soirée" className="rounded-xl border border-border bg-card p-4">
          <p className="mb-3 text-sm text-muted">
            {ratingSummary.count > 0
              ? `Satisfaction moyenne : ${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(ratingSummary.average!)} / 5 (${ratingSummary.count} ${ratingSummary.count === 1 ? "note" : "notes"})`
              : "Pas encore de note pour cette soirée."}
          </p>
          <SessionRatingForm sessionId={session.id} rating={ratingSummary.own} />
        </section>
      )}
      {seatState && <SessionSeatsPanel sessionId={session.id} userId={user.id} isCreator={accessRole === "creator"} open={session.date > wallClockNow()} capacity={seatState.attendanceCapacity} maxPlayers={session.decidedGame?.maxPlayers ?? null} seats={seatState.seats} />}
      {voicePresence && shouldShowVoicePresence(voicePresence, launchTexts) && <SessionVoicePresencePanel sessionId={session.id} presence={voicePresence} result={voice} />}

      {deadlineAdjusted && (
        <p className="rounded-lg bg-warning/10 p-3 text-sm text-warning">
          L&apos;heure limite de vote que tu avais choisie était déjà
          passée (ou trop proche de l&apos;heure de la session) — elle a
          été automatiquement décalée à{" "}
          <strong>{formatDateTimeFr(votingClosesAt(session))}</strong> pour
          laisser un minimum de temps pour voter.
        </p>
      )}

      {discordMessage && (
        <p
          className={`rounded-lg p-3 text-sm ${
            discordMessage.tone === "warning"
              ? "bg-warning/10 text-warning"
              : "bg-accent/10 text-accent"
          }`}
        >
          {discordMessage.text}
        </p>
      )}

      {(session.status === "SCHEDULED" || session.status === "DONE") &&
        session.decidedGame && (
          <Card
            className={`flex items-center gap-4 ${
              session.status === "SCHEDULED" ? "border-accent/40 bg-accent/10" : ""
            }`}
          >
            {session.decidedGame.coverUrl && (
              <Image
                src={session.decidedGame.coverUrl}
                alt={session.decidedGame.name}
                width={56}
                height={75}
                className="rounded object-cover"
              />
            )}
            <div>
              <p
                className={
                  session.status === "SCHEDULED"
                    ? "text-sm text-accent"
                    : "text-sm text-muted"
                }
              >
                {session.status === "SCHEDULED" ? "Jeu retenu" : "Jeu joué"}
              </p>
              <p className="font-semibold text-foreground">
                {session.decidedGame.name}
              </p>
            </div>
          </Card>
        )}

      {pronosticData && (
        <Card className="flex flex-col gap-4">
          <div>
            <h2 className="font-semibold text-foreground">🔮 Qui va faire la différence ?</h2>
            <p className="text-xs text-muted">
              {pronosticData.submittedCount}/{pronosticData.participants.length} ont
              pronostiqué. Résultat révélé après la soirée.
            </p>
          </div>
          <PronosticForm
            sessionId={session.id}
            voterId={user.id}
            participants={pronosticData.participants}
            initialAlreadySubmitted={pronosticData.alreadySubmitted}
          />

          <div className="border-t border-border pt-4">
            <h2 className="font-semibold text-foreground">🎲 Paris</h2>
            <p className="mb-3 text-xs text-muted">
              Mise de l&apos;XP sur qui fera la différence — double ou rien.
            </p>
            <XpBetForm
              sessionId={session.id}
              voterId={user.id}
              xpBalance={sessionProgress.xpBalance}
              targets={pronosticData.participants}
              placedBet={pronosticData.placedBet}
            />
          </div>
        </Card>
      )}

      {hasRecap && (
        <Card className="flex flex-col gap-4">
          <h2 className="font-semibold text-foreground">📋 Récap</h2>

          {session.decidedGame && (
            <div className="flex items-center gap-3">
              {session.decidedGame.coverUrl && (
                <Image
                  src={session.decidedGame.coverUrl}
                  alt={session.decidedGame.name}
                  width={44}
                  height={59}
                  className="shrink-0 rounded object-cover"
                />
              )}
              <p className="font-medium text-foreground">{session.decidedGame.name}</p>
            </div>
          )}

          {sessionParticipants.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-medium text-muted">
                {sessionParticipants.length} {plural(sessionParticipants.length, "participant")}
              </p>
              <div className="flex flex-wrap gap-2">
                {sessionParticipants.map((result) => (
                  <div
                    key={result.id}
                    className="flex items-center gap-1.5 rounded-full bg-surface-hover py-1 pr-3 pl-1"
                  >
                    <Avatar
                      src={result.user.discordAvatar}
                      alt={result.user.discordName}
                      size={24}
                      ringColor={result.user.color}
                    />
                    <span className="text-xs font-medium text-foreground">
                      {result.user.discordName}
                      {result.placement && (
                        <span className="text-muted"> · #{result.placement}</span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {sessionAwards.length > 0 && (
            <div className="border-t border-border pt-4">
              <p className="mb-2 text-xs font-medium text-muted">Récompenses</p>
              <ul className="flex flex-col gap-2">
                {sessionAwards.map((award) => (
                  <li key={award.id} className="flex items-center gap-2 text-sm">
                    <span className="text-lg" aria-hidden>
                      {award.category.icon}
                    </span>
                    <span className="text-foreground">
                      <span className="font-medium">{award.winner.discordName}</span>{" "}
                      <span className="text-muted">— {award.category.name}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {revealData && revealData.pronostics.length > 0 && (
            <div className="border-t border-border pt-4">
              <p className="mb-2 text-xs font-medium text-muted">🔮 Pronostics</p>
              <ul className="flex flex-col gap-1 text-sm">
                {revealData.pronostics.map((p, i) => (
                  <li key={i} className="flex items-center gap-2">
                    <span>{p.correct ? "✅" : "❌"}</span>
                    <span className="text-muted">
                      {p.voterName} avait prédit {p.predictedName}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {revealData && revealData.bets.length > 0 && (
            <div className="border-t border-border pt-4">
              <p className="mb-2 text-xs font-medium text-muted">🎲 Paris</p>
              <ul className="flex flex-col gap-1 text-sm">
                {revealData.bets.map((b, i) => (
                  <li key={i} className="flex items-center gap-2">
                    <span>{b.won ? "✅" : "❌"}</span>
                    <span className="text-muted">
                      {b.voterName} a parié {b.amount} XP sur {b.targetName}
                      {b.won ? ` — +${b.amount * 2} XP` : " — perdu"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      )}

      {session.status === "CANCELLED" && (
        <Card>
          <p className="text-sm text-muted">Cette soirée a été annulée.</p>
          {cancellationReason && <p className="mt-2 text-sm text-muted">{cancellationReason}</p>}
        </Card>
      )}

      {(session.status === "SCHEDULED" ||
        session.status === "DONE" ||
        session.status === "CANCELLED") && (
        <form action={resendDiscordAction}>
          <input type="hidden" name="sessionId" value={session.id} />
          <Button type="submit" variant="secondary" size="sm">
            Renvoyer dans Discord
          </Button>
        </form>
      )}

      {/* B03 : à 0 vote, le jeu unique n'est retenu que s'il est jouable ; aucun jeu jouable annule avec motif. */}
      {cloture === "cancel_unconfirmed" && session.status === "VOTING" && isCreator && (
        <p role="status" className="rounded-lg bg-warning/10 p-3 text-sm text-warning">
          Rien n&apos;a changé : depuis l&apos;ouverture de la page, plus aucun jeu n&apos;a assez de joueurs. Clôture de nouveau pour confirmer l&apos;annulation de la soirée.
        </p>
      )}

      {mustChoose && (
        <Card className="flex flex-col gap-3">
          {session.proposals.length === 0 ? (
            <p role="status" className="text-sm text-muted">
              {votingOver ? "Le vote est terminé et aucun jeu n’a été proposé." : "Aucun jeu n’est proposé : le vote reste ouvert."} La soirée n&apos;est pas annulée automatiquement : propose un jeu, ou annule-la toi-même.
            </p>
          ) : (
            <>
              <p role="status" className="text-sm text-muted">
              {votingOver ? "Le vote est terminé sans aucun vote." : "Personne n’a encore voté."} Un seul jeu jouable est retenu automatiquement. S&apos;il en reste plusieurs, choisis celui à retenir ; si aucun n&apos;est jouable, la soirée est annulée avec son motif.
              </p>
              <div className="flex flex-wrap gap-3">
                {candidates.map((proposal) => (
                  <form key={proposal.id} action={chooseSessionGameAction}>
                    <input type="hidden" name="sessionId" value={session.id} />
                    <input type="hidden" name="gameId" value={proposal.gameId} />
                    <Button type="submit" size="sm">Retenir {proposal.game.name}</Button>
                  </form>
                ))}
              </div>
            </>
          )}
        </Card>
      )}

      {session.status === "VOTING" && isCreator && (
        <div className="flex flex-wrap gap-3">
          {canEdit && (
            <EditSessionDialog
              sessionId={session.id}
              dateValue={toDateInputValue(session.date)}
              timeValue={toTimeInputValue(session.date)}
              deadlineDateValue={toDateInputValue(votingClosesAt(session))}
              deadlineTimeValue={toTimeInputValue(votingClosesAt(session))}
            />
          )}
          <form action={closeSessionAction}>
            <input type="hidden" name="sessionId" value={session.id} />
            {closingCancels && <input type="hidden" name="confirmAnnulation" value="1" />}
            {closingCancels ? (
              <ConfirmSubmitButton
                variant="primary"
                message="Aucun jeu proposé n'a assez de joueurs, disponibles à ce créneau, qui le possèdent. Clôturer le vote annulera définitivement la soirée. Continuer ?"
              >
                Clôturer le vote maintenant
              </ConfirmSubmitButton>
            ) : (
              <Button type="submit" size="sm">
                Clôturer le vote maintenant
              </Button>
            )}
          </form>
          {/* V2 — remplace l'ancien lien vers le formulaire générique de
              création d'une roulette (bug remonté en test réel : obligeait
              à ressaisir la date et resélectionner les invités, au risque
              de créer une DEUXIÈME soirée). Tire désormais un jeu au sort
              DIRECTEMENT pour CETTE soirée — voir DrawSessionGameDialog. */}
          <DrawSessionGameDialog
            sessionId={session.id}
            sessionDateLabel={formatDateTimeFr(session.date)}
            groupLabel={drawGroupLabel}
            candidates={drawCandidates}
            soundEnabled={user.soundEnabled}
          />
          <form action={cancelSessionAction}>
            <input type="hidden" name="sessionId" value={session.id} />
            <ConfirmSubmitButton
              message={session.proposals.length === 0
                ? "Aucun jeu n'est proposé. Annuler définitivement cette soirée ?"
                : "Annuler définitivement cette soirée ?"}
            >
              Annuler la soirée
            </ConfirmSubmitButton>
          </form>
        </div>
      )}

      {session.status === "SCHEDULED" && isCreator && (
        <div className="flex flex-wrap gap-3">
          {canEdit && (
            <EditSessionDialog
              sessionId={session.id}
              dateValue={toDateInputValue(session.date)}
              timeValue={toTimeInputValue(session.date)}
              deadlineDateValue={toDateInputValue(votingClosesAt(session))}
              deadlineTimeValue={toTimeInputValue(votingClosesAt(session))}
            />
          )}
          {tooEarlyToFinish ? (
            <p className="w-full text-sm text-muted">{SESSION_TOO_EARLY_MESSAGE}</p>
          ) : (
            <form action={markSessionDoneAction}>
              <input type="hidden" name="sessionId" value={session.id} />
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-1 text-xs text-muted">
                  Durée jouée (minutes, facultatif)
                  <input name="playedMinutes" type="number" min={1} max={1440} step={1} inputMode="numeric" className="w-40 rounded-lg border border-border bg-background p-2 text-sm text-foreground" />
                </label>
                <Button type="submit" size="sm">Marquer comme terminée</Button>
              </div>
            </form>
          )}
          <form action={cancelSessionAction}>
            <input type="hidden" name="sessionId" value={session.id} />
            <Button type="submit" variant="destructive" size="sm">
              Annuler
            </Button>
          </form>
        </div>
      )}

      {session.status === "DONE" && isCreator && tooEarlyToFinish && session.results.length === 0 && (
        <p className="text-sm text-muted">{SESSION_TOO_EARLY_MESSAGE}</p>
      )}

      {session.status === "DONE" && isCreator && (!tooEarlyToFinish || session.results.length > 0) && (
        <div className="flex flex-wrap gap-3">
          <ButtonLink
            href={`/sessions/${session.id}/resultats`}
            variant="primary"
            size="sm"
          >
            {session.results.length > 0
              ? "Voir les résultats"
              : "🏆 Saisir les résultats"}
          </ButtonLink>
        </div>
      )}

      {session.status === "DONE" && session.decidedGame && (
        <div className="flex flex-wrap gap-3">
          <ButtonLink
            href={`/sessions/${session.id}/vote-superlatifs`}
            variant={needsSuperlativeVote ? "primary" : "secondary"}
            size="sm"
          >
            {needsSuperlativeVote
              ? "🏆 Vote les récompenses !"
              : "🏆 Récompenses"}
          </ButtonLink>
        </div>
      )}

      {isCreator && (
        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
          <span className="text-xs text-muted">
            Tu as créé cette soirée —
          </span>
          <ButtonLink href={`/sessions/${session.id}/invites`} variant="secondary" size="sm">
            👥 Gérer les invités
          </ButtonLink>
          <DeleteSessionDialog sessionId={session.id} hasThread={session.announceViaBot} />
          {isRecurringSeriesCancellationEnabled() && session.recurrenceGroupId && <CancelRecurringSessionsDialog sessionId={session.id} />}
        </div>
      )}

      {!isCreator && canManageSession(user.id, session) && (
        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
          <span className="text-xs text-muted">Tu coorganises cette soirée —</span>
          <ButtonLink href={`/sessions/${session.id}/invites`} variant="secondary" size="sm">
            👥 Gérer les invités et candidatures
          </ButtonLink>
        </div>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-foreground">
          Propositions
          {session.proposals.length > 0 && ` (${session.proposals.length})`}
        </h2>

        {session.proposals.length === 0 && (
          <Card>
            <p className="text-sm text-muted">
              Aucun jeu proposé pour l&apos;instant.
            </p>
          </Card>
        )}

        <Stagger className="flex flex-col gap-3">
          {session.proposals.map((proposal) => {
            const stats = availability.get(proposal.gameId);
            const availableCount = stats?.availableOwners.length ?? 0;
            const voted = proposal.votes.some((v) => v.userId === user.id);
            const proposalVetoes = vetoes.filter((v) => v.proposalId === proposal.id);
            const vetoedByMe = proposalVetoes.some((v) => v.userId === user.id);

            return (
              <StaggerItem key={proposal.id}>
                <Card className="flex flex-col gap-3">
                  <div className="flex items-start gap-3">
                    <Link
                      href={`/jeux/${proposal.gameId}`}
                      className="flex min-w-0 flex-1 items-start gap-3"
                    >
                      {proposal.game.coverUrl && (
                        <Image
                          src={proposal.game.coverUrl}
                          alt={proposal.game.name}
                          width={48}
                          height={64}
                          className="shrink-0 rounded object-cover"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-foreground hover:underline">
                          {proposal.game.name}
                        </p>
                        <p className="text-xs text-muted">
                          Proposé par {proposal.proposedBy.discordName} ·{" "}
                          {proposal.game.minPlayers ?? "?"}–
                          {proposal.game.maxPlayers ?? "?"} joueurs
                        </p>
                      </div>
                    </Link>
                    <Badge
                      tone={stats?.jouable && proposalVetoes.length === 0 ? "accent" : "neutral"}
                      glow={stats?.jouable && proposalVetoes.length === 0}
                      animate
                    >
                      {proposalVetoes.length > 0
                        ? "VETOÉ"
                        : stats?.jouable
                          ? "JOUABLE"
                          : "PAS ASSEZ DE JOUEURS"}
                    </Badge>
                  </div>

                  <GameWarnings game={proposal.game} />
                  <p className="text-sm text-muted">
                    {availableCount} {plural(availableCount, "dispo")} et
                    possède le jeu
                    {availableCount > 0 && (
                      <>
                        {" : "}
                        {stats!.availableOwners
                          .map((o) => o.discordName)
                          .join(", ")}
                      </>
                    )}
                  </p>
                  {!stats?.jouable && describeMissingPlayers(stats?.missing ?? []) && (
                    <p className="text-sm text-muted">
                      Manque : {describeMissingPlayers(stats?.missing ?? [])}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <VoteButton
                      proposalId={proposal.id}
                      initialVoted={voted}
                      initialCount={proposal.votes.length}
                      disabled={!votingOpen}
                    />
                    {votingOpen && isVoteVetoEnabled() && (stats?.jouable || vetoedByMe) && (
                      <VetoButton proposalId={proposal.id} initialVetoed={vetoedByMe} />
                    )}
                    {votingOpen && proposal.proposedById === user.id && (
                      <WithdrawProposalDialog
                        sessionId={session.id}
                        proposalId={proposal.id}
                        gameName={proposal.game.name}
                      />
                    )}
                  </div>

                  {proposalVetoes.length > 0 && (
                    <p className="text-sm font-medium text-danger">
                      {proposalVetoes.length} {proposalVetoes.length > 1 ? "vetos" : "veto"}
                    </p>
                  )}

                  <VoterAvatars
                    voters={proposal.votes.map((v) => ({
                      id: v.user.id,
                      discordName: v.user.discordName,
                      discordAvatar: v.user.discordAvatar,
                      color: v.user.color,
                    }))}
                  />
                </Card>
              </StaggerItem>
            );
          })}
        </Stagger>
      </section>

      {votingOpen && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold text-foreground">
            Proposer un jeu
          </h2>
          {availableGames.length === 0 ? (
            <Card>
              <p className="text-sm text-muted">
                Tous les jeux de la biblio commune sont déjà proposés, ou
                personne n&apos;en possède encore.{" "}
                <Link
                  href="/bibliotheque/ajouter"
                  className="text-accent underline underline-offset-2"
                >
                  Ajouter un jeu
                </Link>
              </p>
            </Card>
          ) : (
            <Card>
              <ProposeGameForm
                sessionId={session.id}
                games={availableGames.map((g) => ({ id: g.id, name: g.name }))}
              />
            </Card>
          )}
        </section>
      )}

      {preparation && <SessionPreparationPanel sessionId={session.id} userId={user.id} participants={preparation} />}

      {discordPhotosChannelUrl() && <SessionPhotosLink url={discordPhotosChannelUrl()!} />}

      {shouldShowSessionGallery({ galleryEnabled, storageReady: galleryStorageReady, canManage: canManageContent, launchTexts }) && (
        <SessionGallery
          sessionId={session.id}
          canManage={canManageContent}
          images={galleryImages}
          result={gallery}
          storageReady={galleryStorageReady}
          videosEnabled={galleryVideosEnabled}
          plainTexts={launchTexts}
        />
      )}

      <section className="flex min-h-0 flex-col gap-3">
        <h2 className="text-lg font-semibold text-foreground">💬 Chat</h2>
        <Card className="flex h-[28rem] flex-col p-0">
          <div className="flex min-h-0 flex-1 flex-col p-2">
            <ChatMessages
              sessionId={session.id}
              currentUserId={user.id}
              currentUserName={user.discordName}
              currentUserAvatar={user.discordAvatar}
              currentUserColor={user.color}
              initialMessages={chatMessages}
            />
          </div>
        </Card>
      </section>
    </div>
  );
}

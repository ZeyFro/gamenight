import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { parseTowerProofImages } from "@/lib/tower-proof-images-shared";
import { scopedPrisma, scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { cronCommunityScope, communityIdFilter, isCommunityIsolationEnabled, type IsolationScope } from "@/lib/community-isolation";
import { DEFAULT_COMMUNITY_SLUG, findExistingDefaultCommunityId, getDefaultCommunityId } from "@/lib/default-community";
import { deleteSessionGalleryBlobs } from "@/lib/session-gallery";
import { nightPlayers, yearRecapArchiveCutoff } from "@/lib/year-recap/rules";
import { isTombstoneDiscordId } from "@/lib/account-deletion-plan";
import { wallClockNow, wallClockToInstant } from "@/lib/wallclock";
import { HISTORY_VISIBILITY_WINDOW_DAYS, isWithinHistoryWindow } from "@/lib/history-visibility";
import { getActiveSeason } from "@/lib/seasons";
import { enqueueSessionThreadDelete, getSessionThreadDeleteStatus } from "@/lib/session-announce";
import {
  enqueueTournamentAnnounceDelete,
  enqueueTournamentThreadDelete,
  getTournamentCleanupStatus,
  isTournamentAnnounceSent,
} from "@/lib/tournament-announce";

/** Les scopes système sont relus avant chaque mutation ; aucune autorité provenant d'un JWT. */
export async function activeRetentionScope(scope?: IsolationScope | null): Promise<IsolationScope | null> {
  const active = await cronCommunityScope();
  if (active === null) return null;
  if (scope === undefined) return active;
  if (scope === null) return { communityIds: [], includesDefault: false };
  return { communityIds: active.communityIds.filter((id) => scope.communityIds.includes(id)), includesDefault: active.includesDefault && scope.includesDefault };
}

type RetentionOptions = { limit?: number; dryRun: boolean; now?: Date; scope?: IsolationScope | null };

/** FOR SHARE empêche une suspension pendant la mutation, y compris après sa sélection initiale. */
async function lockedRetentionScope(tx: Prisma.TransactionClient, scope: IsolationScope | null): Promise<IsolationScope | null> {
  if (!isCommunityIsolationEnabled()) return null;
  const rows = await tx.$queryRaw<{ id: string; slug: string }[]>`
    SELECT id, slug FROM "Community" WHERE status = 'ACTIVE'
      AND id = ANY(${scope?.communityIds ?? []}::text[]) FOR SHARE
  `;
  return { communityIds: rows.map((row) => row.id), includesDefault: Boolean(scope?.includesDefault && rows.some((row) => row.slug === DEFAULT_COMMUNITY_SLUG)) };
}

// V2 ("Jouer maintenant" — closes le volet rétention de ce chantier) :
// `purgeEligibleInstantSessionsBatch`/`instantSessionPurgeEligibility`
// (voir plus bas) purgent RÉELLEMENT la ligne `InstantSession` (et son
// journal `InstantSessionPresenceInterval`, cascade) 7 jours après sa fin
// effective — jamais une session `ACTIVE`. XP déjà réglé SYNCHRONEMENT à
// la fin (voir `endInstantSession`, instant-sessions.ts), donc TOUJOURS
// acquis avant que la fenêtre de rétention ne commence à courir. Aucune
// donnée de groupe durable n'est alimentée par les sessions instantanées
// (délibéré, voir instant-sessions.ts) — rien d'autre à en extraire.

/**
 * Chantier nettoyage réel du stockage (V2) — politique de rétention
 * CENTRALISÉE et documentée, chaque règle testable indépendamment de tout
 * accès réseau/DB (les fonctions d'ÉLIGIBILITÉ ci-dessous sont pures).
 * Chaque fonction de purge batch partage EXACTEMENT les mêmes critères
 * d'éligibilité entre `dryRun: true` (compte/liste, aucune mutation, aucun
 * appel Discord) et `dryRun: false` (exécute réellement) — un seul chemin
 * de décision, jamais deux logiques divergentes à maintenir en parallèle.
 *
 * Portée (V2, suite — complète la première itération qui ne purgeait que
 * le chat) :
 *   - Purge RÉELLEMENT les messages de chat (`ChatMessage`/`ChatReaction`,
 *     cascade) rattachés à une soirée terminée/annulée depuis plus de 7
 *     jours.
 *   - Purge RÉELLEMENT la ligne `Session`/`Tournament` elle-même une fois
 *     la fenêtre de 7 jours dépassée — voir `purgeEligibleSessionsBatch`/
 *     `purgeEligibleTournamentsBatch`. Rendu possible SANS perte de
 *     résultats/récompenses/statistiques grâce à un RÉSUMÉ DURABLE
 *     minimal (voir docs/archive/README_IMPLEMENTATION_HISTORY_2026-10.md, "Résumé durable" — analyse complète des
 *     dépendances, coûts, et ce qui reste volontairement hors périmètre) :
 *       - `SessionResult`/`SuperlativeAward`/`Pronostic`/`XpBet` — DÉCOUPLÉS
 *         de `Session` (`onDelete: SetNull`, jamais Cascade), avec 5
 *         colonnes dénormalisées (`gameId`/`gameName`/`sessionDate`)
 *         capturées à l'écriture initiale — AUCUNE copie dans une table
 *         d'archive séparée, la ligne SURVIT telle quelle.
 *       - `UserLifetimeStats.tournamentsParticipatedCount` — résumé
 *         durable MINIMAL (un entier) pour le seul critère de badge qui
 *         comptait des lignes `TournamentParticipant`, elles, toujours
 *         intégralement cascadées (aucune autre lecture n'en dépend).
 *       - XP (`XpEvent`) et badges (`UserBadge`) étaient DÉJÀ sans FK vers
 *         `Session`/`Tournament` avant ce chantier — déjà à l'abri.
 *     BLOQUE explicitement la purge d'une soirée tant qu'une DETTE reste
 *     impayée (`Debt.paidAt: null`) ou que le vote de superlatifs n'est
 *     pas clôturé (`Session.superlativeVotingClosed: false`) — jamais une
 *     récompense/obligation non finalisée qui disparaît silencieusement
 *     pour respecter artificiellement le délai (voir
 *     `sessionPurgeBlockReason`).
 *   - Programme la suppression Discord (fil + annonce) des soirées/
 *     tournois éligibles dont le nettoyage n'a jamais été déclenché,
 *     AVANT (ou au moment de) la purge de leur ligne — jamais après :
 *     `resolveSessionThreadDelete`/`resolveThreadDelete`/`resolveAnnounceDelete`
 *     ne dépendent structurellement JAMAIS de l'existence de la ligne
 *     métier (voir leur commentaire), donc l'ordre exact n'a pas d'impact
 *     fonctionnel, mais la ligne n'est jamais supprimée sans qu'un
 *     nettoyage Discord ait été AU MOINS enqueue-é.
 *   - Purge les notifications in-app déjà LUES d'une saison désormais
 *     close.
 *   - Purge les lignes techniques `NotificationDelivery` TERMINALES
 *     (SENT/SKIPPED) et RETRY-SAFE (occurrence non fixe) au-delà d'une
 *     courte rétention.
 *   - Ne touche JAMAIS aux pièces jointes : aucun modèle de ce schéma n'en
 *     stocke pour les soirées/tournois/messages de chat (`ChatMessage.content`
 *     est un simple texte) — Vercel Blob n'est utilisé QUE pour la bannière
 *     de profil (`src/lib/banner-blob.ts`), scope utilisateur, hors de
 *     cette politique.
 *   - Hors périmètre, documenté explicitement (voir docs/archive/README_IMPLEMENTATION_HISTORY_2026-10.md) : les
 *     statistiques GROUPE (pas par utilisateur) de `src/lib/home.ts`
 *     (`getGroupStats` — total de soirées jouées et jeu le plus joué DU
 *     GROUPE) continuent de compter des lignes `Session` live et perdront
 *     en exactitude au fil des purges — aucun résumé durable groupe n'est
 *     introduit par ce chantier (coût estimé : un compteur global +
 *     compteur par jeu, complexité jugée disproportionnée face à
 *     l'exigence "résumé minimal", voir docs/archive/README_IMPLEMENTATION_HISTORY_2026-10.md pour le détail).
 */

export const RETENTION_CHAT_PURGE_DELAY_DAYS = HISTORY_VISIBILITY_WINDOW_DAYS;
export const RETENTION_TECHNICAL_DATA_RETENTION_DAYS = 30;
export const RETENTION_BATCH_SIZE = 50;
export const RETENTION_MAX_BATCH_DURATION_MS = 45_000;
export const RETENTION_CRON_LOCK_NAME = "retention-cleanup";
export const RETENTION_CRON_LOCK_LEASE_MS = 90_000;

/* -------------------------------------------------------------------- */
/* Éligibilité — pures, testables sans Prisma                            */
/* -------------------------------------------------------------------- */

export type PurgeEligibility =
  | { eligible: true; referenceDate: Date }
  /** `"active"` — événement encore VOTING/SCHEDULED/REGISTRATION/IN_PROGRESS,
   * jamais purgé quel que soit son âge. `"no_reliable_date"` — statut
   * terminal (DONE/CANCELLED) mais sans date de fin fiable connue (ne
   * devrait normalement jamais arriver, voir les commentaires de
   * `isSessionVisibleInHistory`/`isTournamentVisibleInHistory` sur les
   * mêmes replis prudents) — jamais purgé, jamais une date inventée. */
  | { eligible: false; reason: "active" | "no_reliable_date" };

/**
 * Même référence RÉELLE que `isSessionVisibleInHistory` (sessions.ts) :
 * `session.date`, jamais une date de création. Une session `Session.date`
 * n'est jamais nulle en base (colonne `NOT NULL`) — le cas
 * `"no_reliable_date"` n'est donc, pour les soirées, jamais atteignable en
 * pratique ; il reste représenté pour rester honnête sur le contrat de
 * cette fonction et pour couvrir un futur modèle où ça changerait.
 */
export function sessionPurgeEligibility(session: { status: string; date: Date }): PurgeEligibility {
  if (session.status !== "DONE" && session.status !== "CANCELLED") return { eligible: false, reason: "active" };
  return { eligible: true, referenceDate: session.date };
}

/** Même référence RÉELLE que `isTournamentVisibleInHistory` (tournaments.ts). */
export function tournamentPurgeEligibility(
  tournament: { status: string; cancelledAt: Date | null },
  matches: { completedAt: Date | null }[]
): PurgeEligibility {
  if (tournament.status === "CANCELLED") {
    if (!tournament.cancelledAt) return { eligible: false, reason: "no_reliable_date" };
    return { eligible: true, referenceDate: tournament.cancelledAt };
  }
  if (tournament.status === "DONE") {
    const completed = matches.map((m) => m.completedAt).filter((d): d is Date => d !== null);
    if (completed.length === 0) return { eligible: false, reason: "no_reliable_date" };
    return { eligible: true, referenceDate: new Date(Math.max(...completed.map((d) => d.getTime()))) };
  }
  return { eligible: false, reason: "active" };
}

/** Vrai si `referenceDate` est désormais AU-DELÀ de la fenêtre de
 * rétention (l'inverse exact d'`isWithinHistoryWindow`, réutilisée telle
 * quelle — même fenêtre, jamais un second délai parallèle inventé). */
export function isPastRetentionWindow(referenceDate: Date, now: Date = wallClockNow()): boolean {
  return !isWithinHistoryWindow(referenceDate, now);
}

/**
 * V2 ("Jouer maintenant") — une session instantanée n'est purgeable
 * QUE `status: "ENDED"` (jamais `"ACTIVE"`, quel que soit son âge — "aucun
 * nettoyage d'une session active", même garde structurelle que
 * `sessionPurgeEligibility` ci-dessus pour les soirées), avec `endedAt`
 * comme référence RÉELLE (jamais `createdAt`, jamais `expiresAt` — une
 * session close AVANT son expiration, ex. le créateur qui quitte, a
 * `endedAt` bien avant `expiresAt`). `endedAt` est TOUJOURS posé quand
 * `status: "ENDED"` (`endInstantSession` pose les deux dans la MÊME
 * transaction, jamais l'un sans l'autre) — `"no_reliable_date"` reste
 * représenté pour rester honnête sur le contrat, jamais atteignable en
 * pratique par construction.
 *
 * MÊME fenêtre de 7 jours que le reste de cette politique
 * (`isPastRetentionWindow`), jamais un second délai inventé pour cette
 * fonctionnalité — "conservation des détails pendant sept jours après la
 * fin effective".
 */
export function instantSessionPurgeEligibility(instantSession: {
  status: string;
  endedAt: Date | null;
}): PurgeEligibility {
  if (instantSession.status !== "ENDED") return { eligible: false, reason: "active" };
  if (!instantSession.endedAt) return { eligible: false, reason: "no_reliable_date" };
  return { eligible: true, referenceDate: instantSession.endedAt };
}

/* -------------------------------------------------------------------- */
/* Chat — purge RÉELLE (pas un masquage) des messages d'une soirée        */
/* éligible                                                               */
/* -------------------------------------------------------------------- */

export interface ChatPurgeBatchResult {
  /** Soirées candidates trouvées ce passage (bornées par `limit`). */
  candidateSessionIds: string[];
  /** Nombre de messages qui SERAIENT/ONT ÉTÉ supprimés (selon `dryRun`). */
  messagesAffected: number;
  dryRun: boolean;
}

/**
 * Un seul lot borné (jamais toute la table en mémoire) : soirées DONE/
 * CANCELLED, `date` au-delà de la fenêtre, possédant ENCORE au moins un
 * `ChatMessage` — auto-résumant par construction (une soirée dont les
 * messages sont déjà purgés ne correspond plus à `some: {}` au passage
 * suivant, aucun curseur persisté nécessaire pour reprendre après
 * interruption). `dryRun: true` calcule le même compte (`count`) sans
 * jamais exécuter `deleteMany`.
 */
export async function purgeEligibleChatMessagesBatch(
  opts: RetentionOptions
): Promise<ChatPurgeBatchResult> {
  const scope = await activeRetentionScope(opts.scope);
  const scopedDb = scopedPrisma(scope);
  const limit = opts.limit ?? RETENTION_BATCH_SIZE;
  const now = opts.now ?? wallClockNow();
  const cutoff = new Date(now.getTime() - RETENTION_CHAT_PURGE_DELAY_DAYS * 24 * 60 * 60 * 1000);

  const sessions = await scopedDb.session.findMany({
    where: {
      status: { in: ["DONE", "CANCELLED"] },
      date: { lt: cutoff },
      chatMessages: { some: {} },
    },
    select: { id: true },
    take: limit,
  });
  const candidateSessionIds = sessions.map((s) => s.id);
  if (candidateSessionIds.length === 0) {
    return { candidateSessionIds: [], messagesAffected: 0, dryRun: opts.dryRun };
  }

  if (opts.dryRun) {
    const count = await scopedDb.chatMessage.count({ where: { sessionId: { in: candidateSessionIds } } });
    return { candidateSessionIds, messagesAffected: count, dryRun: true };
  }

  // `ChatReaction` cascade via `onDelete: Cascade` sur `ChatMessage` —
  // rien à supprimer séparément.
  const deleted = await prisma.$transaction(async (tx) => {
    const scopedDb = scopedTransactionPrisma(tx, await lockedRetentionScope(tx, scope));
    return scopedDb.chatMessage.deleteMany({ where: { sessionId: { in: candidateSessionIds } } });
  });
  return { candidateSessionIds, messagesAffected: deleted.count, dryRun: false };
}

/* -------------------------------------------------------------------- */
/* Discord — programme le nettoyage définitif des événements ÉLIGIBLES,   */
/* jamais un balayage du serveur par nom/approximation                    */
/* -------------------------------------------------------------------- */

export interface DiscordCleanupBatchResult {
  sessionsEnqueued: string[];
  tournamentsEnqueued: string[];
  dryRun: boolean;
}

/**
 * Programme (enqueue une intention, jamais un appel Discord ici — voir
 * `enqueueSessionThreadDelete`/`enqueueTournamentThreadDelete`/
 * `enqueueTournamentAnnounceDelete`) la suppression définitive du fil (et,
 * pour un tournoi, de l'annonce) des soirées/tournois ÉLIGIBLES
 * (`sessionPurgeEligibility`/`tournamentPurgeEligibility`,
 * `isPastRetentionWindow`) dont AUCUN nettoyage n'a jamais été tenté
 * (`"never_enqueued"` — un nettoyage déjà `"pending"`/`"done"`/`"failed"`
 * est laissé tel quel : `"pending"` sera repris par l'exécuteur lui-même,
 * `"failed"` attend un réessai manuel explicite, voir
 * `retryDiscordCleanupAction` — jamais réessayé automatiquement en boucle
 * ici, pour ne jamais masquer un échec de permission qui reviendrait
 * échouer indéfiniment à chaque passage). Jamais utilisée sur un événement
 * sans référence de fil PERSISTÉE et VÉRIFIÉE (voir les résolveurs).
 */
export async function scheduleDiscordCleanupForEligibleEvents(
  opts: RetentionOptions
): Promise<DiscordCleanupBatchResult> {
  const scope = await activeRetentionScope(opts.scope);
  const scopedDb = scopedPrisma(scope);
  const limit = opts.limit ?? RETENTION_BATCH_SIZE;
  const now = opts.now ?? wallClockNow();

  const sessionsEnqueued: string[] = [];
  const candidateSessions = await scopedDb.session.findMany({
    where: { status: { in: ["DONE", "CANCELLED"] }, announceViaBot: true },
    select: { id: true, status: true, date: true },
    take: limit * 4, // sur-échantillonne, filtré ensuite par éligibilité réelle — reste borné
  });
  for (const session of candidateSessions) {
    if (sessionsEnqueued.length >= limit) break;
    const eligibility = sessionPurgeEligibility(session);
    if (!eligibility.eligible || !isPastRetentionWindow(eligibility.referenceDate, now)) continue;
    const status = await getSessionThreadDeleteStatus(session.id);
    if (status !== "never_enqueued") continue;
    sessionsEnqueued.push(session.id);
    if (!opts.dryRun) await enqueueSessionThreadDelete(session.id);
  }

  const tournamentsEnqueued: string[] = [];
  const candidateTournaments = await scopedDb.tournament.findMany({
    where: { status: { in: ["DONE", "CANCELLED"] }, announceViaBot: true },
    select: { id: true, status: true, cancelledAt: true, matches: { select: { completedAt: true } } },
    take: limit * 4,
  });
  for (const tournament of candidateTournaments) {
    if (tournamentsEnqueued.length >= limit) break;
    const eligibility = tournamentPurgeEligibility(tournament, tournament.matches);
    if (!eligibility.eligible || !isPastRetentionWindow(eligibility.referenceDate, now)) continue;
    const status = await getTournamentCleanupStatus(tournament.id);
    const threadDone = status.thread !== "never_enqueued";
    const announceSent = await isTournamentAnnounceSent(tournament.id);
    const announceDone = !announceSent || status.announce !== "never_enqueued";
    if (threadDone && announceDone) continue;
    tournamentsEnqueued.push(tournament.id);
    if (!opts.dryRun) {
      if (!threadDone) await enqueueTournamentThreadDelete(tournament.id);
      if (announceSent && !announceDone) await enqueueTournamentAnnounceDelete(tournament.id);
    }
  }

  return { sessionsEnqueued, tournamentsEnqueued, dryRun: opts.dryRun };
}

/* -------------------------------------------------------------------- */
/* Purge RÉELLE de la ligne Session/Tournament — le point qui manquait   */
/* à la première itération (V2, suite)                                   */
/* -------------------------------------------------------------------- */

export type SessionPurgeBlockReason = "superlative_voting_pending" | "debt_unpaid" | "chronicle";

/**
 * Bloque UNIQUEMENT sur une opération encore active dont la disparition
 * silencieuse serait une perte réelle (jamais une purge qui efface une
 * récompense/obligation non finalisée pour respecter artificiellement le
 * délai) :
 *   - `superlative_voting_pending` — `Session.superlativeVotingClosed`
 *     encore `false` : les pronostics/paris/récompenses de superlatifs de
 *     CETTE soirée ne sont pas encore résolus (`resolvePronostics`/
 *     `resolveBets`/`finalizeSuperlativeVoting` n'ont pas encore tourné —
 *     lazy, voir `finalizeSuperlativeVotingIfDue`). Purger maintenant
 *     figerait ces pronostics/paris en `correct`/`won` `null` À VIE
 *     (`resolvePronostics`/`resolveBets` ont besoin de la ligne `Session`
 *     ET de `SuperlativeVote`/les catégories pour trancher).
 *   - `debt_unpaid` — au moins une `Debt` liée à cette soirée a
 *     `paidAt: null` (gage non soldé, encore affiché sur la Home) :
 *     `Debt` cascade avec `Session` (contrairement aux 4 modèles
 *     "résultat" ci-dessus — voir son commentaire dans schema.prisma) —
 *     la purger maintenant effacerait une obligation non résolue sans
 *     aucune trace.
 * Ne fait qu'UNE requête (`Debt`) — `superlativeVotingClosed` est déjà
 * disponible sur la ligne `Session` déjà chargée par l'appelant.
 */
export async function sessionPurgeBlockReason(session: {
  id: string;
  superlativeVotingClosed: boolean;
}): Promise<SessionPurgeBlockReason | null> {
  const scopedDb = scopedPrisma(await activeRetentionScope());
  if (!session.superlativeVotingClosed) return "superlative_voting_pending";
  const parent = await scopedDb.session.findUnique({ where: { id: session.id }, select: { id: true, chronicle: true } });
  if (!parent) return null;
  // Archive volontaire durable, même si son drapeau d'affichage est désactivé.
  if (parent.chronicle) return "chronicle";
  // Le parent est autorisé ; toute dette sous sa cascade bloque, même une provenance historique incohérente.
  const unpaidDebt = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Debt" WHERE "sessionId" = ${parent.id} AND "paidAt" IS NULL LIMIT 1
  `;
  return unpaidDebt.length ? "debt_unpaid" : null;
}

/** Expiration des données personnelles du bilan : appel uniquement par le
 * cron système, jamais depuis une opération d'administration de communauté.
 * Le lot est plus grand que celui des soirées (plusieurs participants/soirée).
 * Les lectures excluent déjà ces données, même si le cron est en retard. */
export async function purgeExpiredYearRecapBatch(opts: { dryRun: boolean; now?: Date; limit?: number }): Promise<number> {
  const cutoff = yearRecapArchiveCutoff(opts.now ?? wallClockNow());
  // Nom `scopedDb` exigé par la garde `community-scope` : seul ce nom marque un client scopé reconnu.
  const scopedDb = scopedPrisma(null); // Toutes communautés, même suspendues : échéance de conservation.
  const expired = await scopedDb.yearRecapParticipation.findMany({
    where: { sessionDate: { lte: cutoff } },
    orderBy: [{ sessionDate: "asc" }, { sessionKey: "asc" }, { userId: "asc" }],
    take: opts.limit ?? 1000,
    select: { sessionKey: true, userId: true },
  });
  return opts.dryRun || expired.length === 0 ? expired.length :
    (await scopedDb.yearRecapParticipation.deleteMany({ where: { sessionDate: { lte: cutoff }, OR: expired } })).count;
}

export interface SessionRowPurgeBatchResult {
  /** Soirées éligibles par la date, AVANT tout blocage — pour l'audit. */
  candidateSessionIds: string[];
  purgedSessionIds: string[];
  blockedSessions: { sessionId: string; reason: SessionPurgeBlockReason }[];
  dryRun: boolean;
}

/**
 * Purge RÉELLEMENT la ligne `Session` (et, par cascade, `Proposal`/`Vote`/
 * `SessionInvite`/`SuperlativeVote`/`ChatMessage` restants/`Debt` déjà
 * soldées) une fois la fenêtre de 7 jours dépassée ET aucun blocage actif
 * (voir `sessionPurgeBlockReason`). `SessionResult`/`SuperlativeAward`/
 * `Pronostic`/`XpBet` SURVIVENT (`onDelete: SetNull`, voir le schéma) —
 * jamais perdus.
 *
 * Programme (enqueue, jamais un appel Discord ici) le nettoyage définitif
 * du fil AVANT de supprimer la ligne, si `announceViaBot` — reprend le
 * MÊME mécanisme idempotent que `deleteSessionAction` (occurrence
 * aléatoire, convergence "la plus récente gagne") : appelable sans risque
 * même si `scheduleDiscordCleanupForEligibleEvents` a déjà enqueue-é ce
 * nettoyage lors d'un passage précédent.
 *
 * Chaque suppression tourne dans SA PROPRE transaction, qui REVÉRIFIE
 * sous verrou (`FOR UPDATE`) le statut ET l'absence de dette impayée —
 * protège contre une course avec une saisie de résultats/un paiement de
 * dette survenus entre la sélection des candidats et l'exécution réelle
 * (fenêtre étroite, mais réelle) : la transaction est un no-op silencieux
 * si l'état a changé, jamais une suppression sur un état périmé.
 */
export async function purgeEligibleSessionsBatch(
  opts: RetentionOptions
): Promise<SessionRowPurgeBatchResult> {
  const scope = await activeRetentionScope(opts.scope);
  const scopedDb = scopedPrisma(scope);
  const limit = opts.limit ?? RETENTION_BATCH_SIZE;
  const now = opts.now ?? wallClockNow();
  const cutoff = yearRecapArchiveCutoff(now);

  const candidates = await scopedDb.session.findMany({
    where: { status: { in: ["DONE", "CANCELLED"] } },
    select: { id: true, status: true, date: true, superlativeVotingClosed: true, announceViaBot: true },
    take: limit * 4,
  });

  const candidateSessionIds: string[] = [];
  const purgedSessionIds: string[] = [];
  const blockedSessions: { sessionId: string; reason: SessionPurgeBlockReason }[] = [];

  for (const session of candidates) {
    if (purgedSessionIds.length >= limit) break;
    const eligibility = sessionPurgeEligibility(session);
    if (!eligibility.eligible || !isPastRetentionWindow(eligibility.referenceDate, now)) continue;
    candidateSessionIds.push(session.id);

    const blockReason = await sessionPurgeBlockReason(session);
    if (blockReason) {
      blockedSessions.push({ sessionId: session.id, reason: blockReason });
      continue;
    }

    if (opts.dryRun) {
      purgedSessionIds.push(session.id);
      continue;
    }

    // Enqueue SEULEMENT si jamais tenté — jamais un réessai automatique
    // d'un nettoyage déjà `"failed"` (réservé au réessai manuel, voir
    // `discord-cleanup-status.ts`/l'onglet admin "Nettoyage") : même garde
    // que `scheduleDiscordCleanupForEligibleEvents` ci-dessus, jamais une
    // logique divergente entre les deux chemins qui enqueue-ent le même
    // rôle `thread-delete`.
    if (session.announceViaBot && (await getSessionThreadDeleteStatus(session.id)) === "never_enqueued") {
      await enqueueSessionThreadDelete(session.id);
    }

    const deletedGalleryPaths = await prisma.$transaction(async (tx) => {
      const mutationScope = await lockedRetentionScope(tx, scope);
      const scopedDb = scopedTransactionPrisma(tx, mutationScope);
      const locked = await tx.$queryRaw<{ id: string; status: string; superlativeVotingClosed: boolean; chronicle: string | null }[]>`
        SELECT s.id, s.status, s."superlativeVotingClosed", s.chronicle FROM "Session" s WHERE s.id = ${session.id}
          AND (${!isCommunityIsolationEnabled()} OR EXISTS (SELECT 1 FROM "Community" c
            WHERE c.status = 'ACTIVE' AND c.id = ANY(${mutationScope?.communityIds ?? []}::text[])
              AND (c.id = s."communityId" OR (s."communityId" IS NULL AND ${mutationScope?.includesDefault ?? false} AND c.slug = ${DEFAULT_COMMUNITY_SLUG})))) FOR UPDATE
      `;
      const current = locked[0];
      if (!current) return null; // déjà purgée par un passage concurrent
      if (current.status !== "DONE" && current.status !== "CANCELLED") return null; // ne devrait jamais arriver (statut terminal irréversible), garde défensive
      if (!current.superlativeVotingClosed) return null; // course perdue — résolu entre-temps
      if (current.chronicle) return null;
      // Parent autorisé et verrouillé : même une dette mal rattachée bloque sa cascade.
      const stillUnpaid = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Debt" WHERE "sessionId" = ${session.id} AND "paidAt" IS NULL LIMIT 1`;
      if (stillUnpaid.length) return null;

      const galleryPaths = (await tx.sessionGalleryMedia.findMany({ where: { sessionId: session.id }, select: { pathname: true } }))
        .map((media) => media.pathname);
      // A68 : capturer le même calcul de présence que le bilan, dans la transaction de suppression.
      // Jamais de reconstruction d'une soirée déjà supprimée, annulée ou hors des 12 mois.
      if (current.status === "DONE") {
        const parent = await scopedDb.session.findUniqueOrThrow({
          where: { id: session.id },
          select: { date: true, communityId: true, decidedGame: { select: { id: true, name: true } }, attendance: { select: { userId: true, present: true } } },
        });
        if (parent.date > cutoff) {
          const communityId = parent.communityId ?? await findExistingDefaultCommunityId(tx);
          if (!communityId) throw new Error("Archive du bilan : communauté historique absente, purge non exécutée.");
          const xp = await scopedDb.xpEvent.findMany({
            where: { communityId, reason: "PARTICIPATE", sourceId: session.id }, select: { userId: true },
          });
          const participants = [...nightPlayers(xp.map((row) => row.userId), parent.attendance)].sort();
          if (participants.length > 0) {
            // Le compte est anonymisé, pas supprimé. Verrou non bloquant pour ne
            // jamais recréer une archive après effacement du compte, ni provoquer
            // un interblocage avec son verrou User puis Community.
            const users = await tx.$queryRaw<{ id: string; discordId: string }[]>`
              SELECT "id", "discordId" FROM "User" WHERE "id" = ANY(${participants}::text[]) ORDER BY "id" FOR SHARE SKIP LOCKED
            `;
            if (users.length !== participants.length) throw new Error("Archive du bilan : participant verrouillé, réessayer la purge ultérieurement.");
            const rows = users.filter((user) => !isTombstoneDiscordId(user.discordId)).map((user) => ({
              sessionKey: session.id, communityId, userId: user.id, sessionDate: parent.date,
              gameId: parent.decidedGame?.id ?? null, gameName: parent.decidedGame?.name ?? null,
            }));
            if (rows.length > 0) await scopedDb.yearRecapParticipation.createMany({ data: rows, skipDuplicates: true });
          }
          // Les résultats liés seront détachés par la FK. Même si la présence
          // était vide, ils ne doivent pas inventer de participants à la lecture.
          await scopedDb.sessionResult.updateMany({ where: { sessionId: session.id }, data: { yearRecapArchived: true } });
        }
      }
      await scopedDb.session.delete({ where: { id: session.id } });
      return galleryPaths;
    });

    if (deletedGalleryPaths !== null) {
      purgedSessionIds.push(session.id);
      await deleteSessionGalleryBlobs(deletedGalleryPaths);
    }
    else blockedSessions.push({ sessionId: session.id, reason: await sessionPurgeBlockReason(session) ?? "debt_unpaid" });
  }

  return { candidateSessionIds, purgedSessionIds, blockedSessions, dryRun: opts.dryRun };
}

export interface TournamentRowPurgeBatchResult {
  candidateTournamentIds: string[];
  purgedTournamentIds: string[];
  dryRun: boolean;
}

/**
 * Purge RÉELLEMENT la ligne `Tournament` (et, par cascade,
 * `TournamentParticipant`/`TournamentMatch`) une fois la fenêtre de 7
 * jours dépassée — AUCUNE condition bloquante équivalente à
 * `sessionPurgeBlockReason` : la finalisation d'un tournoi
 * (`declareWinner`/`advanceWinner`, championId + XP + badges) est
 * TOUJOURS synchrone, contrairement au vote de superlatifs des soirées
 * (aucune résolution différée en attente possible pour un tournoi déjà
 * `DONE`/`CANCELLED`).
 *
 * `checkTournamentBadges` compte désormais `XpEvent`/`UserLifetimeStats`
 * (voir src/lib/badges.ts) — jamais les lignes cascadées ici, aucune
 * perte de badge/XP possible.
 */
export async function purgeEligibleTournamentsBatch(
  opts: RetentionOptions
): Promise<TournamentRowPurgeBatchResult> {
  const scope = await activeRetentionScope(opts.scope);
  const scopedDb = scopedPrisma(scope);
  const limit = opts.limit ?? RETENTION_BATCH_SIZE;
  const now = opts.now ?? wallClockNow();

  const candidates = await scopedDb.tournament.findMany({
    where: { status: { in: ["DONE", "CANCELLED"] } },
    select: {
      id: true,
      status: true,
      cancelledAt: true,
      announceViaBot: true,
      matches: { select: { completedAt: true } },
    },
    take: limit * 4,
  });

  const candidateTournamentIds: string[] = [];
  const purgedTournamentIds: string[] = [];

  for (const tournament of candidates) {
    if (purgedTournamentIds.length >= limit) break;
    const eligibility = tournamentPurgeEligibility(tournament, tournament.matches);
    if (!eligibility.eligible || !isPastRetentionWindow(eligibility.referenceDate, now)) continue;
    candidateTournamentIds.push(tournament.id);

    if (opts.dryRun) {
      purgedTournamentIds.push(tournament.id);
      continue;
    }

    // Même garde que `purgeEligibleSessionsBatch` ci-dessus — jamais un
    // réessai automatique d'un nettoyage déjà `"failed"`.
    if (tournament.announceViaBot) {
      const status = await getTournamentCleanupStatus(tournament.id);
      if (status.thread === "never_enqueued") await enqueueTournamentThreadDelete(tournament.id);
      if (status.announce === "never_enqueued" && (await isTournamentAnnounceSent(tournament.id))) {
        await enqueueTournamentAnnounceDelete(tournament.id);
      }
    }

    const deleted = await prisma.$transaction(async (tx) => {
      const mutationScope = await lockedRetentionScope(tx, scope);
      const scopedDb = scopedTransactionPrisma(tx, mutationScope);
      const locked = await tx.$queryRaw<{ id: string; status: string }[]>`
        SELECT t.id, t.status FROM "Tournament" t WHERE t.id = ${tournament.id}
          AND (${!isCommunityIsolationEnabled()} OR EXISTS (SELECT 1 FROM "Community" c
            WHERE c.status = 'ACTIVE' AND c.id = ANY(${mutationScope?.communityIds ?? []}::text[])
              AND (c.id = t."communityId" OR (t."communityId" IS NULL AND ${mutationScope?.includesDefault ?? false} AND c.slug = ${DEFAULT_COMMUNITY_SLUG})))) FOR UPDATE
      `;
      const current = locked[0];
      if (!current) return false; // déjà purgé par un passage concurrent
      if (current.status !== "DONE" && current.status !== "CANCELLED") return false; // garde défensive
      await scopedDb.tournament.delete({ where: { id: tournament.id } });
      return true;
    });
    if (deleted) purgedTournamentIds.push(tournament.id);
  }

  return { candidateTournamentIds, purgedTournamentIds, dryRun: opts.dryRun };
}

/* -------------------------------------------------------------------- */
/* Notifications — nettoyage à la clôture de saison, RÉEL cycle de       */
/* saisons (`src/lib/seasons.ts`), jamais un calendrier parallèle         */
/* -------------------------------------------------------------------- */

export interface NotificationPurgeBatchResult {
  notificationsAffected: number;
  dryRun: boolean;
  /** `false` si aucune saison active n'existe — expose le manque plutôt
   * que de purger sur un calendrier inventé (cf. demande explicite). */
  seasonCycleAvailable: boolean;
}

/**
 * Les seules notifications purgeables sont celles créées AVANT le début de
 * la saison ACTIVE (`getActiveSeason`) : par construction du cycle de
 * saisons (`finalizeSeasonIfDue`, "jamais de trou sans saison active"),
 * TOUTE notification antérieure à `startDate` de la saison active a
 * nécessairement été créée pendant une saison DÉSORMAIS close — inutile de
 * parcourir `Season`/`SeasonSnapshot` individuellement. Restreint à
 * `read: true` — une notification NON LUE est considérée "encore
 * nécessaire à une action en cours" (l'utilisateur ne l'a pas encore vue)
 * et n'est JAMAIS purgée tant qu'elle ne l'a pas été, quel que soit son
 * âge. Ne purge JAMAIS les notifications de la saison ACTIVE elle-même
 * (bornage strict `createdAt < startDate`).
 *
 * `Season.startDate` est une heure murale de Paris, `Notification.createdAt`
 * un instant réel : la borne est convertie (`wallClockToInstant`) avant la
 * comparaison, sinon les notifications créées entre minuit UTC et minuit de
 * Paris à la frontière de saison étaient purgées à tort (1-2 h de trop).
 */
export async function purgeClosedSeasonNotificationsBatch(
  opts: RetentionOptions
): Promise<NotificationPurgeBatchResult> {
  const scope = await activeRetentionScope(opts.scope);
  const scopedDb = scopedPrisma(scope);
  const limit = opts.limit ?? RETENTION_BATCH_SIZE;
  const defaultId = await getDefaultCommunityId();
  const seasons = scope ? await Promise.all(scope.communityIds.map((id) => getActiveSeason(id))) : [await getActiveSeason()];
  const activeSeasons = seasons.filter((season) => season !== null);
  if (activeSeasons.length === 0) {
    return { notificationsAffected: 0, dryRun: opts.dryRun, seasonCycleAvailable: false };
  }

  const where: Prisma.NotificationWhereInput = { read: true, OR: activeSeasons.map((season) => ({
    ...(scope ? communityIdFilter({ communityIds: [season.communityId], includesDefault: scope.includesDefault && season.communityId === defaultId }) : {}),
    createdAt: { lt: wallClockToInstant(season.startDate) },
  })) };

  if (opts.dryRun) {
    const candidates = await scopedDb.notification.findMany({ where, select: { id: true }, take: limit });
    return { notificationsAffected: candidates.length, dryRun: true, seasonCycleAvailable: true };
  }

  const candidates = await scopedDb.notification.findMany({ where, select: { id: true }, take: limit });
  if (candidates.length === 0) {
    return { notificationsAffected: 0, dryRun: false, seasonCycleAvailable: true };
  }
  const deleted = await prisma.$transaction(async (tx) => {
    const scopedDb = scopedTransactionPrisma(tx, await lockedRetentionScope(tx, scope));
    return scopedDb.notification.deleteMany({ where: { AND: [where, { id: { in: candidates.map((c) => c.id) } }] } });
  });
  return { notificationsAffected: deleted.count, dryRun: false, seasonCycleAvailable: true };
}

/* -------------------------------------------------------------------- */
/* Données techniques — livraisons TERMINALES et RETRY-SAFE uniquement    */
/* -------------------------------------------------------------------- */

export interface TechnicalDataPurgeBatchResult {
  deliveriesAffected: number;
  dryRun: boolean;
}

/**
 * Purge UNIQUEMENT les `NotificationDelivery` :
 *   - au statut TERMINAL `SENT` ou `SKIPPED` (jamais `PENDING`/`RESERVED` —
 *     en attente ou en cours — ni `FAILED`, conservé indéfiniment pour la
 *     visibilité/le réessai admin, voir `discord-cleanup-status.ts`) ;
 *   - dont l'événement parent a une occurrence NON VIDE (`occurrence !== ""`) —
 *     les rôles à occurrence FIXE (`thread`/`announce`/`thread-summary`/
 *     `thread-close` — "SEND exactement une fois dans la vie de l'entité")
 *     ne sont JAMAIS purgés : leur unique ligne EST la garantie
 *     d'idempotence contre un ré-enqueue accidentel qui rejouerait
 *     l'événement (créerait un second fil/une seconde annonce) — les rôles
 *     à occurrence aléatoire (`invite:<id>`, `creator-member`,
 *     `member:<userId>`, `thread-delete`, `announce-delete`,
 *     `thread-reminder-<n>`) sont conçus pour être ré-enqueue-és
 *     (convergence "la plus récente gagne"), donc RETRY-SAFE même après
 *     purge de leurs anciennes lignes ;
 *   - plus vieilles que `RETENTION_TECHNICAL_DATA_RETENTION_DAYS`
 *     (`createdAt`, prudent : toujours défini, contrairement à `sentAt`
 *     qui reste `null` pour un `SKIPPED`).
 *
 * La ligne `NotificationEvent` parente n'est JAMAIS supprimée par cette
 * fonction (journal durable ; les annonces système PR B y conservent aussi
 * leur payload et leurs destinataires) — seules les livraisons sont purgées.
 */
export async function purgeTechnicalDeliveriesBatch(
  opts: RetentionOptions
): Promise<TechnicalDataPurgeBatchResult> {
  const scope = await activeRetentionScope(opts.scope);
  const limit = opts.limit ?? RETENTION_BATCH_SIZE;
  // `NotificationDelivery.createdAt` est un instant réel : jamais l'heure
  // murale de `wallClockNow()` (qui retardait la purge de 1-2 h). `opts.now`
  // doit donc être un instant réel pour cette fonction.
  const now = opts.now ?? new Date();
  const cutoff = new Date(now.getTime() - RETENTION_TECHNICAL_DATA_RETENTION_DAYS * 24 * 60 * 60 * 1000);

  const where = {
    status: { in: ["SENT", "SKIPPED"] as ("SENT" | "SKIPPED")[] },
    createdAt: { lt: cutoff },
    event: { occurrence: { not: "" }, ...communityIdFilter(scope) },
  };

  const candidates = await prisma.notificationDelivery.findMany({ where, select: { id: true }, take: limit });
  if (opts.dryRun) {
    return { deliveriesAffected: candidates.length, dryRun: true };
  }
  if (candidates.length === 0) {
    return { deliveriesAffected: 0, dryRun: false };
  }
  const deleted = await prisma.$transaction(async (tx) => {
    const mutationScope = await lockedRetentionScope(tx, scope);
    return tx.notificationDelivery.deleteMany({
      where: { ...where, id: { in: candidates.map((c) => c.id) }, event: { occurrence: { not: "" }, ...communityIdFilter(mutationScope) } },
    });
  });
  return { deliveriesAffected: deleted.count, dryRun: false };
}

/* -------------------------------------------------------------------- */
/* V2 ("Jouer maintenant") — purge des DÉTAILS de session instantanée     */
/* -------------------------------------------------------------------- */

export interface InstantSessionRowPurgeBatchResult {
  candidateInstantSessionIds: string[];
  purgedInstantSessionIds: string[];
  dryRun: boolean;
}

/**
 * Purge RÉELLEMENT la ligne `InstantSession` (et, par cascade, son journal
 * détaillé `InstantSessionPresenceInterval` — l'historique arrivée/départ
 * qui a servi au calcul de présence) une fois la fenêtre de 7 jours
 * dépassée depuis la fin effective. "Ne crée pas un nouvel historique qui
 * grossit indéfiniment" : c'est précisément ce que cette purge évite —
 * sans elle, `InstantSessionPresenceInterval` grossirait sans fin (une
 * poignée de lignes par participant et par session).
 *
 * "Purge UNIQUEMENT après règlement des récompenses" — garanti PAR
 * CONSTRUCTION, jamais par une condition bloquante supplémentaire ici :
 * `endInstantSession` (src/lib/instant-sessions.ts) règle l'XP de
 * participation de TOUS les participants SYNCHRONEMENT, juste après avoir
 * posé `status: "ENDED"`/`endedAt` — jamais de manière différée. Une
 * session `ENDED` a donc TOUJOURS déjà son XP réglé (via `XpEvent`,
 * `reason: "PARTICIPATE"`, `sourceId: instantSessionId` — SANS FK vers
 * `InstantSession`, déjà à l'abri de cette purge comme partout ailleurs
 * dans cette politique) avant même que la fenêtre de 7 jours ne
 * commence à courir. Testé explicitement (voir
 * `retention.integration.test.ts`) plutôt qu'assumé sans preuve.
 *
 * Rien d'autre à préserver spécifiquement : aucune donnée de groupe
 * durable (`GroupSessionStats`/`GroupGameStat`/`GroupActiveWeek`) n'est
 * JAMAIS alimentée par les sessions instantanées (voir le commentaire de
 * fichier de `settleInstantSessionRewards`, instant-sessions.ts — effet
 * de bord délibérément évité, jamais demandé) — rien à en extraire avant
 * suppression. Aucun MP Discord n'est jamais supprimé par cette fonction
 * (aucune capacité de suppression de MP n'existe nulle part dans cette
 * app, voir le commentaire de fichier de `instant-session-announce.ts`) —
 * seules les lignes `NotificationDelivery` techniques restent purgeables
 * séparément par `purgeTechnicalDeliveriesBatch` ci-dessus, SANS
 * modification : le SEND (`invite:<userId>`, occurrence fixe) reste
 * protégé indéfiniment (visibilité/réessai admin), les EDIT (occurrence
 * aléatoire) restent retry-safe après 30 jours — exactement le même
 * comportement déjà établi pour SESSION/TOURNAMENT, aucun changement
 * nécessaire à cette fonction pour cette nouvelle catégorie.
 */
export async function purgeEligibleInstantSessionsBatch(
  opts: RetentionOptions
): Promise<InstantSessionRowPurgeBatchResult> {
  const scope = await activeRetentionScope(opts.scope);
  const scopedDb = scopedPrisma(scope);
  const limit = opts.limit ?? RETENTION_BATCH_SIZE;
  const now = opts.now ?? wallClockNow();

  const candidates = await scopedDb.instantSession.findMany({
    where: { status: "ENDED" },
    select: { id: true, status: true, endedAt: true },
    take: limit * 4,
  });

  const candidateInstantSessionIds: string[] = [];
  const purgedInstantSessionIds: string[] = [];

  for (const instantSession of candidates) {
    if (purgedInstantSessionIds.length >= limit) break;
    const eligibility = instantSessionPurgeEligibility(instantSession);
    if (!eligibility.eligible || !isPastRetentionWindow(eligibility.referenceDate, now)) continue;
    candidateInstantSessionIds.push(instantSession.id);

    if (opts.dryRun) {
      purgedInstantSessionIds.push(instantSession.id);
      continue;
    }

    // `deleteMany` conditionné sur `status: "ENDED"` (pas un simple
    // `delete`) — protège contre une course improbable où la ligne aurait
    // déjà disparu entre la sélection et l'exécution (jamais un crash sur
    // "enregistrement introuvable").
    const deleted = await prisma.$transaction(async (tx) => {
      const scopedDb = scopedTransactionPrisma(tx, await lockedRetentionScope(tx, scope));
      return scopedDb.instantSession.deleteMany({ where: { id: instantSession.id, status: "ENDED" } });
    });
    if (deleted.count > 0) purgedInstantSessionIds.push(instantSession.id);
  }

  return { candidateInstantSessionIds, purgedInstantSessionIds, dryRun: opts.dryRun };
}

/* -------------------------------------------------------------------- */
/* Défis Tower — images de preuve déposées depuis le site                 */
/* -------------------------------------------------------------------- */

export interface TowerProofImagePurgeBatchResult {
  attemptsAffected: number;
  imagesDeleted: number;
  dryRun: boolean;
}

/**
 * Supprime les images de preuve (Blob privé) d'un défi Tower une fois la FENÊTRE DE RÉTENTION de 7 jours écoulée
 * (`HISTORY_VISIBILITY_WINDOW_DAYS`, la même que les soirées) après la dernière échéance du défi : validation, refus (contestation de 48 h
 * comprise) ou expiration. Jamais un défi encore au vote (`SUBMITTED`). La ligne du défi, son résultat et ses étages sont conservés :
 * seule la colonne `proofImages` est vidée (tableau vide, jamais NULL : la contrainte de preuve d'un défi déposé depuis le site exige la colonne renseignée). Un fichier qui ne peut pas être supprimé est journalisé (voir `deleteSessionGalleryBlobs`).
 */
export async function purgeTowerProofImagesBatch(opts: RetentionOptions): Promise<TowerProofImagePurgeBatchResult> {
  const scope = await activeRetentionScope(opts.scope);
  const scopedDb = scopedPrisma(scope);
  const limit = opts.limit ?? RETENTION_BATCH_SIZE;
  const now = opts.now ?? new Date();
  const cutoff = now.getTime() - HISTORY_VISIBILITY_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const candidates = await scopedDb.towerChallengeAttempt.findMany({
    where: { proofImages: { not: [] }, status: { not: "SUBMITTED" } },
    select: { id: true, proofImages: true, rewardedAt: true, rejectedAt: true, expiresAt: true, resubmitUntil: true },
    orderBy: { id: "asc" }, take: limit * 4,
  });
  const due = candidates.filter(attempt => {
    const reference = Math.max(...[attempt.rewardedAt, attempt.rejectedAt, attempt.expiresAt, attempt.resubmitUntil].map(date => date?.getTime() ?? 0));
    return reference < cutoff;
  }).slice(0, limit);
  const paths = due.map(attempt => parseTowerProofImages(attempt.proofImages).map(image => image.path));
  if (opts.dryRun) return { attemptsAffected: due.length, imagesDeleted: paths.flat().length, dryRun: true };
  let attemptsAffected = 0;
  const toDelete: string[] = [];
  for (const [index, attempt] of due.entries()) {
    const cleared = await scopedDb.towerChallengeAttempt.updateMany({
      where: { id: attempt.id, status: { not: "SUBMITTED" }, proofImages: { not: [] } }, data: { proofImages: [] },
    });
    if (cleared.count > 0) { attemptsAffected += 1; toDelete.push(...paths[index]); }
  }
  await deleteSessionGalleryBlobs(toDelete);
  return { attemptsAffected, imagesDeleted: toDelete.length, dryRun: false };
}

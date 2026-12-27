import { z } from "zod";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { getScopedPrisma, scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { editSetupResponse } from "@/lib/discord-rest";
import { gameLabel } from "@/lib/discord-session-game-label";
import { accessibleSessionWhereFor, getSessionAccessRole } from "@/lib/session-access";
import { applyToSession, decideSessionApplicationForDiscordMember, getDiscoverableSessionPreview, listDiscoverableSessions, requestSessionParticipation, withdrawSessionParticipation, type DiscoverableSession } from "@/lib/session-applications";
import { createOnce } from "@/lib/creation-intent";
import { createVotingSessionInTransaction } from "@/lib/session-creation";
import { isSessionAnnounceViaBotEnabledFor } from "@/lib/community-channels";
import { AnnouncementRequiredError, ANNOUNCEMENT_REQUIRED_MESSAGE, requireCommunityBotAnnouncement } from "@/lib/community-announcement-required";
import { assertDailyCreationQuota, DailyCreationLimitError, SESSION_QUOTA_MESSAGE } from "@/lib/creation-quota";
import { resolveSessionSchedule } from "@/lib/session-schedule";
import { SESSION_STATUS_LABELS } from "@/lib/session-status";
import { formatDateTimeFr, parseDateAndTime } from "@/lib/wallclock";
import { resolveGameId } from "@/lib/discord-game-lookup";
import { gameNightLine } from "@/lib/discord-links";
import type { InteractionOutput } from "@/lib/discord-interactions";

/**
 * `/soiree` — soirées GameNight, pilotées depuis Discord.
 *
 * AUCUN second système : la soirée créée ici est une `Session` ordinaire
 * (statut `VOTING`), créée par `createVotingSessionInTransaction` — la même
 * fonction que le formulaire `/sessions` — et les inscriptions sont des
 * `SessionInvite` `ACTIVE`, exactement les lignes écrites par le site. Les
 * soirées créées depuis Discord sont donc visibles, votables et gérables dans
 * GameNight, et inversement.
 *
 * Choix explicites :
 * - le jeu demandé devient une `Proposal` du créateur (la soirée reste en vote,
 *   comme sur le site ; on ne force pas un `decidedGameId` sans clôture) ;
 * - la fenêtre de vote passe par `resolveSessionSchedule` (règles existantes :
 *   refus d'une soirée trop proche, deadline ajustée) ;
 * - `announceViaBot: false` : une commande Discord ne déclenche aucune annonce
 *   ni notification en masse dans cette v1 ;
 * - capacité : `Session.attendanceCapacity` (le champ existant), contrôlée à
 *   l'inscription ; jamais un compteur parallèle ;
 * - fuseau : les dates/heures sont interprétées par `parseDateAndTime`, donc
 *   dans le fuseau de l'application (Europe/Paris), pas celui du serveur.
 *
 * Ce qui n'existe pas dans le modèle et n'est donc pas accepté ici : un titre
 * et une description libres de soirée. Les ajouter exigerait une migration
 * (`Session.title`, `Session.description`) — bloquée sans autorisation.
 */
const EPHEMERAL = 64;
const REPLY_BUDGET_MS = 10_000;
const MAX_CONTENT = 1_900;
const MAX_LISTED = 10;
const snowflake = z.string().regex(/^[0-9]{16,20}$/);

const SUBCOMMANDS = ["liste", "voir", "creer", "rejoindre", "quitter", "postuler", "retirer-candidature", "admettre", "refuser-candidature"] as const;
const WRITE_SUBCOMMANDS = new Set<string>(["creer", "rejoindre", "quitter", "postuler", "retirer-candidature", "admettre", "refuser-candidature"]);

const inputSchema = z.object({
  type: z.literal(2),
  id: snowflake,
  application_id: snowflake,
  token: z.string().min(1).max(2048),
  guild_id: snowflake.optional(),
  member: z
    .object({
      user: z.object({ id: snowflake, username: z.string().min(1).max(100), bot: z.literal(false).optional() }).optional(),
    })
    .optional(),
  user: z.object({ id: snowflake }).optional(),
  data: z.object({
    name: z.literal("soiree"),
    options: z
      .array(
        z.object({
          name: z.enum(SUBCOMMANDS),
          type: z.literal(1).optional(),
          options: z
            .array(
              z.object({
                name: z.string().min(1).max(40),
                type: z.number().optional(),
                value: z.union([z.string().max(200), z.number(), z.boolean()]).optional(),
              })
            )
            .max(6)
            .optional(),
        })
      )
      .max(1)
      .optional(),
  }),
});

const quiet = (content: string): InteractionOutput => ({
  status: 200,
  body: { type: 4, data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] } } },
});

export function sessionCommandEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.DISCORD_SESSION_COMMAND_ENABLED === "true";
}

/** Écritures (création, inscription, désinscription) : interrupteur distinct. */
export function sessionWriteEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.DISCORD_SESSION_WRITE_ENABLED === "true";
}

/** Soirée telle que lue par `/soiree` — aucune donnée privée hors communauté. */
export interface SessionView {
  id: string;
  date: Date;
  status: string;
  statusLabel: string;
  game: string | null;
  /** Jeux proposés au vote (3 au plus, par ordre de proposition), tant qu'aucun jeu n'est décidé. */
  proposedGames: string[];
  proposals: number;
  creatorName: string;
  invitees: string[];
  capacity: number | null;
  isCreator: boolean;
  isInvited: boolean;
  visibility?: "PRIVATE" | "PUBLIC" | "APPLICATION";
  applicationStatus?: string | null;
  canApply?: boolean;
  pendingApplications?: number;
  canManage?: boolean;
  canJoin?: boolean;
  confirmedCount?: number;
  waitlistCount?: number;
}

export type SessionContext =
  | { status: "OK"; userId: string; communityId: string; communityName: string }
  | { status: "NOT_MEMBER" }
  | { status: "INVALID" };

/** Contexte serveur : serveur Discord → communauté GameNight → membre actif. */
export async function resolveSessionContext(input: {
  guildId: string;
  discordId: string;
}): Promise<SessionContext> {
  const parsed = z.object({ guildId: snowflake, discordId: snowflake }).safeParse(input);
  if (!parsed.success) return { status: "INVALID" };
  const community = await prisma.community.findFirst({
    where: { discordGuildId: parsed.data.guildId, status: "ACTIVE" },
    select: { id: true, name: true },
  });
  if (!community) return { status: "NOT_MEMBER" };
  const user = await prisma.user.findUnique({ where: { discordId: parsed.data.discordId }, select: { id: true } });
  if (!user) return { status: "NOT_MEMBER" };
  const membership = await prisma.membership.findUnique({
    where: { communityId_userId: { communityId: community.id, userId: user.id } },
    select: { status: true },
  });
  if (membership?.status !== "ACTIVE") return { status: "NOT_MEMBER" };
  return { status: "OK", userId: user.id, communityId: community.id, communityName: community.name };
}

const sessionSelect = {
  id: true,
  date: true,
  status: true,
  attendanceCapacity: true,
  visibility: true,
  createdById: true,
  coOrganizerId: true,
  createdBy: { select: { discordName: true } },
  decidedGame: { select: { name: true } },
  proposals: { select: { game: { select: { name: true } } }, orderBy: { createdAt: "asc" as const }, take: 3 },
  _count: { select: { proposals: true, invites: { where: { status: "ACTIVE" as const } }, applications: { where: { status: "PENDING" as const } } } },
  invites: { where: { status: "ACTIVE" as const }, select: { userId: true, user: { select: { discordName: true } } } },
  seats: { where: { status: "CONFIRMED" }, select: { userId: true } },
} as const;

type SessionRow = {
  id: string;
  date: Date;
  status: string;
  attendanceCapacity: number | null;
  createdById: string;
  createdBy: { discordName: string };
  decidedGame: { name: string } | null;
  proposals?: Array<{ game: { name: string } }>;
  _count: { proposals: number; invites: number; applications: number };
  invites: Array<{ userId: string; user: { discordName: string } }>;
  visibility: string;
  coOrganizerId: string | null;
  seats: Array<{ userId: string }>;
};

function toView(row: SessionRow, userId: string): SessionView {
  return {
    id: row.id,
    date: row.date,
    status: row.status,
    statusLabel: SESSION_STATUS_LABELS[row.status as keyof typeof SESSION_STATUS_LABELS]?.label ?? row.status,
    game: row.decidedGame?.name ?? null,
    proposedGames: (row.proposals ?? []).map((proposal) => proposal.game.name),
    proposals: row._count.proposals,
    creatorName: row.createdBy.discordName,
    invitees: row.invites.map((invite) => invite.user.discordName),
    capacity: row.attendanceCapacity,
    isCreator: row.createdById === userId,
    isInvited: row.invites.some((invite) => invite.userId === userId),
    visibility: row.visibility === "PUBLIC" || row.visibility === "APPLICATION" ? row.visibility : "PRIVATE",
    applicationStatus: null,
    canApply: false,
    pendingApplications: row._count.applications,
    canManage: row.createdById === userId || row.coOrganizerId === userId,
    confirmedCount: row.seats.length,
    waitlistCount: 0,
  };
}

function toDiscoverableView(row: DiscoverableSession): SessionView {
  return {
    id: row.id,
    date: row.date,
    status: row.status,
    statusLabel: SESSION_STATUS_LABELS[row.status as keyof typeof SESSION_STATUS_LABELS]?.label ?? row.status,
    game: row.decidedGameName,
    proposedGames: [],
    proposals: 0,
    creatorName: row.organizerName,
    invitees: [],
    capacity: row.attendanceCapacity,
    isCreator: false,
    isInvited: false,
    visibility: row.visibility,
    applicationStatus: row.applicationStatus,
    canApply: row.canApply,
    canJoin: row.canJoin,
    confirmedCount: row.confirmedCount,
    waitlistCount: row.waitlistCount,
    pendingApplications: 0,
    canManage: false,
  };
}

/** Prochaines soirées accessibles : créateur ou invité ACTIF (règle du site). */
export async function loadUpcomingSessions(input: {
  userId: string;
  communityId: string;
  now?: Date;
  /** Plafond de lignes lues (défaut `MAX_LISTED`) ; l'autocomplétion en lit davantage pour filtrer avant de plafonner à 25. */
  limit?: number;
}): Promise<SessionView[]> {
  const scopedDb = await getScopedPrisma(input.userId);
  const rows = await scopedDb.session.findMany({
    where: {
      AND: [
        await accessibleSessionWhereFor(input.userId),
        { communityId: input.communityId },
        { status: { in: ["VOTING", "SCHEDULED"] } },
        { date: { gte: input.now ?? new Date() } },
      ],
    },
    select: sessionSelect,
    orderBy: { date: "asc" },
    take: input.limit ?? MAX_LISTED,
  });
  return rows.map((row) => toView(row as SessionRow, input.userId));
}

/** Prochaines soirées de la guilde : accessibles et ouvrables, sans contenu privé des autres. */
export async function loadSessionList(input: { userId: string; communityId: string }): Promise<SessionView[]> {
  const [accessible, discoverable] = await Promise.all([
    loadUpcomingSessions({ ...input, limit: MAX_LISTED }),
    listDiscoverableSessions(input.userId, undefined, MAX_LISTED, input.communityId),
  ]);
  const byId = new Map([...accessible, ...discoverable.map(toDiscoverableView)].map((session) => [session.id, session]));
  return [...byId.values()].sort((a, b) => a.date.getTime() - b.date.getTime()).slice(0, MAX_LISTED);
}

/** Détail d'une soirée — refusé (null) si l'accès n'est pas établi côté serveur. */
export async function loadSessionDetail(input: { userId: string; sessionId: string }): Promise<SessionView | null> {
  if (!z.string().min(1).max(40).safeParse(input.sessionId).success) return null;
  if (await getSessionAccessRole(input.userId, input.sessionId)) {
    const scopedDb = await getScopedPrisma(input.userId);
    const row = await scopedDb.session.findUnique({ where: { id: input.sessionId }, select: sessionSelect });
    if (row) return toView(row as SessionRow, input.userId);
  }
  const preview = await getDiscoverableSessionPreview(input.userId, input.sessionId);
  return preview ? toDiscoverableView(preview) : null;
}

export function renderSessionList(sessions: SessionView[], communityName: string): string {
  if (sessions.length === 0) {
    return `Aucune soirée accessible sur **${communityName}** pour le moment. Crée la tienne avec \`/soiree creer\`.`;
  }
  return [
    `🎲 **Prochaines soirées — ${communityName}**`,
    ...sessions.map((session) => {
      const confirmed = session.confirmedCount ?? session.invitees.length + 1;
      const places = session.capacity ? ` · ${confirmed}/${session.capacity}` : ` · ${confirmed} participant(s)`;
      const state = session.isCreator ? " · tu organises" : session.isInvited ? " · inscrit" : session.applicationStatus === "PENDING" ? " · candidature en attente" : session.visibility === "APPLICATION" ? " · candidatures ouvertes" : session.visibility === "PUBLIC" ? " · ouverte" : "";
      return `• **${gameLabel(session)}** — ${formatDateTimeFr(session.date)}${places}${state} · \`${session.id}\``;
    }),
    "Utilise `/soiree voir` ou `/soiree rejoindre` avec l’identifiant affiché.",
  ].join("\n").slice(0, MAX_CONTENT);
}

export function renderSessionDetail(session: SessionView): string {
  const participants = [session.creatorName, ...session.invitees].slice(0, 15);
  const confirmed = session.confirmedCount ?? participants.length;
  const places = session.capacity ? `${confirmed}/${session.capacity} places confirmées${session.waitlistCount ? ` · ${session.waitlistCount} en attente` : ""}` : `${participants.length} participant(s)`;
  const action = session.isCreator
    ? "Tu peux gérer cette soirée sur GameNight."
    : session.isInvited
      ? "Tu es inscrit : `/soiree quitter` pour te désinscrire."
      : session.applicationStatus === "PENDING"
        ? "Ta candidature est en attente : `/soiree retirer-candidature` pour la retirer."
        : session.visibility === "APPLICATION"
          ? "`/soiree postuler` pour candidater."
          : "`/soiree rejoindre` pour t’inscrire ou rejoindre la liste d’attente.";
  return [
    `🎲 **Soirée${session.game || session.proposedGames.length ? ` · ${gameLabel(session)}` : ""}**`,
    `${formatDateTimeFr(session.date)} · ${session.statusLabel} · ${places}`,
    `Organisateur : ${session.creatorName}${session.isCreator ? " (toi)" : ""}`,
    `Participants : ${participants.join(", ")}`,
    session.proposals > 0 ? `Jeux proposés : ${session.proposals} — le vote se fait sur GameNight.` : "Aucun jeu proposé pour l’instant.",
    action,
    gameNightLine(`/sessions/${encodeURIComponent(session.id)}`),
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, MAX_CONTENT);
}

/** Inscription idempotente, dans la limite de `attendanceCapacity`. */
export async function joinSession(input: { userId: string; sessionId: string; message?: string }): Promise<
  "joined" | "already" | "pending" | "waitlisted" | "creator" | "full" | "missing" | "unavailable"
> {
  const result = await requestSessionParticipation(input.userId, input.sessionId, input.message ?? "");
  if (!result.ok) return result.reason === "not_found" ? "missing" : "unavailable";
  if (result.status === "PENDING") return "pending";
  if (result.status === "WAITLIST") return "waitlisted";
  if (result.status === "ALREADY") return "already";
  return "joined";
}

/** Désinscription idempotente ; un créateur ne « quitte » pas sa propre soirée. */
export async function leaveSession(input: { userId: string; sessionId: string }): Promise<
  "left" | "withdrawn" | "creator" | "missing" | "not_invited"
> {
  const result = await withdrawSessionParticipation(input.userId, input.sessionId);
  if (result.ok) return result.status === "WITHDRAWN" ? "withdrawn" : "left";
  if (result.reason === "creator") return "creator";
  if (result.reason === "not_found") return "missing";
  if (result.reason === "not_invited") return "not_invited";
  return "not_invited";
}

/** Création : même transaction et même service que le formulaire `/sessions`. */
export async function createSessionFromDiscord(input: {
  userId: string;
  communityId: string;
  gameQuery: string;
  /** `/assistant` (R10) : jeu déjà reconnu (`null` = on choisira ensemble) et personnes invitées, déjà filtrées sur la communauté. */
  gameId?: string | null;
  guestIds?: string[];
  dateStr: string;
  timeStr: string;
  places: number | null;
  now?: Date;
  /** Identifiant de l'interaction : Discord peut la livrer deux fois, une seule soirée en naît. */
  interactionId?: string;
}): Promise<
  | { status: "CREATED"; sessionId: string; date: Date; game: string | null }
  | { status: "GAME_NOT_FOUND" }
  | { status: "GAME_AMBIGUOUS"; names: string[] }
  | { status: "INVALID_DATE" }
  | { status: "TOO_CLOSE" }
  | { status: "INVALID_PLACES" }
  | { status: "DAILY_LIMIT" }
  | { status: "NO_CHANNEL" }
  | { status: "UNAVAILABLE" }
> {
  if (input.places !== null && (!Number.isInteger(input.places) || input.places < 2 || input.places > 20)) {
    return { status: "INVALID_PLACES" };
  }
  let game: { id: string; name: string } | null = null;
  if (input.gameId !== undefined) {
    game = input.gameId ? await prisma.game.findUnique({ where: { id: input.gameId }, select: { id: true, name: true } }) : null;
    if (input.gameId && !game) return { status: "GAME_NOT_FOUND" };
  } else {
    const found = await resolveGameId(input.gameQuery);
    if (found.kind === "NONE") return { status: "GAME_NOT_FOUND" };
    if (found.kind === "AMBIGUOUS") return { status: "GAME_AMBIGUOUS", names: found.names };
    game = found;
  }
  const schedule = resolveSessionSchedule({
    dateStr: input.dateStr,
    timeStr: input.timeStr,
    deadlineDateStr: "",
    deadlineTimeStr: "",
    deadlineOffset: "2",
  });
  if (!schedule.ok) return schedule.error === "session_trop_proche" ? { status: "TOO_CLOSE" } : { status: "INVALID_DATE" };

  try {
    // Même garde que le site, avant toute écriture : sans salon d'annonce, ni soirée ni plafond du jour consommé.
    await requireCommunityBotAnnouncement(input.communityId, await isSessionAnnounceViaBotEnabledFor(input.communityId));
    const { result: created } = await createOnce(input.userId, "DISCORD_SESSION", input.interactionId, async (tx) => {
      const scopedDb = scopedTransactionPrisma(tx, { communityIds: [input.communityId], includesDefault: false });
      // Plafond de soirées par jour (audit 1.14), le même compteur que le formulaire du site ; refus avant toute écriture.
      await assertDailyCreationQuota("SESSION", input.userId, tx);
      const session = await createVotingSessionInTransaction(tx, {
        createdById: input.userId,
        communityId: input.communityId,
        date: schedule.date,
        votingDeadline: schedule.votingDeadline,
        customReminderMessage: null,
        reminderTimings: [1440, 120],
        // Aucune annonce Discord déclenchée par une commande : explicitement false.
        announceViaBot: false,
        notifiedUserIds: input.guestIds ?? [],
      });
      // Le jeu demandé devient une proposition du créateur : la soirée reste en
      // vote comme sur le site (aucun `decidedGameId` forcé hors clôture).
      if (game) await scopedDb.proposal.create({ data: { sessionId: session.id, gameId: game.id, proposedById: input.userId } });
      await scopedDb.session.update({
        where: { id: session.id },
        data: { attendanceCapacity: input.places },
      });
      return session;
    }, ({ id }) => id, (tx, id) => {
      const scopedDb = scopedTransactionPrisma(tx, { communityIds: [input.communityId], includesDefault: false });
      return scopedDb.session.findUniqueOrThrow({ where: { id } });
    });
    return { status: "CREATED", sessionId: created.id, date: created.date, game: game?.name ?? null };
  } catch (error) {
    if (error instanceof DailyCreationLimitError) return { status: "DAILY_LIMIT" };
    if (error instanceof AnnouncementRequiredError) return { status: "NO_CHANNEL" };
    logger.warn("discord-session", "Création de soirée refusée.", {
      errorType: error instanceof Error ? error.name : "unknown",
    });
    return { status: "UNAVAILABLE" };
  }
}

export function handleSignedSessionInteraction(body: unknown, timestamp: string | null): InteractionOutput {
  const parsed = inputSchema.safeParse(body);
  if (!parsed.success) return { status: 400 };
  const interaction = parsed.data;
  const seconds = Number(timestamp);
  if (
    !timestamp ||
    !Number.isFinite(seconds) ||
    Math.abs(Date.now() / 1000 - seconds) > 300 ||
    interaction.application_id !== process.env.DISCORD_CLIENT_ID
  ) {
    return { status: 400 };
  }
  if (!interaction.guild_id) return quiet("Utilise cette commande dans le serveur de la communauté.");
  if (!sessionCommandEnabled()) return quiet("La commande /soiree n’est pas encore ouverte sur ce serveur.");

  const sub = interaction.data.options?.[0];
  const subName = sub?.name ?? "liste";
  if (WRITE_SUBCOMMANDS.has(subName) && !sessionWriteEnabled()) {
    return quiet("Créer ou rejoindre une soirée depuis Discord n’est pas encore ouvert. Tu peux le faire sur GameNight.");
  }
  const options = sub?.options ?? [];
  const text = (name: string): string => {
    const value = options.find((option) => option.name === name)?.value;
    return typeof value === "string" ? value.trim() : "";
  };

  const discordId = interaction.member?.user?.id ?? interaction.user?.id;
  if (!discordId) return { status: 400 };
  const guildId = interaction.guild_id;
  const sessionId = text("soiree");

  return {
    status: 200,
    body: { type: 5, data: { flags: EPHEMERAL } },
    runSession: async () => {
      let content: string;
      try {
        const context = await resolveSessionContext({ guildId, discordId });
        if (context.status !== "OK") {
          content =
            context.status === "NOT_MEMBER"
              ? "Ton compte n’est pas encore membre de cette communauté GameNight. Connecte-toi une première fois sur le site."
              : "Cette demande est invalide. Réessaie depuis le serveur de la communauté.";
        } else if (subName === "liste") {
          content = renderSessionList(
            await loadSessionList({ userId: context.userId, communityId: context.communityId }),
            context.communityName
          );
        } else if (subName === "voir") {
          const detail = sessionId ? await loadSessionDetail({ userId: context.userId, sessionId }) : null;
          content = detail
            ? renderSessionDetail(detail)
            : "Soirée introuvable ou privée : elle n’apparaît que pour son organisateur et ses invités.";
        } else if (subName === "creer") {
          const rawPlaces = options.find((option) => option.name === "places")?.value;
          const created = await createSessionFromDiscord({
            userId: context.userId,
            communityId: context.communityId,
            gameQuery: text("jeu"),
            dateStr: text("date"),
            timeStr: text("heure"),
            places: typeof rawPlaces === "number" ? Math.trunc(rawPlaces) : null,
            interactionId: interaction.id,
          });
          content = describeCreation(created);
        } else if (subName === "postuler") {
          const result = await applyToSession(context.userId, sessionId, text("message"));
          content = result.ok ? "✅ Ta candidature est envoyée à l’organisateur. Tu peux la retirer avec `/soiree retirer-candidature`." : "Cette soirée n’accepte pas ta candidature, ou elle n’est plus ouverte.";
        } else if (subName === "retirer-candidature") {
          const result = await withdrawSessionParticipation(context.userId, sessionId);
          content = result.ok && result.status === "WITHDRAWN" ? "Ta candidature a été retirée." : "Aucune candidature en attente n’a été retirée.";
        } else if (subName === "admettre" || subName === "refuser-candidature") {
          const discordApplicantId = text("membre");
          const result = await decideSessionApplicationForDiscordMember(context.userId, sessionId, discordApplicantId, subName === "admettre" ? "ACCEPT" : "DECLINE");
          content = result.ok
            ? (subName === "admettre" ? "✅ Candidature acceptée; l’accès et la place sont gérés par GameNight." : "Candidature refusée.")
            : result.reason === "forbidden" ? "Seul l’organisateur ou son coorganisateur peut décider." : "Candidature introuvable ou déjà décidée.";
        } else {
          content = await applyRegistrationChange({ subName, sessionId, userId: context.userId });
        }
      } catch (error) {
        logger.warn("discord-session", "Échec du traitement /soiree.", {
          errorType: error instanceof Error ? error.name : "unknown",
        });
        content = "Impossible de traiter la soirée pour le moment. Réessaie dans un instant.";
      }
      const sent = await editSetupResponse({
        applicationId: interaction.application_id,
        token: interaction.token,
        content: content.slice(0, MAX_CONTENT),
        deadline: new Date(Date.now() + REPLY_BUDGET_MS),
      });
      if (!sent.ok) logger.error("discord-session", "Réponse privée /soiree non livrée.", { kind: sent.kind });
    },
  };
}

export function describeCreation(result: Awaited<ReturnType<typeof createSessionFromDiscord>>): string {
  switch (result.status) {
    case "CREATED":
      return [
        "✅ **Soirée créée**",
        result.game
          ? `${formatDateTimeFr(result.date)} · **${result.game}** est proposé au vote (le jeu n’est pas encore décidé)`
          : `${formatDateTimeFr(result.date)} · le jeu se choisira ensemble`,
        gameNightLine(`/sessions/${encodeURIComponent(result.sessionId)}`) ?? "Elle est déjà visible dans GameNight, où le vote et la gestion se font comme d’habitude.",
        "Fenêtre de vote ouverte : les participants peuvent voter sur place jusqu’à 2 h avant.",
      ].join("\n");
    case "GAME_NOT_FOUND":
      return "Jeu introuvable : précise le nom exact du jeu.";
    case "GAME_AMBIGUOUS":
      return `Plusieurs jeux correspondent : ${result.names.join(", ")}. Précise le nom exact.`;
    case "TOO_CLOSE":
      return "Cette soirée est trop proche : il faut au moins 30 minutes entre maintenant et l’heure choisie.";
    case "INVALID_PLACES":
      return "Le nombre de places doit être un entier entre 2 et 20.";
    case "INVALID_DATE":
      return "Date ou heure invalide : utilise `date:2026-12-05` et `heure:21:00`.";
    case "DAILY_LIMIT":
      return SESSION_QUOTA_MESSAGE;
    case "NO_CHANNEL":
      return ANNOUNCEMENT_REQUIRED_MESSAGE;
    default:
      return "La soirée n’a pas pu être créée. Réessaie dans un instant.";
  }
}

async function applyRegistrationChange(input: {
  subName: string;
  sessionId: string;
  userId: string;
}): Promise<string> {
  if (!input.sessionId) {
    return input.subName === "rejoindre"
      ? "Indique la soirée : `/soiree rejoindre soiree:<identifiant>` (visible avec `/soiree liste`)."
      : "Indique la soirée : `/soiree quitter` (choisis la soirée dans la liste proposée).";
  }
  if (input.subName === "rejoindre") {
    switch (await joinSession({ userId: input.userId, sessionId: input.sessionId })) {
      case "joined":
        return "✅ Tu es inscrit. La soirée apparaît maintenant dans ton GameNight.";
      case "already":
        return "Tu es déjà inscrit à cette soirée.";
      case "pending":
        return "Cette soirée est sur candidature : utilise `/soiree postuler` pour envoyer ta candidature.";
      case "waitlisted":
        return "Tu es inscrit·e sur la liste d’attente. Tu seras promu·e dès qu’une place se libère.";
      case "creator":
        return "Tu organises cette soirée : aucune inscription n’est nécessaire.";
      case "full":
        return "Cette soirée est complète.";
      case "missing":
        return "Soirée introuvable.";
      default:
        return "Cette soirée n’accepte plus d’inscription.";
    }
  }
  switch (await leaveSession({ userId: input.userId, sessionId: input.sessionId })) {
    case "left":
      return "Tu as quitté la soirée : son accès est retiré, tes contributions passées restent visibles aux autres invités.";
    case "withdrawn":
      return "Ta candidature a été retirée.";
    case "creator":
      return "Tu organises cette soirée : on ne la quitte pas, on l’annule. Utilise « Annuler la soirée » sur la page de la soirée dans GameNight (`/sessions`).";
    case "not_invited":
      return "Tu ne fais pas partie de cette soirée.";
    default:
      return "Soirée introuvable.";
  }
}

/** Réexport utilitaire : interprétation d'une date saisie, testable sans base. */
export function parseDiscordSessionDate(dateStr: string, timeStr: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !/^\d{1,2}:\d{2}$/.test(timeStr)) return null;
  const parsed = parseDateAndTime(dateStr, timeStr);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

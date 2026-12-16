import { z } from "zod";
import { matchesGameSearch } from "@/lib/game-search";
import { resolveSessionContext, loadUpcomingSessions, type SessionView } from "@/lib/discord-session-commands";
import { listDiscoverableSessions } from "@/lib/session-applications";
import { logger } from "@/lib/logger";
import { gameLabel } from "@/lib/discord-session-game-label";

/**
 * Autocomplétion de `/soiree voir|rejoindre|quitter`.
 *
 * Réutilise `loadUpcomingSessions` : l'accessibilité (organisateur, invités,
 * communauté) est donc exactement celle de `/soiree liste`, sans requête
 * parallèle. Les choix ne contiennent jamais d'identifiant Discord ni d'e-mail ;
 * la valeur reste l'identifiant de la soirée, relu avant toute écriture.
 */
const MAX_CHOICES = 25;
const CREATOR_SUFFIX = " (tu l’organises : utilise Annuler)";
/** Soirées lues avant filtrage : assez pour que le texte saisi retrouve une soirée au-delà des 25 premières. */
const FETCH_LIMIT = 100;
const snowflake = z.string().regex(/^[0-9]{16,20}$/);
const MODES = ["voir", "rejoindre", "quitter", "postuler", "retirer-candidature", "admettre", "refuser-candidature"] as const;
export type SessionAutocompleteMode = (typeof MODES)[number];

const schema = z.object({
  type: z.literal(4),
  application_id: snowflake,
  guild_id: snowflake.optional(),
  member: z.object({ user: z.object({ id: snowflake }).optional() }).optional(),
  user: z.object({ id: snowflake }).optional(),
  data: z.object({
    name: z.literal("soiree"),
    options: z
      .array(
        z.object({
          name: z.string().min(1).max(40),
          focused: z.boolean().optional(),
          options: z
            .array(
              z.object({
                name: z.string().min(1).max(40),
                value: z.union([z.string(), z.number()]).optional(),
                focused: z.boolean().optional(),
              })
            )
            .max(2)
            .optional(),
        })
      )
      .max(1)
      .optional(),
  }),
});

const dateFormatter = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  weekday: "short",
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export interface SessionChoice {
  name: string;
  value: string;
}

/** Nombre de places réellement libres ; `null` quand la capacité est illimitée. */
export function remainingSeats(session: SessionView): number | null {
  const taken = session.confirmedCount ?? session.invitees.length + 1; // Compatibilité des soirées sans projection de sièges.
  return session.capacity === null ? null : Math.max(0, session.capacity - taken);
}

export function filterSessionCandidates(sessions: SessionView[], query: string): SessionView[] {
  // Alias de jeu compris (« CS2 » trouve « Counter-Strike 2 »).
  return sessions.filter((session) =>
    matchesGameSearch(`${session.game ?? (session.proposedGames.join(" ") || "jeu a definir")} ${session.creatorName}`, query)
  );
}

export function toSessionChoices(sessions: SessionView[], mode: SessionAutocompleteMode): SessionChoice[] {
  return sessions
    .filter((session) => {
      switch (mode) {
        case "rejoindre": return session.visibility === "PUBLIC" && session.canJoin !== false && !session.isCreator && !session.isInvited;
        case "postuler": return session.visibility === "APPLICATION" && session.canApply === true;
        case "retirer-candidature": return session.applicationStatus === "PENDING";
        case "admettre":
        case "refuser-candidature": return session.canManage === true && (session.pendingApplications ?? 0) > 0;
        case "quitter": return session.isInvited || session.isCreator || session.applicationStatus === "PENDING";
        default: return true;
      }
    })
    .filter((session) => (mode === "quitter" ? session.isInvited || session.isCreator || session.applicationStatus === "PENDING" : true))
    .slice(0, MAX_CHOICES)
    .map((session) => {
      const seats = remainingSeats(session);
      const places = seats === null ? `${session.invitees.length + 1} participant(s)` : seats === 0 && mode === "rejoindre" ? "liste d’attente" : `${seats} place(s) libre(s)`;
      const base = `${gameLabel(session)} · ${dateFormatter.format(session.date)} · ${places}`;
      // Organisatrice : on ne quitte pas sa propre soirée, on l'annule ; le suffixe est toujours conservé (100 caractères au plus).
      const name = mode === "quitter" && session.isCreator
        ? `${base.slice(0, 100 - CREATOR_SUFFIX.length)}${CREATOR_SUFFIX}`
        : base.slice(0, 100);
      return { name, value: session.id };
    });
}

/** Réponse d'autocomplétion (type 8). Aucune écriture, aucun accès avant validation. */
export async function buildSessionAutocompleteResponse(body: unknown, timestamp: string | null) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) return { status: 400 as const };
  const interaction = parsed.data;
  const seconds = Number(timestamp);
  if (
    !timestamp ||
    !Number.isFinite(seconds) ||
    Math.abs(Date.now() / 1000 - seconds) > 300 ||
    interaction.application_id !== process.env.DISCORD_CLIENT_ID ||
    !interaction.guild_id
  ) {
    return { status: 400 as const };
  }
  const sub = interaction.data.options?.[0];
  if (!sub || !(MODES as readonly string[]).includes(sub.name)) return { status: 400 as const };
  const mode = sub.name as SessionAutocompleteMode;

  const discordId = interaction.member?.user?.id ?? interaction.user?.id;
  if (!discordId) return { status: 400 as const };
  // Une panne de base ne doit jamais remonter à Discord : liste vide, erreur journalisée (le joueur peut retaper la référence).
  try {
    const context = await resolveSessionContext({ guildId: interaction.guild_id, discordId });
    if (context.status !== "OK") return { status: 200 as const, body: { type: 8, data: { choices: [] } } };

    const focused = sub.options?.find((option) => option.focused)?.value;
    const query = typeof focused === "string" ? focused : "";
  const sessions = await loadUpcomingSessions({ userId: context.userId, communityId: context.communityId, limit: FETCH_LIMIT });
    const discoverable = ["voir", "rejoindre", "quitter", "postuler", "retirer-candidature"].includes(mode)
      ? await listDiscoverableSessions(context.userId, undefined, FETCH_LIMIT)
      : [];
    const discoveredViews: SessionView[] = discoverable.map(session => ({
      id: session.id,
      date: session.date,
      status: session.status,
      statusLabel: session.status === "SCHEDULED" ? "Planifiée" : "Vote ouvert",
      game: session.decidedGameName,
      proposedGames: [],
      proposals: 0,
      creatorName: session.organizerName,
      invitees: [],
      capacity: session.attendanceCapacity,
      isCreator: false,
      isInvited: false,
      visibility: session.visibility,
      applicationStatus: session.applicationStatus,
      canApply: session.canApply,
      canManage: false,
      canJoin: session.canJoin,
      confirmedCount: session.confirmedCount,
      waitlistCount: session.waitlistCount,
    }));
    const sessionsById = new Map([...sessions, ...discoveredViews].map(session => [session.id, session]));
    return {
      status: 200 as const,
      body: { type: 8, data: { choices: toSessionChoices(filterSessionCandidates([...sessionsById.values()], query), mode) } },
    };
  } catch (error) {
    logger.error("discord-session-autocomplete", error, { mode });
    return { status: 200 as const, body: { type: 8, data: { choices: [] } } };
  }
}

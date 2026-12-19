import { getScopedPrisma } from "@/lib/community-scoped-client";
import { plural } from "@/lib/plural";
import { projectOrganizerEnabled } from "@/lib/projects-rules";
import { formatDateTimeFr } from "@/lib/wallclock";

/**
 * Sondage de disponibilités rattaché à un projet (audit 18/12, point 5, « design B »). Fiche projet en lecture
 * seule : statut, créneaux, nombre de réponses (agrégat, jamais les noms ni les réponses individuelles).
 * Les créneaux sont stockés en heure murale d'Europe/Paris : `formatDateTimeFr` les affiche tels quels,
 * comme la page du sondage.
 */
export type ProjectPollResult = { ok: true } | { ok: false; reason: "disabled" | "missing" | "forbidden" | "poll_missing" };

export type ProjectPollSummary = {
  id: string;
  title: string;
  status: "OPEN" | "CLOSED";
  statusLabel: string;
  slots: { id: string; label: string; chosen: boolean }[];
  responseCount: number;
  responseLabel: string;
};

type PollRow = {
  id: string; title: string; status: "OPEN" | "CLOSED"; chosenSlotId: string | null;
  slots: { id: string; start: Date; responses: { userId: string }[] }[];
};

export function summarizeProjectPoll(poll: PollRow): ProjectPollSummary {
  const respondents = new Set(poll.slots.flatMap((slot) => slot.responses.map((response) => response.userId)));
  const count = respondents.size;
  return {
    id: poll.id,
    title: poll.title,
    status: poll.status,
    statusLabel: poll.status === "OPEN" ? "Sondage ouvert" : "Sondage clos",
    slots: [...poll.slots].sort((a, b) => a.start.getTime() - b.start.getTime())
      .map((slot) => ({ id: slot.id, label: formatDateTimeFr(slot.start), chosen: slot.id === poll.chosenSlotId })),
    responseCount: count,
    responseLabel: `${count} ${plural(count, "réponse")}`,
  };
}

/** Sondage le plus récent rattaché au projet, ou null (aucun sondage). Scopé par communauté. */
export async function getProjectAvailabilityPoll(userId: string, communityId: string, projectId: string): Promise<ProjectPollSummary | null> {
  if (!projectOrganizerEnabled()) return null;
  const scopedDb = await getScopedPrisma(userId);
  const poll = await scopedDb.sessionAvailabilityPoll.findFirst({
    where: { projectId, communityId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true, title: true, status: true, chosenSlotId: true,
      slots: { select: { id: true, start: true, responses: { select: { userId: true } } } },
    },
  });
  return poll ? summarizeProjectPoll(poll) : null;
}

/** Sondages de l'organisateur, de cette communauté, pas encore rattachés à un projet. */
export async function listAttachablePolls(userId: string, communityId: string) {
  if (!projectOrganizerEnabled()) return [];
  const scopedDb = await getScopedPrisma(userId);
  return scopedDb.sessionAvailabilityPoll.findMany({
    where: { createdById: userId, communityId, projectId: null },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 20,
    select: { id: true, title: true, status: true },
  });
}

async function ownProject(actorId: string, communityId: string, projectId: string) {
  const scopedDb = await getScopedPrisma(actorId);
  const project = await scopedDb.project.findFirst({ where: { id: projectId, communityId }, select: { organizerId: true } });
  return { scopedDb, project };
}

/** L'organisateur rattache un de SES sondages (même communauté, pas déjà rattaché) à son projet. */
export async function attachPollToProject(actorId: string, communityId: string, projectId: string, pollId: string): Promise<ProjectPollResult> {
  if (!projectOrganizerEnabled()) return { ok: false, reason: "disabled" };
  const { scopedDb, project } = await ownProject(actorId, communityId, projectId);
  if (!project) return { ok: false, reason: "missing" };
  if (project.organizerId !== actorId) return { ok: false, reason: "forbidden" };
  const result = await scopedDb.sessionAvailabilityPoll.updateMany({
    where: { id: pollId, communityId, createdById: actorId, projectId: null },
    data: { projectId },
  });
  return result.count === 1 ? { ok: true } : { ok: false, reason: "poll_missing" };
}

/** Détache le sondage (il n'est pas supprimé). */
export async function detachPollFromProject(actorId: string, communityId: string, projectId: string, pollId: string): Promise<ProjectPollResult> {
  if (!projectOrganizerEnabled()) return { ok: false, reason: "disabled" };
  const { scopedDb, project } = await ownProject(actorId, communityId, projectId);
  if (!project) return { ok: false, reason: "missing" };
  if (project.organizerId !== actorId) return { ok: false, reason: "forbidden" };
  const result = await scopedDb.sessionAvailabilityPoll.updateMany({ where: { id: pollId, communityId, projectId }, data: { projectId: null } });
  return result.count === 1 ? { ok: true } : { ok: false, reason: "poll_missing" };
}

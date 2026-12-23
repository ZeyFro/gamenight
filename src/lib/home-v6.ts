import "server-only";
import type { HomeAvailability } from "@/components/app/HomeBlocks";
import { WHATS_NEW_TYPE_LABELS } from "@/components/app/HomeBlocks";
import type { HomeFriend, HomeNews, HomeSession } from "@/components/v6/V6Home";
import { auraColor } from "@/lib/auras";
import { getScopedPrisma } from "@/lib/community-scoped-client";
import { writeCommunityIdForUser } from "@/lib/community-stats";
import { loadTonightPeople } from "@/lib/home-v5";
import type { WhatsNewItem } from "@/lib/home-whats-new";
import { formatWhatsNewDate, isWhatsNewRecent } from "@/lib/home-whats-new-format";
import { getMissionSummary, type MissionSummary } from "@/lib/missions/mission-service";
import { plural } from "@/lib/plural";
import { getProfileCosmetic } from "@/lib/profile-cosmetics";
import { accessibleSessionWhereFor } from "@/lib/session-access";
import { isVoteVetoEnabled } from "@/lib/session-veto";
import { isVotingOpen } from "@/lib/sessions";
import { readPublishedWeekOffers } from "@/lib/shop/rotation-service";
import { formatDateFr } from "@/lib/wallclock";
import { getShopItem } from "@/lib/xp-shop";

/** Données propres à l'accueil V6 (`V6_ENABLED`), en plus de celles déjà lues par la page. Lecture seule. */

const twoDigits = (value: number) => String(value).padStart(2, "0");

/** Soirée, propositions et mes votes, seulement si la soirée est visible par le membre. Aucun nom de votant n'est transmis. */
export async function loadHomeSession(userId: string, sessionId: string | null, tonight: boolean): Promise<HomeSession | null> {
  if (!sessionId) return null;
  const scopedDb = await getScopedPrisma(userId);
  const session = await scopedDb.session.findFirst({
    where: { AND: [{ id: sessionId }, await accessibleSessionWhereFor(userId)] },
    select: {
      id: true, name: true, date: true, status: true, votingDeadline: true, createdById: true,
      createdBy: { select: { discordName: true } },
      invites: { where: { status: "ACTIVE" }, select: { userId: true } },
      decidedGame: { select: { name: true, coverUrl: true } },
      proposals: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          game: { select: { name: true, coverUrl: true } },
          votes: { where: { userId }, select: { id: true } },
          _count: { select: { votes: true, vetoes: true } },
        },
      },
    },
  });
  if (!session) return null;
  const veto = isVoteVetoEnabled();
  return {
    id: session.id,
    name: session.name?.trim() || null,
    when: tonight ? "Ce soir" : formatDateFr(session.date),
    // Les dates de soirée sont stockées en heure de Paris « murale » : lecture en UTC, sans conversion.
    hour: twoDigits(session.date.getUTCHours()),
    minute: twoDigits(session.date.getUTCMinutes()),
    organizer: session.createdById === userId ? "toi" : session.createdBy.discordName,
    participants: new Set([session.createdById, ...session.invites.map((invite) => invite.userId)]).size,
    state: session.status !== "VOTING" ? "scheduled" : isVotingOpen(session) ? "open" : "closed",
    decidedGame: session.decidedGame && { name: session.decidedGame.name, cover: session.decidedGame.coverUrl },
    proposals: session.proposals.map((proposal) => ({
      id: proposal.id,
      game: proposal.game.name,
      cover: proposal.game.coverUrl,
      votes: proposal._count.votes,
      mine: proposal.votes.length > 0,
      vetoed: veto && proposal._count.vetoes > 0,
    })),
  };
}

/** « dès 20 h », « dès 21 h 30 » : seulement l'heure enregistrée dans le planning. */
export function sinceLabel(start: string | null): string {
  if (start === null) return "toute la journée";
  const [hour, minute] = start.split(":");
  return `dès ${Number(hour)} h${minute === "00" ? "" : ` ${minute}`}`;
}

/**
 * Joueurs dispo ce soir ; `null` sans « Qui joue ce soir ? ». Ceux qui se sont déclarés d'abord (pour un jeu, donc sans heure :
 * « ce soir »), puis ceux du planning dans l'ordre de leur heure.
 */
export async function loadHomeFriends(viewerId: string, availability: HomeAvailability): Promise<HomeFriend[] | null> {
  if (availability.mode !== "tonight") return null;
  const { planned = [], plannedStarts } = availability;
  const start = new Map(planned.map(({ id }) => [id, plannedStarts?.get(id) ?? null]));
  const people = await loadTonightPeople(viewerId, availability);
  return [
    ...people.filter(({ id }) => !start.has(id)).map((person) => ({ ...person, since: "ce soir" })),
    ...people.filter(({ id }) => start.has(id)).map((person) => ({ ...person, since: sinceLabel(start.get(person.id) ?? null) }))
      .sort((a, b) => (start.get(a.id) ?? "").localeCompare(start.get(b.id) ?? "")),
  ];
}

export async function loadHomeMissions(userId: string): Promise<MissionSummary | null> {
  const communityId = await writeCommunityIdForUser(userId);
  return communityId === null ? null : getMissionSummary(userId, communityId, new Date());
}

/** Nouveautés publiques déjà lues par la page, puis la boutique de la semaine si elle est publiée. Rien d'autre n'est enregistré par l'app. */
export async function loadHomeNews(items: WhatsNewItem[], now: Date = new Date()): Promise<HomeNews[]> {
  const news: HomeNews[] = items.map((item) => ({
    key: `${item.type}:${item.id}`,
    title: item.title,
    text: [WHATS_NEW_TYPE_LABELS[item.type], item.subtitle === WHATS_NEW_TYPE_LABELS[item.type] ? null : item.subtitle, formatWhatsNewDate(item.date, now)].filter(Boolean).join(" · "),
    href: item.href,
    isNew: isWhatsNewRecent(item.date, now),
  }));
  const offers = await readPublishedWeekOffers(now);
  if (offers.length === 0) return news;
  const cosmetics = offers.filter((offer) => offer.kind !== "BOOSTER" && offer.kind !== "WEEKLY_CARD").map((offer) => offer.itemId);
  // Les auras d'abord : ce sont les seules que la boutique permanente ne vend pas.
  const names = [...cosmetics.filter((id) => auraColor(id)), ...cosmetics.filter((id) => !auraColor(id))].slice(0, 2).flatMap((id) => {
    const name = getProfileCosmetic(id)?.name ?? getShopItem(id)?.name;
    return name ? [auraColor(id) ? `l’aura ${name}` : name] : [];
  });
  news.push({
    key: "shop",
    title: `${offers.length} ${plural(offers.length, "objet")} cette semaine`,
    text: names.length > 0 ? `Dont ${names.join(" et ")}` : "Boutique de la semaine",
    href: "/profil/boutique",
    isNew: false,
  });
  return news;
}

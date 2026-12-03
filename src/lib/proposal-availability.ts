import { prisma } from "@/lib/prisma";
import { isPlayerCountCompatible } from "@/lib/player-count";
import { isAvailableAt, type OverrideForDate, type WeeklySlot } from "@/lib/availability";
import { sameUtcDate } from "@/lib/wallclock";
import { communityMemberUserWhere } from "@/lib/community-isolation";
import type { Game, User } from "@prisma/client";

export interface MissingPlayer {
  name: string;
  /** `no_game` : ne possède pas le jeu ; `unavailable` : a déclaré ne pas être dispo ce jour-là. */
  reason: "no_game" | "unavailable";
}

export interface ProposalAvailability {
  owners: User[];
  availableOwners: User[];
  jouable: boolean;
  /** Votants pour ce jeu qui ne comptent pas comme joueurs, avec la raison. */
  missing: MissingPlayer[];
}

type OwnerWithSlots = User & {
  weeklyAvailability: WeeklySlot[];
  availabilityOverrides: (OverrideForDate & { date: Date })[];
};

/**
 * Un possesseur est compté s'il est dispo sur le créneau OU s'il a voté pour
 * le jeu (le vote est une déclaration de présence : sans créneau saisi, il ne
 * doit pas être écarté) ; une indisponibilité explicite du jour l'emporte.
 */
export function resolveProposalAvailability(
  game: Pick<Game, "minPlayers" | "maxPlayers">,
  sessionDate: Date,
  owners: OwnerWithSlots[],
  voters: User[]
): ProposalAvailability {
  const voterIds = new Set(voters.map((v) => v.id));
  const missing: MissingPlayer[] = [];
  const availableOwners = owners.filter((owner) => {
    const override = owner.availabilityOverrides.find((o) => sameUtcDate(o.date, sessionDate));
    const ok =
      override?.available === false
        ? false
        : voterIds.has(owner.id) || isAvailableAt(sessionDate, owner.weeklyAvailability, override);
    if (!ok && voterIds.has(owner.id)) missing.push({ name: owner.discordName, reason: "unavailable" });
    return ok;
  });
  const ownerIds = new Set(owners.map((o) => o.id));
  for (const v of voters) if (!ownerIds.has(v.id)) missing.push({ name: v.discordName, reason: "no_game" });
  // 2 par défaut si non renseigné (cohérent avec l'ajout manuel et l'import Steam).
  const jouable = isPlayerCountCompatible(game.minPlayers, game.maxPlayers, availableOwners.length);
  return { owners, availableOwners, jouable, missing };
}

/** « X ne possède pas le jeu ; Y n'est pas dispo sur le créneau » ; null si personne ne manque. */
export function describeMissingPlayers(missing: MissingPlayer[]): string | null {
  if (missing.length === 0) return null;
  return missing
    .map((m) => `${m.name} ${m.reason === "no_game" ? "ne possède pas le jeu" : "n'est pas dispo sur le créneau"}`)
    .join(" ; ");
}

/**
 * Soirée PRIVÉE : seuls le créateur et ses invités `ACTIVE` participent.
 * Sans ce filtre, la disponibilité était calculée sur TOUTE la communauté
 * active — un membre non invité apparaissait dans « N dispos et possède le
 * jeu » et comptait pour le badge JOUABLE (recette du 03/12/2026 : 4
 * possesseurs listés dans une soirée où une seule personne était invitée).
 * Renvoie `null` pour une soirée publique/ouverte : le comportement y est
 * inchangé (toute la communauté).
 */
async function privateSessionParticipantIds(sessionId: string): Promise<string[] | null> {
  const session = await prisma.session.findUnique({
    where: { id: sessionId },
    select: {
      visibility: true,
      createdById: true,
      invites: { where: { status: "ACTIVE" }, select: { userId: true } },
    },
  });
  if (!session || session.visibility !== "PRIVATE") return null;
  return [session.createdById, ...session.invites.map((invite) => invite.userId)];
}

/**
 * Pour une session et une liste de jeux proposés, calcule par jeu qui le
 * possède dans sa communauté active et qui est compté comme joueur (cf.
 * `resolveProposalAvailability`). `sessionId` permet de compter les votants
 * et, pour une soirée privée, de restreindre les possesseurs aux
 * participants (créateur + invités `ACTIVE`, voir
 * `privateSessionParticipantIds`).
 */
export async function getProposalAvailability(
  sessionDate: Date,
  games: Pick<Game, "id" | "minPlayers" | "maxPlayers">[],
  communityId: string | null,
  sessionId?: string
): Promise<Map<string, ProposalAvailability>> {
  const gameIds = games.map((g) => g.id);
  if (gameIds.length === 0) return new Map();

  const participantIds = sessionId ? await privateSessionParticipantIds(sessionId) : null;
  const ownerRows = await prisma.userGame.findMany({
    where: {
      gameId: { in: gameIds },
      owned: true,
      ...(participantIds ? { userId: { in: participantIds } } : {}),
      user: await communityMemberUserWhere(communityId),
    },
    include: { user: { include: { weeklyAvailability: true, availabilityOverrides: true } } },
  });
  const voteRows = sessionId
    ? await prisma.vote.findMany({
        where: { proposal: { sessionId, gameId: { in: gameIds } } },
        include: { user: true, proposal: { select: { gameId: true } } },
      })
    : [];

  const result = new Map<string, ProposalAvailability>();
  for (const game of games) {
    const owners = ownerRows.filter((r) => r.gameId === game.id).map((r) => r.user);
    const voters = voteRows.filter((v) => v.proposal.gameId === game.id).map((v) => v.user);
    result.set(game.id, resolveProposalAvailability(game, sessionDate, owners, voters));
  }
  return result;
}

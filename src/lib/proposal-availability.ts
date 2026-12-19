import { prisma } from "@/lib/prisma";
import { isPlayerCountCompatible } from "@/lib/player-count";
import { isAvailableAt, type OverrideForDate, type WeeklySlot } from "@/lib/availability";
import { sameUtcDate } from "@/lib/wallclock";
import { communityMemberUserWhere } from "@/lib/community-isolation";
import { privateSessionParticipantIds } from "@/lib/session-access";
import type { Game, User } from "@prisma/client";

export interface MissingPlayer {
  name: string;
  /** `no_game` : ne possède pas le jeu ; `unavailable` : a déclaré ne pas être dispo ce jour-là. */
  reason: "no_game" | "unavailable";
}

export interface ProposalAvailability {
  owners: User[];
  /**
   * Joueurs comptés pour le quorum du jeu : propriétaires disponibles UNION
   * votants (un vote est une déclaration de présence, même sans le jeu en
   * bibliothèque), dédoublonnés par personne. Nom historique conservé.
   */
  availableOwners: User[];
  jouable: boolean;
  /** Votants pour ce jeu qui ne comptent pas comme joueurs, avec la raison. */
  missing: MissingPlayer[];
}

type OwnerWithSlots = User & {
  weeklyAvailability: WeeklySlot[];
  availabilityOverrides: (OverrideForDate & { date: Date })[];
};

type VoterWithOverrides = User & { availabilityOverrides?: (OverrideForDate & { date: Date })[] };

/**
 * Un possesseur est compté s'il est dispo sur le créneau OU s'il a voté pour
 * le jeu (le vote est une déclaration de présence : sans créneau saisi, il ne
 * doit pas être écarté) ; une indisponibilité explicite du jour l'emporte.
 * Un votant qui ne possède PAS le jeu est compté lui aussi (recette du 04/12,
 * « Rob Run » : 3 votes, aucun propriétaire, soirée annulée à tort), sauf
 * indisponibilité explicite du jour. Personne n'est compté deux fois.
 */
export function resolveProposalAvailability(
  game: Pick<Game, "minPlayers" | "maxPlayers">,
  sessionDate: Date,
  owners: OwnerWithSlots[],
  voters: VoterWithOverrides[]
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
  const seen = new Set(availableOwners.map((o) => o.id));
  const nonOwnerVoters: User[] = [];
  for (const v of voters) {
    if (ownerIds.has(v.id) || seen.has(v.id)) continue;
    seen.add(v.id);
    const override = v.availabilityOverrides?.find((o) => sameUtcDate(o.date, sessionDate));
    if (override?.available === false) missing.push({ name: v.discordName, reason: "unavailable" });
    else nonOwnerVoters.push(v);
  }
  const players = [...availableOwners, ...nonOwnerVoters];
  // 2 par défaut si non renseigné (cohérent avec l'ajout manuel et l'import Steam).
  const jouable = isPlayerCountCompatible(game.minPlayers, game.maxPlayers, players.length);
  return { owners, availableOwners: players, jouable, missing };
}

/** « X ne possède pas le jeu ; Y n'est pas dispo sur le créneau » ; null si personne ne manque. */
export function describeMissingPlayers(missing: MissingPlayer[]): string | null {
  if (missing.length === 0) return null;
  return missing
    .map((m) => `${m.name} ${m.reason === "no_game" ? "ne possède pas le jeu" : "n'est pas dispo sur le créneau"}`)
    .join(" ; ");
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
  // Soirée privée : seuls le créateur et les invités ACTIFS comptent (un invité
  // révoqué ou parti ne compte pas) ; les votes sont déjà limités à cette soirée.
  const voteRows = sessionId
    ? await prisma.vote.findMany({
        where: {
          proposal: { sessionId, gameId: { in: gameIds } },
          ...(participantIds ? { userId: { in: participantIds } } : {}),
        },
        include: { user: { include: { availabilityOverrides: true } }, proposal: { select: { gameId: true } } },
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

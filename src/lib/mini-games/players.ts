import { blockedWords, MASKED_PLAYER_NAME, publicPlayerName } from "@/lib/public-name";
import { prisma } from "@/lib/prisma";
import { profileVisibilityWhere } from "@/lib/profile-visibility";

export interface Player {
  id: string;
  name: string;
  avatar: string | null;
}

/**
 * Filtre UNIQUE des joueurs qu'un membre peut voir : membres ACTIFS du serveur, profils non masqués, pseudos filtrés. L'application n'a
 * pas de blocage entre joueurs (docs/BILAN_ANNUEL.md) : s'il arrive, il se branche ici.
 */
export async function visiblePlayers(communityId: string, ids?: string[]): Promise<Map<string, Player>> {
  const users = await prisma.user.findMany({
    where: { ...(ids ? { id: { in: ids } } : {}), memberships: { some: { communityId, status: "ACTIVE" } }, ...profileVisibilityWhere() },
    select: { id: true, discordName: true, discordAvatar: true },
  });
  const words = blockedWords();
  return new Map(users.map(({ id, discordName, discordAvatar }) => {
    const name = publicPlayerName(discordName, words);
    return [id, { id, name, avatar: name === MASKED_PLAYER_NAME ? null : discordAvatar }];
  }));
}

/**
 * Annonce du podium de saison et rôle « Champion de saison » (C050, PR 2). Règles PURES, sans base ni Discord.
 *
 * Interrupteur `TOWER_SEASON_AWARDS_ANNOUNCE_ENABLED`, éteint par défaut : actif seulement si la valeur vaut
 * exactement `true` (et `TOWER_SEASON_AWARDS_ENABLED` aussi). Rien ne part sur Discord sans l'approbation de
 * l'approbateur (`TOWER_SEASON_AWARDS_APPROVER_DISCORD_ID`) : un MP lui propose l'annonce avec « Approuver » et
 * « Refuser » ; sans réponse, rien n'est publié.
 */

export const TOWER_SEASON_PODIUM_PROPOSAL_EVENT = "TOWER_SEASON_PODIUM_PROPOSAL";
export const TOWER_SEASON_PODIUM_ANNOUNCE_EVENT = "TOWER_SEASON_PODIUM_ANNOUNCE";
export const TOWER_SEASON_CHAMPION_ROLE_EVENT = "TOWER_SEASON_CHAMPION_ROLE";
export const TOWER_SEASON_EVENT_TYPES: readonly string[] = [
  TOWER_SEASON_PODIUM_PROPOSAL_EVENT, TOWER_SEASON_PODIUM_ANNOUNCE_EVENT, TOWER_SEASON_CHAMPION_ROLE_EVENT,
];

const SNOWFLAKE = /^\d{16,20}$/;
type Env = Record<string, string | undefined>;

export function isTowerSeasonAnnounceEnabled(env: Env = process.env): boolean {
  return env.TOWER_SEASON_AWARDS_ANNOUNCE_ENABLED === "true" && env.TOWER_SEASON_AWARDS_ENABLED === "true"
    && env.TOWER_CHALLENGES_ENABLED === "true";
}

/** Identifiant Discord de l'approbateur (Maxime) : seul destinataire du MP et seul autorisé à cliquer. */
export function towerSeasonApproverDiscordId(env: Env = process.env): string | null {
  const value = env.TOWER_SEASON_AWARDS_APPROVER_DISCORD_ID?.trim();
  return value && SNOWFLAKE.test(value) ? value : null;
}

/** Salon ⭐・hall-of-fame (identifiant configuré à la main, jamais cherché par nom). */
export function towerHallOfFameChannelId(env: Env = process.env): string | null {
  const value = env.TOWER_DISCORD_HALL_OF_FAME_CHANNEL_ID?.trim();
  return value && SNOWFLAKE.test(value) ? value : null;
}

/** Rôle « Champion de saison », créé à la main par Maxime (sans permission) ; jamais créé à l'exécution. */
export function towerChampionRoleId(env: Env = process.env): string | null {
  const value = env.TOWER_SEASON_CHAMPION_ROLE_ID?.trim();
  return value && SNOWFLAKE.test(value) ? value : null;
}

/** Clé d'un podium : communauté + début de saison (instant), utilisée par les boutons et le journal. */
export type PodiumKey = { communityId: string; seasonStartAt: Date };

const COMMUNITY = /^[A-Za-z0-9_-]{1,64}$/;

export function podiumTarget(key: PodiumKey): string {
  return `${key.communityId}:${key.seasonStartAt.getTime()}`;
}

export function podiumButtonId(decision: "approve" | "refuse", key: PodiumKey): string {
  return `gn:hof:${decision}:${podiumTarget(key)}`;
}

/** Bouton d'approbation reçu en MP ; `null` pour toute autre forme (jamais d'interprétation approximative). */
export function parsePodiumButtonId(customId: string): ({ decision: "approve" | "refuse" } & PodiumKey) | null {
  const match = /^gn:hof:(approve|refuse):([A-Za-z0-9_-]{1,64}):(\d{12,14})$/.exec(customId);
  if (!match || !COMMUNITY.test(match[2])) return null;
  const seasonStartAt = new Date(Number(match[3]));
  if (!Number.isFinite(seasonStartAt.getTime())) return null;
  return { decision: match[1] as "approve" | "refuse", communityId: match[2], seasonStartAt };
}

export type PodiumWinner = { place: number; displayName: string; discordId: string | null; floors: number | null };

const MEDAL = ["🥇", "🥈", "🥉"];

function podiumLines(winners: readonly PodiumWinner[], mention: boolean): string[] {
  return winners.map(winner => {
    const who = mention && winner.discordId && SNOWFLAKE.test(winner.discordId) ? `<@${winner.discordId}>` : winner.displayName;
    const floors = winner.floors === null ? "" : ` · ${winner.floors} étage(s)`;
    return `${MEDAL[winner.place - 1] ?? "•"} ${winner.place}. ${who}${floors}`;
  });
}

/** MP à l'approbateur : rien n'est mentionné (texte seul), deux boutons. */
export function proposalMessage(seasonName: string, winners: readonly PodiumWinner[], key: PodiumKey) {
  return {
    content: [
      `Publier l'annonce du podium de ${seasonName} dans ⭐・hall-of-fame ?`,
      ...podiumLines(winners, false),
      "Sans réponse, rien n'est publié. « Approuver » publie l'annonce (lauréats mentionnés) et donne le rôle Champion de saison aux premiers ; « Refuser » ne publie rien.",
    ].join("\n"),
    components: [{
      type: 1 as const,
      components: [
        { type: 2 as const, style: 3 as const, label: "Approuver", custom_id: podiumButtonId("approve", key) },
        { type: 2 as const, style: 4 as const, label: "Refuser", custom_id: podiumButtonId("refuse", key) },
      ],
    }],
    allowedMentions: { parse: [] as never[] },
  };
}

/** Annonce publique dans ⭐・hall-of-fame : mentionne UNIQUEMENT les lauréats (jamais @everyone, ni rôle). */
export function announcementMessage(seasonName: string, winners: readonly PodiumWinner[]) {
  const users = [...new Set(winners.flatMap(winner => (winner.discordId && SNOWFLAKE.test(winner.discordId) ? [winner.discordId] : [])))];
  return {
    content: [`🏆 Podium de ${seasonName}`, ...podiumLines(winners, true), "Bravo aux lauréats : leur place est gardée à vie au Hall of Fame."].join("\n"),
    allowedMentions: { parse: [] as never[], users },
  };
}

/** Rôle à retirer quand le titre a expiré, sauf si le membre garde un autre titre de champion encore valable. */
export function shouldKeepChampionRole(otherActiveApprovedChampionTitles: number): boolean {
  return otherActiveApprovedChampionTitles > 0;
}

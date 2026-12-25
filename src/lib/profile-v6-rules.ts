import { STAT_KEY_FOR_CRITERIA_TYPE, type BadgeCriteria, type BadgeStats } from "@/lib/badges";
import { formatDateFr } from "@/lib/wallclock";
import { badgeLabel } from "@/lib/visible-labels";

/** Mise en forme des données du profil V6, sans lecture en base. Une donnée absente reste `null`, jamais remplacée. */

export interface ProfileReward {
  id: string;
  name: string;
  how: string;
  unlocked: boolean;
  /** `false` : badge désactivé, qui ne se gagne plus. */
  open: boolean;
  /** Progression réelle, bornée au seuil ; `null` quand l'app ne la mesure pas : on dit seulement « obtenu » ou non. */
  progress: { done: number; total: number } | null;
}

interface BadgeRow { id: string; name: string; description: string; active: boolean; criteria: unknown }

/**
 * Mêmes badges que `/profil/badges` : les obtenus d'abord, puis les plus avancés. Pas de compteur pour un badge désactivé (il ne se gagne plus)
 * ni pour une statistique absente de `stats` (albums complétés).
 */
export function profileRewards(badges: readonly BadgeRow[], unlocked: ReadonlySet<string>, stats: BadgeStats): ProfileReward[] {
  const rewards = badges.map((badge): ProfileReward => {
    const criteria = badge.criteria as Partial<BadgeCriteria> | null;
    const value = criteria?.type && stats[STAT_KEY_FOR_CRITERIA_TYPE[criteria.type]];
    const total = criteria?.count;
    const measured = badge.active && typeof value === "number" && typeof total === "number" && total > 0;
    return {
      id: badge.id,
      name: badgeLabel(badge.name),
      how: badge.description,
      unlocked: unlocked.has(badge.id),
      open: badge.active,
      progress: measured ? { done: Math.min(total, Math.max(0, value)), total } : null,
    };
  });
  const rank = ({ unlocked, progress }: ProfileReward) => (unlocked ? 2 : progress ? progress.done / progress.total : -1);
  return rewards.sort((a, b) => rank(b) - rank(a));
}

export interface ProfileNight {
  id: string;
  game: string;
  cover: string | null;
  when: string;
  /** Joueurs ayant participé ; `null` si la soirée a été purgée. */
  players: number | null;
  /** XP du registre portant cette soirée ; `null` si le registre n'en donne pas. */
  xp: number | null;
  /** Page de la soirée, si elle existe encore. */
  href: string | null;
}

/** « Samedi 19 décembre », avec l'année quand ce n'est pas celle en cours. */
export function nightLabel(date: Date, now: Date): string {
  const label = formatDateFr(date);
  const year = date.getUTCFullYear();
  return label.charAt(0).toUpperCase() + label.slice(1) + (year === now.getUTCFullYear() ? "" : ` ${year}`);
}

/** XP par soirée. Les clés du registre sont `<soirée>`, ou `<soirée>:<catégorie>` pour une récompense de soirée. */
export function xpBySession(events: readonly { sourceId: string; amount: number }[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const { sourceId, amount } of events) {
    const id = sourceId.split(":")[0];
    totals.set(id, (totals.get(id) ?? 0) + amount);
  }
  return totals;
}

/** Jeux les plus joués en soirée. L'app ne connaît pas les heures par joueur et par jeu : on compte les soirées. */
export function topGamesPlayed(results: readonly { gameId: string | null; gameName: string | null }[], max = 3): { id: string; name: string; nights: number }[] {
  const games = new Map<string, { id: string; name: string; nights: number }>();
  for (const { gameId, gameName } of results) {
    if (!gameId || !gameName) continue;
    const game = games.get(gameId) ?? { id: gameId, name: gameName, nights: 0 };
    game.nights += 1;
    games.set(gameId, game);
  }
  return [...games.values()].sort((a, b) => b.nights - a.nights).slice(0, max);
}

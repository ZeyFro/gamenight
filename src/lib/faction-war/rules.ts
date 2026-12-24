import { nextParisMidnight } from "@/lib/paris-reset";
import { getTowerParisDayKey } from "@/lib/tower-challenge-rules";

/**
 * Guerre des factions (S02) : TOUT le barème et toutes les règles, sans base de données. Explications et simulation : docs/FACTIONS.md.
 * Les points viennent du NOMBRE d'actions, jamais du montant d'XP : une série, une carte ou un boost Discord n'avantage personne.
 */

/** Points par action. */
export const FACTION_POINTS = { dailyMission: 10, weeklyMission: 20, validatedSession: 25, floor: 10, steamHour: 5 } as const;
export type FactionSource = keyof typeof FACTION_POINTS;

/** Au plus 50 points par joueur et par jour de Paris, toutes familles confondues. */
export const FACTION_DAILY_CAP = 50;

/** Paliers personnels. Le premier est aussi le seuil à partir duquel un membre entre dans la moyenne de sa famille. */
export const FACTION_TIERS = [
  { points: 50, title: "Engagé" },
  { points: 200, title: "Combattant" },
  { points: 500, title: "Pilier" },
  { points: 900, title: "Légende du camp" },
] as const;
export const FACTION_COUNTING_POINTS = FACTION_TIERS[0].points;
export const FACTION_WINNER_TITLE = "Vainqueur";

/** Anti-triche : une famille n'est classée qu'avec 2 membres qui comptent. Seul dans sa famille, on garde ses paliers mais on ne gagne pas la guerre. */
export const FACTION_MIN_COUNTING_MEMBERS = 2;

/**
 * Anti-triche (« entrer, marquer, repartir ») : un membre ne compte pour une famille (points, moyenne, minimum de 2) qu'après 7 jours dedans. Ses points des
 * premiers jours entrent alors d'un coup ; parti avant, il n'aura jamais pesé. Valeur à confirmer par Maxime.
 */
export const FACTION_TENURE_DAYS = 7;
const TENURE_MS = FACTION_TENURE_DAYS * 86_400_000;
/** Moment où un membre entré à `joinedAt` commence à compter pour sa famille. */
export const factionCountsAt = (joinedAt: Date): Date => new Date(joinedAt.getTime() + TENURE_MS);

/** Marge avant la clôture : une action de 23 h 59 a le temps d'être enregistrée. */
export const FACTION_CLOSE_DELAY_MS = 60 * 60 * 1000;

export interface FactionWarPeriod { name: string; startAt: Date; endAt: Date }

const monthName = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", month: "long", year: "numeric" });

/** Une guerre = un mois civil de Paris. Les saisons de la Tour commencent toutes un 1er du mois : chacune contient 2, 3 ou 4 guerres entières. */
export function factionWarPeriod(now: Date): FactionWarPeriod {
  const [year, month] = getTowerParisDayKey(now).split("-").map(Number);
  // Le 1er à minuit = le minuit qui suit le dernier jour du mois précédent (midi UTC : même jour à Paris).
  const firstOf = (index: number) => nextParisMidnight(new Date(Date.UTC(year, index, 0, 12)));
  const label = monthName.format(new Date(Date.UTC(year, month - 1, 15)));
  return { name: `Guerre ${/^[ao]/.test(label) ? "d’" : "de "}${label}`, startAt: firstOf(month - 1), endAt: firstOf(month) };
}

export interface FactionEvent { userId: string; source: FactionSource; units: number; at: Date }
/** Passage d'un membre dans une famille ; `leftAt` nul = il y est encore. */
export interface FactionStint { userId: string; teamId: string; joinedAt: Date; leftAt: Date | null }

export interface FactionContributions {
  /** Points gagnés par chacun POUR chaque famille (7 jours dedans au moins) : famille, puis membre. */
  byTeam: Map<string, Map<string, number>>;
  /** Points de chacun, toutes familles confondues : ses paliers. */
  byMember: Map<string, number>;
  /** Points de chacun un jour donné. */
  onDay(userId: string, dayKey: string): number;
}

/**
 * Chaque action va à la famille où était le joueur À CE MOMENT, une seule fois ; sans famille, elle ne compte pas. Le plafond du jour suit le joueur, pas la
 * famille : en changer ne le remet pas à zéro. `until` : instant présent, ou fin de la guerre si elle est passée ; l'ancienneté se mesure jusque-là.
 */
export function countContributions(events: readonly FactionEvent[], stints: readonly FactionStint[], until: Date): FactionContributions {
  const stintsOf = Map.groupBy(stints, ({ userId }) => userId);
  const byTeam = new Map<string, Map<string, number>>();
  const byMember = new Map<string, number>();
  const byDay = new Map<string, number>();
  const ordered = [...events].sort((a, b) => a.at.getTime() - b.at.getTime() || a.source.localeCompare(b.source));
  for (const { userId, source, units, at } of ordered) {
    const stint = stintsOf.get(userId)?.find(({ joinedAt, leftAt }) => joinedAt <= at && (leftAt === null || at < leftAt));
    if (!stint) continue;
    const day = `${userId}:${getTowerParisDayKey(at)}`;
    const today = byDay.get(day) ?? 0;
    const points = Math.min(units * FACTION_POINTS[source], FACTION_DAILY_CAP - today);
    if (points <= 0) continue;
    byDay.set(day, today + points);
    byMember.set(userId, (byMember.get(userId) ?? 0) + points);
    if (factionCountsAt(stint.joinedAt) > (stint.leftAt && stint.leftAt < until ? stint.leftAt : until)) continue;
    const team = byTeam.get(stint.teamId) ?? new Map<string, number>();
    byTeam.set(stint.teamId, team.set(userId, (team.get(userId) ?? 0) + points));
  }
  return { byTeam, byMember, onDay: (userId, dayKey) => byDay.get(`${userId}:${dayKey}`) ?? 0 };
}

/** Familles qui ont encore un membre à `until` : un départ postérieur à la fin de la guerre n'efface rien. */
export function livingFactions(stints: readonly FactionStint[], until: Date): Set<string> {
  return new Set(stints.filter(({ joinedAt, leftAt }) => joinedAt < until && (leftAt === null || leftAt >= until)).map(({ teamId }) => teamId));
}

export interface Faction { teamId: string; name: string; color: string | null; emblem: string | null }
export interface FactionStanding extends Faction {
  /** Points des membres qui comptent, et leur nombre : le score est la moyenne. */
  points: number;
  members: number;
  /** Nul : pas assez de membres qui comptent pour être classée. Même place en cas d'égalité exacte. */
  rank: number | null;
}

export const factionScore = ({ points, members }: Pick<FactionStanding, "points" | "members">): number => (members === 0 ? 0 : points / members);

/** Classement. `factions` ne contient que les familles de `livingFactions` : une famille vide ou supprimée n'est jamais classée. */
export function rankFactions(factions: readonly Faction[], { byTeam }: Pick<FactionContributions, "byTeam">): FactionStanding[] {
  const rows = factions.map((faction): FactionStanding => {
    const counting = [...(byTeam.get(faction.teamId)?.values() ?? [])].filter((points) => points >= FACTION_COUNTING_POINTS);
    return { ...faction, points: counting.reduce((sum, points) => sum + points, 0), members: counting.length, rank: null };
  });
  // Comparaison en entiers (produit en croix) : une égalité est exacte, jamais un arrondi.
  const compare = (a: FactionStanding, b: FactionStanding) => b.points * a.members - a.points * b.members;
  const ranked = rows.filter(({ members }) => members >= FACTION_MIN_COUNTING_MEMBERS).sort((a, b) => compare(a, b) || a.name.localeCompare(b.name, "fr"));
  ranked.forEach((row, index) => { row.rank = index > 0 && compare(ranked[index - 1], row) === 0 ? ranked[index - 1].rank : index + 1; });
  return [...ranked, ...rows.filter(({ rank }) => rank === null).sort((a, b) => a.name.localeCompare(b.name, "fr"))];
}

/** Familles gagnantes : la première, ou toutes les premières à égalité. Aucune sans adversaire classé. */
export function winningFactions(standings: readonly FactionStanding[]): string[] {
  if (standings.filter(({ rank }) => rank !== null).length < 2) return [];
  return standings.filter(({ rank }) => rank === 1).map(({ teamId }) => teamId);
}

/** Paliers atteints, de 0 à 4. */
export const factionTier = (points: number): number => FACTION_TIERS.filter((tier) => points >= tier.points).length;

export interface FactionRewardDraft { userId: string; points: number; tier: number; won: boolean }

/** Distinctions : le palier selon ses propres points, et la victoire à qui compte dans une famille gagnante. Perdre ne retire rien. */
export function factionRewards(contributions: FactionContributions, winners: readonly string[]): FactionRewardDraft[] {
  return [...contributions.byMember].filter(([, points]) => factionTier(points) > 0).map(([userId, points]) => ({
    userId, points, tier: factionTier(points),
    won: winners.some((teamId) => (contributions.byTeam.get(teamId)?.get(userId) ?? 0) >= FACTION_COUNTING_POINTS),
  }));
}

/** Position du nœud sur la corde, de 0 (tout à gauche) à 100 ; 50 = égalité. L'écart est doublé pour rester visible. */
export function ropePosition(left: number, right: number): number {
  if (left + right === 0) return 50;
  const pull = Math.max(-1, Math.min(1, (2 * (left - right)) / (left + right)));
  return Math.round(50 - pull * 42);
}

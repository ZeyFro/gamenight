import { getTowerParisDayKey } from "@/lib/tower-challenge-rules";

/**
 * XP gagnée en jouant sur Steam (R01, E05, R05, R06) : règles PURES (aucune I/O).
 *
 * Barème (décision de Maxime) par jour civil Europe/Paris, tous jeux confondus : 20 XP pour chacune des 3 premières heures,
 * 10 XP pour chacune de la 4e à la 6e, rien au-delà (90 XP par jour au plus). Réglable ici seulement.
 */
export const XP_STEAM_HOUR_XP: readonly number[] = [20, 20, 20, 10, 10, 10];
export const XP_STEAM_MAX_HOURS = XP_STEAM_HOUR_XP.length;
export const XP_STEAM_MAX_DAILY_XP = XP_STEAM_HOUR_XP.reduce((sum, xp) => sum + xp, 0);

/** Plafond de continuité : au plus 4 h comptées pour une session CONTINUE sur le même jeu (anti « jeu laissé ouvert »). */
export const STEAM_PLAY_CONTINUITY_CAP_MIN = 240;

/**
 * Cadence déclarée par Maxime pour `steam-library-sync` (environ 15 min, pause nocturne vers 2 h-8 h), À CONFIRMER par ChatGPT :
 * la cadence relève de la configuration externe, pas du code.
 */
export const STEAM_PLAY_EXPECTED_CADENCE_MIN = 15;
/** Crédit maximal d'un échantillon (couvre un peu plus qu'une cadence). */
export const STEAM_PLAY_MAX_CREDIT_MIN = 20;
/** Au-delà de cet écart (passage manqué de plus d'un cycle, pause nocturne, panne) : crédit 0 et la continuité repart à zéro. */
export const STEAM_PLAY_MAX_GAP_MIN = 35;
/** Nombre maximal de jeux recoupés (`playtime_forever`) par jour et par joueur. */
export const STEAM_PLAY_MAX_TRACKED_GAMES = 4;
/** Délai minimal entre deux recoupements `playtime_forever` d'un même joueur. */
export const STEAM_PLAY_CHECK_INTERVAL_MIN = 60;
/** Les lignes du compteur journalier sont purgées au-delà de ce nombre de jours (`monthly-tasks`). */
export const STEAM_PLAY_RETENTION_DAYS = 30;

const MIN_MS = 60_000;

export function isSteamPlayXpEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.STEAM_PLAY_XP_ENABLED === "true";
}

/** XP de la k-ième heure complète du jour (k de 1 à 6) ; 0 hors barème. */
export function hourXp(k: number): number {
  return Number.isInteger(k) && k >= 1 && k <= XP_STEAM_MAX_HOURS ? XP_STEAM_HOUR_XP[k - 1] : 0;
}

/** Heures complètes payables pour `minutes` minutes (au plus 6). */
export function payableHours(minutes: number): number {
  return Math.min(XP_STEAM_MAX_HOURS, Math.max(0, Math.floor(minutes / 60)));
}

/** Jour civil Europe/Paris (AAAA-MM-JJ) : jours de 23 h et 25 h inclus. */
export function steamPlayDayKey(date: Date): string {
  return getTowerParisDayKey(date);
}

/** Minutes réellement payables : jamais plus que ce que Steam a enregistré (`null` = rien de connu = rien de payé). */
export function payableMinutes(counted: number, steamDeltaMinutes: number | null): number {
  if (steamDeltaMinutes === null) return 0;
  return Math.max(0, Math.min(counted, steamDeltaMinutes));
}

export interface SampleInput {
  now: Date;
  /** Dernier échantillon enregistré ; `null` = jamais vu. */
  lastSampleAt: Date | null;
  /** Le jeu observé au dernier échantillon est le même que maintenant. */
  sameGame: boolean;
  streakStartedAt: Date | null;
}

export interface SampleResult {
  creditMinutes: number;
  streakStartedAt: Date;
}

/**
 * Crédit d'un échantillon « en jeu » : écart depuis le dernier échantillon (même jeu), plafonné à `STEAM_PLAY_MAX_CREDIT_MIN`,
 * seulement si l'écart est d'au plus `STEAM_PLAY_MAX_GAP_MIN`. Au-delà, ou si le jeu a changé, crédit 0 et nouvelle session
 * (`streakStartedAt` = maintenant) : un jeu laissé ouvert pendant la pause nocturne ne rapporte rien de la nuit. La continuité
 * est plafonnée à `STEAM_PLAY_CONTINUITY_CAP_MIN` depuis le début de la session.
 */
export function computeSampleCredit(input: SampleInput): SampleResult {
  const { now, lastSampleAt, sameGame, streakStartedAt } = input;
  const fresh: SampleResult = { creditMinutes: 0, streakStartedAt: now };
  if (!lastSampleAt || !sameGame) return fresh;
  const gapMs = now.getTime() - lastSampleAt.getTime();
  if (gapMs < 0) return { creditMinutes: 0, streakStartedAt: streakStartedAt ?? now }; // horloge : on ne crédite rien
  if (gapMs > STEAM_PLAY_MAX_GAP_MIN * MIN_MS) return fresh;
  const started = streakStartedAt ?? lastSampleAt;
  const elapsedBeforeMin = Math.max(0, (lastSampleAt.getTime() - started.getTime()) / MIN_MS);
  const allowance = Math.max(0, STEAM_PLAY_CONTINUITY_CAP_MIN - elapsedBeforeMin);
  const credit = Math.round(Math.min(gapMs / MIN_MS, STEAM_PLAY_MAX_CREDIT_MIN, allowance));
  return { creditMinutes: credit, streakStartedAt: started };
}

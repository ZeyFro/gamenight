/**
 * Appareil lent : l'acte du Sommet passe en version allégée, sans réglage. La décision ne lit JAMAIS la rareté : elle repose sur
 * le calcul du relief (fait à toute ouverture), les premières images du suspense (identiques pour toutes les raretés) et ce que le
 * navigateur annonce. Seuils prudents : au moindre doute, la version complète.
 */

/** Calcul du relief au-delà duquel le processeur est jugé lent (environ 270 ms sur la machine de développement, chargée). */
export const SLOW_RELIEF_MS = 750;
/** Sur les `FRAME_SAMPLES` premières images du suspense, plus de `SLOW_FRAMES_MAX` au-delà de `SLOW_FRAME_MS` : lent. */
export const SLOW_FRAME_MS = 24;
export const FRAME_SAMPLES = 24;
export const SLOW_FRAMES_MAX = 6;

interface Hints {
  hardwareConcurrency?: number;
  /** Chrome et Android seulement. */
  deviceMemory?: number;
  connection?: { saveData?: boolean };
}

/** Indices du navigateur : économie de données, 2 Go de mémoire ou moins, 2 cœurs ou moins. */
export function hintsSlow({ hardwareConcurrency, deviceMemory, connection }: Hints): boolean {
  return connection?.saveData === true || (deviceMemory ?? 8) <= 2 || (hardwareConcurrency ?? 8) <= 2;
}

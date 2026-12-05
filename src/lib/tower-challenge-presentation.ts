/**
 * Aides de PRÉSENTATION pour les défis The Tower (web `/tower` et Discord).
 *
 * Aucune logique d'attribution, de validation ou de preuve ici : uniquement de quoi
 * rendre un défi déjà attribué lisible, dans le même ordre partout (jeu, titre,
 * objectif, preuve, récompense, échéance) et sans jamais afficher d'identifiant
 * technique brut (id, champ interne) au membre.
 */

/** Préfixe que le moteur d'attribution (PR séparée) place déjà dans `title` quand le défi est lié à un jeu. */
export const TOWER_GAME_TITLE_PREFIX = "🎮 Lance : ";

export type TowerChallengeTitleParts = { gameName: string | null; title: string };

/**
 * Sépare un éventuel préfixe « 🎮 Lance : <jeu> » déjà présent dans `title` (posé par le
 * moteur d'attribution) du reste du titre du défi, pour ne jamais l'afficher deux fois.
 * Un titre sans préfixe reconnu — notamment tout défi de l'ancien catalogue sans jeu
 * associé — est rendu tel quel, sans jeu détecté.
 */
export function splitTowerChallengeGameTitle(rawTitle: string): TowerChallengeTitleParts {
  if (!rawTitle.startsWith(TOWER_GAME_TITLE_PREFIX)) return { gameName: null, title: rawTitle };
  const rest = rawTitle.slice(TOWER_GAME_TITLE_PREFIX.length);
  const separator = /^([\s\S]+?)\s*(?:—|–|:)\s*([\s\S]+)$/.exec(rest);
  const gameName = (separator ? separator[1] : rest).trim();
  const title = (separator ? separator[2] : "").trim();
  if (!gameName || !title) return { gameName: null, title: rawTitle };
  return { gameName, title };
}

/** « Comment le prouver » : Steam valide seul, sinon capture à poster — jamais de jargon (measureKind, proofCode nu). */
export function towerChallengeProofMethodLabel(measureKind: string | null | undefined): string {
  return measureKind
    ? "Vérifié automatiquement par Steam"
    : "Poste une capture d’écran de fin de partie dans le salon des preuves.";
}

/** Libellé clair du code de preuve, jamais le champ technique nu. `null` si aucun code à communiquer. */
export function towerChallengeProofCodeLabel(proofCode: string | null | undefined): string | null {
  return proofCode ? `Code de preuve — à inclure dans ta preuve : ${proofCode}` : null;
}

const pad2 = (value: number) => value.toString().padStart(2, "0");

/** Échéance lisible, ex. « Expire le 05/12 à 14h00 » (Europe/Paris par défaut). */
export function towerChallengeDeadlineLabel(expiresAt: Date, timeZone = "Europe/Paris"): string {
  const parts = new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, timeZone,
  }).formatToParts(expiresAt);
  const get = (type: string) => parts.find(part => part.type === type)?.value ?? "";
  return `Expire le ${pad2(Number(get("day")))}/${pad2(Number(get("month")))} à ${pad2(Number(get("hour")))}h${pad2(Number(get("minute")))}`;
}

/** « +N étages », sans jargon de base de données (rewardFloors). */
export function towerChallengeRewardLabel(rewardFloors: number): string {
  return `+${rewardFloors} ${rewardFloors === 1 ? "étage" : "étages"}`;
}

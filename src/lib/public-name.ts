/**
 * Pseudos injurieux (audit visuel du 23/11/2026, A18) : un pseudo grossier s'affichait tel quel au classement et sur
 * les pages publiques. Deux règles, volontairement simples et bornées :
 * - la liste des mots est CONFIGURABLE par `PUBLIC_NAME_BLOCKED_WORDS` (CSV) et s'ajoute à une petite liste par défaut ;
 * - un pseudo bloqué n'est jamais supprimé ni modifié en base : il est REMPLACÉ à l'affichage par « Joueur masqué ».
 * La comparaison ignore la casse, les accents et les séparateurs ; elle compare mot à mot (et préfixe pour les mots de
 * 4 lettres et plus, ce qui attrape « connard69 » sans masquer « Connor »). Ce n'est pas un filtre de modération complet :
 * le signalement au staff reste le seul moyen de traiter un cas.
 */

export const MASKED_PLAYER_NAME = "Joueur masqué";

/** Liste par défaut, courte et sans ambiguïté. À compléter par `PUBLIC_NAME_BLOCKED_WORDS` si besoin. */
export const DEFAULT_BLOCKED_WORDS = [
  "connard",
  "connasse",
  "salope",
  "putain",
  "pute",
  "enculé",
  "encule",
  "bâtard",
  "batard",
  "nique",
  "nègre",
  "negre",
  "tapette",
  "merde",
  "fdp",
  "ntm",
  "pd",
  // Insulte polonaise et variantes courantes (A18 : « PAPED LeKurwaFaché » était affiché en clair).
  "kurwa",
  "kurwy",
  "kurwo",
  "kurwie",
  "kurva",
  "kurvy",
  "kurvo",
] as const;

/** Mots de 4 lettres et plus : comparaison par préfixe (attrape les suffixes et les chiffres collés). */
const PREFIX_MATCH_MIN_LENGTH = 4;

/** Accents retirés, casse repliée, tout ce qui n'est pas lettre ou chiffre devient un espace. */
export function normalizePublicName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Liste active = liste par défaut + `PUBLIC_NAME_BLOCKED_WORDS` (CSV), normalisée et dédoublonnée. */
export function blockedWords(env: Record<string, string | undefined> = process.env): Set<string> {
  const extra = (env.PUBLIC_NAME_BLOCKED_WORDS ?? "")
    .split(",")
    .map((word) => normalizePublicName(word))
    .filter(Boolean);
  return new Set([...DEFAULT_BLOCKED_WORDS.map((word) => normalizePublicName(word)), ...extra]);
}

/** Le pseudo contient-il un mot bloqué ? `words` permet de réutiliser une liste déjà calculée. */
export function isOffensiveName(name: string, words: Set<string> = blockedWords()): boolean {
  // Un pseudo colle souvent les mots en gardant des majuscules (« LeKurwaFaché ») : on ajoute les
  // frontières des majuscules comme séparateurs, sans changer `normalizePublicName` ni l'affichage.
  const camelTokens = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(" ")
    .map((token) => normalizePublicName(token))
    .filter(Boolean);
  const tokens = new Set([...normalizePublicName(name).split(" ").filter(Boolean), ...camelTokens]);
  return [...tokens].some((token) =>
    [...words].some((word) =>
      word.length >= PREFIX_MATCH_MIN_LENGTH ? token.startsWith(word) : token === word,
    ),
  );
}

/**
 * Nom affiché sur les pages publiques (classement, podiums, séries) : « Joueur masqué » si le pseudo est bloqué.
 * Ne change rien en base et n'affecte pas la fiche du joueur lui-même.
 */
export function publicPlayerName(name: string, words: Set<string> = blockedWords()): string {
  return isOffensiveName(name, words) ? MASKED_PLAYER_NAME : name;
}

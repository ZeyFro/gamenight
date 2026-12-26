/** Texte de l'assistant : règles pures, sans base ni réseau. Rien n'est conservé ni journalisé. */

export const ASSISTANT_MAX_LENGTH = 300;
/** Demande tapée sur l'accueil : passée par `sessionStorage`, pour que la phrase n'entre jamais dans l'adresse. */
export const ASSISTANT_PREFILL_KEY = "gn-assistant-demande";

/** Mentions, émojis et salons Discord (`<@123>`, `<:nom:1>`) : l'identifiant est lu à part, le reste ignoré. */
const DISCORD_TOKEN = /<(?:@[!&]?|#|a?:\w{1,40}:)\d{1,25}>/g;

export function mentionedDiscordIds(text: string): string[] {
  return [...new Set([...text.matchAll(/<@!?(\d{16,20})>/g)].map((match) => match[1]))];
}

/**
 * Minuscules, sans accent, une seule espace. Ne garde que lettres, chiffres et la ponctuation utile aux dates et aux listes :
 * ni chevron ni arobase ne survivent. `|` sépare ce qui a déjà été compris.
 */
export function normalizeText(text: string): string {
  return text
    .replace(DISCORD_TOKEN, " | ")
    .normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/œ/g, "oe").replace(/æ/g, "ae")
    .replace(/(?<=\d)[–—-](?=\d)/g, "-").replace(/(?<!\d)-|-(?!\d)/g, " ")
    .replace(/&/g, " et ").replace(/\+/g, " et ")
    .replace(/[;.!?()\n]+/g, " , ")
    .replace(/[^\p{L}\p{N}:/,|-]+/gu, " ")
    .replace(/\s+/g, " ").trim();
}

/** Mots d'un nom (jeu, joueur), comparables à ceux d'une phrase normalisée. */
export const words = (text: string): string[] => normalizeText(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Distance d'édition, deux lettres inversées comptant pour une faute. */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  let previous: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], previous[j - 2] + 1);
    }
    previous = row;
    row = next;
  }
  return row[b.length];
}

/** Fautes tolérées selon la longueur : aucune sous 4 lettres, 3 au plus. */
export const isClose = (a: string, b: string): boolean => {
  const allowed = Math.min(3, Math.floor(Math.min(a.length, b.length) / 4));
  return Math.abs(a.length - b.length) <= allowed && editDistance(a, b) <= allowed;
};

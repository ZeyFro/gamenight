/**
 * R12 (jeu affiché sur Discord) et R03 hors soirée : règles PURES (aucune I/O). Voir docs/R12_JEU_DISCORD.md.
 * Interrupteurs, éteints par défaut, actifs seulement à la valeur exacte `true` :
 * - `DISCORD_PLAY_ENABLED` : application (accord dans le profil, page admin, affinité, missions) ;
 * - `DISCORD_PRESENCE_ENABLED` : bot (connexion permanente avec l'intent privilégié de présence), exige le précédent ;
 * - `DISCORD_VOICE_PARTY_ENABLED` : bot (parties vocales hors soirée), exige les deux précédents.
 */
type Env = Record<string, string | undefined>;

export const isDiscordPlayEnabled = (env: Env = process.env) => env.DISCORD_PLAY_ENABLED === "true";
export const isDiscordPresenceEnabled = (env: Env = process.env) => isDiscordPlayEnabled(env) && env.DISCORD_PRESENCE_ENABLED === "true";
export const isDiscordVoicePartyEnabled = (env: Env = process.env) => isDiscordPresenceEnabled(env) && env.DISCORD_VOICE_PARTY_ENABLED === "true";

/** Au-delà, un même jeu affiché sans interruption n'est plus compté (même borne que Steam : anti « jeu laissé ouvert »). */
export const DISCORD_PLAY_CONTINUITY_CAP_MIN = 240;
/** Les périodes sont écrites au plus tard à cette cadence ; un arrêt brutal fait perdre au plus ce temps. */
export const DISCORD_PLAY_FLUSH_MS = 5 * 60_000;
/** Relecture des accords : un retrait cesse d'être suivi au plus après ce délai (et aucune écriture ne passe entre-temps). */
export const DISCORD_PLAY_CONSENT_REFRESH_MS = 60_000;
export const DISCORD_PLAY_RETENTION_DAYS = 30;
export const DISCORD_VOICE_RETENTION_DAYS = 365;
/** Minutes par jour que Discord SEUL peut apporter (hors temps déjà vu par Steam). Décision : le même plafond que Steam, 6 h ;
 *  le plafond commun de 6 h s'applique de toute façon. Baisser cette valeur suffit à limiter Discord davantage. */
export const DISCORD_PLAY_DAILY_CAP_MINUTES = 6 * 60;
/** Au-delà de cette coupure, les jeux joués ensemble ouvrent une nouvelle soirée vocale (valeur proposée). */
export const DISCORD_VOICE_EVENING_MAX_BREAK_MIN = 30;
/** Un nom de jeu affiché est un texte libre : borné, et la file « à valider » aussi. */
export const DISCORD_GAME_NAME_MAX = 128;
export const DISCORD_PENDING_NAMES_MAX = 500;

export function cleanGameName(name: string): string {
  return name.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, DISCORD_GAME_NAME_MAX);
}

/** Clé de rapprochement avec le catalogue : sans accents, casse, ponctuation ni symboles de marque. */
export function gameNameKey(name: string): string {
  return name.replace(/[™®©]/g, "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, DISCORD_GAME_NAME_MAX);
}

/** Période en minutes depuis l'époque Unix : [début, fin[. */
export type Span = [number, number];

export function readSpans(value: unknown): Span[] {
  if (!Array.isArray(value)) return [];
  return value.filter((s): s is Span => Array.isArray(s) && s.length === 2 && Number.isFinite(s[0]) && Number.isFinite(s[1]) && s[1] > s[0]);
}

/** Union triée : les périodes qui se touchent ou se recouvrent sont fusionnées. */
export function mergeSpans(spans: readonly Span[]): Span[] {
  const out: Span[] = [];
  for (const [from, to] of [...spans].filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  return out;
}

export function addSpan(spans: readonly Span[], from: number, to: number): Span[] {
  return mergeSpans([...spans, [from, to]]);
}

const total = (spans: readonly Span[]) => spans.reduce((sum, [a, b]) => sum + b - a, 0);

/** Minutes vues sur Discord et PAS déjà vues sur Steam : |D \ S| = |D ∪ S| - |S|. */
export function discordOnlyMinutes(discord: readonly Span[], steam: readonly Span[]): number {
  return total(mergeSpans([...discord, ...steam])) - total(mergeSpans(steam));
}

import { z } from "zod";
import manual from "../../../data/pass-saisons.json";

/**
 * S01 : thème de saison (nom, couleurs) généré du calendrier de la Tour, décliné sur un titre et une bannière (jamais un cadre,
 * jamais en vente), et pièces choisies à la main dans `data/pass-saisons.json` (docs/PASS_SAISON.md). Module pur.
 * `SEASON_THEME_ENABLED=true` allume le thème ; les pièces à la main suivent le pass (`SEASON_PASS_ENABLED`).
 */
export function isSeasonThemeEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.SEASON_THEME_ENABLED === "true";
}

const THEMES = {
  S1: { slug: "givre", name: "Givre", colors: ["#bae6fd", "#1e3a8a"] },
  S2: { slug: "floraison", name: "Floraison", colors: ["#f9a8d4", "#14532d"] },
  "Été": { slug: "solstice", name: "Solstice", colors: ["#fde047", "#9a3412"] },
  S3: { slug: "braise", name: "Braise", colors: ["#fdba74", "#7f1d1d"] },
} as const;

export interface SeasonTheme {
  name: string;
  colors: readonly [string, string];
  season: string;
  /** Pièces du thème, par palier à cosmétique (10, 20, 30). */
  pieces: Readonly<Record<number, { id: string; kind: "PROFILE_TITLE" | "BANNER_FX"; name: string; description: string }>>;
}

/** `null` pour un nom de saison inconnu. L'année retenue est la première du nom (« S1 · 2026-2027 » : 2026). */
export function seasonTheme(season: string): SeasonTheme | null {
  const match = /^(S1|S2|S3|Été) · (\d{4})/.exec(season);
  if (!match) return null;
  const { slug, name, colors } = THEMES[match[1] as keyof typeof THEMES];
  const year = match[2];
  const piece = (id: string, kind: "PROFILE_TITLE" | "BANNER_FX", label: string) =>
    ({ id: `${id}-${slug}-${year}`, kind, name: label, description: `Thème ${name} du pass ${season}.` });
  return {
    name, colors, season,
    pieces: {
      10: piece("theme-titre", "PROFILE_TITLE", `${name} ${year}`),
      20: piece("theme-banniere", "BANNER_FX", `Bannière ${name} ${year}`),
      30: piece("theme-maitre", "PROFILE_TITLE", `Maître ${name} ${year}`),
    },
  };
}

/** Saisons dont les pièces de thème existent au catalogue : du printemps 2027 (la saison 1 a ses pièces choisies) à la fin 2030. */
export const THEMED_SEASONS: readonly string[] = [2027, 2028, 2029, 2030].flatMap((year) => [`S2 · ${year}`, `Été · ${year}`, `S3 · ${year}`, `S1 · ${year}-${year + 1}`]);

const manualSchema = z.record(z.string(), z.partialRecord(z.enum(["10", "20", "30"]), z.string().min(1).max(64)));

/** Fichier mal formé : refus au chargement (la CI le voit), jamais une récompense devinée. */
export const parseManualPieces = (input: unknown) => manualSchema.parse(input) as Record<string, Record<number, string>>;
export const MANUAL_PIECES = parseManualPieces(manual);
